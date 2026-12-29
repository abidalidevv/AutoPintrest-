import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { rm, mkdir } from 'node:fs/promises';
import { resolveUploadsDir } from '../packages/config/src/index.js';
import { UserRole, PinStatus, PlatformType, BatchStatus } from '../packages/database/src/index.js';
import {
  evaluateQualityGate,
  sanitizeEditorialCopy,
  reconcileCandidateBatch,
} from '../packages/ai/src/index.js';
import { stockPhotoService } from '../packages/ai/dist/index.js';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { GenerationProcessor } from '../apps/worker/src/generation-processor.js';

describe('Phase 16: Quality Grounding, Duplication, Remediation & 100-Candidate Accounting', () => {
  const prisma = new PrismaService();
  const processor = new GenerationProcessor();
  const cleanupDirs: string[] = [];

  let userId = '';
  let websiteId = '';
  let nicheId = '';
  let campaignId = '';
  let articleId = '';

  const origEnv = {
    DEFAULT_TEXT_PROVIDER: process.env.DEFAULT_TEXT_PROVIDER,
    MONTHLY_AI_BUDGET_USD: process.env.MONTHLY_AI_BUDGET_USD,
  };

  beforeAll(async () => {
    await prisma.$connect();
    process.env.DEFAULT_TEXT_PROVIDER = 'offline';
    process.env.MONTHLY_AI_BUDGET_USD = '0';

    const suffix = randomUUID().slice(0, 8);
    const owner = await prisma.user.create({
      data: {
        email: `p16-${suffix}@pinpilot.test`,
        passwordHash: 'hash',
        fullName: 'Phase 16 Owner',
        role: UserRole.OWNER,
      },
    });
    userId = owner.id;

    const site = await prisma.website.create({
      data: {
        userId,
        name: 'Garden Crafted P16',
        domain: `gc-p16-${suffix}.example`,
        baseUrl: `https://gc-p16-${suffix}.example`,
        platform: PlatformType.WORDPRESS,
      },
    });
    websiteId = site.id;

    const niche = await prisma.niche.create({
      data: { userId, name: 'Composting & Soil' },
    });
    nicheId = niche.id;

    const camp = await prisma.campaign.create({
      data: {
        userId,
        websiteId,
        nicheId,
        name: 'Soil Quality P16',
        qualityThreshold: 75,
      },
    });
    campaignId = camp.id;

    const art = await prisma.article.create({
      data: {
        websiteId,
        canonicalUrl: `https://gc-p16-${suffix}.example/compost-tea`,
        title: 'Brewing Organic Compost Tea for Raised Garden Beds',
        excerpt: 'Aerobic compost tea enriches garden soil microbes and vegetable roots.',
        content:
          'Brewing aerated compost tea requires worm castings, clean water, unsulfured molasses, and a 24-hour bubbling bucket before pouring onto raised tomato beds.',
        wordCount: 24,
        contentHash: `p16hash-${suffix}`,
        healthStatus: 'HEALTHY',
      },
    });
    articleId = art.id;
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    for (const d of cleanupDirs) await rm(d, { recursive: true, force: true }).catch(() => {});
    if (userId) await prisma.user.deleteMany({ where: { id: userId } }).catch(() => {});
    if (origEnv.DEFAULT_TEXT_PROVIDER === undefined) delete process.env.DEFAULT_TEXT_PROVIDER;
    else process.env.DEFAULT_TEXT_PROVIDER = origEnv.DEFAULT_TEXT_PROVIDER;
    if (origEnv.MONTHLY_AI_BUDGET_USD === undefined) delete process.env.MONTHLY_AI_BUDGET_USD;
    else process.env.MONTHLY_AI_BUDGET_USD = origEnv.MONTHLY_AI_BUDGET_USD;
    await prisma.$disconnect();
  });

  it('flags unrelated stock photos, unsupported numbered promises, empty steps, filler and broken links with remediations', () => {
    const articleText =
      'Brewing aerated compost tea requires worm castings, clean water, and a 24-hour bubbling bucket for raised tomato beds.';

    // 1. Unrelated stock photo
    const unrelatedRes = evaluateQualityGate({
      title: 'Brewing Aerated Compost Tea for Tomato Beds',
      description: 'Use worm castings and molasses in a bubbling bucket for raised beds.',
      destinationUrl: 'https://gardencrafted.online/compost-tea',
      articleText,
      imageDimensions: { width: 1000, height: 1500 },
      isDestinationHealthy: true,
      stockImageAlt: 'Corporate financial analyst typing on laptop in glass skyscraper office',
    } as any);
    expect(unrelatedRes.hardFails.some((f) => /stock photo|unrelated/i.test(f))).toBe(true);
    expect((unrelatedRes as any).remediations?.some((r: any) => /photo/i.test(r.remediation))).toBe(true);

    // 2. Unsupported numbered promise ("14 Secrets...")
    const numberedRes = evaluateQualityGate({
      title: '14 Compost Tea Secrets Every Gardener Must Know',
      overlayHeadline: '14 Secrets',
      description: 'Learn worm castings aeration in 24 hours.',
      destinationUrl: 'https://gardencrafted.online/compost-tea',
      articleText,
      imageDimensions: { width: 1000, height: 1500 },
      isDestinationHealthy: true,
    } as any);
    expect(numberedRes.hardFails.some((f) => /numbered/i.test(f))).toBe(true);

    // 3. Empty / ungrounded checklist steps
    const emptyStepsRes = evaluateQualityGate({
      title: 'Compost Tea Brewing Guide for Raised Beds',
      description: 'Aerated worm castings guide for tomato roots.',
      destinationUrl: 'https://gardencrafted.online/compost-tea',
      articleText,
      imageDimensions: { width: 1000, height: 1500 },
      isDestinationHealthy: true,
      steps: ['Worm castings mix', '   ', 'ok'],
    } as any);
    expect(emptyStepsRes.hardFails.some((f) => /step/i.test(f))).toBe(true);

    // 4. Repeated hooks, duplicate source photo, broken destination
    const dupeRes = evaluateQualityGate({
      title: 'Compost Tea Guide',
      description: 'Worm castings tea for raised beds.',
      destinationUrl: 'https://gardencrafted.online/compost-tea',
      articleText,
      imageDimensions: { width: 1000, height: 1500 },
      isDestinationHealthy: false,
      isDuplicateHook: true,
      isDuplicateSourcePhoto: true,
      isDuplicateImage: true,
    } as any);
    expect(dupeRes.hardFails.length).toBeGreaterThanOrEqual(4);
    expect((dupeRes as any).remediations?.length).toBeGreaterThanOrEqual(4);

    // 5. Filler & repeated keyword scrubber
    const cleaned = sanitizeEditorialCopy(
      'In today’s fast-paced world, compost compost compost tea helps tomatoes! Click here to learn more.',
    );
    expect(cleaned.toLowerCase()).not.toContain('fast-paced world');
    expect(cleaned.toLowerCase()).not.toContain('click here');
    expect(cleaned.toLowerCase()).not.toContain('compost compost');
  });

  it('reconciles counts on a 100-candidate batch and stops without padding weak variants', () => {
    const candidates = Array.from({ length: 100 }, (_, i) => {
      if (i < 40) {
        return {
          title: `Compost Tea Aeration Tip Variant ${i}: Raised Tomato Bed Guide`,
          overlayHeadline: `Compost Angle ${i}`,
          description: 'Worm castings, clean water, and aerated molasses boost tomato bed microbes.',
          destinationUrl: 'https://gardencrafted.online/compost-tea',
          stockImageAlt: `Aerated compost bucket garden beds ${i}`,
          sourcePhotoUrl: `https://cdn.example/photo-${i}.jpg`,
        };
      }
      if (i < 65) {
        // Repeated normalized text & repeated hook
        return {
          title: 'Compost Tea Aeration Tip Variant 0: Raised Tomato Bed Guide',
          overlayHeadline: 'Compost Angle 0',
          description: 'Worm castings, clean water, and aerated molasses boost tomato bed microbes.',
          destinationUrl: 'https://gardencrafted.online/compost-tea',
          stockImageAlt: 'Aerated compost bucket garden beds',
          sourcePhotoUrl: 'https://cdn.example/photo-0.jpg',
        };
      }
      if (i < 85) {
        // Unrelated stock photo -> held
        return {
          title: `Unique Soil Angle ${i} with Compost Castings`,
          overlayHeadline: `Soil Angle ${i}`,
          description: 'Worm castings, clean water, and aerated molasses boost tomato bed microbes.',
          destinationUrl: 'https://gardencrafted.online/compost-tea',
          stockImageAlt: 'High-rise neon skyline traffic jam night',
          sourcePhotoUrl: `https://cdn.example/city-${i}.jpg`,
        };
      }
      // Broken/empty or oversized copy -> rejected
      return {
        title: `X`.repeat(120),
        overlayHeadline: 'Bad',
        description: 'Short',
        destinationUrl: 'https://gardencrafted.online/compost-tea',
        stockImageAlt: 'Compost garden bed',
        sourcePhotoUrl: `https://cdn.example/bad-${i}.jpg`,
      };
    });

    const summary = reconcileCandidateBatch(candidates, {
      articleText:
        'Brewing aerated compost tea requires worm castings, clean water, unsulfured molasses, and a 24-hour bubbling bucket for raised tomato beds.',
      isDestinationHealthy: true,
      threshold: 75,
    });

    expect(summary.requested).toBe(100);
    expect(summary.generated).toBe(100);
    expect(summary.accepted).toBeGreaterThan(0);
    expect(summary.duplicate).toBeGreaterThan(0);
    expect(summary.held).toBeGreaterThan(0);
    expect(summary.rejected).toBeGreaterThan(0);
    // Strict exact accounting invariant: accepted + held + duplicate + rejected === generated
    expect(summary.accepted + summary.held + summary.duplicate + summary.rejected).toBe(summary.generated);
    // Must NOT pad weak/duplicate variants to hit requested=100
    expect(summary.acceptedCandidates.length).toBe(summary.accepted);
    expect(summary.accepted).toBeLessThan(100);
  });

  it('runs full quality, pHash, source-photo, and health checks on regenerated creatives and surfaces hold remediation', async () => {
    const batchId = randomUUID();
    cleanupDirs.push(path.join(resolveUploadsDir(), 'creatives', batchId));
    await mkdir(path.join(resolveUploadsDir(), 'creatives', batchId), { recursive: true });

    await prisma.generationBatch.create({
      data: {
        id: batchId,
        campaignId,
        userId,
        articleId,
        topicBrief: 'Aerated Compost Tea Guide',
        destinationUrl: 'https://gc-p16.example/compost-tea',
        requestedCount: 1,
        generatedCount: 1,
        status: BatchStatus.COMPLETED,
        provider: 'offline',
      },
    });

    const c = await prisma.pinCreative.create({
      data: {
        campaignId,
        articleId,
        batchId,
        title: 'Aerated Compost Tea Guide',
        description: 'Use worm castings and clean water for raised beds.',
        destinationUrl: 'https://gc-p16.example/compost-tea',
        templateId: 'editorial-cover',
        imageUrl: `/uploads/creatives/${batchId}/orig.png`,
        status: PinStatus.REGENERATE_REQUIRED,
      },
    });

    // Mock stock photo with an UNRELATED subject so regeneration flags & surfaces remediation
    vi.spyOn(stockPhotoService, 'getBestPortraitPhoto').mockResolvedValue({
      id: 'unrelated-1',
      url: 'https://images.unsplash.com/laptop-office',
      portraitUrl: 'https://images.unsplash.com/laptop-office',
      photographer: 'Stock Photographer',
      photographerUrl: 'https://unsplash.com',
      source: 'unsplash',
      width: 1000,
      height: 1500,
      alt: 'Corporate executive typing on laptop in skyscraper meeting room',
      license: 'Unsplash',
      attributionRequired: false,
      attributionHtml: '',
    });

    await processor.regenerateCreativeById(c.id);

    const updated = await prisma.pinCreative.findUniqueOrThrow({
      where: { id: c.id },
      include: { qualityCheck: true },
    });
    expect(updated.status).toBe(PinStatus.NEEDS_REVIEW);
    expect(updated.rejectionReason).toBeTruthy();
    expect(updated.qualityCheck?.hardFails.some((h) => /unrelated|stock photo/i.test(h))).toBe(true);
  });
});
