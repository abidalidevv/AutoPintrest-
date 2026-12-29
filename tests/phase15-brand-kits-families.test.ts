import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { mkdir, rm } from 'node:fs/promises';
import {
  renderPinToPng,
  EDITORIAL_FAMILIES,
  GARDEN_CRAFTED_BRAND_KIT,
  selectCompatibleEditorialLayout,
  sharp,
} from '../packages/pin-render/src/index.js';
import { UserRole, PinStatus, PlatformType, BatchStatus } from '../packages/database/src/index.js';
import { resolveUploadsDir } from '../packages/config/src/index.js';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { WebsitesService } from '../apps/api/src/services/websites.service.js';
import { CreativesService } from '../apps/api/src/services/creatives.service.js';
import { GenerationProcessor } from '../apps/worker/src/generation-processor.js';
import { stockPhotoService } from '../packages/ai/dist/index.js';

async function makeFixturePhoto(fillA: string, fillB: string, shape: 'circle' | 'rect' | 'diag' = 'circle'): Promise<Buffer> {
  const accent =
    shape === 'circle'
      ? `<circle cx="440" cy="540" r="350" fill="${fillB}"/>`
      : shape === 'rect'
        ? `<rect x="180" y="220" width="740" height="660" rx="48" fill="${fillB}"/>`
        : `<polygon points="100,980 560,140 990,980" fill="${fillB}"/>`;
  return sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="1200">
        <rect width="1100" height="1200" fill="${fillA}"/>
        ${accent}
      </svg>`,
    ),
  )
    .png()
    .toBuffer();
}

describe('Phase 15: Per-Site Brand Kits, 8 Editorial Families, Provenance & Studio Preview', () => {
  const prisma = new PrismaService();
  const auditMock = { logAction: async () => {} } as any;
  const websitesService = new WebsitesService(prisma as any, auditMock);
  const creativesService = new CreativesService(prisma as any, auditMock);
  const processor = new GenerationProcessor();
  const uploadDir = path.join(resolveUploadsDir(), 'creatives', 'phase15-test');

  let userId = '';
  let gardenSiteId = '';
  let foodSiteId = '';
  let nicheId = '';
  let campaignId = '';
  let approvedCreativeId = '';
  let articleWithPhotoId = '';
  const origEnv = {
    DEFAULT_TEXT_PROVIDER: process.env.DEFAULT_TEXT_PROVIDER,
    MONTHLY_AI_BUDGET_USD: process.env.MONTHLY_AI_BUDGET_USD,
  };

  beforeAll(async () => {
    await prisma.$connect();
    await mkdir(uploadDir, { recursive: true });
    process.env.DEFAULT_TEXT_PROVIDER = 'offline';
    process.env.MONTHLY_AI_BUDGET_USD = '0';

    const suffix = randomUUID().slice(0, 8);
    const owner = await prisma.user.create({
      data: {
        email: `p15-owner-${suffix}@pinpilot.test`,
        passwordHash: 'hash',
        fullName: 'Phase 15 Owner',
        role: UserRole.OWNER,
      },
    });
    userId = owner.id;

    const gardenSite = await prisma.website.create({
      data: {
        userId,
        name: 'Garden Crafted',
        domain: `gardencrafted-${suffix}.example`,
        baseUrl: `https://gardencrafted-${suffix}.example`,
        platform: PlatformType.WORDPRESS,
      },
    });
    gardenSiteId = gardenSite.id;

    const foodSite = await prisma.website.create({
      data: {
        userId,
        name: 'Sourdough Craft',
        domain: `sourdough-${suffix}.example`,
        baseUrl: `https://sourdough-${suffix}.example`,
        platform: PlatformType.WORDPRESS,
      },
    });
    foodSiteId = foodSite.id;

    const niche = await prisma.niche.create({
      data: { userId, name: 'Urban Herbs & Soil' },
    });
    nicheId = niche.id;

    const camp = await prisma.campaign.create({
      data: {
        userId,
        websiteId: gardenSiteId,
        nicheId,
        name: 'Garden Camp P15',
        brandColors: ['#345553', '#FBF5E8'],
      },
    });
    campaignId = camp.id;

    const article = await prisma.article.create({
      data: {
        websiteId: gardenSiteId,
        canonicalUrl: `https://gardencrafted-${suffix}.example/balcony-sage`,
        title: 'Growing Aromatic Sage on Sunny Terracotta Balconies',
        excerpt: 'Complete organic soil, pruning, and watering schedule for Mediterranean herbs.',
        content: 'Mediterranean culinary sage thrives in porous terracotta pots with gritty drainage and bright sun.',
        featuredImage: `https://gardencrafted-${suffix}.example/wp-content/uploads/sage-hero.jpg`,
        wordCount: 40,
        contentHash: `hash-${suffix}`,
        healthStatus: 'HEALTHY',
      },
    });
    articleWithPhotoId = article.id;

    const approved = await prisma.pinCreative.create({
      data: {
        campaignId,
        articleId: articleWithPhotoId,
        title: 'Approved Balcony Sage Pin',
        description: 'Already approved creative whose output must stay immutable when brand kit updates.',
        destinationUrl: article.canonicalUrl,
        templateId: 'editorial-cover',
        imageUrl: '/uploads/creatives/phase15-test/approved.png',
        status: PinStatus.APPROVED,
      },
    });
    approvedCreativeId = approved.id;
    await prisma.mediaAsset.create({
      data: {
        creativeId: approvedCreativeId,
        storageKey: 'creatives/phase15-test/approved.png',
        publicUrl: '/uploads/creatives/phase15-test/approved.png',
        fileSize: 12345,
        sha256Hash: 'a'.repeat(64),
      },
    });
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await rm(uploadDir, { recursive: true, force: true }).catch(() => {});
    if (userId) {
      await prisma.user.deleteMany({ where: { id: userId } }).catch(() => {});
    }
    if (origEnv.DEFAULT_TEXT_PROVIDER === undefined) delete process.env.DEFAULT_TEXT_PROVIDER;
    else process.env.DEFAULT_TEXT_PROVIDER = origEnv.DEFAULT_TEXT_PROVIDER;
    if (origEnv.MONTHLY_AI_BUDGET_USD === undefined) delete process.env.MONTHLY_AI_BUDGET_USD;
    else process.env.MONTHLY_AI_BUDGET_USD = origEnv.MONTHLY_AI_BUDGET_USD;
    await prisma.$disconnect();
  });

  it('renders all 8 editorial template families distinctly across Garden Crafted, food and interiors fixtures at two headline lengths', async () => {
    expect(EDITORIAL_FAMILIES).toEqual([
      'editorial-cover',
      'arch-frame',
      'gallery-print',
      'frosted-panel',
      'three-photo-mosaic',
      'editorial-cheat-sheet',
      'two-photo-comparison',
      'photo-strip',
    ]);

    const p1 = await makeFixturePhoto('#345553', '#D8E2CF', 'circle');
    const p2 = await makeFixturePhoto('#134E4A', '#AF5035', 'rect');
    const p3 = await makeFixturePhoto('#5A4634', '#FBF5E8', 'diag');

    const fixtures = [
      {
        name: 'Garden Crafted',
        domain: 'https://gardencrafted.online/basil',
        brandName: 'Garden Crafted',
        brandColors: [GARDEN_CRAFTED_BRAND_KIT.secondaryColor, GARDEN_CRAFTED_BRAND_KIT.surfaceColor],
        shortHeadline: 'Pruning patio basil',
        longHeadline: 'How to keep kitchen-window rosemary thriving through cool autumn nights',
        steps: ['Drain pot thoroughly', 'Pinch top leaf node', 'Fertilize biweekly', 'Rotate toward sun'],
      },
      {
        name: 'Food',
        domain: 'https://artisanbaking.example/levain',
        brandName: 'Artisan Baking',
        brandColors: ['#3F271E', '#FAF3E7'],
        shortHeadline: 'Overnight focaccia',
        longHeadline: 'High-hydration rosemary sourdough focaccia with crisp olive oil crust',
        steps: ['Mix flour and water', 'Fold dough gently', 'Cold ferment overnight', 'Dimple and bake'],
      },
      {
        name: 'Interiors',
        domain: 'https://warmrooms.example/linen',
        brandName: 'Warm Rooms',
        brandColors: ['#29332D', '#F5EFE6'],
        shortHeadline: 'Linen reading nook',
        longHeadline: 'Layering warm brass lighting and natural oak shelves in small living rooms',
        steps: ['Anchor with wool rug', 'Add directional lamp', 'Balance warm tones', 'Leave breathing space'],
      },
    ];

    const hashes = new Set<string>();
    for (const fx of fixtures) {
      for (const family of EDITORIAL_FAMILIES) {
        for (const headline of [fx.shortHeadline, fx.longHeadline]) {
          const buf = await renderPinToPng({
            templateId: family,
            headline,
            subtitle: `${fx.name} guide caption`,
            domain: fx.domain,
            brandName: fx.brandName,
            brandColors: fx.brandColors,
            imageBuffer: p1,
            secondaryImageBuffers: [p2, p3],
            beforeAfterEvidence: true,
            steps: fx.steps,
          });
          expect(await sharp(buf).metadata()).toMatchObject({ format: 'png', width: 1000, height: 1500 });
          hashes.add(createHash('sha256').update(buf).digest('hex'));
        }
      }
    }
    // Every fixture x family x headline length produces a unique output (48 distinct renders)
    expect(hashes.size).toBe(fixtures.length * EDITORIAL_FAMILIES.length * 2);
  }, 60000);

  it('selects compatible layouts or asks for review when required inputs are missing', async () => {
    const p1 = await makeFixturePhoto('#345553', '#D8E2CF', 'circle');

    const mosaicFallback = selectCompatibleEditorialLayout('three-photo-mosaic', {
      photoCount: 1,
      stepCount: 0,
      beforeAfterEvidence: false,
      preferredLayouts: ['editorial-cover', 'frosted-panel'],
    });
    expect(mosaicFallback.layout).toBe('editorial-cover');
    expect(mosaicFallback.requiresReview).toBe(true);

    const cheatFallback = selectCompatibleEditorialLayout('editorial-cheat-sheet', {
      photoCount: 1,
      stepCount: 1,
      beforeAfterEvidence: false,
    });
    expect(cheatFallback.requiresReview).toBe(true);
    expect(['editorial-cover', 'arch-frame', 'gallery-print', 'frosted-panel']).toContain(cheatFallback.layout);

    await expect(
      renderPinToPng({
        templateId: 'editorial-cheat-sheet',
        headline: 'Missing steps check',
        domain: 'https://gardencrafted.online/',
        imageBuffer: p1,
        steps: ['Only one step'],
      }),
    ).rejects.toThrow(/3.*4.*steps/i);

    await expect(
      renderPinToPng({
        templateId: 'photo-strip',
        headline: 'Missing sequence photos check',
        domain: 'https://gardencrafted.online/',
        imageBuffer: p1,
      }),
    ).rejects.toThrow(/process photos/i);
  });

  it('isolates per-site brand kits, preserves approved outputs when presets change, and previews in Studio', async () => {
    const updatedGarden = await (websitesService as any).updateBrandKit(
      gardenSiteId,
      {
        primaryColor: GARDEN_CRAFTED_BRAND_KIT.primaryColor,
        secondaryColor: GARDEN_CRAFTED_BRAND_KIT.secondaryColor,
        surfaceColor: GARDEN_CRAFTED_BRAND_KIT.surfaceColor,
        accentColor: GARDEN_CRAFTED_BRAND_KIT.accentColor,
        fontSans: 'Noto Sans',
        fontSerif: 'Noto Serif',
        preferredLayouts: ['editorial-cover', 'arch-frame', 'frosted-panel'],
        cropPosition: 'attention',
      },
      userId,
    );
    expect(updatedGarden.brandPrimaryColor).toBe('#345553');
    expect(updatedGarden.brandAccentColor).toBe('#AF5035');
    expect(updatedGarden.preferredLayouts).toEqual(['editorial-cover', 'arch-frame', 'frosted-panel']);

    await (websitesService as any).updateBrandKit(
      foodSiteId,
      {
        primaryColor: '#4A2511',
        secondaryColor: '#2B170A',
        surfaceColor: '#FFF8EC',
        accentColor: '#C2592B',
        preferredLayouts: ['three-photo-mosaic'],
        cropPosition: 'center',
      },
      userId,
    );

    const gardenReloaded = await websitesService.findById(gardenSiteId, userId);
    const foodReloaded = await websitesService.findById(foodSiteId, userId);
    expect((gardenReloaded as any).brandPrimaryColor).toBe('#345553');
    expect((foodReloaded as any).brandPrimaryColor).toBe('#4A2511');
    expect((gardenReloaded as any).preferredLayouts).not.toEqual((foodReloaded as any).preferredLayouts);

    // Changing Garden Crafted preset again MUST NOT touch approved creative or its MediaAsset digest
    await (websitesService as any).updateBrandKit(
      gardenSiteId,
      { primaryColor: '#134E4A', accentColor: '#8B3E2B', cropPosition: 'top' },
      userId,
    );
    const approvedAfter = await prisma.pinCreative.findUniqueOrThrow({
      where: { id: approvedCreativeId },
      include: { mediaAssets: true },
    });
    expect(approvedAfter.status).toBe(PinStatus.APPROVED);
    expect(approvedAfter.mediaAssets[0]?.sha256Hash).toBe('a'.repeat(64));

    // Studio preview uses the website's isolated brand kit without creating DB rows
    const preview = await (creativesService as any).previewRender(
      {
        websiteId: gardenSiteId,
        templateId: 'frosted-panel',
        headline: 'Per-site frosted panel test',
        subtitle: 'Preview subtitle',
      },
      userId,
    );
    expect(preview.width).toBe(1000);
    expect(preview.height).toBe(1500);
    expect(preview.previewDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(preview.mobilePreviewDataUrl).toMatch(/^data:image\/png;base64,/);
  });

  it('prefers verified article image first and stores MediaAsset provenance for stock photos', async () => {
    const batchId = randomUUID();
    const payload = {
      batchId,
      campaignId,
      userId,
      articleId: articleWithPhotoId,
      topicBrief: 'Growing Aromatic Sage on Sunny Terracotta Balconies',
      nicheName: 'Urban Herbs & Soil',
      destinationUrl: `https://gardencrafted.online/balcony-sage`,
      requestedCount: 2,
      provider: 'offline' as const,
    };

    vi.spyOn(stockPhotoService, 'getBestPortraitPhoto').mockResolvedValue({
      id: 'unsplash-p15-test',
      url: 'https://images.unsplash.com/photo-sage-test',
      portraitUrl: 'https://images.unsplash.com/photo-sage-test',
      photographer: 'Elena Botanica',
      photographerUrl: 'https://unsplash.com/@elenabotanica',
      source: 'unsplash',
      width: 1000,
      height: 1500,
      alt: 'Fresh culinary sage in terracotta pot',
      license: 'Unsplash License (Free commercial use, attribution recommended)',
      attributionRequired: true,
      attributionHtml: 'Photo by Elena Botanica on Unsplash',
    });

    await prisma.generationBatch.create({
      data: {
        id: batchId,
        queueJobId: `generate_${batchId}`,
        jobPayload: payload,
        campaignId,
        userId,
        articleId: articleWithPhotoId,
        topicBrief: payload.topicBrief,
        destinationUrl: payload.destinationUrl,
        requestedCount: 2,
        status: BatchStatus.QUEUED,
        provider: 'offline',
      },
    });

    await processor.processBatchJob({ id: `generate_${batchId}`, data: payload } as any);

    const created = await prisma.pinCreative.findMany({
      where: { batchId },
      orderBy: { batchIndex: 'asc' },
      include: { mediaAssets: true },
    });
    expect(created).toHaveLength(2);
    // First creative should prioritize the article's own featuredImage; second uses stock with full provenance stored
    const assets = created.map((c) => c.mediaAssets[0] as any);
    expect(assets.some((a) => a.sourceProvider === 'article')).toBe(true);
    const stockAsset = assets.find((a) => a.sourceProvider === 'unsplash');
    expect(stockAsset).toBeTruthy();
    expect(stockAsset.photographer).toBe('Elena Botanica');
    expect(stockAsset.licenseName).toContain('Unsplash');
    expect(stockAsset.rightsVerified).toBe(true);
  });
});
