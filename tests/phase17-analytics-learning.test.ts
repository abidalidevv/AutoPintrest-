import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { UserRole, PinStatus, ApprovalMode, PlatformType } from '../packages/database/src/index.js';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { AnalyticsService } from '../apps/api/src/services/analytics.service.js';
import { ExternalDeliveryService } from '../apps/api/src/services/external-delivery.service.js';
import { buildTrackedUrl } from '../packages/analytics/src/index.js';
import { createRequire } from 'node:module';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { resolveUploadsDir } from '../packages/config/src/index.js';
const sharp = createRequire(new URL('../packages/pin-render/package.json', import.meta.url))('sharp');

describe('Phase 17: Analytics Reconciliation, Provenance, Dry-Run Separation & Learning Recommendations', () => {
  const prisma = new PrismaService();
  const auditMock = { logAction: async () => {} } as any;
  const googleAuthMock = {} as any;
  const ga4Mock = {} as any;
  const adsenseMock = {} as any;
  const pinterestMock = {} as any;
  const analytics = new AnalyticsService(
    prisma as any,
    auditMock,
    ga4Mock,
    adsenseMock,
    pinterestMock,
  );
  const externalDelivery = new ExternalDeliveryService(prisma as any, async () => false);
  const uploadDir = path.join(resolveUploadsDir(), 'creatives', 'phase17-test');

  let userId = '';
  let otherUserId = '';
  let websiteId = '';
  let missingReportSiteId = '';
  let nicheId = '';
  let campaignId = '';
  let accountId = '';
  let boardAId = '';
  let boardBId = '';
  let creativeMultiId = '';
  let creativeSmallSampleId = '';
  let creativeCsvId = '';
  let creativeRssId = '';
  let livePinAId = '';
  let livePinBId = '';
  let siteFeedSlug = '';

  const origEnv = {
    API_URL: process.env.API_URL,
    R2_PUBLIC_URL: process.env.R2_PUBLIC_URL,
  };

  beforeAll(async () => {
    await prisma.$connect();
    process.env.API_URL = 'https://feeds.p17.example';
    process.env.R2_PUBLIC_URL = 'https://cdn.p17.example';

    const png = await sharp({
      create: { width: 1000, height: 1500, channels: 3, background: { r: 52, g: 85, b: 83 } },
    })
      .png()
      .toBuffer();
    await mkdir(uploadDir, { recursive: true });
    await writeFile(path.join(uploadDir, 'pin.png'), png);

    const suffix = randomUUID().slice(0, 8);
    const owner = await prisma.user.create({
      data: {
        email: `p17-owner-${suffix}@pinpilot.test`,
        passwordHash: 'hash',
        fullName: 'Phase 17 Owner',
        role: UserRole.OWNER,
      },
    });
    const other = await prisma.user.create({
      data: {
        email: `p17-other-${suffix}@pinpilot.test`,
        passwordHash: 'hash',
        fullName: 'Phase 17 Other',
        role: UserRole.OWNER,
      },
    });
    userId = owner.id;
    otherUserId = other.id;

    const site = await prisma.website.create({
      data: {
        userId,
        name: 'Garden Crafted P17',
        domain: `gc-p17-${suffix}.example`,
        baseUrl: `https://gc-p17-${suffix}.example`,
        platform: PlatformType.WORDPRESS,
        preferredLayouts: ['gallery-print'],
      },
    });
    websiteId = site.id;

    const emptySite = await prisma.website.create({
      data: {
        userId,
        name: 'No Reports Yet',
        domain: `empty-p17-${suffix}.example`,
        baseUrl: `https://empty-p17-${suffix}.example`,
        platform: PlatformType.WORDPRESS,
      },
    });
    missingReportSiteId = emptySite.id;

    siteFeedSlug = `p17-${suffix}`;
    await prisma.siteFeed.create({
      data: {
        websiteId,
        origin: `https://gc-p17-${suffix}.example`,
        challenge: `ch-${suffix}`,
        publicId: siteFeedSlug,
        boardName: 'Herbs',
        verifiedAt: new Date(),
      },
    });

    const niche = await prisma.niche.create({
      data: { userId, name: 'Botanical Gardens' },
    });
    nicheId = niche.id;

    const camp = await prisma.campaign.create({
      data: {
        userId,
        websiteId,
        nicheId,
        name: 'P17 Campaign',
        approvalMode: ApprovalMode.MANUAL_REVIEW,
        utmTemplate: 'utm_source=pinterest&utm_medium=social&utm_campaign={campaign}&utm_content={creativeId}',
      },
    });
    campaignId = camp.id;

    const account = await prisma.pinterestAccount.create({
      data: {
        userId,
        pinterestUserId: `pa-p17-${suffix}`,
        username: `p17_${suffix}`,
        isActive: true,
        simulated: false,
      },
    });
    accountId = account.id;

    const boardA = await prisma.board.create({
      data: { accountId, externalBoardId: `ba-${suffix}`, name: 'Herbs' },
    });
    const boardB = await prisma.board.create({
      data: { accountId, externalBoardId: `bb-${suffix}`, name: 'Soil' },
    });
    boardAId = boardA.id;
    boardBId = boardB.id;

    const makeCreative = async (title: string, templateId: string, slug: string, status: PinStatus = PinStatus.PUBLISHED) =>
      prisma.pinCreative.create({
        data: {
          campaignId,
          title,
          description: `Guide for ${title}`,
          destinationUrl: `https://gc-p17-${suffix}.example/${slug}`,
          templateId,
          imageUrl: '/uploads/creatives/phase17-test/pin.png',
          status,
        },
      });

    creativeMultiId = (await makeCreative('Balcony Basil Care', 'editorial-cover', 'basil')).id;
    creativeSmallSampleId = (await makeCreative('Small Sample Mint', 'arch-frame', 'mint')).id;
    creativeCsvId = (await makeCreative('CSV Export Only', 'editorial-cover', 'csv-item', PinStatus.APPROVED)).id;
    creativeRssId = (await makeCreative('RSS Feed Only', 'editorial-cover', 'rss-item', PinStatus.APPROVED)).id;

    // Two live placements for creativeMultiId across two boards
    const pinA = await prisma.pin.create({
      data: {
        accountId,
        boardId: boardAId,
        creativeId: creativeMultiId,
        idempotencyKey: randomUUID(),
        status: PinStatus.PUBLISHED,
        scheduledFor: new Date('2026-12-20T09:50:00Z'),
        publishedAt: new Date('2026-12-20T10:00:00Z'),
        externalPinId: `ext-a-${suffix}`,
      },
    });
    const pinB = await prisma.pin.create({
      data: {
        accountId,
        boardId: boardBId,
        creativeId: creativeMultiId,
        idempotencyKey: randomUUID(),
        status: PinStatus.PUBLISHED,
        scheduledFor: new Date('2026-12-21T09:50:00Z'),
        publishedAt: new Date('2026-12-21T10:00:00Z'),
        externalPinId: `ext-b-${suffix}`,
      },
    });
    livePinAId = pinA.id;
    livePinBId = pinB.id;

    // One simulated dry-run pin whose metrics must NOT enter live report totals
    const dryPin = await prisma.pin.create({
      data: {
        accountId,
        boardId: boardAId,
        creativeId: creativeSmallSampleId,
        idempotencyKey: randomUUID(),
        status: PinStatus.DRY_RUN_READY,
        scheduledFor: new Date('2026-12-20T11:50:00Z'),
        publishedAt: new Date('2026-12-20T12:00:00Z'),
      },
    });
    await prisma.pinterestAnalyticsDaily.create({
      data: {
        pinId: dryPin.id,
        boardId: boardAId,
        date: new Date('2026-12-22T00:00:00Z'),
        impressions: 99999,
        outboundClicks: 9999,
        saves: 5000,
      },
    });

    // External CSV + RSS releases (must NEVER add live impressions)
    const makeExt = (cid: string, channel: 'CSV' | 'RSS') =>
      prisma.externalDelivery.create({
        data: {
          batchId: randomUUID(),
          creativeId: cid,
          websiteId,
          userId,
          channel,
          feedId: channel === 'RSS' ? siteFeedSlug : null,
          boardName: 'Herbs',
          releaseAt: new Date('2026-12-20T09:00:00Z'),
          title: `Ext ${channel}`,
          description: 'External handoff item',
          destinationUrl: `https://gc-p17-${suffix}.example/${channel.toLowerCase()}`,
          sourceImage: '/uploads/creatives/phase17-test/pin.png',
          imageUrl: 'https://cdn.p17.example/pin.png',
          imageBytes: png.length,
          imageSha256: 'b'.repeat(64),
        },
      });
    await makeExt(creativeCsvId, 'CSV');
    await makeExt(creativeRssId, 'RSS');

    // Site-wide AdSense revenue
    await prisma.adSenseReport.create({
      data: {
        websiteId,
        date: new Date('2026-12-22T00:00:00Z'),
        estimatedEarnings: 42.5,
        pageViews: 5000,
        adImpressions: 8500,
      },
    });
  });

  afterAll(async () => {
    await rm(uploadDir, { recursive: true, force: true }).catch(() => {});
    if (userId) {
      await prisma.externalDelivery.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.website.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.pinterestAccount.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.niche.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: { in: [userId, otherUserId] } } }).catch(() => {});
    }
    process.env.API_URL = origEnv.API_URL;
    process.env.R2_PUBLIC_URL = origEnv.R2_PUBLIC_URL;
    await prisma.$disconnect();
  });

  it('handles missing reports, zero denominators, duplicate daily imports, delayed reports, multiple placements, and CSV/RSS isolation', async () => {
    // Missing report site reports clean zero totals and missing-report flag
    const missingOverview = await (analytics as any).getOverview(userId, {
      websiteId: missingReportSiteId,
      startDate: '2026-12-20',
      endDate: '2026-12-26',
    });
    expect(missingOverview.pinterest.impressions).toBe(0);
    expect(missingOverview.pinterest.outboundCtr).toBe(0);
    expect(missingOverview.monetization.pageRpm).toBe(0);
    expect(missingOverview.dataCompleteness?.hasMissingReports).toBe(true);
    expect(missingOverview.dateWindow).toEqual({ startDate: '2026-12-20', endDate: '2026-12-26' });

    // Fetch RSS feed twice -> must NEVER create a Pinterest impression
    const xml1 = await externalDelivery.feed(siteFeedSlug);
    const xml2 = await externalDelivery.feed(siteFeedSlug);
    expect(xml1).toContain('<rss');
    expect(xml2).toContain('<rss');

    const tracked = buildTrackedUrl(`https://gc-p17.example/basil`, {
      source: 'pinterest',
      medium: 'social',
      campaign: 'p17-campaign',
      content: creativeMultiId,
      term: 'editorial-cover',
    });
    expect(tracked).toContain('utm_source=pinterest');
    expect(tracked).toContain(`utm_content=${creativeMultiId}`);
    expect(tracked).toContain('utm_term=editorial-cover');

    // Upsert placement metrics (simulating duplicate import replay on pinA + delayed report on pinB)
    const day1 = new Date('2026-12-22T00:00:00Z');
    const day2 = new Date('2026-12-24T00:00:00Z');
    await prisma.pinterestAnalyticsDaily.upsert({
      where: { pinId_date: { pinId: livePinAId, date: day1 } },
      create: { pinId: livePinAId, boardId: boardAId, date: day1, impressions: 600, outboundClicks: 30, saves: 18 },
      update: { impressions: 600, outboundClicks: 30, saves: 18 },
    });
    // Duplicate import for same (pinId, date) leaves exact total unchanged
    await prisma.pinterestAnalyticsDaily.upsert({
      where: { pinId_date: { pinId: livePinAId, date: day1 } },
      create: { pinId: livePinAId, boardId: boardAId, date: day1, impressions: 600, outboundClicks: 30, saves: 18 },
      update: { impressions: 600, outboundClicks: 30, saves: 18 },
    });
    // Delayed report on 2nd board placement
    await prisma.pinterestAnalyticsDaily.upsert({
      where: { pinId_date: { pinId: livePinBId, date: day2 } },
      create: { pinId: livePinBId, boardId: boardBId, date: day2, impressions: 800, outboundClicks: 40, saves: 22 },
      update: { impressions: 800, outboundClicks: 40, saves: 22 },
    });

    const overview = await (analytics as any).getOverview(userId, {
      websiteId,
      startDate: '2026-12-20',
      endDate: '2026-12-26',
    });
    const ledger = await analytics.getAttributionLedger(userId, {
      websiteId,
      startDate: '2026-12-20',
      endDate: '2026-12-26',
    });

    // Dry run 99,999 & CSV/RSS are strictly excluded from live totals (600 + 800 = 1400)
    expect(overview.pinterest.impressions).toBe(1400);
    expect(overview.pinterest.outboundClicks).toBe(70);
    expect(overview.pinterest.saves).toBe(40);
    expect(ledger.summary.totalPinterestImpressions).toBe(1400);
    expect(ledger.summary.totalPinterestOutboundClicks).toBe(70);

    // Dry-run & External channels tracked separately
    expect(overview.channels.dryRunSimulatedCount).toBe(1);
    expect(overview.channels.externalCsvCount).toBe(1);
    expect(overview.channels.externalRssCount).toBe(1);

    // Multiple placements on creativeMultiId combine cleanly into 1 creative entry with 1400 impressions
    const multiEntry = ledger.entries.find((e) => e.creativeId === creativeMultiId);
    expect(multiEntry?.pinterestImpressions).toBe(1400);
    expect(multiEntry?.pinterestOutboundClicks).toBe(70);
    // Distinguishes site revenue ($42.50) from creative attributed revenue (null / UNAVAILABLE)
    expect(ledger.summary.totalSiteAdSenseRevenueUsd).toBe(42.5);
    expect(multiEntry?.estimatedAllocatedRevenueUsd).toBeNull();
  });

  it('tracks route/template/version breakdown, withholds recommendations on small samples, and requires owner approval before changing presets', async () => {
    // Wait: with only 2 placements (even 1400 impressions), sample placements < 3 -> must NOT declare winner!
    const smallRec = await (analytics as any).getLearningRecommendations(userId, {
      websiteId,
      startDate: '2026-12-20',
      endDate: '2026-12-26',
    });
    expect(smallRec.recommendations).toEqual([]);
    expect(smallRec.sampleSummary.comparableDateWindow).toEqual({
      startDate: '2026-12-20',
      endDate: '2026-12-26',
    });

    // Add a 3rd sufficient live placement on 'editorial-cover' (now 3 placements & 2000+ impressions)
    const creativeCover3 = await prisma.pinCreative.create({
      data: {
        campaignId,
        title: 'Editorial Cover Placement 3',
        description: 'Guide for rosemary.',
        destinationUrl: `https://gc-p17.example/rosemary`,
        templateId: 'editorial-cover',
        imageUrl: '/uploads/creatives/phase17-test/pin.png',
        status: PinStatus.PUBLISHED,
      },
    });
    const pin3 = await prisma.pin.create({
      data: {
        accountId,
        boardId: boardAId,
        creativeId: creativeCover3.id,
        idempotencyKey: randomUUID(),
        status: PinStatus.PUBLISHED,
        scheduledFor: new Date('2026-12-23T09:50:00Z'),
        publishedAt: new Date('2026-12-23T10:00:00Z'),
        externalPinId: `ext-c-${randomUUID().slice(0, 6)}`,
      },
    });
    await prisma.pinterestAnalyticsDaily.create({
      data: {
        pinId: pin3.id,
        boardId: boardAId,
        date: new Date('2026-12-25T00:00:00Z'),
        impressions: 900,
        outboundClicks: 60,
        saves: 30,
      },
    });

    const templateStats = await (analytics as any).getTemplatePerformance(userId, {
      websiteId,
      startDate: '2026-12-20',
      endDate: '2026-12-26',
    });
    const coverStat = templateStats.templates.find((t: any) => t.templateId === 'editorial-cover');
    expect(coverStat.impressions).toBe(2300);
    expect(coverStat.outboundClicks).toBe(130);
    expect(coverStat.samplePlacements).toBe(3);

    const readyRec = await (analytics as any).getLearningRecommendations(userId, {
      websiteId,
      startDate: '2026-12-20',
      endDate: '2026-12-26',
    });
    expect(readyRec.recommendations.length).toBeGreaterThanOrEqual(1);
    expect(readyRec.recommendations[0].recommendedLayouts).toContain('editorial-cover');

    // Preset MUST NOT have changed automatically!
    const siteBefore = await prisma.website.findUniqueOrThrow({ where: { id: websiteId } });
    expect(siteBefore.preferredLayouts).toEqual(['gallery-print']);

    // Wrong user cannot approve preset change
    await expect(
      (analytics as any).approvePresetRecommendation(websiteId, ['editorial-cover'], otherUserId),
    ).rejects.toThrow();

    // Explicit owner approval updates Website.preferredLayouts
    const approved = await (analytics as any).approvePresetRecommendation(
      websiteId,
      ['editorial-cover'],
      userId,
    );
    expect(approved.preferredLayouts).toEqual(['editorial-cover']);
  });
});
