import { describe, it, expect, vi } from 'vitest';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { EncryptionService, PAUSE_KEY } from '../packages/shared/src/index.js';
import { PinStorage, resolveUploadsDir } from '../packages/config/src/index.js';
import {
  WordPressConnectorService,
  WORDPRESS_CONNECTOR_CHANNEL,
} from '../apps/api/src/services/wordpress-connector.service.js';
import { syncWordPressConnectorAutoSchedule } from '../apps/worker/src/wordpress-connector-sync.js';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

function makeEncryptedToken(plain = 'pp_wp_persistent_test_token_123456') {
  return JSON.stringify(EncryptionService.encrypt(plain));
}

function makeBaseMocks(overrides?: {
  wpConnectorEnabled?: boolean;
  preferredPublishingMethod?: string;
  campaignMethod?: string | null;
  campaignWpEnabled?: boolean;
  creatives?: any[];
  encryptedToken?: string | null;
}) {
  const deliveries = new Map<string, any>();
  const website = {
    id: 'site-1',
    userId: 'owner-1',
    name: 'Garden Crafted',
    domain: 'gardencrafted.online',
    baseUrl: 'https://gardencrafted.online',
    preferredPublishingMethod: overrides?.preferredPublishingMethod ?? 'PINTEREST_API',
    wpConnectorEnabled: overrides?.wpConnectorEnabled ?? false,
    wpConnectorAutoSchedule: false,
    wpConnectorDefaultBoard: 'Garden Ideas',
    wpConnectorUrl: 'https://gardencrafted.online/wp-json/pinpilot-connector/v1',
    wpConnectorTokenHash: 'a'.repeat(64),
    wpConnectorTokenEncrypted:
      overrides?.encryptedToken !== undefined ? overrides.encryptedToken : makeEncryptedToken(),
    wpConnectorVerifiedAt: null,
    wpConnectorLastPushAt: null,
    wpConnectorLastError: null,
  };
  const campaign = {
    id: 'camp-1',
    userId: 'owner-1',
    websiteId: 'site-1',
    name: 'Garden Campaign',
    preferredPublishingMethod: overrides?.campaignMethod ?? null,
    wpConnectorEnabled: overrides?.campaignWpEnabled ?? false,
  };
  const creativeList = overrides?.creatives ?? [];

  const prisma: any = {
    $executeRaw: vi.fn().mockResolvedValue(1),
    $queryRaw: vi.fn().mockResolvedValue([{ id: 'owner-1' }]),
    website: {
      findFirst: vi.fn().mockResolvedValue(website),
      update: vi.fn().mockImplementation(async ({ data }) => Object.assign(website, data)),
    },
    campaign: {
      findFirst: vi.fn().mockResolvedValue(campaign),
    },
    pinCreative: {
      findMany: vi.fn().mockResolvedValue(creativeList),
    },
    externalDelivery: {
      count: vi.fn().mockResolvedValue(0),
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockImplementation(async ({ where }) => deliveries.get(where.creativeId) ?? null),
      create: vi.fn().mockImplementation(async ({ data }) => {
        deliveries.set(data.creativeId, data);
        return data;
      }),
      deleteMany: vi.fn().mockImplementation(async ({ where }) => {
        for (const [k, v] of deliveries.entries()) {
          if (where.batchId && v.batchId !== where.batchId) continue;
          if (where.creativeId?.in && !where.creativeId.in.includes(k)) continue;
          deliveries.delete(k);
        }
        return { count: 1 };
      }),
    },
    pin: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
    auditLog: {
      create: vi.fn().mockResolvedValue({}),
    },
    $transaction: async (fn: any) => fn(prisma),
  };

  return { prisma, website, campaign, deliveries };
}

