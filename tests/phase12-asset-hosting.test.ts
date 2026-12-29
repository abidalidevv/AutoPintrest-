import { CreativesService } from '../apps/api/src/services/creatives.service.js';
import { assertRenderDigest } from '../packages/pin-render/src/public-asset.js';
import { describe, it, expect, afterAll, beforeAll, vi } from 'vitest';
import { createRequire } from 'node:module';
import { mkdir, writeFile, rm, mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaClient, type MediaAsset } from '../packages/database/src/index.js';
import { sweepAssets, syncOneAsset, r2Host } from '../apps/worker/src/asset-sync.js';
import { ExternalDeliveryService } from '../apps/api/src/services/external-delivery.service.js';
const sharp = createRequire(new URL('../packages/pin-render/package.json', import.meta.url))('sharp');

describe('Public asset and RSS delivery with isolated transports', () => {
  const db = new PrismaClient();
  const userId = randomUUID(),
    websiteId = randomUUID(),
    campaignId = randomUUID(),
    nicheId = randomUUID();
  const feedId = randomUUID(),
    creativeId = randomUUID(),
    domain = feedId + '.example';
  const storageKey = 'creatives/' + campaignId + '/garden.png';
  const imageUrl = '/uploads/' + storageKey;
  const publicUrl = 'https://images.example/' + storageKey;
  let root: string, bytes: Buffer, digest: string, asset: MediaAsset;
  beforeAll(async () => {
    vi.stubEnv('PUBLIC_ASSET_BASE_URL', '');
    vi.stubEnv('R2_PUBLIC_URL', 'https://images.example');
    vi.stubEnv('ASSET_SYNC_ENABLED', 'false');
    root = await mkdtemp(path.join(os.tmpdir(), 'pp-host-'));
    bytes = await sharp({ create: { width: 1000, height: 1500, channels: 3, background: '#345553' } })
      .png()
      .toBuffer();
    digest = createHash('sha256').update(bytes).digest('hex');
    await mkdir(path.join(root, path.dirname(storageKey)), { recursive: true });
    await writeFile(path.join(root, storageKey), bytes);
    await db.user.create({
      data: { id: userId, email: userId + '@fixture.invalid', passwordHash: 'fixture', fullName: 'Asset tester' },
    });
    await db.website.create({
      data: {
        id: websiteId,
        userId,
        domain,
        name: 'Garden & plants',
        baseUrl: 'https://' + domain,
        platform: 'WORDPRESS',
      },
    });
    await db.niche.create({ data: { id: nicheId, userId, name: 'Plants' } });
    await db.campaign.create({ data: { id: campaignId, userId, nicheId, websiteId, name: 'Garden' } });
    await db.pinCreative.create({
      data: {
        id: creativeId,
        campaignId,
        title: 'Herbs',
        description: 'Herbs at home',
        status: 'APPROVED',
        templateId: 'headline-hero',
        imageUrl,
        destinationUrl: 'https://' + domain + '/herbs',
      },
    });
    asset = await db.mediaAsset.create({
      data: { creativeId, storageKey, publicUrl: imageUrl, fileSize: bytes.length, sha256Hash: digest },
    });
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await db.externalDelivery.deleteMany({ where: { userId } });
    await db.user.deleteMany({ where: { id: userId } });
    await db.$disconnect();
    if (root) await rm(root, { recursive: true, force: true });
  });
  it('verifies a direct HTTPS host with the same file, refuses missing PNGs, bad MIME, bad metadata and modified bytes', async () => {
    vi.stubEnv('PUBLIC_ASSET_BASE_URL', 'https://direct.example');
    try {
      const read = vi.fn(async () => bytes);
      expect(await syncOneAsset(asset, root, { read }, false)).toBe('https://direct.example' + imageUrl);
      expect(read).toHaveBeenCalledWith('https://direct.example' + imageUrl, 12582912, 'image/png');
      await expect(syncOneAsset(asset, path.join(root, 'missing'), { read }, false)).rejects.toThrow();
      await expect(syncOneAsset({ ...asset, mimeType: 'text/html' }, root, { read }, false)).rejects.toThrow();
      await expect(syncOneAsset({ ...asset, width: 999 }, root, { read }, false)).rejects.toThrow();
      await expect(
        syncOneAsset({ ...asset, sha256Hash: '0'.repeat(64) }, root, { read }, false),
      ).rejects.toThrow();
      await expect(syncOneAsset(asset, root, { read: async () => Buffer.from('bad') }, false)).rejects.toThrow();
    } finally {
      vi.stubEnv('PUBLIC_ASSET_BASE_URL', '');
    }
  });
  it('uses conditional R2 PUT with a stable generated key, rejects redirect endpoints and checks rejected writes', async () => {
    const env = {
      R2_ACCOUNT_ID: 'a'.repeat(32),
      R2_ACCESS_KEY_ID: 'fixture',
      R2_SECRET_ACCESS_KEY: 'fixture-only',
      R2_BUCKET: 'fixture',
      R2_PUBLIC_URL: 'https://images.example',
    };
    expect(() => r2Host({ ...env, R2_ENDPOINT: 'https://unrelated.example' })).toThrow();
    const store = r2Host(env, async (url, opts) => {
      expect(url).toBe('https://' + env.R2_ACCOUNT_ID + '.r2.cloudflarestorage.com/fixture/' + storageKey);
      expect(opts?.method).toBe('PUT');
      expect(opts?.redirect).toBe('error');
      expect(opts?.headers).toMatchObject({ 'if-none-match': '*', 'x-amz-content-sha256': digest });
      return new Response('', { status: 412 });
    });
    expect(await syncOneAsset(asset, root, { ...store, read: async () => bytes }, true)).toBe(publicUrl);
    await expect(
      r2Host(env, async () => new Response('', { status: 403 })).putIfAbsent!(storageKey, bytes, digest),
    ).rejects.toThrow();
  });
  it('retries a failed upload, fences two workers, expires changed bytes and recovers an abandoned lease', async () => {
    const now = new Date();
    const put = vi.fn(async () => {});
    put.mockRejectedValueOnce(new Error('upload failed'));
    const host = { putIfAbsent: put, read: async () => bytes };
    const sweep = (ms: number) => sweepAssets(db, host, root, new Date(+now + ms), userId);
    const current = () => db.mediaAsset.findUniqueOrThrow({ where: { id: asset.id } });
    expect(await sweep(0)).toBe(0);
    expect((await current()).hostingState).toBe('FAILED');
    await sweep(5000);
    expect(put).toHaveBeenCalledTimes(1);
    expect((await Promise.all([sweep(31000), sweep(31000)])).sort()).toEqual([0, 1]);
    expect(put).toHaveBeenCalledTimes(2);
    expect(await current()).toMatchObject({ hostingState: 'READY', hostedUrl: publicUrl, hostingAttempts: 0 });
    await sweepAssets(
      db,
      { read: async () => Buffer.from('changed') },
      root,
      new Date(+now + 7 * 3600000),
      userId,
    );
    expect((await current()).hostingState).toBe('EXPIRED');
    await db.mediaAsset.update({
      where: { id: asset.id },
      data: { hostingState: 'UPLOADING', hostingLease: 'old', nextCheckAt: now },
    });
    expect(await sweep(90000)).toBe(1);
  });
  it('retains all 101 due items with stable GUIDs, UTC, escaped XML and a hold that cannot bypass review', async () => {
    await db.siteFeed.create({
      data: {
        websiteId,
        publicId: feedId,
        challenge: randomUUID(),
        boardName: 'Plants',
        origin: 'https://' + domain,
        verifiedAt: new Date(),
      },
    });
    const releaseAt = new Date('2025-02-20T10:00:00Z');
    const rows = Array.from({ length: 101 }, (_, i) => ({
      id: randomUUID(),
      campaignId,
      imageUrl,
      templateId: 'headline-hero',
      title: 'Plant & soil <' + i + '>',
      description: 'Indoor plants',
      destinationUrl: 'https://' + domain + '/plant-' + i,
      status: 'APPROVED' as const,
    }));
    await db.pinCreative.createMany({ data: rows });
    await db.externalDelivery.createMany({
      data: rows.map((c) => ({
        id: 'rss-' + c.id,
        creativeId: c.id,
        batchId: feedId,
        userId,
        websiteId,
        feedId,
        boardName: 'Plants',
        imageUrl: publicUrl,
        sourceImage: imageUrl,
        releaseAt,
        title: c.title,
        description: c.description,
        destinationUrl: c.destinationUrl,
        channel: 'RSS',
        imageBytes: bytes.length,
        imageSha256: digest,
      })),
    });
    const service = new ExternalDeliveryService(db as any, async () => false);
    const xml = await service.feed(feedId);
    expect(xml.match(/<item>/g)).toHaveLength(101);
    expect(xml).toContain('Plant &amp; soil &lt;100&gt;');
    expect(xml).toContain(releaseAt.toUTCString());
    expect(xml).toContain('length="' + bytes.length + '"');
    expect((await service.feed(feedId)).match(/<guid.*?<\/guid>/g)).toEqual(xml.match(/<guid.*?<\/guid>/g));
    await db.externalDelivery.update({
      where: { creativeId: rows[0]!.id },
      data: { heldReason: 'SOURCE_ARTICLE_CHANGED' },
    });
    expect((await service.feed(feedId)).match(/<item>/g)).toHaveLength(100);
    vi.stubEnv('ASSET_SYNC_ENABLED', 'true');
    expect(await service.feed(feedId)).not.toContain('<item>');
    vi.stubEnv('ASSET_SYNC_ENABLED', 'false');
  });
  it('protects referenced files and lists archived candidates without deleting any files', async () => {
    const api = new CreativesService(db as any, {} as any);
    expect((await api.assetInventory(randomUUID())).items).toEqual([]);
    const inventory = await api.assetInventory(userId);
    expect(inventory.dryRun).toBe(true);
    expect(inventory.items[0]?.disposition).toBe('KEEP');
    await db.pinCreative.update({ where: { id: creativeId }, data: { status: 'ARCHIVED' } });
    expect((await api.assetInventory(userId)).items[0]?.disposition).toBe('REVIEW_ARCHIVED');
    expect(() =>
      assertRenderDigest(imageUrl, [asset], { imageBytes: asset.fileSize, imageSha256: 'b'.repeat(64) }),
    ).toThrow();
    expect(await db.mediaAsset.count({ where: { id: asset.id } })).toBe(1);
  });
  it('keeps a failed feed route disabled', async () => {
    vi.stubEnv('PUBLIC_FEED_BASE_URL', 'https://feeds.example');
    const service = new ExternalDeliveryService(
      db as any,
      async () => false,
      undefined,
      async () => true,
      async () => false,
    );
    await expect(service.enable(userId, { websiteId, boardName: 'Plants', claimed: true })).rejects.toThrow(
      /could not be verified/,
    );
    expect((await db.siteFeed.findUniqueOrThrow({ where: { websiteId } })).publicId).toBeNull();
  });
});
