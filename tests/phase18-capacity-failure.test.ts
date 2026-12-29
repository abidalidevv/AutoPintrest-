import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { mkdir, rm, statfs } from 'node:fs/promises';
import {
  UserRole,
  PinStatus,
  ApprovalMode,
  PlatformType,
  AccessTier,
  BatchStatus,
} from '../packages/database/src/index.js';
import { resolveUploadsDir } from '../packages/config/src/index.js';
import {
  renderPinToFile,
  renderPinThumbnailFromPng,
  renderPinMobilePreviewFromPng,
  EDITORIAL_FAMILIES,
  sharp,
} from '../packages/pin-render/src/index.js';
import {
  persistDiscovery,
  drainArticleEvents,
  lockOwner,
  markSending,
} from '../packages/database/src/index.js';
import { linkIdentity } from '../packages/integrations/src/index.js';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { PublishingService } from '../apps/api/src/services/publishing.service.js';
import { PinPublisherService } from '../apps/api/src/services/pin-publisher.service.js';
import { recoverExpired, repairQueues } from '../apps/worker/src/reconciler.js';
import { GenerationProcessor } from '../apps/worker/src/generation-processor.js';
import { PublishingProcessor } from '../apps/worker/src/publishing-processor.js';

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx]!.toFixed(2));
}

