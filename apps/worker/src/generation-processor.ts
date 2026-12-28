import { Worker, Job, Queue } from 'bullmq';
import { prisma, PinStatus, BatchStatus } from '@pinpilot/database';
import { BulkTopicIdeator, evaluateQualityGate, GeneratedConcept, stockPhotoService } from '@pinpilot/ai';
import { readPrivateSettings, loadRootEnv, resolveUploadsDir, getRedisConnectionOptions } from '@pinpilot/config';
import { renderPinToFile, renderPinThumbnailFromPng, computePerceptualHash, PIN_TEMPLATES } from '@pinpilot/pin-render';
import { Redis } from 'ioredis';
import path from 'node:path';
import crypto from 'node:crypto';
import { mkdir, readFile, statfs, unlink } from 'node:fs/promises';

loadRootEnv();
const RUNTIME_SETTINGS_REDIS_KEY = 'pinpilot:runtime_settings';

export interface GenerationJobData {
  batchId: string;
  campaignId: string;
  userId: string;
  articleId?: string;
  topicBrief: string;
  nicheName: string;
  targetAudience?: string;
  targetKeywords?: string[];
  destinationUrl: string;
  brandName?: string;
  brandColors?: string[];
  brandLogoUrl?: string;
  visualStyle?: string;
  requestedCount: number;
  provider?: 'auto' | 'groq' | 'cerebras' | 'openrouter' | 'openai' | 'gemini';
  allowFailover?: boolean;
  concurrency?: number;
  qualityThreshold?: number;
}

export function getRedisConnection() {
  return getRedisConnectionOptions();
}

let workerRedisClient: Redis | null = null;
export async function getSharedWorkerRedis(): Promise<Redis | null> {
  if (process.env.NODE_ENV === 'test') return null;
  if (!workerRedisClient || workerRedisClient.status === 'end') {
    workerRedisClient = new Redis({ ...getRedisConnection(), lazyConnect: true, maxRetriesPerRequest: 1, connectTimeout: 1000 });
    workerRedisClient.on('error', () => { });
  }
  if (workerRedisClient.status === 'wait') {
    try {
      await workerRedisClient.connect();
    } catch {
      return null;
    }
  }
  return workerRedisClient.status === 'ready' ? workerRedisClient : null;
}

function hammingDistanceHex(a: string, b: string): number {
  if (!a || !b || a.length !== b.length) return Number.MAX_SAFE_INTEGER;
  let xor = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let dist = 0;
  while (xor > 0n) {
    dist += Number(xor & 1n);
    xor >>= 1n;
  }
  return dist;
}

export interface RegenerateCreativeJobData {
  creativeId: string;
  userId?: string;
}

export const GENERATION_QUEUE_NAME = 'pin-generation';

export function createGenerationQueue(): Queue<GenerationJobData> {
  return new Queue<GenerationJobData>(GENERATION_QUEUE_NAME, {
    connection: getRedisConnection(),
  });
}

export class GenerationProcessor {
  private worker?: Worker;

  start(): Worker {
    console.log(`[GenerationWorker] Starting BullMQ consumer on queue: '${GENERATION_QUEUE_NAME}'...`);

    this.worker = new Worker<any>(
      GENERATION_QUEUE_NAME,
      async (job: Job<any>) => {
        if (job.name === 'regenerate-creative') {
          return await this.regenerateCreativeById(job.data.creativeId);
        }
        return await this.processBatchJob(job as Job<GenerationJobData>);
      },
      {
        connection: getRedisConnection(),
        concurrency: 2, // Concurrency across separate batch jobs
      }
    );

    this.worker.on('completed', (job) => {
      console.log(`[GenerationWorker] Batch job ${job.id} (Batch: ${job.data.batchId}) completed successfully.`);
    });

    this.worker.on('failed', (job, err) => {
      console.error(`[GenerationWorker] Batch job ${job?.id} (Batch: ${job?.data?.batchId}) failed:`, err.message);
    });

    return this.worker;
  }

