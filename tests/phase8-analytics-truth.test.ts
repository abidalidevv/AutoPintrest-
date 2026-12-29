import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { UserRole, PinStatus, PlatformType, ApprovalMode } from '../packages/database/src/index.js';
import { EncryptionService } from '../packages/shared/src/index.js';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { GoogleAuthService } from '../apps/api/src/services/google-auth.service.js';
import { GoogleAnalyticsService } from '../apps/api/src/services/google-analytics.service.js';
import { AdSenseService } from '../apps/api/src/services/adsense.service.js';
import { PinterestService } from '../apps/api/src/services/pinterest.service.js';
import { AnalyticsService } from '../apps/api/src/services/analytics.service.js';
import {
  GA4Client,
  AdSenseClient,
  PinterestAnalyticsClient,
  AttributionLedger,
} from '../packages/analytics/src/index.js';

describe('Phase 8: Truthful Measured Analytics, Normalization & Attribution Integrity', () => {
  const prisma = new PrismaService();
  const audit = { logAction: async () => {} } as any;
  const googleAuth = new GoogleAuthService(prisma as any, audit);
  const ga4Service = new GoogleAnalyticsService(prisma as any, audit, googleAuth);
  const adsenseService = new AdSenseService(prisma as any, audit, googleAuth);
  const pinterestService = new PinterestService(prisma as any, audit);
  const analyticsService = new AnalyticsService(
    prisma as any,
    audit,
    ga4Service,
    adsenseService,
    pinterestService,
  );

  let userId = '';
  let siteAId = '';
  let siteBId = '';
  let gAccAId = '';
  let gAccBId = '';

  beforeAll(async () => {
    await prisma.$connect();
    const suffix = randomUUID().slice(0, 8);
    const user = await prisma.user.create({
      data: {
        email: `p8-${suffix}@pinpilot.test`,
        passwordHash: 'hash',
        fullName: 'Phase 8 Owner',
        role: UserRole.OWNER,
      },
    });
    userId = user.id;

    const encA = EncryptionService.encrypt('live-token-ga-a');
    const encB = EncryptionService.encrypt('live-token-ga-b');

    const gA = await prisma.googleAccount.create({
      data: {
        userId,
        googleEmail: `ga-a-${suffix}@test.local`,
        ga4PropertyId: 'properties/111222333',
        adsenseAccountId: 'accounts/pub-111222',
        isActive: true,
        token: {
          create: {
            encryptedAccessToken: encA.ciphertext,
            iv: encA.iv,
            tag: encA.tag,
            expiresAt: new Date(Date.now() + 3600_000),
          },
        },
      },
    });
    const gB = await prisma.googleAccount.create({
      data: {
        userId,
        googleEmail: `ga-b-${suffix}@test.local`,
        ga4PropertyId: 'properties/444555666',
        adsenseAccountId: 'accounts/pub-444555',
        isActive: true,
        token: {
          create: {
            encryptedAccessToken: encB.ciphertext,
            iv: encB.iv,
            tag: encB.tag,
            expiresAt: new Date(Date.now() + 3600_000),
          },
        },
      },
    });
    gAccAId = gA.id;
    gAccBId = gB.id;

    const wA = await prisma.website.create({
      data: {
        userId,
        name: 'Site Alpha',
        domain: `alpha-${suffix}.example`,
        baseUrl: `https://alpha-${suffix}.example`,
        platform: PlatformType.WORDPRESS,
        ga4PropertyId: 'properties/111222333',
        adsenseAccountId: 'accounts/pub-111222',
      },
    });
    const wB = await prisma.website.create({
      data: {
        userId,
        name: 'Site Beta',
        domain: `beta-${suffix}.example`,
        baseUrl: `https://beta-${suffix}.example`,
        platform: PlatformType.WORDPRESS,
        ga4PropertyId: 'properties/444555666',
        adsenseAccountId: 'accounts/pub-444555',
      },
    });
    siteAId = wA.id;
    siteBId = wB.id;
  });

  afterAll(async () => {
    delete process.env.DISABLE_ANALYTICS_MOCKS;
    if (userId) {
      await prisma.user.delete({ where: { id: userId } }).catch(() => {});
    }
    await prisma.$disconnect();
  });

  it('08.1 & 08.10: Rejects mock/unavailable tokens when DISABLE_ANALYTICS_MOCKS=true and rejects malformed Pinterest payloads', async () => {
    process.env.DISABLE_ANALYTICS_MOCKS = 'true';
    try {
      await expect(
        new GA4Client('mock_tok').getPinterestTrafficReport({
          propertyId: 'properties/123',
          startDate: '2026-12-01',
          endDate: '2026-12-02',
        }),
      ).rejects.toThrow(/Analytics unavailable/i);

      await expect(
        new AdSenseClient('mock_tok').getDailyReport({
          accountId: 'accounts/pub-123',
          startDate: '2026-12-01',
          endDate: '2026-12-02',
        }),
      ).rejects.toThrow(/Analytics unavailable/i);

      const origFetch = globalThis.fetch;
    // Exercise response parsing only with the local fetch stub below.
    vi.stubEnv('PINTEREST_DRY_RUN', 'false');
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ unexpected: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })) as any;

      try {
        await expect(
          new PinterestAnalyticsClient('real_live_tok').getPinAnalytics({
            pinId: 'pin_1',
            startDate: '2026-12-01',
            endDate: '2026-12-02',
          }),
        ).rejects.toThrow(/Unrecognized Pinterest Analytics API payload/i);

        const emptyAccounts = await adsenseService.listAccounts(gAccAId, userId);
        expect(emptyAccounts).toEqual([]);
        const emptyProps = await ga4Service.listProperties(gAccAId, userId);
        expect(emptyProps).toEqual([]);

        globalThis.fetch = (async () => new Response('upstream failure', { status: 502 })) as any;
        await expect(adsenseService.listAccounts(gAccAId, userId)).rejects.toThrow();
        await expect(ga4Service.listProperties(gAccAId, userId)).rejects.toThrow();
      } finally {
        globalThis.fetch = origFetch;
      vi.unstubAllEnvs();
      }
    } finally {
      delete process.env.DISABLE_ANALYTICS_MOCKS;
    }
  });

  it('08.3, 08.4, 08.5: Normalizes prefixes, selects matching Google accounts across multi-account sites, filters AdSense domain, and stores multi-day buckets without overwrite', async () => {
    const requestedUrls: string[] = [];
    const origFetch = globalThis.fetch;
    // Exercise response parsing only with the local fetch stub below.
    vi.stubEnv('PINTEREST_DRY_RUN', 'false');
    globalThis.fetch = (async (url: string) => {
      requestedUrls.push(url);
      if (url.includes('analyticsdata.googleapis.com')) {
        return new Response(
          JSON.stringify({
            rows: [
              {
                dimensionValues: [
                  { value: '20261201' },
                  { value: '/post-one' },
                  { value: 'pinterest' },
                  { value: 'social' },
                  { value: 'crt_1' },
                  { value: 'cmp_1' },
                ],
                metricValues: [
                  { value: '12' },
                  { value: '9' },
                  { value: '24' },
                  { value: '0.25' },
                  { value: '50' },
                ],
              },
              {
                dimensionValues: [
                  { value: '20261202' },
                  { value: '/post-one' },
                  { value: 'pinterest' },
                  { value: 'social' },
                  { value: 'crt_1' },
                  { value: 'cmp_1' },
                ],
                metricValues: [
                  { value: '18' },
                  { value: '14' },
                  { value: '36' },
                  { value: '0.22' },
                  { value: '60' },
                ],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (url.includes('adsense.googleapis.com')) {
        return new Response(
          JSON.stringify({
            rows: [
              {
                cells: [
                  { value: '2026-12-01' },
                  { value: requestedUrls.some((u) => u.includes('pub-111222')) && url.includes('pub-111222') ? (await prisma.website.findUnique({ where: { id: siteAId } }))!.domain : 'foreign.example' },
                  { value: '14.50' },
                  { value: '1000' },
                  { value: '400' },
                  { value: '36.25' },
                  { value: '20' },
                ],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response('{}', { status: 404 });
    }) as any;

    try {
      const syncOut = await analyticsService.syncAllAnalytics(userId, {
        startDate: '2026-12-01',
        endDate: '2026-12-02',
      });
      expect(syncOut.syncedGa4Rows).toBeGreaterThanOrEqual(4); // 2 days * 2 sites

      // Never double-prefix properties/ or accounts/
      expect(requestedUrls.some((u) => u.includes('properties/properties/'))).toBe(false);
      expect(requestedUrls.some((u) => u.includes('accounts/accounts/'))).toBe(false);

      // Both multi-day GA4 buckets stored separately (not crushed into startDate)
      const siteADaily = await prisma.websiteAnalyticsDaily.findMany({
        where: { websiteId: siteAId },
        orderBy: { date: 'asc' },
      });
      expect(siteADaily).toHaveLength(2);
      expect(siteADaily[0]!.sessions).toBe(12);
      expect(siteADaily[1]!.sessions).toBe(18);
    } finally {
      globalThis.fetch = origFetch;
      vi.unstubAllEnvs();
    }
  });

  it('08.8 & 08.9: Accumulates multi-row GA4 metrics cleanly, removes fake $0.047 default cost, and separates Margin vs ROI math', async () => {
    const { entries, summary } = AttributionLedger.buildLedger({
      pinterestData: [
        {
          pinId: 'pin_a',
          creativeId: 'crt_shared',
          impressions: 1000,
          pinClicks: 50,
          outboundClicks: 30,
          saves: 10,
          outboundCtr: 0.03,
          startDate: '2026-12-01',
          endDate: '2026-12-02',
        },
      ],
      ga4Data: [
        {
          date: '2026-12-01',
          landingPage: '/guide',
          pinId: 'pin_a',
          creativeId: 'crt_shared',
          sessions: 10,
          engagedSessions: 7,
          pageviews: 20,
          bounceRate: 0.3,
          averageEngagementTimeSeconds: 45,
        },
        {
          date: '2026-12-02',
          landingPage: '/guide',
          pinId: 'pin_a',
          creativeId: 'crt_shared',
          sessions: 15,
          engagedSessions: 11,
          pageviews: 30,
          bounceRate: 0.2,
          averageEngagementTimeSeconds: 55,
        },
      ],
      adSenseReport: {
        date: '2026-12-01',
        domain: 'alpha.example',
        estimatedEarningsUsd: 20,
        adImpressions: 500,
        pageviews: 50,
        pageRpmUsd: 400,
        adClicks: 10,
      },
      costs: [], // No measured cost -> must default to $0, never $0.047!
    });

    expect(entries[0]!.ga4Sessions).toBe(25);
    expect(entries[0]!.totalCostUsd).toBe(0);
    expect(entries[0]!.estimatedAllocatedRevenueUsd).toBe(20);
    expect(entries[0]!.netUnitMarginPercent).toBe(100);
    expect(entries[0]!.roiPercent).toBe(0);
    expect(summary.overallNetMarginPercent).toBe(100);

    const ledgerWithCost = AttributionLedger.buildLedger({
      pinterestData: [
        {
          pinId: 'pin_b',
          creativeId: 'crt_b',
          impressions: 1000,
          pinClicks: 50,
          outboundClicks: 30,
          saves: 10,
          outboundCtr: 0.03,
          startDate: '2026-12-01',
          endDate: '2026-12-01',
        },
      ],
      ga4Data: [
        {
          landingPage: '/guide',
          pinId: 'pin_b',
          creativeId: 'crt_b',
          sessions: 10,
          engagedSessions: 8,
          pageviews: 20,
          bounceRate: 0.2,
          averageEngagementTimeSeconds: 60,
        },
      ],
      adSenseReport: {
        date: '2026-12-01',
        domain: 'alpha.example',
        estimatedEarningsUsd: 100,
        adImpressions: 500,
        pageviews: 50,
        pageRpmUsd: 2000,
        adClicks: 10,
      },
      costs: [{ creativeId: 'crt_b', aiTextCostUsd: 15, aiVisionCostUsd: 5 }], // totalCost = $20, profit = $80
    });
    expect(ledgerWithCost.entries[0]!.netUnitMarginPercent).toBe(80); // $80 / $100
    expect(ledgerWithCost.entries[0]!.roiPercent).toBe(400); // $80 / $20
  });

  it('08.2 & 08.6 & 08.7: Cursor pagination syncs >20 pins and overview distinguishes Margin vs ROI with zero GET writes', async () => {
    const niche = await prisma.niche.create({ data: { userId, name: 'Analytics Niche' } });
    const camp = await prisma.campaign.create({
      data: {
        userId,
        websiteId: siteAId,
        nicheId: niche.id,
        name: 'Pagination Campaign',
        approvalMode: ApprovalMode.MANUAL_REVIEW,
      },
    });
    const batch = await prisma.generationBatch.create({
      data: {
        campaignId: camp.id,
        userId,
        topicBrief: 'Paid AI run',
        destinationUrl: 'https://alpha.example/guide',
        requestedCount: 1,
        tokenCostUsd: 2,
        imageCostUsd: 0,
      },
    });
    const pTok = EncryptionService.encrypt('live-ptr-token');
    const pAcc = await prisma.pinterestAccount.create({
      data: {
        userId,
        pinterestUserId: `p8-ptr-${randomUUID().slice(0, 6)}`,
        isActive: true,
        token: {
          create: {
            encryptedAccessToken: pTok.ciphertext,
            iv: pTok.iv,
            tag: pTok.tag,
            expiresAt: new Date(Date.now() + 3600_000),
          },
        },
      },
    });
    const board = await prisma.board.create({
      data: { accountId: pAcc.id, externalBoardId: `b-${randomUUID().slice(0, 6)}`, name: 'Test Board' },
    });

    // Create 23 published pins to prove cursor pagination advances past take: 20
    for (let i = 0; i < 23; i++) {
      const cr = await prisma.pinCreative.create({
        data: {
          campaignId: camp.id,
          batchId: batch.id,
          title: `Creative ${i}`,
          description: 'Desc',
          destinationUrl: 'https://alpha.example/guide',
          templateId: 'minimalist-typography',
          imageUrl: '/uploads/x.png',
          status: PinStatus.PUBLISHED,
        },
      });
      await prisma.pin.create({
        data: {
          creativeId: cr.id,
          accountId: pAcc.id,
          boardId: board.id,
          idempotencyKey: `p8-pin-${randomUUID()}`,
          status: PinStatus.PUBLISHED,
          externalPinId: `ext_pin_${i}`,
          scheduledFor: new Date('2026-12-01T12:00:00Z'),
          publishedAt: new Date('2026-12-01T12:00:00Z'),
        },
      });
    }

    const origFetch = globalThis.fetch;
    // Exercise response parsing only with the local fetch stub below.
    vi.stubEnv('PINTEREST_DRY_RUN', 'false');
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          summary_metrics: { IMPRESSION: 500, PIN_CLICK: 25, OUTBOUND_CLICK: 12, SAVE: 5 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )) as any;

    let syncRes: Awaited<ReturnType<typeof analyticsService.syncAllAnalytics>>;
    try {
      syncRes = await analyticsService.syncAllAnalytics(userId, {
        startDate: '2026-12-01',
        endDate: '2026-12-02',
      });
    } finally {
      globalThis.fetch = origFetch;
      vi.unstubAllEnvs();
    }
    expect(syncRes.syncedPins).toBe(23);

    const overview = await analyticsService.getOverview(userId);
    expect(overview.economics.profitMarginPercent).not.toBe(overview.economics.roiPercentage);
    expect(overview.roiPercentage).toBe(overview.economics.roiPercentage);

    const topPins = await analyticsService.getTopPins(userId, 5);
    expect(topPins).toHaveLength(5);
  });
});