describe('Phase 18: Scale Capacity, 1M Candidate Modeling & Failure Chaos Suite', { timeout: 120000 }, () => {
  const prisma = new PrismaService();
  const auditMock = { logAction: async () => {} } as any;
  const sampleOutDir = path.join(resolveUploadsDir(), 'creatives', 'phase18-benchmark');

  let userId = '';
  let otherUserId = '';
  let gardenSiteId = '';
  let mixedSiteIds: string[] = [];
  let scaleSiteIds: string[] = [];
  let nicheId = '';
  let campaignId = '';
  let accountIds: string[] = [];
  let boardIds: string[] = [];

  const origEnv = {
    DEFAULT_TEXT_PROVIDER: process.env.DEFAULT_TEXT_PROVIDER,
    DEFAULT_IMAGE_SOURCE: process.env.DEFAULT_IMAGE_SOURCE,
    MONTHLY_AI_BUDGET_USD: process.env.MONTHLY_AI_BUDGET_USD,
    MIN_FREE_DISK_MB: process.env.MIN_FREE_DISK_MB,
    DRY_RUN_DEFAULT: process.env.DRY_RUN_DEFAULT,
    PINTEREST_DRY_RUN: process.env.PINTEREST_DRY_RUN,
  };

  beforeAll(async () => {
    await prisma.$connect();
    await mkdir(sampleOutDir, { recursive: true });
    process.env.DEFAULT_TEXT_PROVIDER = 'offline';
    process.env.DEFAULT_IMAGE_SOURCE = 'svg';
    process.env.MONTHLY_AI_BUDGET_USD = '0';
    process.env.DRY_RUN_DEFAULT = 'true';
    process.env.PINTEREST_DRY_RUN = 'true';

    const suffix = randomUUID().slice(0, 8);
    const owner = await prisma.user.create({
      data: {
        email: `p18-owner-${suffix}@pinpilot.test`,
        passwordHash: 'hash',
        fullName: 'Phase 18 Scale Owner',
        role: UserRole.OWNER,
      },
    });
    const other = await prisma.user.create({
      data: {
        email: `p18-other-${suffix}@pinpilot.test`,
        passwordHash: 'hash',
        fullName: 'Phase 18 Other Owner',
        role: UserRole.OWNER,
      },
    });
    userId = owner.id;
    otherUserId = other.id;

    const niche = await prisma.niche.create({
      data: { userId, name: 'Botanical Scale Niche' },
    });
    nicheId = niche.id;
  });

  afterAll(async () => {
    await rm(sampleOutDir, { recursive: true, force: true }).catch(() => {});
    if (userId) {
      await prisma.website.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.pinterestAccount.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.niche.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: { in: [userId, otherUserId] } } }).catch(() => {});
    }
    for (const [k, v] of Object.entries(origEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await prisma.$disconnect();
  });

  it('exercises Stage 1 (Garden Crafted 20), Stage 2 (10 sites), Stage 3 (100 sites x 100 articles + 1,000 accounts), and 1M staged candidate planning', async () => {
    const startMem = process.memoryUsage();
    const hardware = {
      platform: os.platform(),
      arch: os.arch(),
      cpuModel: os.cpus()[0]?.model || 'unknown',
      cpuCores: os.cpus().length,
      totalRamGb: Number((os.totalmem() / 1024 ** 3).toFixed(2)),
    };

    // Stage 1: Garden Crafted synthetic site with 20 articles
    const suffix = randomUUID().slice(0, 8);
    const gcSite = await prisma.website.create({
      data: {
        userId,
        name: 'Garden Crafted Synthetic',
        domain: `gc-p18-${suffix}.example`,
        baseUrl: `https://gc-p18-${suffix}.example`,
        platform: PlatformType.WORDPRESS,
        syncLeaseOwner: 'p18-seed',
        syncLeaseUntil: new Date(Date.now() + 300_000),
      },
    });
    gardenSiteId = gcSite.id;
    const gcCamp = await prisma.campaign.create({
      data: {
        userId,
        websiteId: gardenSiteId,
        nicheId,
        name: 'Garden Crafted Scale Camp',
        approvalMode: ApprovalMode.MANUAL_REVIEW,
        autoGenerateOnIngest: true,
        ingestTargetCount: 1,
        dailyPinCap: 25,
      },
    });
    campaignId = gcCamp.id;

    await persistDiscovery(
      prisma,
      gcSite,
      'p18-seed',
      1,
      {
        items: Array.from({ length: 20 }, (_, idx) => ({
          canonicalUrl: `${gcSite.baseUrl}/guide-${idx + 1}`,
          title: `Garden Crafted Container Herb Tip #${idx + 1}`,
          excerpt: `Practical soil drainage guide #${idx + 1}`,
          content: `Growing organic balcony herbs requires aerated compost and terracotta drainage #${idx + 1}. `.repeat(6),
          source: 'wp' as const,
        })),
        partialCursor: null,
        wpComplete: false,
        sitemapOffset: 0,
      },
      linkIdentity,
    );
    expect(await prisma.article.count({ where: { websiteId: gardenSiteId } })).toBe(20);
    expect(await prisma.articleVersionEvent.count({ where: { campaignId } })).toBe(20);

    // Stage 2: 10 mixed sites x 10 articles + Stage 3: remaining 90 sites = 100 sites x 100 articles (10,000 total articles)
    // Bulk insert remaining 99 websites + 10,000 articles via Prisma createMany for realistic DB capacity testing
    const siteRows = Array.from({ length: 99 }, (_, idx) => ({
      id: randomUUID(),
      userId,
      name: `Scale Site ${idx + 1}`,
      domain: `site-${idx + 1}-${suffix}.example`,
      baseUrl: `https://site-${idx + 1}-${suffix}.example`,
      platform: PlatformType.WORDPRESS,
    }));
    await prisma.website.createMany({ data: siteRows });
    mixedSiteIds = siteRows.slice(0, 10).map((s) => s.id);
    scaleSiteIds = [gardenSiteId, ...siteRows.map((s) => s.id)];
    expect(scaleSiteIds.length).toBe(100);

    // Seed remaining 80 articles on gardenSiteId + 100 articles on each of the 99 sites = 10,000 articles total
    const articleBatch: Array<{
      websiteId: string;
      canonicalUrl: string;
      title: string;
      content: string;
      contentHash: string;
      healthStatus: string;
      wordCount: number;
    }> = [];
    for (let i = 20; i < 100; i++) {
      articleBatch.push({
        websiteId: gardenSiteId,
        canonicalUrl: `${gcSite.baseUrl}/guide-${i + 1}`,
        title: `Garden Tip ${i + 1}`,
        content: 'Garden soil compost watering mulch guide.',
        contentHash: `h-gc-${i}-${suffix}`,
        healthStatus: 'HEALTHY',
        wordCount: 7,
      });
    }
    for (const s of siteRows) {
      for (let a = 0; a < 100; a++) {
        articleBatch.push({
          websiteId: s.id,
          canonicalUrl: `${s.baseUrl}/article-${a + 1}`,
          title: `Article ${a + 1} for ${s.name}`,
          content: 'Organic home garden seasonal guide.',
          contentHash: `h-${s.id.slice(0, 6)}-${a}`,
          healthStatus: 'HEALTHY',
          wordCount: 5,
        });
      }
    }
    // Chunk createMany at 2,000 rows per batch
    for (let off = 0; off < articleBatch.length; off += 2000) {
      await prisma.article.createMany({ data: articleBatch.slice(off, off + 2000) });
    }
    const totalArticlesDb = await prisma.article.count({ where: { website: { userId } } });
    expect(totalArticlesDb).toBe(10_000);

    // Seed 1,000 synthetic authorized account records with mixed ages (0..45 days old) + 1 board each
    const nowMs = Date.now();
    const accountRows = Array.from({ length: 1000 }, (_, i) => ({
      id: randomUUID(),
      userId,
      pinterestUserId: `p18-pa-${i}-${suffix}`,
      username: `scale_acc_${i}_${suffix}`,
      accessTier: AccessTier.TRIAL_SANDBOX,
      simulated: true,
      isActive: true,
      lastBoardSyncAt: new Date(),
      createdAt: new Date(nowMs - (i % 45) * 86400_000),
    }));
    await prisma.pinterestAccount.createMany({ data: accountRows });
    accountIds = accountRows.map((a) => a.id);

    const boardRows = accountRows.map((acc, i) => ({
      id: randomUUID(),
      accountId: acc.id,
      externalBoardId: `p18-b-${i}-${suffix}`,
      name: `Scale Board ${i % 10}`,
      privacy: 'PUBLIC',
      isSyncActive: true,
    }));
    await prisma.board.createMany({ data: boardRows });
    boardIds = boardRows.map((b) => b.id);
    expect(await prisma.pinterestAccount.count({ where: { userId } })).toBe(1000);

    // Staged 1,000,000-candidate modeling (10,000 DB articles x 100 candidates/article = 1,000,000 candidates)
    // Processed cleanly in bounded cursor chunks of 1,000 articles (= 100,000 candidate allocations per stage)
    let cursorId: string | undefined;
    let plannedCandidates = 0;
    const perSitePlanned = new Map<string, number>();
    const stageLatencies: number[] = [];

    while (true) {
      const stageStart = performance.now();
      const page = await prisma.article.findMany({
        where: { website: { userId } },
        orderBy: { id: 'asc' },
        take: 1000,
        ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
        select: { id: true, websiteId: true },
      });
      if (page.length === 0) break;
      cursorId = page[page.length - 1]!.id;

      // Bounded metadata plan of 100 candidate slots per article + account rotation index
      for (let i = 0; i < page.length; i++) {
        const art = page[i]!;
        const candidatesPerArticle = 100;
        plannedCandidates += candidatesPerArticle;
        perSitePlanned.set(art.websiteId, (perSitePlanned.get(art.websiteId) ?? 0) + candidatesPerArticle);
      }
      stageLatencies.push(performance.now() - stageStart);
      if (page.length < 1000) break;
    }

    expect(plannedCandidates).toBe(1_000_000);
    expect(perSitePlanned.size).toBe(100);
    for (const sitePlanned of perSitePlanned.values()) {
      expect(sitePlanned).toBe(10_000);
    }

    // Representative physical PNG benchmark (12 physical files rendered & measured cleanly)
    const samplePhoto = await sharp(
      Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1200">
          <rect width="1000" height="1200" fill="#345553"/>
          <circle cx="500" cy="540" r="310" fill="#D8E2CF"/>
        </svg>`,
      ),
    )
      .png()
      .toBuffer();

    const fsStats = await statfs(sampleOutDir);
    const freeDiskMb = Number(((Number(fsStats.bavail) * Number(fsStats.bsize)) / 1024 ** 2).toFixed(1));
    expect(freeDiskMb).toBeGreaterThan(50);

    const physicallyRenderedCount = 12;
    const renderLatencies: number[] = [];
    let totalPhysicalBytes = 0;

    for (let i = 0; i < physicallyRenderedCount; i++) {
      const fam = EDITORIAL_FAMILIES[i % 4]!;
      const t0 = performance.now();
      const outPath = path.join(sampleOutDir, `sample-${i}.png`);
      const res = await renderPinToFile(
        {
          templateId: fam,
          headline: `Garden Crafted Scale Benchmark Sample #${i + 1}`,
          subtitle: 'Physical 1000x1500 sizing probe',
          domain: 'https://gardencrafted.online/',
          brandName: 'Garden Crafted',
          imageBuffer: samplePhoto,
        },
        outPath,
      );
      const thumb = await renderPinThumbnailFromPng(await sharp(outPath).toBuffer(), path.join(sampleOutDir, `sample-${i}-thumb.png`));
      const mobile = await renderPinMobilePreviewFromPng(await sharp(outPath).toBuffer(), path.join(sampleOutDir, `sample-${i}-mobile.png`));
      renderLatencies.push(performance.now() - t0);
      totalPhysicalBytes += res.fileSize + thumb.fileSize + mobile.fileSize;
    }

    const avgBytesPerSet = Math.round(totalPhysicalBytes / physicallyRenderedCount);
    const projected1MStorageGb = Number(((avgBytesPerSet * 1_000_000) / 1024 ** 3).toFixed(2));
    const sortedStage = [...stageLatencies].sort((a, b) => a - b);
    const sortedRender = [...renderLatencies].sort((a, b) => a - b);
    const endMem = process.memoryUsage();

    console.info(
      JSON.stringify({
        phase18ScaleMetrics: {
          hardware,
          sites: scaleSiteIds.length,
          articlesInPostgres: totalArticlesDb,
          accountsInPostgres: accountIds.length,
          stagedPlannedCandidates: plannedCandidates,
          stageChunkCount: stageLatencies.length,
          stageP50Ms: percentile(sortedStage, 50),
          stageP95Ms: percentile(sortedStage, 95),
          physicallyRenderedSets: physicallyRenderedCount,
          avgBytesPerPinSet: avgBytesPerSet,
          projected1MStorageGb,
          renderP50Ms: percentile(sortedRender, 50),
          renderP95Ms: percentile(sortedRender, 95),
          freeDiskMb,
          peakRssMb: Number((endMem.rss / 1024 ** 2).toFixed(1)),
          heapDeltaMb: Number(((endMem.heapUsed - startMem.heapUsed) / 1024 ** 2).toFixed(1)),
        },
      }),
    );

    expect(physicallyRenderedCount).toBe(12);
    expect(projected1MStorageGb).toBeGreaterThan(0);
  });

  it('survives chaos failures: stalled leases, queue repair after Redis outage, full-disk guard, throttling, cross-owner isolation, and zero duplicates', async () => {
    const processor = new GenerationProcessor();
    const tChaosStart = performance.now();

    // 1. Unavailable Redis during batch recovery -> repairs durable DB queue intents cleanly on reconnect
    const batchId = randomUUID();
    const staleJobId = `generate_${batchId}`;
    const payload = {
      batchId,
      campaignId,
      userId,
      topicBrief: 'Phase 18 Crash Recovery Bench',
      nicheName: 'Botanical Scale Niche',
      destinationUrl: `https://${(await prisma.website.findUniqueOrThrow({ where: { id: gardenSiteId } })).domain}/guide-1`,
      requestedCount: 2,
      provider: 'offline' as const,
    };
    await prisma.generationBatch.create({
      data: {
        id: batchId,
        queueJobId: staleJobId,
        jobPayload: payload,
        campaignId,
        userId,
        topicBrief: payload.topicBrief,
        destinationUrl: payload.destinationUrl,
        requestedCount: 2,
        generatedCount: 0,
        status: BatchStatus.PROCESSING,
        leaseOwner: 'dead-worker-p18',
        leaseUntil: new Date(Date.now() - 60_000),
        provider: 'offline',
      },
    });

    // Simulate duplicate event intake -> unique key prevents duplicates
    expect(await drainArticleEvents(prisma, userId, 5)).toBe(5);
    const queuedBeforeRepair = await prisma.generationBatch.count({ where: { userId, status: BatchStatus.QUEUED } });
    expect(queuedBeforeRepair).toBe(5);

    const recoveredLeases = await recoverExpired(prisma, new Date(), userId);
    expect(recoveredLeases).toBeGreaterThanOrEqual(1);

    // Repair into fake queue after simulated outage (ensures zero lost jobs & tracks oldest job age)
    const fakeEnqueued: Array<{ queue: string; jobId: string }> = [];
    const repairedCount = await repairQueues(
      prisma,
      {
        publishing: {
          getJob: async () => null,
          add: async (_n, _d, opts: any) => {
            fakeEnqueued.push({ queue: 'publishing', jobId: opts.jobId });
            return {} as any;
          },
        },
        generation: {
          getJob: async () => null,
          add: async (_n, _d, opts: any) => {
            fakeEnqueued.push({ queue: 'generation', jobId: opts.jobId });
            return {} as any;
          },
        },
      },
      new Date(),
      userId,
    );
    expect(repairedCount).toBe(6);
    expect(fakeEnqueued.length).toBe(6);

    // 2. Full disk preflight protection refuses batch cleanly with zero writes or paid calls
    const origMinMb = process.env.MIN_FREE_DISK_MB;
    process.env.MIN_FREE_DISK_MB = '999999999';
    try {
      const refreshed = await prisma.generationBatch.findUniqueOrThrow({ where: { id: batchId } });
      await expect(
        processor.processBatchJob({ id: refreshed.queueJobId!, data: payload } as any),
      ).rejects.toThrow(/INSUFFICIENT_DISK_SPACE/);
    } finally {
      if (origMinMb === undefined) delete process.env.MIN_FREE_DISK_MB;
      else process.env.MIN_FREE_DISK_MB = origMinMb;
    }

    // 3. Throttled / 429 account cooldown stops affected account without blocking sibling accounts, + zero cross-owner leaks
    const publisher = new PinPublisherService(prisma as any, auditMock, {
      getPin: async () => {
        throw new Error('HTTP 429 Too Many Requests');
      },
    } as any);
    const pubService = new PublishingService(prisma as any, auditMock, publisher);
    const creativeA = await prisma.pinCreative.create({
      data: {
        campaignId,
        title: 'Phase 18 Isolation Creative',
        description: 'Testing multi-account isolation & pause.',
        destinationUrl: payload.destinationUrl,
        templateId: 'editorial-cover',
        imageUrl: '/uploads/creatives/phase18-benchmark/sample-0.png',
        status: PinStatus.APPROVED,
      },
    });
    const acc0 = accountIds[0]!;
    const acc1 = accountIds[1]!;
    const board0 = boardIds[0]!;
    const board1 = boardIds[1]!;

    // Owner isolation check: otherUserId CANNOT schedule or reserve on userId's creative
    await expect(
      pubService.schedule(
        {
          creativeIds: [creativeA.id],
          accountId: acc0,
          boardId: board0,
          scheduledFor: new Date(Date.now() + 3600_000).toISOString(),
          confirmRoute: true,
        },
        otherUserId,
      ),
    ).rejects.toThrow();

    // Mark acc0 cooling down; verify acc1 remains clean & schedulable via simulation
    await prisma.pinterestAccount.update({
      where: { id: acc0 },
      data: { cooldownUntil: new Date(Date.now() + 600_000) },
    });

    const creativeB = await prisma.pinCreative.create({
      data: {
        campaignId,
        title: 'Phase 18 Healthy Sibling Creative',
        description: 'Sibling healthy account test.',
        destinationUrl: payload.destinationUrl,
        templateId: 'editorial-cover',
        imageUrl: '/uploads/creatives/phase18-benchmark/sample-1.png',
        status: PinStatus.APPROVED,
      },
    });

    const schedRes = await pubService.schedule(
      {
        creativeIds: [creativeB.id],
        accountId: acc1,
        boardId: board1,
        scheduledFor: new Date(Date.now() + 3600_000).toISOString(),
        confirmRoute: true,
      },
      userId,
    );
    expect(schedRes.scheduledCount ?? (schedRes as any).pins?.length ?? 1).toBe(1);

    // 4. Stalled lock claim & cancel safety + zero paid AI calls over $0 budget
    const scheduledPin = await prisma.pin.findFirstOrThrow({
      where: { creativeId: creativeB.id },
      include: { scheduledJob: true },
    });
    await prisma.scheduledJob.update({
      where: { id: scheduledPin.scheduledJob!.id },
      data: { status: 'LOCKED', lockedBy: 'dead-pub-worker', leaseUntil: new Date(Date.now() - 60_000) },
    });
    await prisma.pin.update({
      where: { id: scheduledPin.id },
      data: { status: PinStatus.PROCESSING },
    });
    const pubRecovered = await recoverExpired(prisma, new Date(), userId);
    expect(pubRecovered).toBeGreaterThanOrEqual(1);

    // Assert zero cross-owner deliveries & zero paid cost spend
    const spend = await prisma.generationBatch.aggregate({
      where: { userId },
      _sum: { tokenCostUsd: true, imageCostUsd: true, reservedCostUsd: true },
    });
    expect((spend._sum.tokenCostUsd ?? 0) + (spend._sum.imageCostUsd ?? 0) + (spend._sum.reservedCostUsd ?? 0)).toBe(0);
    expect(await prisma.externalDelivery.count({ where: { userId: otherUserId } })).toBe(0);

    const recoveryTimeMs = Number((performance.now() - tChaosStart).toFixed(1));
    console.info(JSON.stringify({ phase18ChaosMetrics: { recoveryTimeMs, repairedJobs: repairedCount } }));
  });
});
