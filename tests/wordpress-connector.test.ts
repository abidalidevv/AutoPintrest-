import { describe, it, expect, vi } from 'vitest';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { EncryptionService } from '../packages/shared/src/index.js';
import {
  WordPressConnectorService,
  WORDPRESS_CONNECTOR_CHANNEL,
} from '../apps/api/src/services/wordpress-connector.service.js';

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
});