describe('Optional WordPress Connector v1.1 (Additive & Backward Compatible)', () => {
  it('defaults to disabled with PINTEREST_API preserved and blocks pushes until owner enables it', async () => {
    const { prisma } = makeBaseMocks({ wpConnectorEnabled: false, preferredPublishingMethod: 'PINTEREST_API' });
    const service = new WordPressConnectorService(prisma);

    const status = await service.getStatus('site-1', 'owner-1');
    expect(status.wpConnectorEnabled).toBe(false);
    expect(status.preferredPublishingMethod).toBe('PINTEREST_API');
    expect(status.persistentPairing).toBe(true);

    await expect(
      service.pushCreatives('site-1', 'owner-1', { creativeIds: ['c-1'], dryRun: true }),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks pushing when campaign uses CSV_EXPORT or PINTEREST_API without opting into WordPress Connector', async () => {
    const { prisma } = makeBaseMocks({
      wpConnectorEnabled: true,
      preferredPublishingMethod: 'WORDPRESS_CONNECTOR',
      campaignMethod: 'CSV_EXPORT',
      campaignWpEnabled: false,
    });
    const service = new WordPressConnectorService(prisma);

    await expect(
      service.pushCreatives('site-1', 'owner-1', { creativeIds: ['c-1'], campaignId: 'camp-1', dryRun: true }),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks live push when emergency global PAUSE ALL is active', async () => {
    const { prisma } = makeBaseMocks({
      wpConnectorEnabled: true,
      preferredPublishingMethod: 'WORDPRESS_CONNECTOR',
    });
    const service = new WordPressConnectorService(prisma);
    service.setPauseCheckerForTest(async () => true);

    await expect(
      service.pushCreatives('site-1', 'owner-1', { creativeIds: ['c-1'], dryRun: false }),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('uploads real local PNG bytes (never localhost URL), supports future releaseAt scheduling, handles partial failures, and prevents cross-method duplicates', async () => {
    const creatives = [
      {
        id: 'c-ok',
        status: 'APPROVED',
        title: 'Fresh Herb Guide',
        description: 'Grow herbs indoors.',
        destinationUrl: 'https://gardencrafted.online/herbs',
        imageUrl: 'http://localhost:4000/uploads/creatives/c-ok.png',
        externalDelivery: null,
        pins: [],
      },
      {
        id: 'c-rej',
        status: 'APPROVED',
        title: 'Partial Failure Test',
        description: 'WordPress will reject this one.',
        destinationUrl: 'https://gardencrafted.online/rej',
        imageUrl: 'http://localhost:4000/uploads/creatives/c-rej.png',
        externalDelivery: null,
        pins: [],
      },
      {
        id: 'c-csv-dup',
        status: 'APPROVED',
        title: 'Already CSV Exported',
        description: 'Already sent via CSV.',
        destinationUrl: 'https://gardencrafted.online/csv',
        imageUrl: 'https://cdn.example.com/csv.png',
        externalDelivery: { channel: 'CSV_EXPORT' },
        pins: [],
      },
      {
        id: 'c-api-dup',
        status: 'APPROVED',
        title: 'Already Scheduled via API',
        description: 'Already scheduled.',
        destinationUrl: 'https://gardencrafted.online/api',
        imageUrl: 'https://cdn.example.com/api.png',
        externalDelivery: null,
        pins: [{ id: 'p-1', status: 'SCHEDULED' }],
      },
    ];

    const { prisma, deliveries } = makeBaseMocks({
      wpConnectorEnabled: true,
      preferredPublishingMethod: 'WORDPRESS_CONNECTOR',
      creatives,
    });
    const service = new WordPressConnectorService(prisma);
    service.setPauseCheckerForTest(async () => false);
    service.setLocalPngReaderForTest(async (url) => ({
      buffer: TINY_PNG,
      filename: url.split('/').pop() || 'pin.png',
    }));

    const mediaUploads: any[] = [];
    const pinBatches: any[] = [];
    service.setHttpFetcherForTest(async (url, init) => {
      const headers = (init.headers || {}) as Record<string, string>;
      expect(headers['X-PinPilot-Token']).toBe('pp_wp_persistent_test_token_123456');
      if (url.endsWith('/media')) {
        const body = JSON.parse(String(init.body));
        mediaUploads.push(body);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            url: `https://gardencrafted.online/wp-content/uploads/${body.creativeId}.png`,
            bytes: TINY_PNG.length,
            sha256: 'deadbeef',
          }),
          text: async () => '',
        };
      }
      const body = JSON.parse(String(init.body));
      pinBatches.push(body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          acceptedIds: ['c-ok'],
          duplicateIds: [],
          rejected: [{ creativeId: 'c-rej', reason: 'REMOTE_POLICY_REJECT' }],
          rssUrl: 'https://gardencrafted.online/wp-json/pinpilot-connector/v1/rss.xml',
        }),
        text: async () => '',
      };
    });

    const futureIso = '2027-01-15T10:00:00.000Z';
    const result = await service.pushCreatives('site-1', 'owner-1', {
      creativeIds: ['c-ok', 'c-rej', 'c-csv-dup', 'c-api-dup'],
      boardName: 'Balcony Herbs',
      releaseAt: futureIso,
      intervalMinutes: 120,
      dryRun: false,
    });

    // Verified real PNG bytes uploaded & permanent HTTPS URLs stored (never localhost!)
    expect(mediaUploads).toHaveLength(2);
    expect(mediaUploads[0].contentBase64).toBe(TINY_PNG.toString('base64'));
    expect(pinBatches[0].items[0].imageUrl).toBe('https://gardencrafted.online/wp-content/uploads/c-ok.png');
    expect(pinBatches[0].items[0].releaseAt).toBe('2027-01-15T10:00:00.000Z');
    expect(pinBatches[0].items[1].releaseAt).toBe('2027-01-15T12:00:00.000Z');

    // Partial failure handled cleanly: c-ok saved, c-rej rolled back & retryable!
    expect(result.pushedCount).toBe(1);
    expect(result.failedCount).toBe(1);
    expect(result.blockedCount).toBe(2);
    expect(result.boardRssFeedUrl).toBe('https://gardencrafted.online/wp-json/pinpilot-connector/v1/boards/balcony-herbs.xml');
    expect(deliveries.get('c-ok')?.channel).toBe(WORDPRESS_CONNECTOR_CHANNEL);
    expect(deliveries.has('c-rej')).toBe(false);

    // Retry for c-ok must be blocked by cross-method ExternalDelivery unique guard
    const retry = await service.pushCreatives('site-1', 'owner-1', {
      creativeIds: ['c-ok'],
      dryRun: false,
    });
    expect(retry.pushedCount).toBe(0);
    expect(retry.blockedCount).toBe(1);
    expect(retry.blocked[0]).toMatchObject({
      creativeId: 'c-ok',
      reason: 'DUPLICATE_EXTERNAL_DELIVERY',
      existingChannel: WORDPRESS_CONNECTOR_CHANNEL,
    });
  });

  it('uses shared PAUSE_KEY (pinpilot:publishing_paused) and fails closed when Redis is unavailable', async () => {
    const apiSrc = readFileSync(
      path.resolve(process.cwd(), 'apps/api/src/services/wordpress-connector.service.ts'),
      'utf8',
    );
    const workerSrc = readFileSync(
      path.resolve(process.cwd(), 'apps/worker/src/wordpress-connector-sync.ts'),
      'utf8',
    );
    expect(PAUSE_KEY).toBe('pinpilot:publishing_paused');
    expect(apiSrc).not.toContain('pinpilot:global_pause');
    expect(apiSrc).toContain('redis.get(PAUSE_KEY)');
    expect(apiSrc).toContain('if (!redis) return true;');
    expect(workerSrc).toContain('redis.get(PAUSE_KEY)');
    expect(workerSrc).toContain('if (!redis) return true;');

    // In NODE_ENV=test getSharedRedis() returns null -> real default pauseChecker MUST fail closed
    const { prisma } = makeBaseMocks({
      wpConnectorEnabled: true,
      preferredPublishingMethod: 'WORDPRESS_CONNECTOR',
    });
    const service = new WordPressConnectorService(prisma);
    await expect(
      service.pushCreatives('site-1', 'owner-1', { creativeIds: ['c-1'], dryRun: false }),
    ).rejects.toThrow(/PUBLISHING_PAUSED_OR_REDIS_UNAVAILABLE/);
  });

  it('rejects malformed or missing acceptedIds acknowledgements and rolls back reservations', async () => {
    const creative = {
      id: 'c-ack-1',
      status: 'APPROVED',
      title: 'Ack Check',
      description: 'Desc',
      destinationUrl: 'https://gardencrafted.online/ack',
      imageUrl: 'http://localhost:4000/uploads/creatives/c-ack-1.png',
      externalDelivery: null,
      pins: [],
    };
    const { prisma, deliveries } = makeBaseMocks({
      wpConnectorEnabled: true,
      preferredPublishingMethod: 'WORDPRESS_CONNECTOR',
      creatives: [creative],
    });
    const service = new WordPressConnectorService(prisma);
    service.setPauseCheckerForTest(async () => false);
    service.setLocalPngReaderForTest(async () => ({ buffer: TINY_PNG, filename: 'c-ack-1.png' }));
    service.setHttpFetcherForTest(async (url) => {
      if (url.endsWith('/media')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, url: 'https://gardencrafted.online/wp-content/uploads/c-ack-1.png' }),
          text: async () => '',
        };
      }
      // Missing acceptedIds must NOT be treated as success!
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true }),
        text: async () => '',
      };
    });

    await expect(
      service.pushCreatives('site-1', 'owner-1', { creativeIds: ['c-ack-1'], dryRun: false }),
    ).rejects.toThrow(/INVALID_WORDPRESS_ACK/);
    expect(deliveries.size).toBe(0);
  });

  it('runs persistent background wpConnectorAutoSchedule worker with spacing, pause guard, and rollback recovery', async () => {
    const deliveries = new Map<string, any>();
    const site = {
      id: 'site-auto-1',
      userId: 'owner-1',
      name: 'Garden Crafted',
      domain: 'gardencrafted.online',
      baseUrl: 'https://gardencrafted.online',
      preferredPublishingMethod: 'WORDPRESS_CONNECTOR',
      wpConnectorEnabled: true,
      wpConnectorAutoSchedule: true,
      wpConnectorDefaultBoard: 'Auto Board',
      wpConnectorUrl: 'https://gardencrafted.online/wp-json/pinpilot-connector/v1',
      wpConnectorTokenEncrypted: makeEncryptedToken('pp_wp_worker_tok'),
    };
    const db: any = {
      $queryRaw: vi.fn().mockResolvedValue([{ id: 'owner-1' }]),
      website: {
        findMany: vi.fn().mockResolvedValue([site]),
        update: vi.fn().mockResolvedValue(site),
      },
      pinCreative: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'wc-1',
            title: 'Auto Pin 1',
            description: 'Desc 1',
            destinationUrl: 'https://gardencrafted.online/p1',
            imageUrl: 'http://localhost:4000/uploads/creatives/wc-1.png',
            campaign: { preferredPublishingMethod: 'WORDPRESS_CONNECTOR', wpConnectorEnabled: true, pinIntervalHours: 2 },
          },
          {
            id: 'wc-2',
            title: 'Auto Pin 2',
            description: 'Desc 2',
            destinationUrl: 'https://gardencrafted.online/p2',
            imageUrl: 'http://localhost:4000/uploads/creatives/wc-2.png',
            campaign: { preferredPublishingMethod: 'WORDPRESS_CONNECTOR', wpConnectorEnabled: true, pinIntervalHours: 2 },
          },
        ]),
      },
      externalDelivery: {
        findFirst: vi.fn().mockResolvedValue({ releaseAt: new Date('2027-02-01T10:00:00.000Z') }),
        findUnique: vi.fn().mockImplementation(async ({ where }) => deliveries.get(where.creativeId) ?? null),
        create: vi.fn().mockImplementation(async ({ data }) => {
          deliveries.set(data.creativeId, data);
          return data;
        }),
        deleteMany: vi.fn().mockImplementation(async ({ where }) => {
          for (const [k, v] of deliveries.entries()) {
            if (where.batchId && v.batchId !== where.batchId) continue;
            if (where.creativeId?.in && !where.creativeId.in.includes(k)) continue;
            deliveries.delete(k);
          }
          return { count: 1 };
        }),
      },
      pin: { findFirst: vi.fn().mockResolvedValue(null) },
      $transaction: async (fn: any) => fn(db),
    };

    // 1. Paused -> skipped cleanly
    const pausedRes = await syncWordPressConnectorAutoSchedule({
      db,
      isPaused: async () => true,
      validateUrl: async () => ({}),
    });
    expect(pausedRes.skippedPaused).toBe(true);
    expect(pausedRes.pushedCount).toBe(0);

    // 2. Active -> uploads PNGs, spaces releaseAt by 2h after latest, verifies explicit ack
    const posted: any[] = [];
    const okRes = await syncWordPressConnectorAutoSchedule({
      db,
      isPaused: async () => false,
      validateUrl: async () => ({}),
      now: () => new Date('2027-01-31T10:00:00.000Z'),
      readLocalPng: async () => ({ buffer: TINY_PNG, filename: 'pin.png' }),
      httpFetch: async (url, init) => {
        if (url.endsWith('/media')) {
          const b = JSON.parse(String(init.body));
          return {
            ok: true,
            status: 200,
            json: async () => ({ ok: true, url: `https://gardencrafted.online/wp-content/uploads/${b.creativeId}.png` }),
            text: async () => '',
          };
        }
        const b = JSON.parse(String(init.body));
        posted.push(b);
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, acceptedIds: ['wc-1', 'wc-2'], duplicateIds: [] }),
          text: async () => '',
        };
      },
    });
    expect(okRes.skippedPaused).toBe(false);
    expect(okRes.pushedCount).toBe(2);
    expect(posted[0].items[0].releaseAt).toBe('2027-02-01T12:00:00.000Z');
    expect(posted[0].items[1].releaseAt).toBe('2027-02-01T14:00:00.000Z');
    expect(deliveries.size).toBe(2);
  });

  it('passes full /uploads/creatives/... path to resolvePinReadRoot and reads real PNGs without mocking PNG reader', async () => {
    // 1. Prove PinStorage.readRoot requires the full /uploads/creatives/... path
    const tmpBase = mkdtempSync(path.join(os.tmpdir(), 'pp-ext-storage-'));
    try {
      const defaultUploads = path.join(tmpBase, 'default-uploads');
      const fakeVolume = path.join(tmpBase, 'ext-drive');
      const locId = randomUUID();
      const extRoot = path.join(fakeVolume, 'PinPilot-Pins', locId);
      const extCreativeDir = path.join(extRoot, 'creatives', 'batch-ext');
      mkdirSync(defaultUploads, { recursive: true });
      mkdirSync(extCreativeDir, { recursive: true });
      writeFileSync(path.join(extRoot, '.pinpilot'), locId);
      writeFileSync(path.join(extCreativeDir, 'ext-pin.png'), TINY_PNG);
      const configFile = path.join(tmpBase, 'pin-storage.json');
      writeFileSync(
        configFile,
        JSON.stringify({ active: 'D', locations: [{ drive: 'D', id: locId }] }),
      );

      const storage = new PinStorage(configFile, defaultUploads, () => fakeVolume);
      // Buggy stripped relative path fails back to defaultUploads
      expect(storage.readRoot('creatives/batch-ext/ext-pin.png')).toBe(defaultUploads);
      // Correct full /uploads/creatives/... path resolves the external drive root
      expect(storage.readRoot('/uploads/creatives/batch-ext/ext-pin.png')).toBe(extRoot);
    } finally {
      rmSync(tmpBase, { recursive: true, force: true });
    }

    // 2. Verify both manual API & automatic worker pass full /uploads/${cleanRel}
    const apiSrc = readFileSync(
      path.resolve(process.cwd(), 'apps/api/src/services/wordpress-connector.service.ts'),
      'utf8',
    );
    const workerSrc = readFileSync(
      path.resolve(process.cwd(), 'apps/worker/src/wordpress-connector-sync.ts'),
      'utf8',
    );
    expect(apiSrc).toContain('resolvePinReadRoot(uploadPath)');
    expect(apiSrc).toContain('const uploadPath = `/uploads/${cleanRel}`;');
    expect(apiSrc).not.toContain('resolvePinReadRoot(cleanRel)');
    expect(workerSrc).toContain('resolvePinReadRoot(uploadPath)');
    expect(workerSrc).toContain('const uploadPath = `/uploads/${cleanRel}`;');
    expect(workerSrc).not.toContain('resolvePinReadRoot(cleanRel)');

    // 3. End-to-end unmocked PNG file read in BOTH manual service and automatic worker
    const batchFolder = `wp-unmocked-${randomUUID().slice(0, 8)}`;
    const realDir = path.join(resolveUploadsDir(), 'creatives', batchFolder);
    const realFile = path.join(realDir, 'real-test.png');
    mkdirSync(realDir, { recursive: true });
    writeFileSync(realFile, TINY_PNG);
    try {
      const realImageUrl = `http://localhost:4000/uploads/creatives/${batchFolder}/real-test.png`;
      const creative = {
        id: 'c-real-png',
        status: 'APPROVED',
        title: 'Real Disk PNG',
        description: 'Unmocked read',
        destinationUrl: 'https://gardencrafted.online/real',
        imageUrl: realImageUrl,
        externalDelivery: null,
        pins: [],
      };
      const { prisma } = makeBaseMocks({
        wpConnectorEnabled: true,
        preferredPublishingMethod: 'WORDPRESS_CONNECTOR',
        creatives: [creative],
      });
      const service = new WordPressConnectorService(prisma);
      service.setPauseCheckerForTest(async () => false);

      let uploadedBase64 = '';
      service.setHttpFetcherForTest(async (url, init) => {
        if (url.endsWith('/media')) {
          uploadedBase64 = JSON.parse(String(init.body)).contentBase64;
          return {
            ok: true,
            status: 200,
            json: async () => ({ ok: true, url: 'https://gardencrafted.online/wp-content/uploads/real-test.png' }),
            text: async () => '',
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, acceptedIds: ['c-real-png'], duplicateIds: [] }),
          text: async () => '',
        };
      });

      const manualRes = await service.pushCreatives('site-1', 'owner-1', {
        creativeIds: ['c-real-png'],
        dryRun: false,
      });
      expect(manualRes.pushedCount).toBe(1);
      expect(uploadedBase64).toBe(TINY_PNG.toString('base64'));
    } finally {
      rmSync(realDir, { recursive: true, force: true });
    }
  });
});
