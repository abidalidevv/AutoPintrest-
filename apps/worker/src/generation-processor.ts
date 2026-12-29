import { Worker, Job, Queue } from 'bullmq';
import { prisma, eligibleForCampaign, lockOwner, type Prisma, PinStatus, BatchStatus } from '@pinpilot/database';
import {
  BulkTopicIdeator,
  evaluateQualityGate,
  sanitizeEditorialCopy,
  normalizeCopySignature,
  normalizeHookSignature,
  GeneratedConcept,
  stockPhotoService,
} from '@pinpilot/ai';
import { readPrivateSettings, loadRootEnv, PinStorage, getRedisConnectionOptions } from '@pinpilot/config';
import {
  renderPinToFile,
  renderPinThumbnailFromPng,
  renderPinMobilePreviewFromPng,
  computePerceptualHash,
  PIN_TEMPLATES,
  EDITORIAL_LAYOUTS,
  selectCompatibleEditorialLayout,
} from '@pinpilot/pin-render';
import { Redis } from 'ioredis';
import path from 'node:path';
import crypto from 'node:crypto';
import { mkdir, readFile, statfs, unlink } from 'node:fs/promises';

loadRootEnv();
// Use single-image layouts when no evidence for a comparison or a list is available.
const SINGLE_IMAGE = PIN_TEMPLATES.filter(t => ['headline-hero', 'editorial-magazine', 'minimalist-typography'].includes(t.id));
function designFor(domain: string, hasImage: boolean, offset: number) {
  let garden = false;
  try { garden = new URL(domain).hostname.replace(/^www\./, '') === 'gardencrafted.online'; } catch { }
  if (garden && hasImage) return EDITORIAL_LAYOUTS[offset % EDITORIAL_LAYOUTS.length]!;
  return SINGLE_IMAGE[offset % SINGLE_IMAGE.length]!.id;
}

const RUNTIME_SETTINGS_REDIS_KEY = 'pinpilot:runtime_settings';

async function preparePinStorage(context?: { userId: string; batchId: string }) {
  const root = new PinStorage().writeRoot();
  await mkdir(root, { recursive: true });
  const stats = await statfs(root);
  const freeMb = Number(stats.bavail) * Number(stats.bsize) / 1024 ** 2;
  const minFreeMb = Math.max(0, Number(process.env.MIN_FREE_DISK_MB ?? '50'));
  const warnFreeMb = Math.max(minFreeMb, Number(process.env.LOW_DISK_WARNING_MB ?? '1024'));
  if (freeMb < minFreeMb) {
    throw new Error(
      `INSUFFICIENT_DISK_SPACE: Only ${freeMb.toFixed(1)} MB free (minimum ${minFreeMb} MB required).`,
    );
  }
  if (freeMb < warnFreeMb) {
    console.warn(
      `[GenerationWorker] LOW_DISK_WARNING: Only ${freeMb.toFixed(1)} MB free at ${root} (warning threshold ${warnFreeMb} MB, hard stop ${minFreeMb} MB).`,
    );
    if (context?.userId && context?.batchId) {
      await prisma.auditLog
        .create({
          data: {
            userId: context.userId,
            action: 'LOW_DISK_SPACE_WARNING',
            resourceType: 'GENERATION_BATCH',
            resourceId: context.batchId,
            diffJson: {
              storageRoot: root,
              freeMb: Number(freeMb.toFixed(1)),
              warnFreeMb,
              minFreeMb,
            },
          },
        })
        .catch(() => undefined);
    }
  }
  return root;
}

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
  sourceEventId?: string;
  policyRevision?: number;
  offlineOffset?: number;
  provider?: 'offline' | 'auto' | 'groq' | 'cerebras' | 'openrouter' | 'openai' | 'gemini';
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

/**
 * Extracts 3–4 short genuine ordered steps from real article content (HTML or plain text).
 * Returns [] when no clear step list is present (never fabricates steps).
 */
