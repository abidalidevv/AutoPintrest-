import { createHash, createHmac, randomUUID } from 'node:crypto';
import { realpath, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { resolveUploadsDir, resolvePinReadRoot } from '@pinpilot/config';
import { prisma, type PrismaClient, type MediaAsset } from '@pinpilot/database';
import { inspectPinPng, publicImageUrl, readPublicFile, verifyPublicImage } from '@pinpilot/pin-render';

export interface AssetHost {
  putIfAbsent?: (key: string, bytes: Buffer, digest: string) => Promise<void>;
  read: typeof readPublicFile;
}

// Only generated keys, never an endpoint or path supplied by an API caller.
function checkKey(key: string) {
  if (!/^creatives\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+\.png$/.test(key)) throw Error('Invalid generated PNG key.');
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const mac = (key: string | Buffer, s: string) => createHmac('sha256', key).update(s).digest();

// S3 Signature V4 for one conditional PUT. A concurrent writer or a retry
// can return 412. Never overwrite. Always check the independent public GET.
export function r2Host(env: NodeJS.ProcessEnv, send: typeof fetch = fetch): AssetHost {
  const account = env.R2_ACCOUNT_ID?.trim();
  const bucket = env.R2_BUCKET?.trim();
  const keyId = env.R2_ACCESS_KEY_ID?.trim();
  const secret = env.R2_SECRET_ACCESS_KEY;
  const host = account + '.r2.cloudflarestorage.com';
  const endpoint = 'https://' + host;
  if (
    !account ||
    !/^[a-f0-9]{32}$/i.test(account) ||
    !bucket ||
    !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) ||
    !keyId ||
    !secret ||
    !env.R2_PUBLIC_URL ||
    env.PUBLIC_ASSET_BASE_URL?.trim() ||
    (env.R2_ENDPOINT && env.R2_ENDPOINT.replace(/\/$/, '') !== endpoint)
  )
    throw Error('Check R2 account, endpoint, keys, bucket and public origin.');
  return {
    read: readPublicFile,
    async putIfAbsent(key, bytes, digest) {
      checkKey(key);
      const uri = '/' + bucket + '/' + key;
      const date = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
      const day = date.slice(0, 8);
      const scope = day + '/auto/s3/aws4_request';
      const headers: Record<string, string> = {
        'content-type': 'image/png',
        host,
        'if-none-match': '*',
        'x-amz-content-sha256': digest,
        'x-amz-date': date,
      };
      const names = Object.keys(headers).sort();
      const signed = names.join(';');
      const canonical = names.map((n) => n + ':' + headers[n] + '\n').join('');
      const request = ['PUT', uri, '', canonical, signed, digest].join('\n');
      const signKey = mac(mac(mac(mac('AWS4' + secret, day), 'auto'), 's3'), 'aws4_request');
      const signature = mac(signKey, ['AWS4-HMAC-SHA256', date, scope, sha(request)].join('\n')).toString('hex');
      headers.authorization =
        'AWS4-HMAC-SHA256 Credential=' +
        keyId +
        '/' +
        scope +
        ', SignedHeaders=' +
        signed +
        ', Signature=' +
        signature;
      const response = await send(endpoint + uri, {
        method: 'PUT',
        headers,
        body: new Uint8Array(bytes),
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      });
      await response.body?.cancel();
      if (!response.ok && response.status !== 412) throw Error('Object storage did not accept this image.');
    },
  };
}

export async function syncOneAsset(asset: MediaAsset, uploads: string, host: AssetHost, write: boolean) {
  checkKey(asset.storageKey);
  const source = '/uploads/' + asset.storageKey;
  if (
    asset.publicUrl !== source ||
    asset.mimeType !== 'image/png' ||
    asset.width !== 1000 ||
    asset.height !== 1500
  )
    throw Error('Invalid render metadata.');
  const expectedUrl = publicImageUrl(source);
  const root = await realpath(uploads);
  const filename = await realpath(path.join(root, asset.storageKey));
  const rel = path.relative(root, filename);
  if (
    rel.startsWith('..') ||
    path.isAbsolute(rel) ||
    asset.fileSize > 12 * 1024 * 1024 ||
    (await stat(filename)).size !== asset.fileSize
  )
    throw Error('Invalid local asset.');
  const bytes = await readFile(filename);
  const local = await inspectPinPng(bytes);
  if (local.imageSha256 !== asset.sha256Hash || local.imageBytes !== asset.fileSize)
    throw Error('The render changed.');
  if (write && host.putIfAbsent) await host.putIfAbsent(asset.storageKey, bytes, local.imageSha256);
  const result = await verifyPublicImage(source, uploads, host.read);
  if (
    result.imageUrl !== expectedUrl ||
    result.imageSha256 !== asset.sha256Hash ||
    result.imageBytes !== asset.fileSize
  )
    throw Error('Hosted PNG differs from the original render.');
  return result.imageUrl;
}

const active = ['SELECTED', 'APPROVED', 'AUTO_APPROVED', 'SCHEDULED', 'PUBLISHED'] as const;
export async function sweepAssets(
  db: PrismaClient,
  host: AssetHost,
  uploads: string,
  now = new Date(),
  userId?: string,
) {
  const candidates = await db.mediaAsset.findMany({
    where: {
      OR: [{ nextCheckAt: null }, { nextCheckAt: { lte: now } }],
      creative: {
        status: { in: [...active] },
        campaign: { userId, isActive: true, website: { isActive: true }, user: { isActive: true } },
      },
    },
    include: { creative: { select: { imageUrl: true } } },
    take: 8,
    orderBy: [{ nextCheckAt: { sort: 'asc', nulls: 'first' } }, { id: 'asc' }],
  });
  let ready = 0;
  async function run(a: (typeof candidates)[number]) {
    const lease = randomUUID();
    const same = { id: a.id, sha256Hash: a.sha256Hash, storageKey: a.storageKey, publicUrl: a.publicUrl };
    if (a.creative.imageUrl !== a.publicUrl) {
      await db.mediaAsset.updateMany({
        where: { ...same, nextCheckAt: a.nextCheckAt },
        data: {
          hostingState: 'EXPIRED',
          hostingError: 'Replaced by a newer render.',
          nextCheckAt: new Date(+now + 86400000),
          hostingLease: null,
        },
      });
      return;
    }
    const claim = await db.mediaAsset.updateMany({
      where: {
        ...same,
        nextCheckAt: a.nextCheckAt,
        hostingLease: a.hostingLease,
        creative: { imageUrl: a.publicUrl, status: { in: [...active] } },
      },
      data: { hostingLease: lease, hostingState: 'UPLOADING', nextCheckAt: new Date(+now + 120000) },
    });
    if (!claim.count) return;
    const where = { ...same, hostingLease: lease };
    try {
      const url = await syncOneAsset(
        a,
        resolvePinReadRoot(a.publicUrl, uploads),
        host,
        a.hostingState !== 'READY' || a.hostedUrl !== publicImageUrl(a.publicUrl),
      );
      const changed = await db.mediaAsset.updateMany({
        where: { ...where, creative: { imageUrl: a.publicUrl }, nextCheckAt: { gt: new Date() } },
        data: {
          hostingState: 'READY',
          hostingLease: null,
          verifiedAt: new Date(),
          hostedUrl: url,
          hostingError: null,
          hostingAttempts: 0,
          nextCheckAt: new Date(+now + 6 * 3600000),
        },
      });
      ready += changed.count;
    } catch {
      const delay = Math.min(3600, 30 * 2 ** Math.min(7, a.hostingAttempts));
      await db.mediaAsset.updateMany({
        where,
        data: {
          hostingState: a.verifiedAt ? 'EXPIRED' : 'FAILED',
          hostingLease: null,
          hostingAttempts: { increment: 1 },
          hostingError: 'Check local PNG, public HTTPS, storage permissions and content digest.',
          nextCheckAt: new Date(+now + delay * 1000),
        },
      });
    }
  }
  for (let i = 0; i < candidates.length; i += 2) await Promise.all(candidates.slice(i, i + 2).map(run));
  return ready;
}

let running = false;
export async function checkHostedImages() {
  if (running || process.env.NODE_ENV === 'test' || process.env.ASSET_SYNC_ENABLED !== 'true') return;
  running = true;
  try {
    const host = process.env.R2_UPLOAD_ENABLED === 'true' ? r2Host(process.env) : { read: readPublicFile };
    await sweepAssets(prisma, host, resolveUploadsDir());
  } catch {
    console.warn('[Assets] Check storage configuration and database availability. Will retry.');
  } finally {
    running = false;
  }
}
