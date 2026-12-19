import { Worker, Job, Queue } from 'bullmq';
import { prisma, PinStatus, BatchStatus, ApprovalMode } from '@pinpilot/database';
import { BulkTopicIdeator, evaluateQualityGate, GeneratedConcept, stockPhotoService } from '@pinpilot/ai';
import { loadRootEnv, resolveUploadsDir, getRedisConnectionOptions } from '@pinpilot/config';
import { renderPinToFile, PIN_TEMPLATES } from '@pinpilot/pin-render';
import { Redis } from 'ioredis';
import path from 'node:path';
import crypto from 'node:crypto';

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
    workerRedisClient.on('error', () => {});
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

    this.worker = new Worker<GenerationJobData>(
      GENERATION_QUEUE_NAME,
      async (job: Job<GenerationJobData>) => {
        return await this.processBatchJob(job);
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
    const data = job.data;
    const { batchId, campaignId, userId, requestedCount } = data;

    console.log(`[GenerationWorker] Processing batch ${batchId} for campaign ${campaignId}. Target: ${requestedCount} pins.`);

    // 1. Mark batch as PROCESSING
    await prisma.generationBatch.update({
      where: { id: batchId },
      data: { status: BatchStatus.PROCESSING },
    });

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
              stockPhotoService.updateCredentials({
                pexelsApiKey: parsed.pexelsApiKey,
                unsplashAccessKey: parsed.unsplashAccessKey,
                pixabayApiKey: parsed.pixabayApiKey,
                flickrApiKey: parsed.flickrApiKey,
                freepikApiKey: parsed.freepikApiKey,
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
              if (typeof parsed.groqApiKey === 'string' && parsed.groqApiKey) process.env.GROQ_API_KEY = parsed.groqApiKey;
              if (typeof parsed.cerebrasApiKey === 'string' && parsed.cerebrasApiKey) process.env.CEREBRAS_API_KEY = parsed.cerebrasApiKey;
              if (typeof parsed.openrouterApiKey === 'string' && parsed.openrouterApiKey) process.env.OPENROUTER_API_KEY = parsed.openrouterApiKey;
              if (typeof parsed.geminiApiKey === 'string' && parsed.geminiApiKey) process.env.GEMINI_API_KEY = parsed.geminiApiKey;
              if (typeof parsed.openaiApiKey === 'string' && parsed.openaiApiKey) process.env.OPENAI_API_KEY = parsed.openaiApiKey;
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

      const campaignRecord = await prisma.campaign.findUnique({
        where: { id: campaignId },
        select: { approvalMode: true },
      });
      const isAutopilotCampaign = campaignRecord?.approvalMode === ApprovalMode.FULL_WORKFLOW;

      // 2. Synthesize concepts using AI engine
      const activeProvider = (data.provider || process.env.DEFAULT_TEXT_PROVIDER || 'auto') as any;
      const ideator = new BulkTopicIdeator(activeProvider);
      const ideationResult = await ideator.generateConcepts({
        topicBrief: data.topicBrief,
        nicheName: data.nicheName,
        targetAudience: data.targetAudience,
        targetKeywords: data.targetKeywords,
        destinationUrl: data.destinationUrl,
        brandVoice: data.visualStyle,
        count: requestedCount,
        provider: data.provider,
        concurrency: data.concurrency || 3,
      });

      const concepts = ideationResult.concepts;
      let generatedCount = 0;
      let failedCount = 0;

      // Base public uploads path for 1000x1500 PNG storage (canonical monorepo path)
      const storageDir = path.join(resolveUploadsDir(), 'creatives', batchId);
      const usedPhotoUrls = new Set<string>();
      const renderConcurrency = Math.min(Math.max(runtimeMaxRenders || 3, 1), 6);

      // 3. Process concepts with controlled Sharp rendering concurrency and photo deduplication
      for (let i = 0; i < concepts.length; i += renderConcurrency) {
        const chunk = concepts.slice(i, i + renderConcurrency);

        await Promise.all(
          chunk.map(async (concept, chunkIdx) => {
            const globalIdx = i + chunkIdx;
            const template = PIN_TEMPLATES[globalIdx % PIN_TEMPLATES.length];
            const creativeId = crypto.randomUUID();
            const outputFilename = `${creativeId}.png`;
            const outputFilePath = path.join(storageDir, outputFilename);
            const publicUrl = `/uploads/creatives/${batchId}/${outputFilename}`;

            try {
              const renderStart = performance.now();
              // Resolve background photo: use explicit URL if provided, or query stock photo engine with deduplication
              let bgImageUrl: string | undefined = concept.visualSuggestion?.startsWith('http')
                ? concept.visualSuggestion
                : undefined;

              if (!bgImageUrl && runtimeImageSource !== 'ai') {
                try {
                  const searchQuery = concept.keywords?.[0] || data.topicBrief || concept.title;
                  const stock = await stockPhotoService.getBestPortraitPhoto(
                    searchQuery,
                    `${data.topicBrief} ${data.nicheName}`,
                    usedPhotoUrls
                  );
                  bgImageUrl = stock.portraitUrl;
                } catch (stockErr: any) {
                  console.warn(`[GenerationWorker] Stock photo fallback warning: ${stockErr.message}`);
                }
              }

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

              // Evaluate quality gate
              const qualityEval = evaluateQualityGate({
                title: concept.title,
                description: concept.description,
                destinationUrl: data.destinationUrl,
                articleText: `${concept.title} ${concept.description}`,
                primaryKeyword: concept.keywords?.[0],
                imageDimensions: { width: renderResult.width, height: renderResult.height },
                isDestinationHealthy: true,
              });

              // Compute sha256 hash
              const sha256Hash = crypto
                .createHash('sha256')
                .update(`${concept.title}-${concept.description}-${globalIdx}`)
                .digest('hex');

              // Persist PinCreative (APPROVED automatically in Mode C FULL_WORKFLOW when quality gate passes; otherwise DRAFT)
              const autoApprove =
                isAutopilotCampaign &&
                qualityEval.hardFails.length === 0 &&
                qualityEval.totalScore >= 60;
              await prisma.pinCreative.create({
                data: {
                  id: creativeId,
                  articleId: data.articleId || null,
                  campaignId,
                  batchId,
                  title: concept.title,
                  description: concept.description,
                  destinationUrl: data.destinationUrl,
                  templateId: template.id,
                  imageUrl: publicUrl,
                  thumbnailUrl: publicUrl,
                  status: autoApprove ? PinStatus.APPROVED : PinStatus.DRAFT,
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
                      reasons: qualityEval.reasons,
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
                    },
                  },
                },
              });

              generatedCount++;
            } catch (itemErr: any) {
              console.warn(`[GenerationWorker] Failed generating creative #${globalIdx}:`, itemErr.message);
              failedCount++;
            }
          })
        );

        // Update BullMQ job progress percentage
        if (job.updateProgress) {
          const completedSoFar = Math.min(i + renderConcurrency, concepts.length);
          const progressPct = Math.floor((completedSoFar / concepts.length) * 100);
          await job.updateProgress(progressPct);
        }
      }

      // 4. Update GenerationBatch as COMPLETED (or PARTIALLY_FAILED)
      const finalStatus = failedCount === 0 ? BatchStatus.COMPLETED : BatchStatus.PARTIALLY_FAILED;
      await prisma.generationBatch.update({
        where: { id: batchId },
        data: {
          status: finalStatus,
          generatedCount,
          failedCount,
          tokenCostUsd: ideationResult.totalTokenCostUsd,
          imageCostUsd: 0.0, // Token costs accounted; local PNG composites free
        },
      });

      // 5. Audit Log
      await prisma.auditLog.create({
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

      return {
        batchId,
        generatedCount,
        tokenCostUsd: ideationResult.totalTokenCostUsd,
      };
    } catch (err: any) {
      console.error(`[GenerationWorker] Fatal error processing batch ${batchId}:`, err);

      await prisma.generationBatch.update({
        where: { id: batchId },
        data: {
          status: BatchStatus.FAILED,
          errorDetails: err.message || 'Unknown batch error',
        },
      });

      throw err;
    }
  }
}
