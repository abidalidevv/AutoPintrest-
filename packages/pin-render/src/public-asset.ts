import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { readFile, realpath, stat } from 'node:fs/promises';
import { get } from 'node:https';
import { isIP } from 'node:net';
import path from 'node:path';
import sharp from 'sharp';

const MAX_PNG = 12 * 1024 * 1024;
export function publicHttps(raw: string) {
  const u = new URL(raw);
  if (u.protocol !== 'https:' || u.username || u.password || u.hash || u.port ||
      !u.hostname.includes('.') || isIP(u.hostname.replace(/[\[\]]/g, '')) ||
      /\.(?:internal|local|localhost)\.?$/i.test(u.hostname)) throw new Error('A public HTTPS hostname is required.');
  return u;
}

export function publicImageUrl(source: string) {
  if (!source.startsWith('/uploads/')) return publicHttps(source).href;
  const relative = source.slice(9);
  if (!/^(?:[\w-]+\/)*[\w.-]+\.png$/i.test(relative)) throw new Error('Invalid upload path.');
  const base = process.env.PUBLIC_ASSET_BASE_URL?.trim();
  const r2 = process.env.R2_PUBLIC_URL?.trim();
  if (!base && !r2) throw new Error('Configure PUBLIC_ASSET_BASE_URL or R2_PUBLIC_URL for public PNGs.');
  const url = publicHttps((base || r2)!);
  if (url.search) throw new Error('Asset base cannot contain a query.');
  url.pathname = url.pathname.replace(/\/+$/, '') + (base ? source : '/' + relative);
  return url.href;
}

function routable(ip: string) {
  const [a,b,c] = ip.split('.').map(Number);
  return isIP(ip) === 4 && a !== 0 && a !== 10 && a !== 127 && a < 224 &&
    !(a === 100 && b >= 64 && b <= 127) && !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && (b === 168 || b === 0 || b === 88 && c === 99)) &&
    !(a === 198 && (b === 18 || b === 19 || b === 51 && c === 100)) && !(a === 203 && b === 0 && c === 113);
}

// Resolve once and pin the connection to a checked IPv4 address. TLS still validates
// the original hostname. No cookies, redirect following or transparent decompression.
export async function readPublicFile(raw: string, max: number, mime?: string) {
  const url = publicHttps(raw);
  const records = await lookup(url.hostname, { family: 4, all: true });
  if (!records.length || records.some(r => !routable(r.address))) throw new Error('Public host unavailable.');
  return new Promise<Buffer>((resolve,reject) => {
    const req = get(url, {
      family: 4, agent: false, signal: AbortSignal.timeout(8000),
      lookup: (_host, _opts, cb) => cb(null, records[0].address, 4),
    }, res => {
      if (res.statusCode !== 200 || Number(res.headers['content-length']) > max ||
          (mime && res.headers['content-type']?.split(';')[0].trim().toLowerCase() !== mime)) {
        reject(new Error('Expected a direct public file with the correct content type.'));
        res.destroy();
        return;
      }
      const chunks: Buffer[] = [];
      let length = 0;
      res.on('data', (chunk: Buffer) => {
        length += chunk.length;
        if (length > max) res.destroy(new Error('File exceeds download limit.'));
        else chunks.push(chunk);
      });
      res.on('error', reject);
      res.on('end', () => resolve(Buffer.concat(chunks)));
    });
    req.on('error', reject);
  });
}

export async function inspectPinPng(bytes: Buffer) {
  if (!bytes.length || bytes.length > MAX_PNG) throw new Error('Invalid PNG length.');
  const image = sharp(bytes, { limitInputPixels: 1500000, failOn: 'warning' });
  const meta = await image.metadata();
  if (meta.format !== 'png' || meta.width !== 1000 || meta.height !== 1500 || (meta.pages ?? 1) !== 1) {
    throw new Error('Expected a 1000 x 1500 PNG.');
  }
  await image.raw().toBuffer();
  return { imageBytes: bytes.length, imageSha256: createHash('sha256').update(bytes).digest('hex') };
}

// Legacy imports may have no render metadata. For generated Pins, bind
// verification to the original database digest even if both files changed.
export function assertRenderDigest(source: string, assets: Array<{publicUrl:string;sha256Hash:string;fileSize:number}>,
  checked: {imageSha256:string;imageBytes:number}) {
  if (!source.startsWith('/uploads/')) return;
  const originals = assets.filter(a => a.publicUrl === source);
  if (originals.some(a => a.sha256Hash !== checked.imageSha256 || a.fileSize !== checked.imageBytes)) {
    throw new Error('Image no longer matches the reviewed render.');
  }
}

export async function verifyPublicImage(source: string, uploads: string, fetchFile = readPublicFile) {
  const imageUrl = publicImageUrl(source);
  const bytes = await fetchFile(imageUrl, MAX_PNG, 'image/png');
  if (source.startsWith('/uploads/')) {
    const root = await realpath(uploads);
    const file = await realpath(path.join(root, source.slice(9)));
    const relative = path.relative(root, file);
    if (relative.startsWith('..') || path.isAbsolute(relative) || (await stat(file)).size !== bytes.length ||
        !(await readFile(file)).equals(bytes)) throw new Error('Hosted file differs from the reviewed PNG.');
  }
  return { imageUrl, ...await inspectPinPng(bytes) };
}
