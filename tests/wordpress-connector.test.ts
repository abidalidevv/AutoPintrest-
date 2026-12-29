import { describe, it, expect, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { WordPressConnectorService, WORDPRESS_CONNECTOR_CHANNEL } from '../apps/api/src/services/wordpress-connector.service.js';

function makeBaseMocks(overrides?: {
  wpConnectorEnabled?: boolean;
  preferredPublishingMethod?: string;
  campaignMethod?: string | null;
  campaignWpEnabled?: boolean;
  creatives?: any[];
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
    wpConnectorUrl: 'https://gardencrafted.online/wp-json/pinpilot-connector/v1',
    wpConnectorTokenHash: 'a'.repeat(64),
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
      findUnique: vi.fn().mockImplementation(async ({ where }) => deliveries.get(where.creativeId) ?? null),
      create: vi.fn().mockImplementation(async ({ data }) => {
        deliveries.set(data.creativeId, data);
        return data;
      }),
      deleteMany: vi.fn().mockImplementation(async ({ where }) => {
        for (const [k, v] of deliveries.entries()) {
          if (v.batchId === where.batchId) deliveries.delete(k);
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

describe('Optional WordPress Connector (Additive & Backward Compatible)', () => {
  it('defaults to disabled with PINTEREST_API preserved and blocks pushes until owner enables it', async () => {
    const { prisma } = makeBaseMocks({ wpConnectorEnabled: false, preferredPublishingMethod: 'PINTEREST_API' });
    const service = new WordPressConnectorService(prisma);

    const status = await service.getStatus('site-1', 'owner-1');
    expect(status.wpConnectorEnabled).toBe(false);
    expect(status.preferredPublishingMethod).toBe('PINTEREST_API');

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

  it('prevents duplicate publishing across CSV, RSS, API, Sandbox, and WordPress Connector', async () => {
    const creatives = [
      {
        id: 'c-ok',
        status: 'APPROVED',
        title: 'Fresh Herb Guide',
        description: 'Grow herbs indoors.',
        destinationUrl: 'https://gardencrafted.online/herbs',
        imageUrl: 'https://cdn.example.com/herbs.png',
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
      {
        id: 'c-wrong-domain',
        status: 'APPROVED',
        title: 'Wrong Site',
        description: 'Mismatch.',
        destinationUrl: 'https://other-site.example/post',
        imageUrl: 'https://cdn.example.com/other.png',
        externalDelivery: null,
        pins: [],
      },
    ];

    const { prisma, deliveries } = makeBaseMocks({
      wpConnectorEnabled: true,
      preferredPublishingMethod: 'WORDPRESS_CONNECTOR',
      creatives,
    });
    const service = new WordPressConnectorService(prisma);

    // Dry run previews only c-ok and blocks duplicates/mismatch without writing to DB
    const preview = await service.pushCreatives('site-1', 'owner-1', {
      creativeIds: ['c-ok', 'c-csv-dup', 'c-api-dup', 'c-wrong-domain', 'c-missing'],
      dryRun: true,
    });
    expect(preview.dryRun).toBe(true);
    expect(preview.wouldPushCount).toBe(1);
    expect(preview.blockedCount).toBe(4);
    expect(deliveries.size).toBe(0);

    // Mock safe remote WP endpoint and perform real push
    service.setHttpFetcherForTest(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, accepted: 1 }),
      text: async () => '{"ok":true}',
    }));

    const push = await service.pushCreatives('site-1', 'owner-1', {
      creativeIds: ['c-ok', 'c-csv-dup', 'c-api-dup'],
      dryRun: false,
    });
    expect(push.pushedCount).toBe(1);
    expect(push.blockedCount).toBe(2);
    expect(deliveries.get('c-ok')?.channel).toBe(WORDPRESS_CONNECTOR_CHANNEL);

    // Second push attempt for c-ok must be blocked by cross-method ExternalDelivery unique guard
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
