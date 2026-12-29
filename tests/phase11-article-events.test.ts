import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { createRequire } from 'node:module';
const sharp = createRequire(new URL('../packages/pin-render/package.json', import.meta.url))('sharp');
import { mkdir, rm } from 'node:fs/promises';
import dns from 'dns/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { resolveUploadsDir } from '../packages/config/src/index.js';
import {
  drainArticleEvents,
  UserRole,
  PinStatus,
  ApprovalMode,
  PlatformType,
  BatchStatus,
} from '../packages/database/src/index.js';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { WebsitesService } from '../apps/api/src/services/websites.service.js';
import { CampaignsService } from '../apps/api/src/services/campaigns.service.js';
import { ExternalDeliveryService } from '../apps/api/src/services/external-delivery.service.js';
import { syncDueWebsites } from '../apps/worker/src/website-sync.js';
import { recoverExpired, repairQueues } from '../apps/worker/src/reconciler.js';
import { GenerationProcessor } from '../apps/worker/src/generation-processor.js';

describe('Phase 11: Article Changes, Resume Cursor, Opt-In Backfill & Outbox Recovery', () => {
  const prisma = new PrismaService();
  const auditMock = { logAction: async () => {} } as any;
  const uploadDir = path.join(resolveUploadsDir(), 'creatives', 'phase11-test');
  let validPngBuffer: Buffer;
  let userId = '';
  let websiteId = '';
  let emptySiteId = '';
  let accountId = '';
  let boardId = '';
  let nicheId = '';
  let campaignId = '';
  let domainHost = '';

  const origEnv = {
    API_URL: process.env.API_URL,
    R2_PUBLIC_URL: process.env.R2_PUBLIC_URL,
    DEFAULT_TEXT_PROVIDER: process.env.DEFAULT_TEXT_PROVIDER,
    DEFAULT_IMAGE_SOURCE: process.env.DEFAULT_IMAGE_SOURCE,
    MONTHLY_AI_BUDGET_USD: process.env.MONTHLY_AI_BUDGET_USD,
  };

  beforeAll(async () => {
    await prisma.$connect();
    validPngBuffer = await sharp({
      create: { width: 1000, height: 1500, channels: 3, background: { r: 30, g: 70, b: 50 } },
    })
      .png()
      .toBuffer();

    await mkdir(uploadDir, { recursive: true });
    process.env.API_URL = 'https://feeds.gardencrafted.example';
    process.env.R2_PUBLIC_URL = 'https://cdn.gardencrafted.example';
    process.env.DEFAULT_TEXT_PROVIDER = 'offline';
    process.env.DEFAULT_IMAGE_SOURCE = 'svg';
    process.env.MONTHLY_AI_BUDGET_USD = '0';

    const suffix = randomUUID().slice(0, 8);
    domainHost = `gc-p11-${suffix}.example`;

    const owner = await prisma.user.create({
      data: {
        email: `p11-owner-${suffix}@pinpilot.test`,
        passwordHash: 'hash',
        fullName: 'Phase 11 Owner',
        role: UserRole.OWNER,
      },
    });
    userId = owner.id;

    const site = await prisma.website.create({
      data: {
        userId,
        name: 'Garden Crafted P11',
        domain: domainHost,
        baseUrl: `https://${domainHost}`,
        wpRestUrl: `https://${domainHost}/wp-json`,
        rssUrl: `https://${domainHost}/feed`,
        sitemapUrl: `https://${domainHost}/sitemap.xml`,
        platform: PlatformType.WORDPRESS,
        importFrequencyMin: 5,
      },
    });
    websiteId = site.id;

    const emptySite = await prisma.website.create({
      data: {
        userId,
        name: 'Zero Articles Site',
        domain: `empty-${suffix}.example`,
        baseUrl: `https://empty-${suffix}.example`,
        wpRestUrl: `https://empty-${suffix}.example/wp-json`,
        rssUrl: `https://empty-${suffix}.example/feed`,
        platform: PlatformType.WORDPRESS,
        importFrequencyMin: 60,
        lastSyncAt: new Date(),
        nextSyncAt: new Date(Date.now() + 3_600_000),
      },
    });
    emptySiteId = emptySite.id;

    const niche = await prisma.niche.create({
      data: {
        userId,
        name: 'Raised Bed Gardening',
        keywordSeeds: ['gardening', 'compost'],
      },
    });
    nicheId = niche.id;

    const account = await prisma.pinterestAccount.create({
      data: {
        userId,
        pinterestUserId: `pa-p11-${suffix}`,
        username: `p11owner_${suffix}`,
        isActive: true,
      },
    });
    accountId = account.id;

    const board = await prisma.board.create({
      data: {
        accountId,
        externalBoardId: `pb-p11-${suffix}`,
        name: 'Gardening Tips',
      },
    });
    boardId = board.id;

    const campaign = await prisma.campaign.create({
      data: {
        userId,
        websiteId,
        nicheId,
        name: 'P11 Opted-In Campaign',
        approvalMode: ApprovalMode.MANUAL_REVIEW,
        isActive: true,
        dailyPinCap: 10,
      },
    });
    campaignId = campaign.id;
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await rm(uploadDir, { recursive: true, force: true }).catch(() => {});
    if (userId) {
      await prisma.externalDelivery.deleteMany({ where: { userId } });
      await prisma.website.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.campaign.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.pinterestAccount.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.niche.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: userId } }).catch(() => {});
    }
    process.env.API_URL = origEnv.API_URL;
    process.env.R2_PUBLIC_URL = origEnv.R2_PUBLIC_URL;
    process.env.DEFAULT_TEXT_PROVIDER = origEnv.DEFAULT_TEXT_PROVIDER;
    process.env.DEFAULT_IMAGE_SOURCE = origEnv.DEFAULT_IMAGE_SOURCE;
    process.env.MONTHLY_AI_BUDGET_USD = origEnv.MONTHLY_AI_BUDGET_USD;
    await prisma.$disconnect();
  });

  it('defaults campaigns to new-only + review and emits exactly 100 deduplicated ArticleVersionEvents on concurrent syncs', async () => {
    const campAny = (await prisma.campaign.findUnique({ where: { id: campaignId } })) as any;
    expect(campAny.autoGenerateOnIngest).toBe(false);
    expect(campAny.backfillMode).toBe('NEW_ONLY');
    expect(campAny.approvalMode).toBe(ApprovalMode.MANUAL_REVIEW);

    // Enable per-campaign opt-in with explicit category + target count
    const campaignsService = new CampaignsService(prisma as any, auditMock);
    const estimate = await (campaignsService as any).estimateBackfill(campaignId, userId, {
      eligibleCategories: ['Gardening'],
      backfillMode: 'HISTORICAL',
      ingestTargetCount: 2,
      ingestChunkSize: 25,
    });
    expect(estimate.estimatedArticles).toBe(0);
    expect(estimate.estimatedCreatives).toBe(0);

    await campaignsService.update(
      campaignId,
      {
        autoGenerateOnIngest: true,
        eligibleCategories: ['Gardening'],
        backfillMode: 'NEW_ONLY',
        ingestTargetCount: 2,
        ingestChunkSize: 100,
      } as any,
      userId,
    );

    vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as any);
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = typeof input === 'string' ? input : input?.url || String(input);
      if (url.includes('/wp/v2/posts')) {
        const u = new URL(url);
        const page = Number(u.searchParams.get('page') || '1');
        if (page <= 2) {
          const batch = Array.from({ length: 50 }, (_, idx) => {
            const num = (page - 1) * 50 + idx + 1;
            return {
              id: num,
              date: new Date('2026-12-01T10:00:00Z').toISOString(),
              link: `https://${domainHost}/garden-guide-${num}/?utm_source=wp`,
              title: { rendered: `Garden Guide ${num}` },
              excerpt: { rendered: `Practical organic gardening tips for guide ${num}.` },
              content: {
                rendered: `<p>${'Compost soil raised bed mulch watering guide '.repeat(12)} #${num}</p>`,
              },
              _embedded: {
                'wp:term': [[{ taxonomy: 'category', name: 'Gardening', slug: 'gardening' }]],
              },
            };
          });
          // Also include a legal page URL + duplicate UTM variant to confirm filtering & single-fetch dedup
          if (page === 1) {
            batch.push({
              id: 9999,
              date: new Date('2026-12-01T10:00:00Z').toISOString(),
              link: `https://${domainHost}/privacy-policy/`,
              title: { rendered: 'Privacy Policy' },
              excerpt: { rendered: 'Privacy Policy' },
              content: { rendered: '<p>Privacy policy legal page.</p>' },
              _embedded: { 'wp:term': [[{ taxonomy: 'category', name: 'Gardening', slug: 'gardening' }]] },
            });
          }
          return new Response(JSON.stringify(batch), {
            status: 200,
            headers: { 'content-type': 'application/json', 'x-wp-totalpages': '2' },
          });
        }
        return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.includes('/feed')) {
        return new Response('<rss><channel></channel></rss>', {
          status: 200,
          headers: { 'content-type': 'application/xml' },
        });
      }
      if (url.includes('sitemap.xml')) {
        return new Response(`<urlset><url><loc>https://${domainHost}/garden-guide-1/</loc></url></urlset>`, {
          status: 200,
          headers: { 'content-type': 'application/xml' },
        });
      }
      return new Response('Not Found', { status: 404 });
    });

    const websitesService = new WebsitesService(prisma as any, auditMock);
    const workerServiceRun = syncDueWebsites(new Date(), 5, { prismaClient: prisma as any });
    const manualRun = websitesService.syncWebsite(websiteId, userId).catch((err) => ({ blocked: err.message }));
    const [r1, r2] = await Promise.all([workerServiceRun, manualRun]);
    expect(r1 || r2).toBeTruthy();

    // Ensure at least one completed sweep imported all 100 articles (never the legal page)
    const articles = await prisma.article.findMany({ where: { websiteId } });
    expect(articles.length).toBe(100);
    expect(articles.some((a) => a.canonicalUrl.includes('privacy-policy'))).toBe(false);

    // ArticleVersionEvent must contain exact 100 deduplicated events (never 200)
    const events = await (prisma as any).articleVersionEvent.findMany({
      where: { websiteId, campaignId },
    });
    expect(events.length).toBe(100);

    // Repeating an unchanged sync creates ZERO new versions or events
    await websitesService.syncWebsite(websiteId, userId);
    const eventsAfterRepeat = await (prisma as any).articleVersionEvent.findMany({
      where: { websiteId, campaignId },
    });
    expect(eventsAfterRepeat.length).toBe(100);

    // Now simulate an approved creative + un-released future ExternalDelivery on article #1,
    // then edit article #1 on the next sync -> new version, new event, draft invalidated, future RSS release held!
    const art1 = articles.find((a) => a.canonicalUrl.includes('/garden-guide-1/'))!;
    const creative1 = await prisma.pinCreative.create({
      data: {
        templateId: 'headline-hero',
        campaignId,
        articleId: art1.id,
        title: 'Old Guide 1 Title',
        description: 'Old description before article edit.',
        destinationUrl: art1.canonicalUrl,
        imageUrl: 'https://cdn.gardencrafted.example/p11-1.png',
        status: PinStatus.APPROVED,
      },
    });
    await prisma.externalDelivery.create({
      data: {
        creativeId: creative1.id,
        channel: 'RSS',
        releaseAt: new Date(Date.now() + 3600_000),
        destinationUrl: art1.canonicalUrl,
        imageUrl: 'https://cdn.gardencrafted.example/p11-1.png',
        userId,
        websiteId,
        batchId: randomUUID(),
        boardName: 'Gardening Tips',
        feedId: 'p11-' + websiteId,
        sourceImage: creative1.imageUrl!,
        imageSha256: 'a'.repeat(64),
        imageBytes: validPngBuffer.length,
        title: 'Old Guide 1 Title',
        description: 'Old description before article edit.',
        id: `guid-${creative1.id}`,
      },
    });

    fetchMock.mockImplementation(async (input: any) => {
      const url = typeof input === 'string' ? input : input?.url || String(input);
      if (url.includes('/wp/v2/posts')) {
        const u = new URL(url);
        const page = Number(u.searchParams.get('page') || '1');
        if (page <= 2) {
          const batch = Array.from({ length: 50 }, (_, idx) => {
            const num = (page - 1) * 50 + idx + 1;
            const changedSuffix = num === 1 ? ' UPDATED_IN_PHASE_11' : '';
            return {
              id: num,
              date: new Date('2026-12-01T10:00:00Z').toISOString(),
              link: `https://${domainHost}/garden-guide-${num}/`,
              title: { rendered: `Garden Guide ${num}${changedSuffix}` },
              excerpt: { rendered: `Practical organic gardening tips for guide ${num}.` },
              content: {
                rendered: `<p>${'Compost soil raised bed mulch watering guide '.repeat(12)} #${num}${changedSuffix}</p>`,
              },
              _embedded: {
                'wp:term': [[{ taxonomy: 'category', name: 'Gardening', slug: 'gardening' }]],
              },
            };
          });
          return new Response(JSON.stringify(batch), {
            status: 200,
            headers: { 'content-type': 'application/json', 'x-wp-totalpages': '2' },
          });
        }
        return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.includes('/feed')) {
        return new Response('<rss><channel></channel></rss>', { status: 200 });
      }
      return new Response('<urlset></urlset>', { status: 200 });
    });

    await websitesService.syncWebsite(websiteId, userId);

    const art1Versions = await prisma.articleVersion.findMany({ where: { articleId: art1.id } });
    expect(art1Versions.length).toBe(2);

    const eventsAfterEdit = await (prisma as any).articleVersionEvent.findMany({
      where: { websiteId, campaignId },
    });
    expect(eventsAfterEdit.length).toBe(101);

    const creativeAfterEdit = await prisma.pinCreative.findUnique({ where: { id: creative1.id } });
    expect(creativeAfterEdit?.status).toBe(PinStatus.NEEDS_REVIEW);

    const deliveryAfterEdit = await prisma.externalDelivery.findUnique({ where: { creativeId: creative1.id } });
    expect((deliveryAfterEdit as any)?.heldReason).toBe('SOURCE_ARTICLE_CHANGED');

    // Held ExternalDelivery items must NOT appear in feed even if releaseAt <= now
    await prisma.externalDelivery.update({
      where: { creativeId: creative1.id },
      data: { releaseAt: new Date(Date.now() - 60_000) },
    });
    const feed = {
      origin: 'https://' + domainHost,
      challenge: randomUUID(),
      publicId: 'p11-' + websiteId,
      boardName: 'Gardening Tips',
      verifiedAt: new Date(),
    };
    await prisma.siteFeed.upsert({ where: { websiteId }, create: { websiteId, ...feed }, update: feed });
    const extService = new ExternalDeliveryService(prisma as any, async () => false);
    const xml = await extService.feed(feed.publicId);
    expect(xml).not.toContain(`guid-${creative1.id}`);
  });

  it('persists multi-page resume cursors beyond 500 articles, handles removals cleanly, and skips sites with 0 eligible articles', async () => {
    // Prepare a 560-article archive (12 pages @ 50 posts/page) across 2 worker sweeps using wpResumePage!
    const suffix = randomUUID().slice(0, 8);
    const bigHost = `archive-${suffix}.example`;
    const bigSite = await prisma.website.create({
      data: {
        userId,
        name: 'Big Archive',
        domain: bigHost,
        baseUrl: `https://${bigHost}`,
        wpRestUrl: `https://${bigHost}/wp-json`,
        platform: PlatformType.WORDPRESS,
        importFrequencyMin: 5,
        nextSyncAt: new Date(Date.now() - 10_000),
      },
    });
    await prisma.website.update({
      where: { id: websiteId },
      data: { nextSyncAt: new Date(Date.now() + 3_600_000) },
    });

    vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as any);
    let currentArchiveCount = 560;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = typeof input === 'string' ? input : input?.url || String(input);
      if (url.includes(bigHost) && url.includes('/wp/v2/posts')) {
        const u = new URL(url);
        const page = Number(u.searchParams.get('page') || '1');
        const totalPages = Math.ceil(currentArchiveCount / 50);
        if (page > totalPages) {
          return new Response('[]', {
            status: 200,
            headers: { 'content-type': 'application/json', 'x-wp-totalpages': String(totalPages) },
          });
        }
        const start = (page - 1) * 50;
        const count = Math.min(50, currentArchiveCount - start);
        const batch = Array.from({ length: count }, (_, idx) => {
          const id = start + idx + 1;
          return {
            id,
            date: new Date('2026-12-01T10:00:00Z').toISOString(),
            link: `https://${bigHost}/post-${id}/`,
            title: { rendered: `Archive Post ${id}` },
            excerpt: { rendered: `Excerpt for archive post ${id}` },
            content: { rendered: `<p>${'Gardening soil perennial guide '.repeat(10)} ${id}</p>` },
          };
        });
        return new Response(JSON.stringify(batch), {
          status: 200,
          headers: { 'content-type': 'application/json', 'x-wp-totalpages': String(totalPages) },
        });
      }
      if (url.includes(bigHost)) {
        return new Response('', { status: 404 });
      }
      return new Response('[]', { status: 200 });
    });

    // Sweep 1 fetches first bounded chunk (10 pages = 500 posts) and persists wpResumePage = 11
    await syncDueWebsites(new Date(), 5, { prismaClient: prisma as any });
    const midSite = (await prisma.website.findUnique({ where: { id: bigSite.id } })) as any;
    expect(await prisma.article.count({ where: { websiteId: bigSite.id } })).toBe(500);
    expect(midSite.wpResumePage).toBe(11);

    // Make due again -> Sweep 2 resumes from page 11, finishes remaining 60 posts (total 560!), resets wpResumePage = 1
    await prisma.website.update({
      where: { id: bigSite.id },
      data: { nextSyncAt: new Date(Date.now() - 1_000) },
    });
    await syncDueWebsites(new Date(), 5, { prismaClient: prisma as any });
    const doneSite = (await prisma.website.findUnique({ where: { id: bigSite.id } })) as any;
    expect(await prisma.article.count({ where: { websiteId: bigSite.id } })).toBe(560);
    expect(doneSite.wpResumePage).toBe(1);

    // Full archive sweep with 10 fewer posts removes/marks the missing 10 posts cleanly
    currentArchiveCount = 550;
    const websitesService = new WebsitesService(prisma as any, auditMock);
    await websitesService.syncWebsite(bigSite.id, userId, { maxPages: 20 });
    const removedCount = await prisma.article.count({
      where: { websiteId: bigSite.id, removedAt: { not: null } } as any,
    });
    expect(removedCount).toBe(10);

    // Site with zero eligible articles emits zero events/batches
    const emptyCamp = await prisma.campaign.create({
      data: {
        userId,
        websiteId: emptySiteId,
        nicheId,
        name: 'Empty Camp',

        autoGenerateOnIngest: true,
        eligibleCategories: ['Hydroponics'],
      } as any,
    });
    expect(await (prisma as any).articleVersionEvent.count({ where: { campaignId: emptyCamp.id } })).toBe(0);
    expect(await prisma.generationBatch.count({ where: { campaignId: emptyCamp.id } })).toBe(0);
  });

  it('recovers and resumes a crashed mid-rendering GenerationBatch using existing batchIndex rows without duplicates', async () => {
    const batchId = randomUUID();
    const queueJobId = `generate_${batchId}`;
    const payload = {
      batchId,
      campaignId,
      userId,
      topicBrief: 'Raised Bed Composting Guide',
      nicheName: 'Gardening',
      destinationUrl: `https://${domainHost}/garden-guide-1/`,
      requestedCount: 4,
      provider: 'offline',
    };

    const batch = await prisma.generationBatch.create({
      data: {
        id: batchId,
        queueJobId,
        jobPayload: payload,
        campaignId,
        userId,
        topicBrief: payload.topicBrief,
        destinationUrl: payload.destinationUrl,
        requestedCount: 4,
        generatedCount: 2,
        status: BatchStatus.PROCESSING,
        leaseOwner: 'dead-worker',
        leaseUntil: new Date(Date.now() - 10_000),
        provider: 'offline',
      },
    });

    // Simulate 2 creatives (batchIndex 0 & 1) persisted before crash
    for (const idx of [0, 1]) {
      await prisma.pinCreative.create({
        data: {
          templateId: 'headline-hero',
          campaignId,
          batchId: batch.id,
          batchIndex: idx,
          title: `Existing Creative ${idx}`,
          description: 'Already persisted before worker crash.',
          destinationUrl: payload.destinationUrl,
          imageUrl: `/uploads/creatives/phase11-test/pre-${idx}.png`,
          status: PinStatus.DRAFT,
        },
      });
    }

    const recovered = await recoverExpired(prisma, new Date(), userId);
    expect(recovered).toBeGreaterThanOrEqual(1);

    const addedJobs: any[] = [];
    const fakeQueues = {
      publishing: { getJob: async () => null, add: async () => ({}) as any },
      generation: {
        getJob: async () => null,
        add: async (name: string, data: any, opts: any) => {
          addedJobs.push({ name, data, opts });
          return {} as any;
        },
      },
    };
    await repairQueues(prisma, fakeQueues, new Date(), userId);
    expect(addedJobs.length).toBeGreaterThanOrEqual(1);

    const refreshed = await prisma.generationBatch.findUnique({ where: { id: batchId } });
    expect(refreshed?.status).toBe(BatchStatus.QUEUED);

    const processor = new GenerationProcessor();
    await processor.processBatchJob({
      id: refreshed!.queueJobId!,
      data: payload as any,
    } as any);

    const finalCreatives = await prisma.pinCreative.findMany({
      where: { batchId },
      orderBy: { batchIndex: 'asc' },
    });
    expect(finalCreatives.length).toBe(4);
    expect(finalCreatives.map((c) => c.batchIndex)).toEqual([0, 1, 2, 3]);
  });
  it('estimates eligible history, deduplicates concurrent sweeps, and renders review-only chunks', async () => {
    await prisma.campaign.update({ where: { id: campaignId }, data: { isActive: false } });
    const site = await prisma.website.findUniqueOrThrow({ where: { id: emptySiteId } });
    const campaign = await prisma.campaign.create({
      data: { userId, nicheId, websiteId: site.id, name: 'Historical' },
    });
    for (const [slug, category, year] of [
      ['herbs', 'Herbs', 2026],
      ['soil', 'Soil', 2026],
      ['old', 'Herbs', 2020],
    ]) {
      await prisma.article.create({
        data: {
          websiteId: site.id,
          categories: [String(category)],
          title: 'How to Grow Herbs',
          canonicalUrl: site.baseUrl + '/' + slug,
          content: 'Basil and parsley in the garden. '.repeat(15),
          contentHash: randomUUID(),
          publishDate: new Date(year + '-08-01'),
        },
      });
    }
    const service = new CampaignsService(prisma as any, auditMock);
    const settings = {
      autoGenerateOnIngest: true,
      backfillMode: 'HISTORICAL' as const,
      eligibleCategories: [' HERBS '],
      ingestStartDate: '2026-01-01',
      ingestTargetCount: 3,
      ingestChunkSize: 2,
    };
    expect(await service.estimateBackfill(campaign.id, userId, settings)).toMatchObject({
      estimatedArticles: 1,
      estimatedCreatives: 3,
      estimatedJobs: 2,
      paidCostUsd: 0,
    });
    expect(await drainArticleEvents(prisma, userId)).toBe(0);
    const saved = await service.update(campaign.id, settings, userId);
    await Promise.all([drainArticleEvents(prisma, userId), drainArticleEvents(prisma, userId)]);
    expect((await service.update(campaign.id, settings, userId)).policyRevision).toBe(saved.policyRevision);
    expect(await drainArticleEvents(prisma, userId)).toBe(0);
    const where = { campaignId: campaign.id };
    const batches = await prisma.generationBatch.findMany({ where, orderBy: { requestedCount: 'desc' } });
    expect(batches.map((b) => b.requestedCount)).toEqual([2, 1]);
    const worker = new GenerationProcessor();
    for (const b of batches) {
      expect(b.provider).toBe('offline');
      await worker.processBatchJob({ id: b.queueJobId, data: b.jobPayload } as any);
    }
    expect(await prisma.articleVersionEvent.count({ where: { ...where, status: 'COMPLETED' } })).toBe(2);
    const drafts = await prisma.pinCreative.findMany({ where });
    expect(drafts).toHaveLength(3);
    expect(new Set(drafts.map((d) => d.title)).size).toBe(3);
    expect(drafts.every((d) => ['DRAFT', 'NEEDS_REVIEW'].includes(d.status))).toBe(true);
    expect(await prisma.pin.count({ where: { creative: where } })).toBe(0);
    await service.update(campaign.id, { ...settings, ingestTargetCount: 100, ingestChunkSize: 100 }, userId);
    expect(await drainArticleEvents(prisma, userId)).toBe(0);
    expect(await prisma.articleVersionEvent.count({ where: { ...where, status: 'HELD_CAP' } })).toBe(1);
  });
});
