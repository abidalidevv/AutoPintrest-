import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { createRequire } from 'node:module';
const sharp = createRequire(new URL('../packages/pin-render/package.json', import.meta.url))('sharp');
import { mkdir, writeFile, rm } from 'node:fs/promises';
import dns from 'dns/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { resolveUploadsDir } from '../packages/config/src/index.js';
import { UserRole, PinStatus, ApprovalMode, PlatformType, AccessTier } from '../packages/database/src/index.js';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { ExternalDeliveryService } from '../apps/api/src/services/external-delivery.service.js';
import { FeedsController } from '../apps/api/src/controllers/feeds.controller.js';
import { PublishingService } from '../apps/api/src/services/publishing.service.js';
import { AnalyticsService } from '../apps/api/src/services/analytics.service.js';
import { CampaignsService } from '../apps/api/src/services/campaigns.service.js';
import { syncDueWebsites } from '../apps/worker/src/website-sync.js';

describe('Phase 10: Master Plan Reproduction & Acceptance Suite (10A + 10B)', () => {
  const prisma = new PrismaService();
  const auditMock = { logAction: async () => {} } as any;
  const uploadDir = path.join(resolveUploadsDir(), 'creatives', 'phase10-test');
  let validPngBuffer: Buffer;

  let userId = '';
  let otherUserId = '';
  let websiteId = '';
  let nicheId = '';
  let campaignId = '';
  let accountId = '';
  let boardId = '';
  let siteDomain = '';
  let creativeRssId = '';
  let creativeCsvId = '';
  let creativeRaceA = '';
  let creativeRaceB = '';
  let bulkR6Creatives: string[] = [];
  let r3SiteIds: string[] = [];
  let r5CreativeIds: string[] = [];

  const origEnv = {
    API_URL: process.env.API_URL,
    APP_URL: process.env.APP_URL,
    R2_PUBLIC_URL: process.env.R2_PUBLIC_URL,
    PUBLIC_ASSET_BASE_URL: process.env.PUBLIC_ASSET_BASE_URL,
    MONTHLY_AI_BUDGET_USD: process.env.MONTHLY_AI_BUDGET_USD,
    MAX_CREATIVES_PER_ARTICLE: process.env.MAX_CREATIVES_PER_ARTICLE,
  };

  beforeAll(async () => {
    await prisma.$connect();

    validPngBuffer = await sharp({
      create: { width: 1000, height: 1500, channels: 3, background: { r: 52, g: 85, b: 83 } },
    })
      .png()
      .toBuffer();

    await mkdir(uploadDir, { recursive: true });
    await writeFile(path.join(uploadDir, 'pin.png'), validPngBuffer);

    process.env.R2_PUBLIC_URL = 'https://cdn.gardencrafted.example';

    const suffix = randomUUID().slice(0, 8);
    siteDomain = `gc-p10-${suffix}.example`;
    const owner = await prisma.user.create({
      data: {
        email: `p10-owner-${suffix}@pinpilot.test`,
        passwordHash: 'hash',
        fullName: 'Phase 10 Owner',
        role: UserRole.OWNER,
      },
    });
    const other = await prisma.user.create({
      data: {
        email: `p10-other-${suffix}@pinpilot.test`,
        passwordHash: 'hash',
        fullName: 'Phase 10 Other',
        role: UserRole.OWNER,
      },
    });
    userId = owner.id;
    otherUserId = other.id;

    const site = await prisma.website.create({
      data: {
        userId,
        name: 'Garden Crafted',
        domain: `gc-p10-${suffix}.example`,
        baseUrl: `https://gc-p10-${suffix}.example`,
        platform: PlatformType.WORDPRESS,
        importFrequencyMin: 1440,
        lastSyncAt: new Date(),
      },
    });
    websiteId = site.id;

    const niche = await prisma.niche.create({
      data: { userId, name: `Garden Niche ${suffix}` },
    });
    nicheId = niche.id;

    const camp = await prisma.campaign.create({
      data: {
        userId,
        websiteId,
        nicheId,
        name: `Garden Camp ${suffix}`,
        approvalMode: ApprovalMode.MANUAL_REVIEW,
        dailyPinCap: 50,
        timeZone: 'UTC',
        isActive: true,
      },
    });
    campaignId = camp.id;

    const makeCreative = async (title: string, slug: string) =>
      prisma.pinCreative.create({
        data: {
          campaignId,
          title,
          description: `Step-by-step guide for ${title}.`,
          destinationUrl: `https://gc-p10-${suffix}.example/${slug}`,
          templateId: 'headline-hero',
          imageUrl: '/uploads/creatives/phase10-test/pin.png',
          status: PinStatus.APPROVED,
        },
      });

    creativeRssId = (await makeCreative('Balcony Basil Care', 'balcony-basil')).id;
    creativeCsvId = (await makeCreative('Pruning Dwarf Rosemary', 'dwarf-rosemary')).id;
    creativeRaceA = (await makeCreative('Terracotta Potting Mix', 'potting-mix')).id;
    creativeRaceB = (await makeCreative('Vertical Herb Planters', 'vertical-herbs')).id;

    const acc = await prisma.pinterestAccount.create({
      data: {
        userId,
        pinterestUserId: `ptr-p10-${suffix}`,
        username: `gc_p10_${suffix}`,
        accessTier: AccessTier.TRIAL,
        simulated: true,
        isActive: true,
        lastBoardSyncAt: new Date(),
        boards: {
          create: {
            externalBoardId: `board-p10-${suffix}`,
            name: 'Garden Ideas',
            isSyncActive: true,
          },
        },
      },
      include: { boards: true },
    });
    accountId = acc.id;
    boardId = acc.boards[0]!.id;
  });

  afterAll(async () => {
    for (const [k, v] of Object.entries(origEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    if (r3SiteIds.length > 0) {
      await prisma.website.deleteMany({ where: { id: { in: r3SiteIds } } }).catch(() => {});
    }
    if (userId || otherUserId) {
      await prisma.externalDelivery.deleteMany({ where: { userId: { in: [userId, otherUserId] } } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: { in: [userId, otherUserId] } } }).catch(() => {});
    }
    await rm(uploadDir, { recursive: true, force: true }).catch(() => {});
    await prisma.$disconnect();
  });

  it('R1: paused RSS feed or unavailable controls must NOT expose due items, and resume restores them', async () => {
    let paused = false;
    let controlsOffline = false;
    const svc = new ExternalDeliveryService(
      prisma,
      async () => {
        if (controlsOffline) throw new Error('Redis unavailable');
        return paused;
      },
      async () => validPngBuffer,
      async () => true,
      async () => true, // Simulated public feed route
    );

    process.env.API_URL = 'https://feeds.gardencrafted.example';
    await svc.setup(userId, websiteId);
    const enabled = await svc.enable(userId, { websiteId, boardName: 'Garden Ideas', claimed: true });
    expect(enabled.enabled).toBe(true);

    const futureIso = new Date(Date.now() + 2 * 3600_000).toISOString();
    const preview = await svc.release(userId, {
      websiteId,
      creativeIds: [creativeRssId],
      boardName: 'Garden Ideas',
      channel: 'RSS',
      scheduledFor: futureIso,
      intervalMinutes: 60,
    });
    const confirm = await svc.release(userId, {
      websiteId,
      creativeIds: [creativeRssId],
      boardName: 'Garden Ideas',
      channel: 'RSS',
      scheduledFor: futureIso,
      intervalMinutes: 60,
      previewId: preview.previewId,
    });
    expect(confirm.confirmed).toBe(true);

    await prisma.externalDelivery.update({
      where: { creativeId: creativeRssId },
      data: { releaseAt: new Date(Date.now() - 60_000) },
    });

    const siteFeed = await prisma.siteFeed.findUniqueOrThrow({ where: { websiteId } });
    const feedCtrl = new FeedsController({ external: svc } as any);

    // Paused AFTER confirmation -> must hide / fail closed, NEVER expose due items!
    paused = true;
    await expect(feedCtrl.feed(siteFeed.publicId!)).rejects.toThrow();

    // Controls offline -> must fail closed!
    paused = false;
    controlsOffline = true;
    await expect(feedCtrl.feed(siteFeed.publicId!)).rejects.toThrow();

    // Resume -> restores the exact eligible GUID!
    controlsOffline = false;
    const xml = await feedCtrl.feed(siteFeed.publicId!);
    expect(xml).toContain('<title>Balcony Basil Care</title>');
    expect(xml).toContain(`<guid isPermaLink="false">${confirm.receipts![0]!.id}</guid>`);
  });

  it('R2: RSS receipts must NEVER produce downloadable CSV in preview, confirmation, or download', async () => {
    const svc = new ExternalDeliveryService(
      prisma,
      async () => false,
      async () => validPngBuffer,
      async () => true,
      async () => true, // Simulated public feed route
    );
    process.env.API_URL = 'https://feeds.gardencrafted.example';

    const futureIso = new Date(Date.now() + 4 * 3600_000).toISOString();
    const preview = await svc.release(userId, {
      websiteId,
      creativeIds: [creativeRaceA],
      boardName: 'Garden Ideas',
      channel: 'RSS',
      scheduledFor: futureIso,
      intervalMinutes: 60,
    });
    expect((preview as any).csvPreview).toBeNull();

    const confirm = await svc.release(userId, {
      websiteId,
      creativeIds: [creativeRaceA],
      boardName: 'Garden Ideas',
      channel: 'RSS',
      scheduledFor: futureIso,
      intervalMinutes: 60,
      previewId: preview.previewId,
    });
    expect((confirm as any).csvContent).toBeNull();
    await expect(svc.download(userId, confirm.batchId!)).rejects.toThrow();

    // Duplicate confirm recovery: retrying same confirmed preview returns original receipt cleanly without creating a 2nd batch
    const retryConfirm = await svc.release(userId, {
      websiteId,
      creativeIds: [creativeRaceA],
      boardName: 'Garden Ideas',
      channel: 'RSS',
      scheduledFor: futureIso,
      intervalMinutes: 60,
      previewId: preview.previewId,
    });
    expect(retryConfirm.batchId).toBe(confirm.batchId);

    // Valid CSV release still produces downloadable CSV
    const csvFutureIso = new Date(Date.now() + 30 * 3600_000).toISOString();
    const csvPrev = await svc.release(userId, {
      websiteId,
      creativeIds: [creativeCsvId],
      boardName: 'Garden Ideas',
      channel: 'CSV',
      scheduledFor: csvFutureIso,
      intervalMinutes: 60,
    });
    expect(csvPrev.csvPreview).toBeNull(); // preview is human-readable rows, downloadable CSV is exclusive to confirmed CSV receipt
    const csvConf = await svc.release(userId, {
      websiteId,
      creativeIds: [creativeCsvId],
      boardName: 'Garden Ideas',
      channel: 'CSV',
      scheduledFor: csvFutureIso,
      intervalMinutes: 60,
      previewId: csvPrev.previewId,
    });
    expect(csvConf.csvContent).toContain('Title,Media URL,Pinterest board');
    const dl = await svc.download(userId, csvConf.batchId!);
    expect(dl.csvContent).toContain('Pruning Dwarf Rosemary');
  });

  it('R7: unset or loopback API_URL/APP_URL must NEVER present loopback address as a live feed URL', async () => {
    delete process.env.API_URL;
    delete process.env.APP_URL;

    const svc = new ExternalDeliveryService(
      prisma,
      async () => false,
      async () => validPngBuffer,
      async () => true,
      async () => true, // Simulated public feed route
    );

    const setupRes = await svc.setup(userId, websiteId);
    expect(setupRes.feedUrl).toBeNull();
    expect(setupRes.isPublicReachable).toBe(false);

    process.env.API_URL = 'http://127.0.0.1:4000';
    await expect(
      svc.enable(userId, { websiteId, boardName: 'Garden Ideas', claimed: true }),
    ).rejects.toThrow(/public HTTPS/i);
  });

  it('R3: syncDueWebsites selects due websites BEFORE limit cap (26th fast-schedule site must run)', async () => {
    const suffix = randomUUID().slice(0, 6);
    const now = new Date();
    const twoHoursAgo = new Date(now.getTime() - 2 * 3600_000);
    const tenMinAgo = new Date(now.getTime() - 10 * 60_000);

    // Pause all existing sites in DB briefly by giving our test sites explicit user + setting others far future sync
    await prisma.website.updateMany({ data: { lastSyncAt: now, importFrequencyMin: 1440 } });

    for (let i = 0; i < 25; i++) {
      const s = await prisma.website.create({
        data: {
          userId,
          name: `Daily Site ${i}`,
          domain: `r3-daily-${i}-${suffix}.example`,
          baseUrl: `https://r3-daily-${i}-${suffix}.example`,
          platform: PlatformType.RSS_ONLY,
          rssUrl: `https://r3-daily-${i}-${suffix}.example/feed.xml`,
          importFrequencyMin: 1440,
          lastSyncAt: twoHoursAgo,
        },
      });
      r3SiteIds.push(s.id);
    }

    const fastSite = await prisma.website.create({
      data: {
        userId,
        name: 'Fast 5m Site',
        domain: `r3-fast-${suffix}.example`,
        baseUrl: `https://r3-fast-${suffix}.example`,
        platform: PlatformType.RSS_ONLY,
        rssUrl: `https://r3-fast-${suffix}.example/feed.xml`,
        importFrequencyMin: 5,
        lastSyncAt: tenMinAgo,
      },
    });
    r3SiteIds.push(fastSite.id);

    const origFetch = globalThis.fetch;
    const dnsSpy = vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as any);
    globalThis.fetch = (async () =>
      new Response(
        `<rss><channel><item><title>Fresh Fast Herb Article</title><link>https://r3-fast-${suffix}.example/post-1</link><description>Fast site guide content here.</description></item></channel></rss>`,
        { status: 200, headers: { 'Content-Type': 'application/xml' } },
      )) as any;

    try {
      const synced = await syncDueWebsites(now, 25);
      expect(synced).toBeGreaterThanOrEqual(1);
      const artCount = await prisma.article.count({ where: { websiteId: fastSite.id } });
      expect(artCount).toBe(1);
    } finally {
      dnsSpy.mockRestore();
      globalThis.fetch = origFetch;
    }
  });

  it('R4: Calendar respects time window with (scheduledFor, id) cursor beyond 500 past bookings & includes external releases', async () => {
    const pub = new PublishingService(prisma as any, auditMock, {} as any);
    const now = Date.now();
    const pastBase = now - 600 * 60_000;

    // Seed 500 past pins + 1 future pin
    const bulkCreatives = await prisma.$transaction(async (tx) => {
      const list = [];
      for (let i = 0; i < 501; i++) {
        const cr = await tx.pinCreative.create({
          data: {
            campaignId,
            title: `Calendar Item ${i}`,
            description: 'Calendar test',
            destinationUrl: `https://${siteDomain}/cal-${i}`,
            templateId: 'headline-hero',
            imageUrl: '/uploads/creatives/phase10-test/pin.png',
            status: PinStatus.SCHEDULED,
          },
        });
        list.push(cr.id);
        const slot = i < 500 ? new Date(pastBase + i * 60_000) : new Date(now + 48 * 3600_000);
        await tx.pin.create({
          data: {
            creativeId: cr.id,
            accountId,
            boardId,
            status: PinStatus.SCHEDULED,
            idempotencyKey: `r4-${cr.id}`,
            scheduledFor: slot,
          },
        });
      }
      return list;
    });
    expect(bulkCreatives).toHaveLength(501);

    const startDate = new Date(now + 24 * 3600_000).toISOString();
    const endDate = new Date(now + 72 * 3600_000).toISOString();
    const cal = await pub.getCalendar(userId, { startDate, endDate, limit: 100 });
    expect(cal.scheduledSlots.some((s: any) => s.title === 'Calendar Item 500' && s.channel === 'PINTEREST_API')).toBe(true);
    expect(cal.scheduledSlots.some((s: any) => s.channel === 'CSV')).toBe(true);

    // Verify stable (scheduledFor, id) cursor pagination over the window with no omissions/duplicates
    const p1 = await pub.getCalendar(userId, { startDate, endDate, limit: 1 });
    expect(p1.scheduledSlots).toHaveLength(1);
    expect(p1.hasMore).toBe(true);
    expect(p1.nextCursor).toBeTruthy();
    const p2 = await pub.getCalendar(userId, {
      startDate,
      endDate,
      limit: 1,
      cursorScheduledFor: p1.nextCursor!.scheduledFor,
      cursorId: p1.nextCursor!.id,
    });
    expect(p2.scheduledSlots).toHaveLength(1);
    expect(p2.scheduledSlots[0]!.id).not.toBe(p1.scheduledSlots[0]!.id);
  });

  it('R5: Analytics Attribution Ledger aggregates full-scope totals even across 501 creatives & paginates', async () => {
    const analytics = new AnalyticsService(
      prisma as any,
      auditMock,
      {} as any,
      {} as any,
      {} as any,
    );
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    await prisma.$transaction(async (tx) => {
      for (let i = 0; i < 501; i++) {
        const cr = await tx.pinCreative.create({
          data: {
            campaignId,
            title: `Ledger Creative ${i}`,
            description: 'Ledger scale check',
            destinationUrl: `https://${siteDomain}/led-${i}`,
            templateId: 'headline-hero',
            imageUrl: '/uploads/creatives/phase10-test/pin.png',
            status: PinStatus.PUBLISHED,
          },
        });
        r5CreativeIds.push(cr.id);
        await tx.pin.create({
          data: {
            creativeId: cr.id,
            accountId,
            boardId,
            status: PinStatus.PUBLISHED,
            externalPinId: `ext-r5-${cr.id}`,
            idempotencyKey: `r5-${cr.id}`,
            scheduledFor: today,
            publishedAt: today,
            analytics: {
              create: {
                date: today,
                impressions: 10,
                outboundClicks: 1,
                board: { connect: { id: boardId } },
              },
            },
          },
        });
      }
    });

    const page1 = await analytics.getAttributionLedger(userId, { page: 1, limit: 25 } as any);
    expect(page1.entries).toHaveLength(25);
    expect(page1.summary.totalCreatives).toBe(501);
    expect(page1.summary.totalPinterestImpressions).toBe(5010);
    expect(page1.summary.totalPinterestOutboundClicks).toBe(501);
  });

  it('R6: ExternalDelivery preview bounds concurrent PNG fetches to <= 4 at a time', async () => {
    let activeFetches = 0;
    let peakFetches = 0;
    const svc = new ExternalDeliveryService(
      prisma,
      async () => false,
      async () => {
        activeFetches++;
        peakFetches = Math.max(peakFetches, activeFetches);
        await new Promise((r) => setTimeout(r, 15));
        activeFetches--;
        return validPngBuffer;
      },
      async () => true,
      async () => true, // Simulated public feed route
    );

    const creatives = await Promise.all(
      Array.from({ length: 16 }, (_, idx) =>
        prisma.pinCreative.create({
          data: {
            campaignId,
            title: `Bounded PNG Check ${idx}`,
            description: 'Testing fetch concurrency bound.',
            destinationUrl: `https://${siteDomain}/png-${idx}`,
            templateId: 'headline-hero',
            imageUrl: `https://cdn.gardencrafted.example/r6-${idx}.png`,
            status: PinStatus.APPROVED,
          },
        }),
      ),
    );
    bulkR6Creatives = creatives.map((c) => c.id);

    const res = await svc.release(userId, {
      websiteId,
      creativeIds: bulkR6Creatives,
      boardName: 'Garden Ideas',
      channel: 'CSV',
      scheduledFor: new Date(Date.now() + 96 * 3600_000).toISOString(),
      intervalMinutes: 60,
    });
    expect(res.totalItems).toBe(16);
    expect(peakFetches).toBeGreaterThanOrEqual(2);
    expect(peakFetches).toBeLessThanOrEqual(4);
  });

  it('10A extra gates: enforces wrong owner, inactive site, inactive campaign, stale board, and re-enable lifecycle', async () => {
    process.env.API_URL = 'https://feeds.gardencrafted.example';
    const svc = new ExternalDeliveryService(
      prisma,
      async () => false,
      async () => validPngBuffer,
      async () => true,
      async () => true, // Simulated public feed route
    );
    const feedCtrl = new FeedsController({ external: svc } as any);

    await expect(svc.enable(otherUserId, { websiteId, boardName: 'Garden Ideas', claimed: true })).rejects.toThrow();

    await svc.enable(userId, { websiteId, boardName: 'Garden Ideas', claimed: true });
    const siteFeed = await prisma.siteFeed.findUniqueOrThrow({ where: { websiteId } });

    // Changing boardName invalidates future confirm against old board
    await svc.enable(userId, { websiteId, boardName: 'Seasonal Balcony', claimed: true });
    await expect(
      svc.release(userId, {
        websiteId,
        creativeIds: [creativeRaceB],
        boardName: 'Garden Ideas',
        channel: 'RSS',
        scheduledFor: new Date(Date.now() + 120 * 3600_000).toISOString(),
        intervalMinutes: 60,
      }),
    ).rejects.toThrow(/configured board 'Seasonal Balcony'/);

    // Inactive campaign hides due RSS item
    await prisma.campaign.update({ where: { id: campaignId }, data: { isActive: false } });
    const xmlInactiveCamp = await feedCtrl.feed(siteFeed.publicId!);
    expect(xmlInactiveCamp).not.toContain('Balcony Basil Care');
    await prisma.campaign.update({ where: { id: campaignId }, data: { isActive: true } });

    // Inactive site fails feed endpoint
    await prisma.website.update({ where: { id: websiteId }, data: { isActive: false } });
    await expect(feedCtrl.feed(siteFeed.publicId!)).rejects.toThrow();
    await prisma.website.update({ where: { id: websiteId }, data: { isActive: true } });

    // Disable -> hides feed; re-enable -> works again cleanly
    await svc.disable(userId, websiteId, false);
    await expect(feedCtrl.feed(siteFeed.publicId!)).rejects.toThrow();
    const reenabled = await svc.enable(userId, { websiteId, boardName: 'Garden Ideas', claimed: true });
    expect(reenabled.enabled).toBe(true);
  });

  it('10B.4: atomic reservation blocks concurrent race exceeding article/budget ceiling, and $0 allows offline drafts', async () => {
    const campSvc = new CampaignsService(prisma as any, auditMock);
    const suffix = randomUUID().slice(0, 6);
    const article = await prisma.article.create({
      data: {
        websiteId,
        canonicalUrl: `https://${siteDomain}/race-${suffix}`,
        title: 'Concurrent Reservation Herbs',
        content: 'Basil and rosemary care guide.',
        wordCount: 5,
        contentHash: `race-${suffix}`,
        healthStatus: 'HEALTHY',
      },
    });

    process.env.MONTHLY_AI_BUDGET_USD = '50';
    process.env.MAX_CREATIVES_PER_ARTICLE = '5';

    // Race two concurrent requests of 3 each (3 <= 5 individually, 3 + 3 = 6 > 5 combined!)
    const [rA, rB] = await Promise.allSettled([
      campSvc.generateBatch(campaignId, { count: 3, articleId: article.id, provider: 'offline' }, userId),
      campSvc.generateBatch(campaignId, { count: 3, articleId: article.id, provider: 'offline' }, userId),
    ]);
    const fulfilled = [rA, rB].filter((r) => r.status === 'fulfilled');
    const rejected = [rA, rB].filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    // $0 budget blocks paid/default provider but allows explicit offline drafts cleanly
    process.env.MONTHLY_AI_BUDGET_USD = '0';
    await expect(
      campSvc.generateBatch(campaignId, { count: 1, articleId: article.id, provider: 'auto' }, userId),
    ).rejects.toThrow(/Monthly AI budget/i);

    const offlineOk = await campSvc.generateBatch(
      campaignId,
      { count: 1, articleId: article.id, provider: 'offline' },
      userId,
    );
    expect(offlineOk.success).toBe(true);
  });
});
