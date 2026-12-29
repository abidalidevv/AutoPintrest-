import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import dns from 'dns/promises';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { resolveUploadsDir } from '../packages/config/src/index.js';
import { UserRole, PinStatus, PlatformType, BatchStatus } from '../packages/database/src/index.js';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { WebsitesService } from '../apps/api/src/services/websites.service.js';
import { ArticlesService } from '../apps/api/src/services/articles.service.js';
import { CampaignsService } from '../apps/api/src/services/campaigns.service.js';
import { CreativesService } from '../apps/api/src/services/creatives.service.js';
import { GenerationProcessor } from '../apps/worker/src/generation-processor.js';
import { WordPressClient } from '../packages/integrations/src/index.js';
import { RssParser } from '../packages/integrations/src/rss/parser.js';
import {
  renderPinToSvg,
  renderPinToPng,
  computePerceptualHash,
  PIN_TEMPLATES,
} from '../packages/pin-render/src/index.js';
import {
  evaluateQualityGate,
  BulkTopicIdeator,
  stockPhotoService,
} from '../packages/ai/src/index.js';

describe('Phase 5 & Phase 6: Archive Ingestion, Article Grounding, Distinct Renders, Dedup & Regeneration', () => {
  const prisma = new PrismaService();
  const websites = new WebsitesService(prisma as any);
  const articles = new ArticlesService(prisma as any);
  const campaigns = new CampaignsService(prisma as any);
  const creatives = new CreativesService(prisma as any, { logAction: async () => {} } as any);
  const processor = new GenerationProcessor();

  let userId = '';
  let site1Id = '';
  let site2Id = '';
  let nicheId = '';
  let campaign1Id = '';
  let article1Id = '';
  let article2Id = '';
  const cleanupBatchDirs: string[] = [];
  let origBudget: string | undefined;

  beforeAll(async () => {
    origBudget = process.env.MONTHLY_AI_BUDGET_USD;
    process.env.MONTHLY_AI_BUDGET_USD = '50';
    await prisma.$connect();
    const suffix = randomUUID().slice(0, 8);
    const user = await prisma.user.create({
      data: {
        email: `p56-${suffix}@pinpilot.test`,
        passwordHash: 'hash',
        fullName: 'Phase 5-6 Owner',
        role: UserRole.OWNER,
      },
    });
    userId = user.id;

    const w1 = await prisma.website.create({
      data: {
        userId,
        name: 'Garden Crafted',
        domain: `gardencrafted-${suffix}.example`,
        baseUrl: `https://gardencrafted-${suffix}.example`,
        platform: PlatformType.WORDPRESS,
      },
    });
    const w2 = await prisma.website.create({
      data: {
        userId,
        name: 'Kitchen Tools',
        domain: `kitchentools-${suffix}.example`,
        baseUrl: `https://kitchentools-${suffix}.example`,
        platform: PlatformType.WORDPRESS,
      },
    });
    site1Id = w1.id;
    site2Id = w2.id;

    const niche = await prisma.niche.create({
      data: {
        userId,
        name: 'Small Space Gardening',
        keywordSeeds: ['balcony garden', 'raised bed soil', 'companion planting'],
      },
    });
    nicheId = niche.id;

    const camp = await prisma.campaign.create({
      data: {
        userId,
        websiteId: site1Id,
        nicheId,
        name: 'Balcony Herb Growth',
        topicBrief: 'Growing organic balcony herbs in terracotta containers',
        targetKeywords: ['balcony herbs', 'terracotta pots'],
      },
    });
    campaign1Id = camp.id;

    const a1 = await prisma.article.create({
      data: {
        websiteId: site1Id,
        canonicalUrl: `https://gardencrafted-${suffix}.example/balcony-herbs`,
        title: 'Growing Organic Balcony Herbs in Terracotta Containers',
        excerpt: 'Learn drainage, organic compost ratios, and pruning steps for basil and rosemary.',
        content: 'Growing organic balcony herbs in terracotta containers requires porous soil mixes, daily morning sun, basil pinching, and rosemary drainage gravel.',
        wordCount: 22,
        contentHash: `hash1-${suffix}`,
        healthStatus: 'HEALTHY',
      },
    });
    const a2 = await prisma.article.create({
      data: {
        websiteId: site2Id,
        canonicalUrl: `https://kitchentools-${suffix}.example/cast-iron-care`,
        title: 'How to Season Cast Iron Skillets',
        excerpt: 'Step by step polymerized flax oil guide.',
        content: 'Seasoning cast iron pans with thin oil layers at 450F creates a non-stick patina.',
        wordCount: 15,
        contentHash: `hash2-${suffix}`,
        healthStatus: 'HEALTHY',
      },
    });
    article1Id = a1.id;
    article2Id = a2.id;
  });

  afterAll(async () => {
    if (origBudget === undefined) delete process.env.MONTHLY_AI_BUDGET_USD;
    else process.env.MONTHLY_AI_BUDGET_USD = origBudget;
    for (const dir of cleanupBatchDirs) {
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
    if (userId) {
      await prisma.user.delete({ where: { id: userId } }).catch(() => {});
    }
    await prisma.$disconnect();
  });

  it('05.1 & 05.8: Rejects conflicting frequency aliases & preserves scrapeFrequencyMinutes when creating a website', async () => {
    await expect(
      websites.create(
        {
          name: 'Alias Conflict',
          baseUrl: 'https://conflict.example',
          importFrequencyMin: 60,
          scrapeFrequencyMinutes: 180,
        } as any,
        userId,
      ),
    ).rejects.toThrow(/Conflicting/i);

    const created = await websites.create(
      {
        name: 'Alias Preserved',
        baseUrl: `https://preserved-${randomUUID().slice(0, 6)}.example`,
        scrapeFrequencyMinutes: 240,
      } as any,
      userId,
    );
    expect(created.importFrequencyMin).toBe(240);
    expect(created.scrapeFrequencyMinutes).toBe(240);
    await prisma.website.delete({ where: { id: created.id } });
  });

  it('05.5 & 05.6: Articles search excludes heavy content blob and campaigns reject cross-website articles', async () => {
    const res = await articles.findByUser(userId, undefined, 25, 0, 'Terracotta');
    expect(res.data.length).toBe(1);
    expect(res.data[0].id).toBe(article1Id);
    expect((res.data[0] as any).content).toBeUndefined();

    await expect(
      campaigns.generateBatch(
        campaign1Id,
        {
          count: 2,
          articleId: article2Id, // Belongs to site2, NOT campaign1's site1!
          topicBrief: 'Cross site leak attempt',
        },
        userId,
      ),
    ).rejects.toThrow(/does not belong to this campaign/i);
  });

  it('05.1: WordPressClient.fetchPostsWithResume tracks resume cursor cleanly on missing totalPages headers', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string) => {
      const pageNum = Number(new URL(url).searchParams.get('page') || '1');
      if (pageNum === 1) {
        return new Response(
          JSON.stringify(
            Array.from({ length: 50 }, (_, idx) => ({
              id: idx + 1,
              date: '2026-10-01T00:00:00Z',
              link: `https://site.example/p-${idx + 1}`,
              title: { rendered: `Post ${idx + 1}` },
              excerpt: { rendered: 'Summary' },
              content: { rendered: 'Body' },
            })),
          ),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
    }) as any;

    try {
      const wp = new WordPressClient('https://93.184.216.34/wp-json');
      const result = await wp.fetchPostsWithResume({ startPage: 1, maxPages: 3, perPage: 50 });
      expect(result.posts).toHaveLength(50);
      expect(result.lastCompletedPage).toBe(1);
      expect(result.nextResumePage).toBeNull();
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('06.1 & 06.2: Quality gate penalizes mismatched headlines, passes grounded headlines, and hard-fails duplicates', () => {
    const grounded = evaluateQualityGate({
      title: 'Organic Balcony Herbs Guide for Terracotta Pots',
      description: 'Learn soil mixes and basil pruning tips for sunny balcony terracotta pots.',
      destinationUrl: 'https://gardencrafted.example/balcony-herbs',
      articleText:
        'Growing organic balcony herbs in terracotta containers requires porous soil mixes, daily morning sun, basil pinching, and rosemary drainage gravel.',
      primaryKeyword: 'balcony herbs',
      imageDimensions: { width: 1000, height: 1500 },
      isDestinationHealthy: true,
    });
    expect(grounded.hardFails).toHaveLength(0);
    expect(grounded.totalScore).toBeGreaterThanOrEqual(80);

    const hallucinated = evaluateQualityGate({
      title: 'Best Quantum Crypto Staking Yield Wallets 2026',
      description: 'Arbitrage hardware wallet staking guide.',
      destinationUrl: 'https://gardencrafted.example/balcony-herbs',
      articleText:
        'Growing organic balcony herbs in terracotta containers requires porous soil mixes, daily morning sun, basil pinching, and rosemary drainage gravel.',
      imageDimensions: { width: 1000, height: 1500 },
      isDestinationHealthy: true,
    });
    expect(hallucinated.hardFails.some((h) => h.includes('do not align'))).toBe(true);

    const duplicate = evaluateQualityGate({
      title: 'Organic Balcony Herbs Guide for Terracotta Pots',
      description: 'Duplicate description.',
      destinationUrl: 'https://gardencrafted.example/balcony-herbs',
      articleText: 'Organic balcony herbs guide for terracotta pots and sunny balcony care.',
      imageDimensions: { width: 1000, height: 1500 },
      isDestinationHealthy: true,
      isDuplicateText: true,
    });
    expect(duplicate.hardFails.some((h) => h.includes('Copy text duplicates'))).toBe(true);
  });

  it('06.3 & 06.5: BulkTopicIdeator generates distinct titles across chunks and all 8 templates render distinct SVGs & PNGs', async () => {
    const ideator = new BulkTopicIdeator('auto');
    const generated = await ideator.generateConcepts({
      topicBrief: 'Growing Organic Balcony Herbs in Terracotta Containers',
      nicheName: 'Small Space Gardening',
      targetKeywords: ['balcony herbs', 'terracotta pots'],
      destinationUrl: 'https://gardencrafted.example/balcony-herbs',
      count: 25,
      concurrency: 2,
    });

    expect(generated.concepts).toHaveLength(25);
    const uniqueTitles = new Set(generated.concepts.map((c) => c.title.toLowerCase()));
    expect(uniqueTitles.size).toBe(25);

    const svgs = PIN_TEMPLATES.map((tpl) =>
      renderPinToSvg({
        templateId: tpl.id,
        headline: 'Organic Balcony Herbs Checklist',
        subtitle: '5 essential drainage steps for healthy basil',
        domain: 'gardencrafted.example',
        brandName: 'Garden Crafted',
      }).svg,
    );
    expect(new Set(svgs).size).toBe(PIN_TEMPLATES.length);

    const png1 = await renderPinToPng({
      templateId: PIN_TEMPLATES[0].id,
      headline: 'Test Perceptual Hash A',
      domain: 'gardencrafted.example',
    });
    const png2 = await renderPinToPng({
      templateId: PIN_TEMPLATES[1].id,
      headline: 'Test Perceptual Hash B',
      domain: 'gardencrafted.example',
    });
    const h1 = await computePerceptualHash(png1);
    const h2 = await computePerceptualHash(png2);
    expect(h1).toHaveLength(16);
    expect(h1).not.toBe(h2);
  });

  it('06.6: StockPhotoService avoids returning duplicate portrait URLs across consecutive calls', async () => {
    const used = new Set<string>();
    const p1 = await stockPhotoService.getBestPortraitPhoto('garden herbs', 'gardening', used);
    const p2 = await stockPhotoService.getBestPortraitPhoto('garden herbs', 'gardening', used);
    const p3 = await stockPhotoService.getBestPortraitPhoto('garden herbs', 'gardening', used);
    expect(new Set([p1.portraitUrl, p2.portraitUrl, p3.portraitUrl]).size).toBe(3);
  });

  it('06.4, 06.7, 06.8, 06.9, 06.10: Worker computes pHash + altText + attribution metadata and regenerates REGENERATE_REQUIRED creatives', async () => {
    const batchId = randomUUID();
    cleanupBatchDirs.push(path.join(resolveUploadsDir(), 'creatives', batchId));

    const jobPayload = {
      batchId,
      campaignId: campaign1Id,
      userId,
      articleId: article1Id,
      topicBrief: 'Growing Organic Balcony Herbs in Terracotta Containers',
      nicheName: 'Small Space Gardening',
      targetKeywords: ['balcony herbs', 'terracotta pots'],
      destinationUrl: 'https://gardencrafted.example/balcony-herbs',
      brandName: 'Garden Crafted',
      requestedCount: 2,
      provider: 'auto' as const,
      concurrency: 2,
      qualityThreshold: 70,
    };

    await prisma.generationBatch.create({
      data: {
        id: batchId,
        campaignId: campaign1Id,
        userId,
        topicBrief: jobPayload.topicBrief,
        targetKeywords: jobPayload.targetKeywords,
        destinationUrl: jobPayload.destinationUrl,
        requestedCount: 2,
        status: BatchStatus.QUEUED,
        queueJobId: `job-${batchId}`,
        jobPayload,
      },
    });

    const out = await processor.processBatchJob({
      id: `job-${batchId}`,
      data: jobPayload,
    } as any);
    expect(out.generatedCount).toBe(2);

    const createdCreatives = await prisma.pinCreative.findMany({
      where: { batchId },
      include: { mediaAssets: true, qualityCheck: true },
    });
    expect(createdCreatives).toHaveLength(2);
    for (const c of createdCreatives) {
      expect(c.altText).toBeTruthy();
      expect(c.mediaAssets[0]?.phash).toMatch(/^[0-9a-f]{16}$/);
      expect(JSON.stringify(c.qualityCheck?.reasons)).toContain('Image mode:');
    }

    const targetCreative = createdCreatives[0];
    const oldTemplate = targetCreative.templateId;
    const oldImage = targetCreative.imageUrl;

    const reqRes = await creatives.regenerate(targetCreative.id, userId);
    expect(reqRes.status).toBe(PinStatus.REGENERATE_REQUIRED);

    const regenCount = await processor.processDueRegenerations(5, campaign1Id);
    expect(regenCount).toBe(1);

    const updated = await prisma.pinCreative.findUnique({
      where: { id: targetCreative.id },
      include: { mediaAssets: true },
    });
    expect(updated?.status).toBe(PinStatus.DRAFT);
    expect(updated?.templateId).not.toBe(oldTemplate);
    expect(updated?.imageUrl).not.toBe(oldImage);
    expect(updated?.thumbnailUrl).toContain('-thumb.png');
    expect((updated?.mediaAssets.length || 0)).toBeGreaterThanOrEqual(2);
  });

  it('Bottleneck & copy audit: cleans RSS entities, generates natural descriptions without parenthetical tokens, and uses configured text provider', async () => {
    const originalFetch = globalThis.fetch;
    const dnsSpy = vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as any);
    globalThis.fetch = (async () =>
      new Response(
        `<?xml version="1.0" encoding="UTF-8"?><rss><channel><item><title>Beginner&#8217;s Garden &amp; Soil Guide&hellip;</title><link>https://gardencrafted.example/soil-guide</link><description>&lt;p&gt;Tips for &amp;#8217;organic&amp;#8217; soil&lt;/p&gt;</description></item></channel></rss>`,
        { status: 200, headers: { 'Content-Type': 'application/xml' } },
      )) as any;

    try {
      const parser = new RssParser();
      const parsed = await parser.parseFeed('https://gardencrafted.example/feed');
      expect(parsed).toHaveLength(1);
      expect(parsed[0]?.title).toBe("Beginner\u2019s Garden & Soil Guide...");
      expect(parsed[0]?.description).toContain("Tips for \u2019organic\u2019 soil");
    } finally {
      dnsSpy.mockRestore();
      globalThis.fetch = originalFetch;
    }

    const ideator = new BulkTopicIdeator('auto');
    const concepts = ideator.generateDeterministicFallback(
      {
        topicBrief: 'How to Create a Mini Garden in a Small Space: A Beginner&#8217;s Guide',
        nicheName: 'Home Gardening',
        targetKeywords: ['garden', 'balcony plants'],
        destinationUrl: 'https://gardencrafted.example/mini-garden',
      },
      10,
      0,
    );
    expect(concepts).toHaveLength(10);
    for (const c of concepts) {
      expect(c.title).not.toContain('&#8217;');
      expect(c.description).not.toMatch(/\((garden|balcony plants)\)/i);
      expect(c.description.toLowerCase()).not.toContain('problem solution steps');
    }

    const analyzed = await articles.analyzeArticle(article1Id, userId);
    expect(analyzed.success).toBe(true);
    expect(analyzed.analysis.model).toContain('offline-engine');

    // Utility pages (/sitemap/, /privacy-policy/) must be skipped during website sync
    const wpFetchOrig = globalThis.fetch;
    const dnsSpy2 = vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as any);
    globalThis.fetch = (async (input: any) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/wp-json/wp/v2/posts')) {
        return new Response(
          JSON.stringify([
            {
              id: 1,
              link: `${new URL(url).origin}/sitemap/`,
              title: { rendered: 'Sitemap — Garden crafted' },
              content: { rendered: '<p>Site map links</p>' },
              excerpt: { rendered: '' },
              date: '2026-12-28T00:00:00Z',
            },
            {
              id: 2,
              link: `${new URL(url).origin}/privacy-policy/`,
              title: { rendered: 'Privacy Policy' },
              content: { rendered: '<p>Privacy terms</p>' },
              excerpt: { rendered: '' },
              date: '2026-12-28T00:00:00Z',
            },
            {
              id: 3,
              link: `${new URL(url).origin}/herb-container-care/`,
              title: { rendered: 'Herb Container Care Guide' },
              content: { rendered: '<p>Terracotta herb watering and sunlight schedule for balconies.</p>' },
              excerpt: { rendered: 'Herb container watering guide' },
              date: '2026-12-28T00:00:00Z',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json', 'x-wp-totalpages': '1' } },
        );
      }
      return new Response('', { status: 404 });
    }) as any;
    try {
      const syncRes = await websites.syncWebsite(site1Id, userId);
      expect(syncRes.success).toBe(true);
      const siteArticles = await articles.findByUser(userId, site1Id, 50, 0);
      const urls = siteArticles.data.map((row: any) => row.canonicalUrl);
      expect(urls.some((u: string) => u.includes('/herb-container-care/'))).toBe(true);
      expect(urls.some((u: string) => u.includes('/sitemap/'))).toBe(false);
      expect(urls.some((u: string) => u.includes('/privacy-policy/'))).toBe(false);
    } finally {
      dnsSpy2.mockRestore();
      globalThis.fetch = wpFetchOrig;
    }
  });
});