  async stop(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
      console.log('[GenerationWorker] Worker stopped.');
    }
  }

  /**
   * Primary batch execution logic.
   * Can handle 10, 50, 100, or 1,000+ creative drafts asynchronously.
   */
  public async processBatchJob(job: Job<GenerationJobData>): Promise<{
    batchId: string;
    generatedCount: number;
    tokenCostUsd: number;
  }> {
    const { batchId, campaignId, userId } = job.data;
    const leaseOwner = crypto.randomUUID();
    const lease = () => ({ heartbeatAt: new Date(), leaseUntil: new Date(Date.now() + 120000) });
    const batch = await prisma.generationBatch.update({
      where: {
        id: batchId, campaignId, userId, status: BatchStatus.QUEUED,
        OR: [{ queueJobId: job.id ?? '' }, { queueJobId: null }]
      },
      data: { status: BatchStatus.PROCESSING, leaseOwner, ...lease() },
      include: { creatives: { select: { batchIndex: true } } },
    });
    const data = (batch.jobPayload ?? job.data) as unknown as GenerationJobData;
    const requestedCount = batch.requestedCount;
    const finished = new Set(batch.creatives.map(c => c.batchIndex).filter(n => n !== null));
    const owned = () => ({ id: batchId, leaseOwner, status: BatchStatus.PROCESSING, leaseUntil: { gt: new Date() } });
    const heartbeat = setInterval(() => {
      void prisma.generationBatch.updateMany({ where: owned(), data: lease() })
        .catch(() => console.warn('[GenerationWorker] Lease renewal unavailable.'));
    }, 30000);
    heartbeat.unref();

    try {
      // Reload runtime stock/render settings synced by API SettingsService if available
      let runtimeImageSource: string = process.env.DEFAULT_IMAGE_SOURCE || 'auto';
      let runtimeMaxRenders = parseInt(process.env.MAX_CONCURRENT_RENDERS || '3', 10);
      if (process.env.NODE_ENV !== 'test') {
        try {
          const redis = await getSharedWorkerRedis();
          if (redis) {
            const rawSettings = await redis.get(RUNTIME_SETTINGS_REDIS_KEY);
            if (rawSettings) {
              const parsed = JSON.parse(rawSettings);
              const secrets = readPrivateSettings();
              for (const name of ['GROQ_API_KEY', 'CEREBRAS_API_KEY', 'OPENROUTER_API_KEY', 'GEMINI_API_KEY', 'OPENAI_API_KEY']) {
                if (secrets[name] !== undefined) process.env[name] = secrets[name];
              }
              stockPhotoService.updateCredentials({
                pexelsApiKey: secrets.PEXELS_API_KEY ?? process.env.PEXELS_API_KEY,
                unsplashAccessKey: secrets.UNSPLASH_ACCESS_KEY ?? process.env.UNSPLASH_ACCESS_KEY,
                pixabayApiKey: secrets.PIXABAY_API_KEY ?? process.env.PIXABAY_API_KEY,
                flickrApiKey: secrets.FLICKR_API_KEY ?? process.env.FLICKR_API_KEY,
                freepikApiKey: secrets.FREEPIK_API_KEY ?? process.env.FREEPIK_API_KEY,
                preferredProvider: parsed.preferredStockProvider,
                parallelSearchEnabled: parsed.parallelStockSearch,
                cacheTtlMinutes: parsed.stockCacheTtlMinutes,
              });
              if (typeof parsed.maxConcurrentRenders === 'number') {
                runtimeMaxRenders = parsed.maxConcurrentRenders;
              }
              if (typeof parsed.defaultImageSource === 'string') {
                runtimeImageSource = parsed.defaultImageSource;
              }
              if (typeof parsed.defaultTextProvider === 'string' && parsed.defaultTextProvider) {
                process.env.DEFAULT_TEXT_PROVIDER = parsed.defaultTextProvider;
              }
              if (typeof parsed.r2PublicUrl === 'string' && parsed.r2PublicUrl) {
                process.env.R2_PUBLIC_URL = parsed.r2PublicUrl;
              }
            }
          }
        } catch {
          // Ignore Redis fallback errors so tests/offline runs proceed smoothly
        }
      }


      // 1. Preflight disk space & monthly budget guards before calling paid/external AI APIs
      const uploadsRoot = resolveUploadsDir();
      await mkdir(uploadsRoot, { recursive: true });
      const fsStats = await statfs(uploadsRoot);
      const freeBytes = Number(fsStats.bavail) * Number(fsStats.bsize);
      const minFreeMb = Math.max(0, Number(process.env.MIN_FREE_DISK_MB ?? '50'));
      if (freeBytes < minFreeMb * 1024 * 1024) {
        throw new Error(
          `INSUFFICIENT_DISK_SPACE: Only ${(freeBytes / (1024 * 1024)).toFixed(1)} MB free (minimum ${minFreeMb} MB required).`,
        );
      }

      const rawBudget = process.env.MONTHLY_AI_BUDGET_USD;
      const monthlyBudget = rawBudget !== undefined && rawBudget.trim() !== '' && Number.isFinite(Number(rawBudget))
        ? Number(rawBudget)
        : 50;
      const monthStart = new Date();
      monthStart.setUTCDate(1);
      monthStart.setUTCHours(0, 0, 0, 0);
      const spendAgg = await prisma.generationBatch.aggregate({
        where: { userId, id: { not: batchId }, createdAt: { gte: monthStart } },
        _sum: { tokenCostUsd: true, imageCostUsd: true },
      });
      const spentThisMonth = Number(spendAgg._sum.tokenCostUsd || 0) + Number(spendAgg._sum.imageCostUsd || 0);
      if (monthlyBudget <= 0 || spentThisMonth >= monthlyBudget) {
        throw new Error(
          `MONTHLY_BUDGET_EXCEEDED: Spend $${spentThisMonth.toFixed(4)} reached monthly cap $${monthlyBudget.toFixed(2)}.`,
        );
      }

      // 2. Synthesize concepts using AI engine
      const activeProvider = (data.provider || process.env.DEFAULT_TEXT_PROVIDER || 'auto') as any;
      const ideator = new BulkTopicIdeator(activeProvider);
      const ideationResult = (batch.conceptPlan as unknown as Awaited<ReturnType<typeof ideator.generateConcepts>> | null)
        ?? await ideator.generateConcepts({
          topicBrief: data.topicBrief,
          nicheName: data.nicheName,
          targetAudience: data.targetAudience,
          targetKeywords: data.targetKeywords,
          destinationUrl: data.destinationUrl,
          brandVoice: data.visualStyle,
          count: requestedCount,
          provider: data.provider,
          allowFailover: data.allowFailover,
          concurrency: data.concurrency || 3,
        });

      if (!batch.conceptPlan) await prisma.generationBatch.update({
        where: owned(), data: {
          conceptPlan: JSON.parse(JSON.stringify(ideationResult)),
          tokenCostUsd: ideationResult.totalTokenCostUsd, ...lease()
        },
      });
      const concepts = ideationResult.concepts;
      let generatedCount = finished.size;
      let failedCount = 0;

      // Ground quality evaluation in real article content & historical campaign creatives (cross-batch dedup)
      const sourceArticle = data.articleId
        ? await prisma.article.findUnique({
          where: { id: data.articleId },
          select: { id: true, title: true, excerpt: true, content: true, healthStatus: true },
        })
        : null;
      const articleText = sourceArticle
        ? `${sourceArticle.title} ${sourceArticle.excerpt ?? ''} ${sourceArticle.content}`.trim()
        : `${data.topicBrief} ${(data.targetKeywords || []).join(' ')}`.trim();
      const isDestinationHealthy = sourceArticle
        ? !['BROKEN', 'ERROR', 'HTTP_404', 'NOINDEX'].includes(sourceArticle.healthStatus)
        : true;

      const priorCreatives = await prisma.pinCreative.findMany({
        where: { campaignId, batchId: { not: batchId } },
        orderBy: { createdAt: 'desc' },
        take: 400,
        select: {
          title: true,
          mediaAssets: { select: { phash: true } },
        },
      });
      const seenTitles = new Set<string>();
      const seenPhashes: string[] = [];
      for (const prev of priorCreatives) {
        seenTitles.add(prev.title.trim().toLowerCase());
        for (const ma of prev.mediaAssets) {
          if (ma.phash) seenPhashes.push(ma.phash);
        }
      }

      // Base public uploads path for 1000x1500 PNG storage (canonical monorepo path)
      const storageDir = path.join(resolveUploadsDir(), 'creatives', batchId);
      const usedPhotoUrls = new Set<string>();
      const renderConcurrency = Math.min(Math.max(runtimeMaxRenders || 3, 1), 6);

      // 3. Process concepts with controlled Sharp rendering concurrency and photo deduplication
      for (let i = 0; i < concepts.length; i += renderConcurrency) {
        await prisma.generationBatch.update({ where: owned(), data: lease() });
        const chunk = concepts.slice(i, i + renderConcurrency);

        await Promise.all(
          chunk.map(async (concept, chunkIdx) => {
            const globalIdx = i + chunkIdx;
            if (finished.has(globalIdx)) return;
            const template = PIN_TEMPLATES[globalIdx % PIN_TEMPLATES.length];
            const creativeId = crypto.randomUUID();
            const outputFilename = `${creativeId}.png`;
            const thumbFilename = `${creativeId}-thumb.png`;
            const outputFilePath = path.join(storageDir, outputFilename);
            const thumbFilePath = path.join(storageDir, thumbFilename);
            const publicUrl = `/uploads/creatives/${batchId}/${outputFilename}`;
            const thumbUrl = `/uploads/creatives/${batchId}/${thumbFilename}`;

            try {
              const renderStart = performance.now();
              // Resolve background photo: use explicit URL if provided, or query stock photo engine with deduplication
              let bgImageUrl: string | undefined = concept.visualSuggestion?.startsWith('http')
                ? concept.visualSuggestion
                : undefined;
              let selectedStock: Awaited<ReturnType<typeof stockPhotoService.getBestPortraitPhoto>> | null = null;

              if (!bgImageUrl && runtimeImageSource !== 'ai') {
                try {
                  const searchQuery = concept.keywords?.[0] || data.topicBrief || concept.title;
                  selectedStock = await stockPhotoService.getBestPortraitPhoto(
                    searchQuery,
                    `${data.topicBrief} ${data.nicheName}`,
                    usedPhotoUrls
                  );
                  bgImageUrl = selectedStock.portraitUrl;
                } catch (stockErr: any) {
                  console.warn(`[GenerationWorker] Stock photo fallback warning: ${stockErr.message}`);
                }
              }

              const imageMode = concept.visualSuggestion?.startsWith('http')
                ? 'custom-url'
                : selectedStock
                  ? selectedStock.source === 'curated'
                    ? 'curated-pool'
                    : `stock:${selectedStock.source}`
                  : runtimeImageSource === 'ai'
                    ? 'ai-fallback'
                    : 'svg-fallback';
              const attributionNote = selectedStock
                ? `Image mode: ${imageMode} | Photo by ${selectedStock.photographer} (${selectedStock.license})${selectedStock.attributionRequired ? ' [attribution required]' : ''}`
                : `Image mode: ${imageMode}`;
              const altText = [
                concept.overlayHeadline || concept.title,
                selectedStock?.alt,
                selectedStock?.attributionRequired ? `Photo by ${selectedStock.photographer} (${selectedStock.license})` : undefined,
              ]
                .filter(Boolean)
                .join(' — ')
                .slice(0, 480);

              // Render actual 1000 x 1500 PNG image file with photo background and typography overlay
              const renderResult = await renderPinToFile(
                {
                  templateId: template.id,
                  headline: concept.overlayHeadline,
                  subtitle: concept.overlaySubtitle,
                  domain: data.destinationUrl,
                  brandName: data.brandName || data.nicheName,
                  brandColors: data.brandColors,
                  brandLogoUrl: data.brandLogoUrl,
                  imageUrl: bgImageUrl,
                },
                outputFilePath
              );

              const renderDuration = performance.now() - renderStart;
              stockPhotoService.recordRenderMetrics(renderDuration);

              // Compute SHA-256 and perceptual dHash for visual duplicate prevention + render 300x450 thumbnail
              const pngBuffer = await readFile(outputFilePath);
              await renderPinThumbnailFromPng(pngBuffer, thumbFilePath).catch(() => { });
              const sha256Hash = crypto.createHash('sha256').update(pngBuffer).digest('hex');
              const phash = await computePerceptualHash(pngBuffer);

              const normalizedTitle = concept.title.trim().toLowerCase();
              const isDuplicateText = seenTitles.has(normalizedTitle);
              seenTitles.add(normalizedTitle);

              const isDuplicateImage = seenPhashes.some((prev) => hammingDistanceHex(prev, phash) <= 5);
              seenPhashes.push(phash);

              // Evaluate quality gate against real article copy & duplicate signals
              const qualityEval = evaluateQualityGate(
                {
                  title: concept.title,
                  description: concept.description,
                  destinationUrl: data.destinationUrl,
                  articleText,
                  primaryKeyword: concept.keywords?.[0],
                  imageDimensions: { width: renderResult.width, height: renderResult.height },
                  isDestinationHealthy,
                  isDuplicateImage,
                  isDuplicateText,
                },
                data.qualityThreshold ?? 80,
              );

              const initialStatus = qualityEval.hardFails.length > 0 ? PinStatus.NEEDS_REVIEW : PinStatus.DRAFT;

              // Even Mode C requires explicit review before scheduling.
              await prisma.$transaction(async tx => {
                await tx.generationBatch.update({ where: owned(), data: { generatedCount: { increment: 1 }, ...lease() } });
                await tx.pinCreative.create({
                  data: {
                    id: creativeId,
                    articleId: data.articleId || null,
                    campaignId,
                    batchId, batchIndex: globalIdx,
                    title: concept.title,
                    description: concept.description,
                    altText,
                    destinationUrl: data.destinationUrl,
                    templateId: template.id,
                    imageUrl: publicUrl,
                    thumbnailUrl: thumbUrl,
                    status: initialStatus,
                    qualityScore: qualityEval.totalScore,
                    qualityCheck: {
                      create: {
                        totalScore: qualityEval.totalScore,
                        relevanceScore: qualityEval.relevanceScore,
                        accuracyScore: qualityEval.accuracyScore,
                        visualScore: qualityEval.visualScore,
                        copyScore: qualityEval.copyScore,
                        keywordScore: qualityEval.keywordScore,
                        originalityScore: qualityEval.originalityScore,
                        technicalScore: qualityEval.technicalScore,
                        hardFails: qualityEval.hardFails,
                        reasons: [...qualityEval.reasons, attributionNote],
                      },
                    },
                    mediaAssets: {
                      create: {
                        storageKey: `creatives/${batchId}/${outputFilename}`,
                        publicUrl,
                        mimeType: 'image/png',
                        fileSize: renderResult.fileSize,
                        width: renderResult.width,
                        height: renderResult.height,
                        sha256Hash,
                        phash,
                      },
                    },
                  },
                });
              });

              generatedCount++;
            } catch (itemErr: any) {
              await Promise.allSettled([unlink(outputFilePath), unlink(thumbFilePath)]);
              console.warn(`[GenerationWorker] Failed generating creative #${globalIdx}:`, itemErr.message);
              failedCount++;
            }
          })
        );

        // Update BullMQ job progress percentage
        if (job.updateProgress) {
          const completedSoFar = Math.min(i + renderConcurrency, concepts.length);
          const progressPct = Math.floor((completedSoFar / concepts.length) * 100);
          await job.updateProgress(progressPct).catch(() => undefined);
        }
      }

      // 4. Atomic batch completion + CostRecord + Audit outbox
      const finalStatus =
        failedCount === 0
          ? BatchStatus.COMPLETED
          : generatedCount === 0
            ? BatchStatus.FAILED
            : BatchStatus.PARTIALLY_FAILED;
      await prisma.$transaction(async (tx) => {
        await tx.generationBatch.update({
          where: owned(),
          data: {
            leaseOwner: null,
            leaseUntil: null,
            status: finalStatus,
            generatedCount,
            failedCount,
            tokenCostUsd: ideationResult.totalTokenCostUsd,
            imageCostUsd: 0.0, // Token costs accounted; local PNG composites free
          },
        });

        await tx.costRecord.create({
          data: {
            articleId: data.articleId || null,
            recordType: 'TEXT_IDEATION',
            provider: ideationResult.provider || activeProvider,
            model: ideationResult.model || 'ai-pool',
            estimatedCost: ideationResult.totalTokenCostUsd,
          },
        });

        await tx.auditLog.create({
          data: {
            userId,
            action: 'BATCH_GENERATION_COMPLETED',
            resourceType: 'GENERATION_BATCH',
            resourceId: batchId,
            diffJson: {
              requested: requestedCount,
              generated: generatedCount,
              failed: failedCount,
              tokenCostUsd: ideationResult.totalTokenCostUsd,
            },
          },
        });
      });

      return {
        batchId,
        generatedCount,
        tokenCostUsd: ideationResult.totalTokenCostUsd,
      };
    } catch (err: any) {
      console.error(`[GenerationWorker] Fatal error processing batch ${batchId}:`, err);

      await prisma.generationBatch.updateMany({
        where: owned(),
        data: {
          leaseOwner: null, leaseUntil: null,
          status: BatchStatus.FAILED,
          errorDetails: err.message || 'Unknown batch error',
        },
      });

      throw err;
    } finally {
      clearInterval(heartbeat);
    }
  }

  /**
   * Re-synthesizes and re-renders a single creative flagged REGENERATE_REQUIRED.
   */
  public async regenerateCreativeById(creativeId: string): Promise<{ regenerated: boolean; creativeId: string }> {
    const existing = await prisma.pinCreative.findUnique({
      where: { id: creativeId },
      include: {
        campaign: { include: { niche: true, website: true } },
        article: true,
        mediaAssets: true,
      },
    });
    if (!existing || existing.status !== PinStatus.REGENERATE_REQUIRED) {
      return { regenerated: false, creativeId };
    }

    const oldIdx = PIN_TEMPLATES.findIndex((t) => t.id === existing.templateId);
    const nextTemplate = PIN_TEMPLATES[(oldIdx + 1) % PIN_TEMPLATES.length];
    const ideator = new BulkTopicIdeator((process.env.DEFAULT_TEXT_PROVIDER || 'auto') as any);
    const topicBrief = existing.article?.title || existing.campaign.topicBrief || existing.title;
    const result = await ideator.generateConcepts({
      topicBrief: `${topicBrief} (fresh perspective)`,
      nicheName: existing.campaign.niche.name,
      targetAudience: existing.campaign.audienceInstructions || undefined,
      targetKeywords: existing.campaign.targetKeywords,
      destinationUrl: existing.destinationUrl,
      brandVoice: existing.campaign.visualStyle || undefined,
      count: 2,
      concurrency: 1,
    });

    const concept =
      result.concepts.find((c) => c.title.trim().toLowerCase() !== existing.title.trim().toLowerCase()) ||
      result.concepts[0];
    if (!concept) {
      throw new Error(`Unable to generate replacement concept for creative ${creativeId}`);
    }

    const usedUrls = new Set<string>(existing.mediaAssets.map((m) => m.publicUrl).filter(Boolean));
    let selectedStock: Awaited<ReturnType<typeof stockPhotoService.getBestPortraitPhoto>> | null = null;
    try {
      selectedStock = await stockPhotoService.getBestPortraitPhoto(
        concept.keywords?.[0] || topicBrief,
        existing.campaign.niche.name,
        usedUrls,
      );
    } catch { }

    const regenBase = `${creativeId}-regen-${crypto.randomBytes(4).toString('hex')}`;
    const regenKey = `${regenBase}.png`;
    const regenThumbKey = `${regenBase}-thumb.png`;
    const folder = existing.batchId || 'regenerated';
    const outputFilePath = path.join(resolveUploadsDir(), 'creatives', folder, regenKey);
    const thumbFilePath = path.join(resolveUploadsDir(), 'creatives', folder, regenThumbKey);
    const publicUrl = `/uploads/creatives/${folder}/${regenKey}`;
    const thumbUrl = `/uploads/creatives/${folder}/${regenThumbKey}`;

    try {
      const renderResult = await renderPinToFile(
        {
          templateId: nextTemplate.id,
          headline: concept.overlayHeadline,
          subtitle: concept.overlaySubtitle,
          domain: existing.destinationUrl,
          brandName: existing.campaign.website?.name || existing.campaign.niche.name,
          brandColors: existing.campaign.brandColors,
          brandLogoUrl: existing.campaign.brandLogoUrl || undefined,
          imageUrl: selectedStock?.portraitUrl,
        },
        outputFilePath,
      );

      const pngBuffer = await readFile(outputFilePath);
      const renderedThumb = await renderPinThumbnailFromPng(pngBuffer, thumbFilePath).then(() => true).catch(() => false);
      const sha256Hash = crypto.createHash('sha256').update(pngBuffer).digest('hex');
      const phash = await computePerceptualHash(pngBuffer);
      const articleText = existing.article
        ? `${existing.article.title} ${existing.article.excerpt ?? ''} ${existing.article.content}`
        : topicBrief;

      const qualityEval = evaluateQualityGate(
        {
          title: concept.title,
          description: concept.description,
          destinationUrl: existing.destinationUrl,
          articleText,
          primaryKeyword: concept.keywords?.[0],
          imageDimensions: { width: renderResult.width, height: renderResult.height },
          isDestinationHealthy: true,
          isDuplicateText: concept.title.trim().toLowerCase() === existing.title.trim().toLowerCase(),
        },
        existing.campaign.qualityThreshold || 80,
      );

      const altText = [
        concept.overlayHeadline || concept.title,
        selectedStock?.alt,
        selectedStock?.attributionRequired ? `Photo by ${selectedStock.photographer} (${selectedStock.license})` : undefined,
      ]
        .filter(Boolean)
        .join(' — ')
        .slice(0, 480);

      await prisma.$transaction(async (tx) => {
        await tx.pinCreative.update({
          where: { id: creativeId, status: PinStatus.REGENERATE_REQUIRED },
          data: {
            title: concept.title,
            description: concept.description,
            altText,
            templateId: nextTemplate.id,
            imageUrl: publicUrl,
            thumbnailUrl: renderedThumb ? thumbUrl : publicUrl,
            qualityScore: qualityEval.totalScore,
            status: qualityEval.hardFails.length > 0 ? PinStatus.NEEDS_REVIEW : PinStatus.DRAFT,
            rejectionReason: null,
          },
        });
        await tx.qualityCheck.upsert({
          where: { creativeId },
          create: {
            creativeId,
            totalScore: qualityEval.totalScore,
            relevanceScore: qualityEval.relevanceScore,
            accuracyScore: qualityEval.accuracyScore,
            visualScore: qualityEval.visualScore,
            copyScore: qualityEval.copyScore,
            keywordScore: qualityEval.keywordScore,
            originalityScore: qualityEval.originalityScore,
            technicalScore: qualityEval.technicalScore,
            hardFails: qualityEval.hardFails,
            reasons: [
              ...qualityEval.reasons,
              selectedStock
                ? `Image mode: stock:${selectedStock.source} | Photo by ${selectedStock.photographer} (${selectedStock.license})`
                : 'Image mode: svg-fallback',
            ],
          },
          update: {
            totalScore: qualityEval.totalScore,
            relevanceScore: qualityEval.relevanceScore,
            accuracyScore: qualityEval.accuracyScore,
            visualScore: qualityEval.visualScore,
            copyScore: qualityEval.copyScore,
            keywordScore: qualityEval.keywordScore,
            originalityScore: qualityEval.originalityScore,
            technicalScore: qualityEval.technicalScore,
            hardFails: qualityEval.hardFails,
            reasons: [
              ...qualityEval.reasons,
              selectedStock
                ? `Image mode: stock:${selectedStock.source} | Photo by ${selectedStock.photographer} (${selectedStock.license})`
                : 'Image mode: svg-fallback',
            ],
          },
        });
        await tx.mediaAsset.create({
          data: {
            creativeId,
            storageKey: `creatives/${folder}/${regenKey}`,
            publicUrl,
            mimeType: 'image/png',
            fileSize: renderResult.fileSize,
            width: renderResult.width,
            height: renderResult.height,
            sha256Hash,
            phash,
          },
        });
        await tx.auditLog.create({
          data: {
            userId: existing.campaign.userId,
            action: 'CREATIVE_REGENERATED',
            resourceType: 'CREATIVE',
            resourceId: creativeId,
            diffJson: { previousTemplate: existing.templateId, nextTemplate: nextTemplate.id, phash },
          },
        });
      });

      return { regenerated: true, creativeId };
    } catch (regenErr) {
      await Promise.allSettled([unlink(outputFilePath), unlink(thumbFilePath)]);
      throw regenErr;
    }
  }

  /**
   * Scans creatives stuck in REGENERATE_REQUIRED (e.g. queued while Redis was offline) and regenerates them.
   */
  public async processDueRegenerations(limit = 5, campaignId?: string): Promise<number> {
    const due = await prisma.pinCreative.findMany({
      where: {
        status: PinStatus.REGENERATE_REQUIRED,
        ...(campaignId ? { campaignId } : {}),
      },
      orderBy: { updatedAt: 'asc' },
      take: limit,
      select: { id: true },
    });
    let count = 0;
    for (let i = 0; i < due.length; i += 2) {
      const slice = due.slice(i, i + 2);
      const settled = await Promise.allSettled(slice.map((item) => this.regenerateCreativeById(item.id)));
      for (const r of settled) {
        if (r.status === 'fulfilled' && r.value.regenerated) {
          count++;
        } else if (r.status === 'rejected') {
          console.warn('[GenerationWorker] Regeneration failed:', r.reason?.message || r.reason);
        }
      }
    }
    return count;
  }
}