export function extractStepsFromArticleText(raw: string): string[] {
  if (!raw || raw.length < 30) return [];
  const withOrderedLists = raw.replace(/<ol\b[^>]*>([\s\S]*?)<\/ol>/gi, (_all, body: string) => {
    let idx = 0;
    return body.replace(/<li\b[^>]*>/gi, () => {
      idx += 1;
      return `\n${idx}. `;
    });
  });
  const text = withOrderedLists
    .replace(/<li\b[^>]*>/gi, '\n')
    .replace(/<\/(?:li|p|h[1-6]|br)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#8217;|&#39;/g, "'");
  const matches: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const clean = line.trim();
    const m = clean.match(/^(?:\d+[\).:\-]|step\s+\d+[:.\-]|[-•*])\s+(.{8,90})$/i);
    if (m?.[1]) {
      const candidate = m[1].replace(/\s+/g, ' ').trim();
      if (!matches.some((prev) => prev.toLowerCase() === candidate.toLowerCase())) {
        matches.push(candidate);
      }
      if (matches.length >= 4) break;
    }
  }
  return matches.length >= 3 ? matches.slice(0, 4) : [];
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
    const checkSource = async (tx: Prisma.TransactionClient) => {
      if (!data.sourceEventId) return;
      await lockOwner(tx, userId);
      const event = await tx.articleVersionEvent.findFirst({
        where: {
          id: data.sourceEventId, userId, campaignId, articleId: batch.articleId!, generationBatchId: batchId,
          status: 'QUEUED', policyRevision: data.policyRevision,
          website: { isActive: true, userId },
          campaign: {
            isActive: true, userId, autoGenerateOnIngest: true, policyRevision: data.policyRevision,
            user: { isActive: true }, niche: { userId }
          },
          article: { isDeleted: false, removedAt: null, healthStatus: { in: ['HEALTHY', 'UNCHECKED'] } },
        },
        include: { article: true, campaign: true, articleVersion: true },
      });
      if (!event || event.article.websiteId !== event.websiteId || event.campaign.websiteId !== event.websiteId ||
        event.articleVersion.articleId !== event.articleId || event.articleVersion.content !== event.article.content ||
        event.articleVersion.title !== event.article.title || !eligibleForCampaign(event.article, event.campaign)) {
        throw new Error('Source article or automation policy is no longer eligible.');
      }
    };
    const heartbeat = setInterval(() => {
      void prisma.generationBatch.updateMany({ where: owned(), data: lease() })
        .catch(() => console.warn('[GenerationWorker] Lease renewal unavailable.'));
    }, 30000);
    heartbeat.unref();

    try {
      if (data.sourceEventId) await prisma.$transaction(checkSource);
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
      const uploadsRoot = await preparePinStorage({ userId, batchId });

      const rawBudget = process.env.MONTHLY_AI_BUDGET_USD;
      const monthlyBudget = rawBudget !== undefined && rawBudget.trim() !== '' && Number.isFinite(Number(rawBudget))
        ? Number(rawBudget)
        : 50;
      const activeProvider = (data.provider || process.env.DEFAULT_TEXT_PROVIDER || 'auto') as any;
      const isOfflineMode = activeProvider === 'offline';
      const monthStart = new Date();
      monthStart.setUTCDate(1);
      monthStart.setUTCHours(0, 0, 0, 0);
      const spendAgg = await prisma.generationBatch.aggregate({
        where: { userId, id: { not: batchId }, createdAt: { gte: monthStart } },
        _sum: { tokenCostUsd: true, imageCostUsd: true },
      });
      const spentThisMonth = Number(spendAgg._sum.tokenCostUsd || 0) + Number(spendAgg._sum.imageCostUsd || 0);
      if (!isOfflineMode && (monthlyBudget <= 0 || spentThisMonth >= monthlyBudget)) {
        throw new Error(
          `MONTHLY_BUDGET_EXCEEDED: Spend $${spentThisMonth.toFixed(4)} reached monthly cap $${monthlyBudget.toFixed(2)}.`,
        );
      }

      // 2. Synthesize concepts using AI engine (never incur paid calls when monthlyBudget <= 0 or provider=offline)
      const effectiveProvider = monthlyBudget <= 0 ? 'offline' : activeProvider;
      const ideator = new BulkTopicIdeator(effectiveProvider);
      const ideationResult = (batch.conceptPlan as unknown as Awaited<ReturnType<typeof ideator.generateConcepts>> | null)
        ?? await ideator.generateConcepts({
          topicBrief: data.topicBrief,
          nicheName: data.nicheName,
          targetAudience: data.targetAudience,
          targetKeywords: data.targetKeywords,
          destinationUrl: data.destinationUrl,
          brandVoice: data.visualStyle,
          count: requestedCount,
          offlineOffset: data.offlineOffset,
          provider: effectiveProvider,
          allowFailover: monthlyBudget <= 0 ? false : data.allowFailover,
          concurrency: data.concurrency || 3,
        });

      const resolvedTokenCost = effectiveProvider === 'offline' ? 0 : ideationResult.totalTokenCostUsd;

      if (!batch.conceptPlan) await prisma.generationBatch.update({
        where: owned(), data: {
          conceptPlan: JSON.parse(JSON.stringify(ideationResult)),
          tokenCostUsd: resolvedTokenCost,
          reservedCostUsd: 0,
          ...lease()
        },
      });
      const concepts = ideationResult.concepts;
      let generatedCount = finished.size;
      let failedCount = 0;

      // Ground quality evaluation in real article content & historical campaign creatives (cross-batch dedup)
      const sourceArticle = data.articleId
        ? await prisma.article.findUnique({
          where: { id: data.articleId },
          select: { id: true, title: true, excerpt: true, content: true, featuredImage: true, healthStatus: true },
        })
        : null;
      const campaignSite = await prisma.campaign.findUnique({
        where: { id: campaignId },
        select: {
          website: {
            select: {
              name: true,
              brandPrimaryColor: true,
              brandSecondaryColor: true,
              brandSurfaceColor: true,
              brandAccentColor: true,
              brandFontSans: true,
              brandFontSerif: true,
              brandLogoUrl: true,
              preferredLayouts: true,
              cropPosition: true,
            },
          },
        },
      });
      const siteBrand = campaignSite?.website;
      const articleText = sourceArticle
        ? `${sourceArticle.title} ${sourceArticle.excerpt ?? ''} ${sourceArticle.content}`.trim()
        : `${data.topicBrief} ${(data.targetKeywords || []).join(' ')}`.trim();
      const isDestinationHealthy = sourceArticle
        ? !['BROKEN', 'ERROR', 'HTTP_404', 'NOINDEX'].includes(sourceArticle.healthStatus)
        : true;

      const priorCreatives = await prisma.pinCreative.findMany({
        where: { campaignId, batchId: { not: batchId } },
        orderBy: { createdAt: 'desc' },
        take: 2000,
        select: {
          title: true,
          mediaAssets: { select: { phash: true, sourceUrl: true } },
        },
      });
      const templateSeed = data.sourceEventId ? crypto.createHash('sha256').update(data.topicBrief).digest().readUInt32BE(4) : 0;
      const seenTitles = new Set<string>();
      const seenHooks = new Set<string>();
      const seenSourceUrls = new Set<string>();
      const seenPhashes: string[] = [];
      for (const prev of priorCreatives) {
        seenTitles.add(normalizeCopySignature(prev.title));
        const hk = normalizeHookSignature(prev.title);
        if (hk) seenHooks.add(hk);
        for (const ma of prev.mediaAssets) {
          if (ma.phash) seenPhashes.push(ma.phash);
          if (ma.sourceUrl) seenSourceUrls.add(ma.sourceUrl);
        }
      }
      const batchCounts = { accepted: 0, held: 0, duplicate: 0, rejected: 0 };
      const batchOutcomes: Array<{ outcome: 'ACCEPTED' | 'HELD' | 'DUPLICATE' | 'REJECTED' }> = [];

      // Base public uploads path for 1000x1500 PNG storage (canonical monorepo path)
      const storageDir = path.join(uploadsRoot, 'creatives', batchId);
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
            const designOffset = templateSeed + globalIdx + (data.offlineOffset ?? 0);
            const creativeId = crypto.randomUUID();
            const outputFilename = `${creativeId}.png`;
            const thumbFilename = `${creativeId}-thumb.png`;
            const mobileFilename = `${creativeId}-mobile.png`;
            const outputFilePath = path.join(storageDir, outputFilename);
            const thumbFilePath = path.join(storageDir, thumbFilename);
            const mobileFilePath = path.join(storageDir, mobileFilename);
            const publicUrl = `/uploads/creatives/${batchId}/${outputFilename}`;
            const thumbUrl = `/uploads/creatives/${batchId}/${thumbFilename}`;

            try {
              const renderStart = performance.now();
              // Resolve background photo: prefer verified article image first, then explicit URL, then stock photo engine
              let usedArticlePhoto = false;
              let bgImageUrl: string | undefined;
              if (
                globalIdx === 0 &&
                sourceArticle?.featuredImage?.startsWith('http') &&
                !usedPhotoUrls.has(sourceArticle.featuredImage)
              ) {
                bgImageUrl = sourceArticle.featuredImage;
                usedPhotoUrls.add(bgImageUrl);
                usedArticlePhoto = true;
              } else if (concept.visualSuggestion?.startsWith('http')) {
                bgImageUrl = concept.visualSuggestion;
              }
              let selectedStock: Awaited<ReturnType<typeof stockPhotoService.getBestPortraitPhoto>> | null = null;

              if (!bgImageUrl && runtimeImageSource !== 'ai' && runtimeImageSource !== 'svg') {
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

              let imageMode = usedArticlePhoto
                ? 'article-featured'
                : concept.visualSuggestion?.startsWith('http')
                  ? 'custom-url'
                  : selectedStock
                    ? selectedStock.source === 'curated'
                      ? 'curated-pool'
                      : `stock:${selectedStock.source}`
                    : runtimeImageSource === 'ai'
                      ? 'ai-fallback'
                      : 'svg-fallback';
              let attributionNote = usedArticlePhoto
                ? `Image mode: article-featured | Source: ${siteBrand?.name || data.brandName || 'Publisher'} (First-party article image)`
                : selectedStock
                  ? `Image mode: ${imageMode} | Photo by ${selectedStock.photographer} (${selectedStock.license})${selectedStock.attributionRequired ? ' [attribution required]' : ''}`
                  : `Image mode: ${imageMode}`;
              let altText = [
                concept.overlayHeadline || concept.title,
                selectedStock?.alt,
                selectedStock?.attributionRequired ? `Photo by ${selectedStock.photographer} (${selectedStock.license})` : undefined,
              ]
                .filter(Boolean)
                .join(' — ')
                .slice(0, 480);

              const articleSteps = sourceArticle ? extractStepsFromArticleText(sourceArticle.content) : [];
              const preferredList = siteBrand?.preferredLayouts ?? [];
              const candidatePreferred = preferredList.length > 0 ? preferredList[designOffset % preferredList.length]! : null;
              const secondaryImageUrls: string[] = [];
              if (
                bgImageUrl &&
                candidatePreferred &&
                (candidatePreferred === 'three-photo-mosaic' || candidatePreferred === 'photo-strip')
              ) {
                const needed = candidatePreferred === 'three-photo-mosaic' ? 2 : 1;
                for (let extra = 0; extra < needed; extra++) {
                  try {
                    const extraPhoto = await stockPhotoService.getBestPortraitPhoto(
                      concept.keywords?.[extra % Math.max(concept.keywords?.length || 1, 1)] || data.topicBrief || concept.title,
                      `${data.topicBrief} ${data.nicheName}`,
                      usedPhotoUrls,
                    );
                    if (extraPhoto?.portraitUrl && extraPhoto.portraitUrl !== bgImageUrl) {
                      secondaryImageUrls.push(extraPhoto.portraitUrl);
                    }
                  } catch {
                    break;
                  }
                }
              }
              const photoCount = (bgImageUrl ? 1 : 0) + secondaryImageUrls.length;
              const requestedTemplateId =
                candidatePreferred && bgImageUrl
                  ? selectCompatibleEditorialLayout(candidatePreferred, {
                    photoCount,
                    stepCount: articleSteps.length,
                    beforeAfterEvidence: false,
                    preferredLayouts: preferredList,
                  }).layout
                  : designFor(data.destinationUrl, !!bgImageUrl, designOffset);
              const templateId = requestedTemplateId;
              const siteBrandColors =
                siteBrand?.brandSecondaryColor && siteBrand?.brandSurfaceColor
                  ? [siteBrand.brandSecondaryColor, siteBrand.brandSurfaceColor]
                  : siteBrand?.brandPrimaryColor && siteBrand?.brandSurfaceColor
                    ? [siteBrand.brandPrimaryColor, siteBrand.brandSurfaceColor]
                    : data.brandColors;
              // Render actual 1000 x 1500 PNG image file with photo background and typography overlay
              const renderInput = {
                templateId,
                headline: concept.overlayHeadline,
                subtitle: concept.overlaySubtitle,
                domain: data.destinationUrl,
                brandName: siteBrand?.name || data.brandName || data.nicheName,
                brandColors: siteBrandColors,
                brandAccentColor: siteBrand?.brandAccentColor || undefined,
                brandFontSans: siteBrand?.brandFontSans || undefined,
                brandFontSerif: siteBrand?.brandFontSerif || undefined,
                brandLogoUrl: siteBrand?.brandLogoUrl || data.brandLogoUrl,
                cropPosition: (siteBrand?.cropPosition as any) || 'attention',
                imageUrl: bgImageUrl,
                secondaryImageUrls: secondaryImageUrls.length > 0 ? secondaryImageUrls : undefined,
                steps: articleSteps.length >= 3 ? articleSteps : undefined,
                stripCaptions: secondaryImageUrls.length > 0 && articleSteps.length >= 2 ? articleSteps : undefined,
              };
              let renderResult: Awaited<ReturnType<typeof renderPinToFile>>;
              try {
                renderResult = await renderPinToFile(renderInput, outputFilePath);
              } catch (firstRenderErr: any) {
                if (
                  runtimeImageSource === 'auto' &&
                  selectedStock?.source !== 'curated' &&
                  /needs a verified image|high-resolution still/i.test(String(firstRenderErr?.message || ''))
                ) {
                  const curatedRetry = await stockPhotoService.searchPortraitPhotos(
                    `${data.topicBrief} ${data.nicheName} ${(data.targetKeywords || []).join(' ')}`.trim(),
                    { provider: 'curated', perPage: 10, skipCache: true },
                  );
                  const altCurated = curatedRetry.find((c) => !usedPhotoUrls.has(c.portraitUrl)) || curatedRetry[0];
                  if (altCurated?.portraitUrl) {
                    usedPhotoUrls.add(altCurated.portraitUrl);
                    usedArticlePhoto = false;
                    selectedStock = altCurated;
                    bgImageUrl = altCurated.portraitUrl;
                    imageMode = 'curated-pool';
                    attributionNote = `Image mode: curated-pool (retry fallback) | Photo by ${altCurated.photographer} (${altCurated.license})${altCurated.attributionRequired ? ' [attribution required]' : ''}`;
                    altText = [
                      concept.overlayHeadline || concept.title,
                      altCurated.alt,
                      altCurated.attributionRequired ? `Photo by ${altCurated.photographer} (${altCurated.license})` : undefined,
                    ]
                      .filter(Boolean)
                      .join(' — ')
                      .slice(0, 480);
                    renderResult = await renderPinToFile({ ...renderInput, imageUrl: bgImageUrl }, outputFilePath);
                  } else {
                    throw firstRenderErr;
                  }
                } else {
                  throw firstRenderErr;
                }
              }

              const renderDuration = performance.now() - renderStart;
              stockPhotoService.recordRenderMetrics(renderDuration);

              // Compute SHA-256 and perceptual dHash for visual duplicate prevention + render 300x450 thumbnail & 160x240 mobile preview
              const pngBuffer = await readFile(outputFilePath);
              await renderPinThumbnailFromPng(pngBuffer, thumbFilePath).catch(() => { });
              await renderPinMobilePreviewFromPng(pngBuffer, mobileFilePath).catch(() => { });
              const sha256Hash = crypto.createHash('sha256').update(pngBuffer).digest('hex');
              const phash = await computePerceptualHash(pngBuffer);

              const normalizedSig = normalizeCopySignature(concept.title);
              const isDuplicateText = Boolean(normalizedSig && seenTitles.has(normalizedSig));
              if (normalizedSig) seenTitles.add(normalizedSig);

              const hookSig = normalizeHookSignature(concept.title);
              const isDuplicateHook = Boolean(hookSig && seenHooks.has(hookSig));
              if (hookSig) seenHooks.add(hookSig);

              const isDuplicateSourcePhoto = Boolean(selectedStock?.url && seenSourceUrls.has(selectedStock.url));
              if (selectedStock?.url) seenSourceUrls.add(selectedStock.url);

              const isDuplicateImage = seenPhashes.some((prev) => hammingDistanceHex(prev, phash) <= 5);
              seenPhashes.push(phash);

              const cleanedTitle = sanitizeEditorialCopy(concept.title);
              const cleanedDescription = sanitizeEditorialCopy(concept.description);

              // Evaluate quality gate against real article copy, stock relevance, & duplicate signals
              const qualityEval = evaluateQualityGate(
                {
                  title: cleanedTitle,
                  description: cleanedDescription,
                  overlayHeadline: concept.overlayHeadline,
                  overlaySubtitle: concept.overlaySubtitle,
                  destinationUrl: data.destinationUrl,
                  articleText,
                  primaryKeyword: concept.keywords?.[0],
                  stockImageAlt: selectedStock?.alt,
                  sourcePhotoUrl: selectedStock?.url ?? bgImageUrl,
                  imageDimensions: { width: renderResult.width, height: renderResult.height },
                  isDestinationHealthy,
                  isDuplicateImage,
                  isDuplicateText,
                  isDuplicateHook,
                  isDuplicateSourcePhoto,
                },
                data.qualityThreshold ?? 80,
              );

              batchOutcomes.push({ outcome: qualityEval.outcome });
              if (qualityEval.outcome === 'DUPLICATE') batchCounts.duplicate++;
              else if (qualityEval.outcome === 'REJECTED') batchCounts.rejected++;
              else if (qualityEval.outcome === 'HELD') batchCounts.held++;
              else batchCounts.accepted++;

              const initialStatus = qualityEval.hardFails.length > 0 ? PinStatus.NEEDS_REVIEW : PinStatus.DRAFT;
              const holdSummary =
                qualityEval.remediations.length > 0
                  ? qualityEval.remediations.map((r) => `${r.reason} Fix: ${r.remediation}`).join(' | ')
                  : null;

              // The sandbox may simulate eligible drafts. Live publishing still needs review.
              const checkedAt = new Date();
              await prisma.$transaction(async tx => {
                await checkSource(tx);
                await tx.generationBatch.update({ where: owned(), data: { generatedCount: { increment: 1 }, ...lease() } });
                await tx.pinCreative.create({
                  data: {
                    id: creativeId,
                    articleId: data.articleId || null,
                    campaignId,
                    batchId, batchIndex: globalIdx,
                    title: cleanedTitle,
                    description: cleanedDescription,
                    altText,
                    destinationUrl: data.destinationUrl,
                    templateId,
                    imageUrl: publicUrl,
                    thumbnailUrl: thumbUrl,
                    status: initialStatus,
                    rejectionReason: initialStatus === PinStatus.NEEDS_REVIEW ? holdSummary : null,
                    updatedAt: checkedAt,
                    qualityScore: qualityEval.totalScore,
                    qualityCheck: {
                      create: {
                        checkedAt,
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
                          ...qualityEval.remediations.map((r) => `Remediation [${r.code}]: ${r.remediation}`),
                          attributionNote,
                        ],
                      },
                    },
                    mediaAssets: {
                      create: {
                        // This marker can authorize an offline exercise only.
                        rightsForSimulation: usedArticlePhoto || imageMode === 'svg-fallback' || !!(selectedStock &&
                          !selectedStock.attributionRequired && ['PublicDomain', 'Pexels', 'Pixabay', 'Unsplash'].includes(selectedStock.license)),
                        storageKey: `creatives/${batchId}/${outputFilename}`,
                        publicUrl,
                        mimeType: 'image/png',
                        fileSize: renderResult.fileSize,
                        width: renderResult.width,
                        height: renderResult.height,
                        sha256Hash,
                        phash,
                        sourceProvider: usedArticlePhoto ? 'article' : (selectedStock?.source || imageMode),
                        sourceUrl: usedArticlePhoto ? sourceArticle?.featuredImage : (selectedStock?.url || bgImageUrl || null),
                        photographer: usedArticlePhoto ? (siteBrand?.name || 'Publisher') : (selectedStock?.photographer || null),
                        licenseName: usedArticlePhoto ? 'First-party article image' : (selectedStock?.license || (imageMode === 'svg-fallback' ? 'Vector Render' : null)),
                        attributionRequired: usedArticlePhoto ? false : Boolean(selectedStock?.attributionRequired),
                        creditText: attributionNote,
                        rightsVerified: usedArticlePhoto || Boolean(selectedStock?.license),
                      },
                    },
                  },
                });
              });

              generatedCount++;
            } catch (itemErr: any) {
              await Promise.allSettled([unlink(outputFilePath), unlink(thumbFilePath), unlink(mobileFilePath)]);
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
            tokenCostUsd: resolvedTokenCost,
            imageCostUsd: 0.0, // Token costs accounted; local PNG composites free
            reservedCostUsd: 0.0,
          },
        });

        if (data.sourceEventId) await tx.articleVersionEvent.update({
          where: { id: data.sourceEventId, generationBatchId: batchId, status: 'QUEUED' },
          data: { status: finalStatus },
        });
        await tx.costRecord.create({
          data: {
            articleId: data.articleId || null,
            recordType: 'TEXT_IDEATION',
            provider: effectiveProvider === 'offline' ? 'offline' : (ideationResult.provider || activeProvider),
            model: ideationResult.model || 'offline-engine',
            estimatedCost: resolvedTokenCost,
          },
        });

        const reconciledTotal =
          batchCounts.accepted + batchCounts.held + batchCounts.duplicate + batchCounts.rejected;
        const reconciledValid = reconciledTotal === batchOutcomes.length;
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
              accepted: batchCounts.accepted,
              held: batchCounts.held,
              duplicate: batchCounts.duplicate,
              rejected: batchCounts.rejected,
              reconciledValid,
              reconciledTotal,
              tokenCostUsd: resolvedTokenCost,
            },
          },
        });
      });

      return {
        batchId,
        generatedCount,
        tokenCostUsd: resolvedTokenCost,
      };
    } catch (err: any) {
      console.error(`[GenerationWorker] Fatal error processing batch ${batchId}:`, err);

      const failed = await prisma.generationBatch.updateMany({
        where: owned(),
        data: {
          leaseOwner: null, leaseUntil: null,
          reservedCostUsd: 0.0,
          status: BatchStatus.FAILED,
          errorDetails: err.message || 'Unknown batch error',
        },
      });

      if (failed.count && data.sourceEventId) await prisma.articleVersionEvent.updateMany({
        where: { id: data.sourceEventId, generationBatchId: batchId, status: 'QUEUED' }, data: { status: 'FAILED' },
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

    const uploadsRoot = await preparePinStorage();
    const oldIdx = Math.max(SINGLE_IMAGE.findIndex(t => t.id === existing.templateId), EDITORIAL_LAYOUTS.findIndex(t => t === existing.templateId));
    const ideator = new BulkTopicIdeator((process.env.DEFAULT_TEXT_PROVIDER || 'auto') as any);
    const topicBrief = existing.article?.title || existing.campaign.topicBrief || existing.title;
    const result = await ideator.generateConcepts({
      topicBrief,
      nicheName: existing.campaign.niche.name,
      targetAudience: existing.campaign.audienceInstructions || undefined,
      targetKeywords: existing.campaign.targetKeywords,
      destinationUrl: existing.destinationUrl,
      brandVoice: existing.campaign.visualStyle || undefined,
      count: 3,
      offlineOffset: Math.max(1, oldIdx + 2),
      concurrency: 1,
    });

    const oldHook = normalizeHookSignature(existing.title);
    const concept =
      result.concepts.find(
        (c) =>
          c.title.trim().toLowerCase() !== existing.title.trim().toLowerCase() &&
          normalizeHookSignature(c.title) !== oldHook,
      ) ||
      result.concepts.find((c) => c.title.trim().toLowerCase() !== existing.title.trim().toLowerCase()) ||
      result.concepts[0];
    if (!concept) {
      throw new Error(`Unable to generate replacement concept for creative ${creativeId}`);
    }

    const usedUrls = new Set<string>(
      existing.mediaAssets
        .flatMap((m) => [m.publicUrl, (m as any).sourceUrl])
        .filter((u): u is string => Boolean(u)),
    );
    let selectedStock: Awaited<ReturnType<typeof stockPhotoService.getBestPortraitPhoto>> | null = null;
    try {
      selectedStock = await stockPhotoService.getBestPortraitPhoto(
        concept.keywords?.[0] || topicBrief,
        existing.campaign.niche.name,
        usedUrls,
      );
    } catch { }

    const nextTemplate = { id: designFor(existing.destinationUrl, !!selectedStock?.portraitUrl, oldIdx + 1) };
    const regenBase = `${creativeId}-regen-${crypto.randomBytes(4).toString('hex')}`;
    const regenKey = `${regenBase}.png`;
    const regenThumbKey = `${regenBase}-thumb.png`;
    const folder = existing.batchId || 'regenerated';
    const outputFilePath = path.join(uploadsRoot, 'creatives', folder, regenKey);
    const thumbFilePath = path.join(uploadsRoot, 'creatives', folder, regenThumbKey);
    const publicUrl = `/uploads/creatives/${folder}/${regenKey}`;
    const thumbUrl = `/uploads/creatives/${folder}/${regenThumbKey}`;

    try {
      const site = existing.campaign.website;
      const regenBrandColors =
        site?.brandSecondaryColor && site?.brandSurfaceColor
          ? [site.brandSecondaryColor, site.brandSurfaceColor]
          : site?.brandPrimaryColor && site?.brandSurfaceColor
            ? [site.brandPrimaryColor, site.brandSurfaceColor]
            : existing.campaign.brandColors;
      const regenRenderInput = {
        templateId: nextTemplate.id,
        headline: concept.overlayHeadline,
        subtitle: concept.overlaySubtitle,
        domain: existing.destinationUrl,
        brandName: site?.name || existing.campaign.niche.name,
        brandColors: regenBrandColors,
        brandAccentColor: site?.brandAccentColor || undefined,
        brandFontSans: site?.brandFontSans || undefined,
        brandFontSerif: site?.brandFontSerif || undefined,
        brandLogoUrl: site?.brandLogoUrl || existing.campaign.brandLogoUrl || undefined,
        cropPosition: (site?.cropPosition as any) || 'attention',
        imageUrl: selectedStock?.portraitUrl,
      };
      let renderResult: Awaited<ReturnType<typeof renderPinToFile>>;
      try {
        renderResult = await renderPinToFile(regenRenderInput, outputFilePath);
      } catch (firstErr: any) {
        if (
          selectedStock?.source !== 'curated' &&
          /needs a verified image|high-resolution still/i.test(String(firstErr?.message || ''))
        ) {
          const curatedRetry = await stockPhotoService.searchPortraitPhotos(
            `${topicBrief} ${existing.campaign.niche.name}`.trim(),
            { provider: 'curated', perPage: 10, skipCache: true },
          );
          const altCurated = curatedRetry.find((c) => !usedUrls.has(c.portraitUrl)) || curatedRetry[0];
          if (altCurated?.portraitUrl) {
            selectedStock = altCurated;
            renderResult = await renderPinToFile({ ...regenRenderInput, imageUrl: altCurated.portraitUrl }, outputFilePath);
          } else {
            throw firstErr;
          }
        } else {
          throw firstErr;
        }
      }

      const pngBuffer = await readFile(outputFilePath);
      const renderedThumb = await renderPinThumbnailFromPng(pngBuffer, thumbFilePath).then(() => true).catch(() => false);
      const sha256Hash = crypto.createHash('sha256').update(pngBuffer).digest('hex');
      const phash = await computePerceptualHash(pngBuffer);
      const articleText = existing.article
        ? `${existing.article.title} ${existing.article.excerpt ?? ''} ${existing.article.content}`
        : topicBrief;

      const isDestinationHealthy = existing.article
        ? !['BROKEN', 'ERROR', 'HTTP_404', 'NOINDEX'].includes(existing.article.healthStatus) && !existing.article.removedAt
        : true;
      const priorPhashes = existing.mediaAssets.map((m) => m.phash).filter((p): p is string => Boolean(p));
      const isDuplicateImage = priorPhashes.some((prev) => hammingDistanceHex(prev, phash) <= 5);
      const isDuplicateText = normalizeCopySignature(concept.title) === normalizeCopySignature(existing.title);
      const isDuplicateHook = normalizeHookSignature(concept.title) === normalizeHookSignature(existing.title);
      const cleanedTitle = sanitizeEditorialCopy(concept.title);
      const cleanedDescription = sanitizeEditorialCopy(concept.description);

      const qualityEval = evaluateQualityGate(
        {
          title: cleanedTitle,
          description: cleanedDescription,
          overlayHeadline: concept.overlayHeadline,
          overlaySubtitle: concept.overlaySubtitle,
          destinationUrl: existing.destinationUrl,
          articleText,
          primaryKeyword: concept.keywords?.[0],
          stockImageAlt: selectedStock?.alt,
          sourcePhotoUrl: selectedStock?.url,
          imageDimensions: { width: renderResult.width, height: renderResult.height },
          isDestinationHealthy,
          isDuplicateImage,
          isDuplicateText,
          isDuplicateHook,
        },
        existing.campaign.qualityThreshold || 80,
      );

      const holdSummary =
        qualityEval.remediations.length > 0
          ? qualityEval.remediations.map((r) => `${r.reason} Fix: ${r.remediation}`).join(' | ')
          : null;

      const altText = [
        concept.overlayHeadline || cleanedTitle,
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
            title: cleanedTitle,
            description: cleanedDescription,
            altText,
            templateId: nextTemplate.id,
            imageUrl: publicUrl,
            thumbnailUrl: renderedThumb ? thumbUrl : publicUrl,
            qualityScore: qualityEval.totalScore,
            status: qualityEval.hardFails.length > 0 ? PinStatus.NEEDS_REVIEW : PinStatus.DRAFT,
            rejectionReason: qualityEval.hardFails.length > 0 ? holdSummary : null,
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
              ...qualityEval.remediations.map((r) => `Remediation [${r.code}]: ${r.remediation}`),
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
              ...qualityEval.remediations.map((r) => `Remediation [${r.code}]: ${r.remediation}`),
              selectedStock
                ? `Image mode: stock:${selectedStock.source} | Photo by ${selectedStock.photographer} (${selectedStock.license})`
                : 'Image mode: svg-fallback',
            ],
          },
        });
        const regenImageMode = selectedStock
          ? selectedStock.source === 'curated'
            ? 'curated-pool'
            : `stock:${selectedStock.source}`
          : 'svg-fallback';
        const regenCredit = selectedStock
          ? `Image mode: ${regenImageMode} | Photo by ${selectedStock.photographer} (${selectedStock.license})${selectedStock.attributionRequired ? ' [attribution required]' : ''}`
          : `Image mode: ${regenImageMode}`;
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
            sourceProvider: selectedStock?.source || regenImageMode,
            sourceUrl: selectedStock?.url || selectedStock?.portraitUrl || null,
            photographer: selectedStock?.photographer || null,
            licenseName: selectedStock?.license || (regenImageMode === 'svg-fallback' ? 'Vector Render' : null),
            attributionRequired: Boolean(selectedStock?.attributionRequired),
            creditText: regenCredit,
            rightsVerified: Boolean(selectedStock?.license),
            rightsForSimulation:
              regenImageMode === 'svg-fallback' ||
              Boolean(
                selectedStock &&
                !selectedStock.attributionRequired &&
                ['PublicDomain', 'Pexels', 'Pixabay', 'Unsplash'].includes(selectedStock.license),
              ),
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
