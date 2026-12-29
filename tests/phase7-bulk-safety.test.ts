import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const sharp = createRequire(new URL('../packages/pin-render/package.json', import.meta.url))('sharp');
import { randomUUID } from 'node:crypto';
import { rm, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { resolveUploadsDir } from '../packages/config/src/index.js';
import { UserRole, BatchStatus, PlatformType } from '../packages/database/src/index.js';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { CampaignsService } from '../apps/api/src/services/campaigns.service.js';
import { SettingsService } from '../apps/api/src/services/settings.service.js';
import { GenerationProcessor } from '../apps/worker/src/generation-processor.js';
import { ApiKeyPool } from '../packages/ai/src/providers/key-pool.js';
import { BulkTopicIdeator } from '../packages/ai/src/index.js';

describe('Phase 7: Cost Control, Key Pool Exhaustion, Ceilings, Thumbnails & Preflight Safety', () => {
  const prisma = new PrismaService();
  const campaigns = new CampaignsService(prisma as any);
  const processor = new GenerationProcessor();
  const cleanupDirs: string[] = [];

  let userId = '';
  let websiteId = '';
  let nicheId = '';
  let campaignId = '';
  let articleId = '';
  const origEnv: Record<string, string | undefined> = {};

  beforeAll(async () => {
    await prisma.$connect();
    origEnv.MONTHLY_AI_BUDGET_USD = process.env.MONTHLY_AI_BUDGET_USD;
    origEnv.MAX_BATCH_SIZE = process.env.MAX_BATCH_SIZE;
    origEnv.MAX_CREATIVES_PER_ARTICLE = process.env.MAX_CREATIVES_PER_ARTICLE;
    origEnv.MIN_FREE_DISK_MB = process.env.MIN_FREE_DISK_MB;
    origEnv.DEFAULT_TEXT_PROVIDER = process.env.DEFAULT_TEXT_PROVIDER;

    const suffix = randomUUID().slice(0, 8);
    const user = await prisma.user.create({
      data: {
        email: `p7-${suffix}@pinpilot.test`,
        passwordHash: 'hash',
        fullName: 'Phase 7 Owner',
        role: UserRole.OWNER,
      },
    });
    userId = user.id;

    const site = await prisma.website.create({
      data: {
        userId,
        name: 'Budget Site',
        domain: `p7-${suffix}.example`,
        baseUrl: `https://p7-${suffix}.example`,
        platform: PlatformType.WORDPRESS,
      },
    });
    websiteId = site.id;

    const niche = await prisma.niche.create({
      data: { userId, name: 'Budget Gardening' },
    });
    nicheId = niche.id;

    const campaign = await prisma.campaign.create({
      data: {
        userId,
        websiteId,
        nicheId,
        name: 'Phase 7 Campaign',
        topicBrief: 'Composting at home for urban balconies',
        targetKeywords: ['urban compost', 'balcony soil'],
      },
    });
    campaignId = campaign.id;

    const article = await prisma.article.create({
      data: {
        websiteId,
        canonicalUrl: `https://p7-${suffix}.example/compost`,
        title: 'Composting at Home for Urban Balconies',
        excerpt: 'Compact bins and balanced greens/browns guide.',
        content: 'Urban balcony composting works reliably in sealed tumbling bins with carbon-rich cardboard.',
        wordCount: 15,
        contentHash: `p7hash-${suffix}`,
        healthStatus: 'HEALTHY',
      },
    });
    articleId = article.id;
  });

  afterAll(async () => {
    for (const [k, v] of Object.entries(origEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    for (const d of cleanupDirs) {
      await rm(d, { recursive: true, force: true }).catch(() => {});
    }
    if (userId) {
      await prisma.user.delete({ where: { id: userId } }).catch(() => {});
    }
    await prisma.$disconnect();
  });

  it('07.3: ApiKeyPool returns empty string & retryAfterMs when all keys are cooling down', () => {
    const pool = new ApiKeyPool('k1_aaa,k2_bbb');
    pool.markRateLimited('k1_aaa', 45_000);
    pool.markRateLimited('k2_bbb', 20_000);

    expect(pool.nextKey()).toBe('');
    expect(pool.retryAfterMs()).toBeGreaterThan(0);
    expect(pool.retryAfterMs()).toBeLessThanOrEqual(20_000);
  });

  it('07.2: Explicit provider refuses unrequested failover when allowFailover is false', () => {
    const ideator = new BulkTopicIdeator('openai');
    const savedOpenAI = process.env.OPENAI_API_KEY;
    const savedGroq = process.env.GROQ_API_KEY;
    const savedRunLive = process.env.RUN_LIVE_AI_TESTS;
    process.env.OPENAI_API_KEY = '';
    process.env.GROQ_API_KEY = 'gsk_dummy_key_for_chain_check';
    process.env.RUN_LIVE_AI_TESTS = 'true';

    try {
      const noFailover = (ideator as any).buildFailoverChain('openai', undefined, false);
      expect(noFailover).toEqual([]);

      const withFailover = (ideator as any).buildFailoverChain('openai', undefined, true);
      expect(withFailover.some((entry: any) => entry.name === 'groq')).toBe(true);
    } finally {
      if (savedOpenAI === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = savedOpenAI;
      if (savedGroq === undefined) delete process.env.GROQ_API_KEY;
      else process.env.GROQ_API_KEY = savedGroq;
      if (savedRunLive === undefined) delete process.env.RUN_LIVE_AI_TESTS;
      else process.env.RUN_LIVE_AI_TESTS = savedRunLive;
    }
  });

  it('07.1 & 07.10: Enforces batch ceiling, per-article cap, and preserves $0 monthly budget', async () => {
    process.env.MAX_BATCH_SIZE = '10';
    process.env.MONTHLY_AI_BUDGET_USD = '0';

    const settings = new SettingsService();
    expect(settings.getSettings().monthlyBudget).toBe(0);

    await expect(
      campaigns.generateBatch(
        campaignId,
        { count: 11, articleId, topicBrief: 'Too large' },
        userId,
      ),
    ).rejects.toThrow(/safety ceiling/i);

    await expect(
      campaigns.generateBatch(
        campaignId,
        { count: 2, articleId, topicBrief: 'Zero budget', provider: 'auto' },
        userId,
      ),
    ).rejects.toThrow(/Monthly AI budget/i);

    process.env.MONTHLY_AI_BUDGET_USD = '50';
    process.env.MAX_CREATIVES_PER_ARTICLE = '1';
    await expect(
      campaigns.generateBatch(
        campaignId,
        { count: 2, articleId, topicBrief: 'Article ceiling' },
        userId,
      ),
    ).rejects.toThrow(/Article creative cap reached/i);
  });

  it('07.4, 07.5, 07.7, 07.11: Rejects insufficient disk space, renders real 300x450 thumbnails, and writes CostRecord + AuditLog atomically', async () => {
    process.env.MONTHLY_AI_BUDGET_USD = '50';
    process.env.MAX_BATCH_SIZE = '50';
    process.env.MAX_CREATIVES_PER_ARTICLE = '50';

    const lowDiskBatchId = randomUUID();
    const lowDiskPayload = {
      batchId: lowDiskBatchId,
      campaignId,
      userId,
      articleId,
      topicBrief: 'Composting at home for urban balconies',
      nicheName: 'Budget Gardening',
      targetKeywords: ['urban compost'],
      destinationUrl: 'https://p7.example/compost',
      requestedCount: 1,
    };
    await prisma.generationBatch.create({
      data: {
        id: lowDiskBatchId,
        campaignId,
        userId,
        topicBrief: lowDiskPayload.topicBrief,
        destinationUrl: lowDiskPayload.destinationUrl,
        requestedCount: 1,
        status: BatchStatus.QUEUED,
        queueJobId: `job-${lowDiskBatchId}`,
        jobPayload: lowDiskPayload,
      },
    });

    process.env.MIN_FREE_DISK_MB = '999999999'; // Unrealistically huge threshold to trigger INSUFFICIENT_DISK_SPACE
    await expect(
      processor.processBatchJob({ id: `job-${lowDiskBatchId}`, data: lowDiskPayload } as any),
    ).rejects.toThrow(/INSUFFICIENT_DISK_SPACE/);
    process.env.MIN_FREE_DISK_MB = '5';

    const batchId = randomUUID();
    cleanupDirs.push(path.join(resolveUploadsDir(), 'creatives', batchId));
    const payload = { ...lowDiskPayload, batchId, requestedCount: 2 };
    await prisma.generationBatch.create({
      data: {
        id: batchId,
        campaignId,
        userId,
        topicBrief: payload.topicBrief,
        destinationUrl: payload.destinationUrl,
        requestedCount: 2,
        status: BatchStatus.QUEUED,
        queueJobId: `job-${batchId}`,
        jobPayload: payload,
      },
    });

    const out = await processor.processBatchJob({ id: `job-${batchId}`, data: payload } as any);
    expect(out.generatedCount).toBe(2);

    const creatives = await prisma.pinCreative.findMany({ where: { batchId } });
    expect(creatives).toHaveLength(2);
    for (const c of creatives) {
      expect(c.thumbnailUrl).toContain('-thumb.png');
      const thumbPath = path.join(resolveUploadsDir(), c.thumbnailUrl!.replace(/^\/uploads\//, ''));
      expect(existsSync(thumbPath)).toBe(true);
      const meta = await sharp(await readFile(thumbPath)).metadata();
      expect(meta.width).toBe(300);
      expect(meta.height).toBe(450);
    }

    const costRow = await prisma.costRecord.findFirst({ where: { articleId, recordType: 'TEXT_IDEATION' } });
    expect(costRow).not.toBeNull();
    const auditRow = await prisma.auditLog.findFirst({
      where: { userId, action: 'BATCH_GENERATION_COMPLETED', resourceId: batchId },
    });
    expect(auditRow).not.toBeNull();
  });
});
