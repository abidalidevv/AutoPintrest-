import { randomUUID, createHash } from 'node:crypto';
import type { Article, Campaign, Prisma, PrismaClient, Website } from '@prisma/client';
import { lockOwner } from './reservations.js';
import { matchesWebsite } from './dispatch.js';

type Tx = Prisma.TransactionClient;
export type IngestSettings = Pick<
  Campaign,
  'eligibleCategories' | 'ingestStartDate' | 'ingestTargetCount' | 'ingestChunkSize' | 'backfillMode'
>;
type Candidate = {
  legacyContent?: string;
  canonicalUrl: string;
  title: string;
  content: string;
  excerpt: string;
  publishDate?: Date | null;
  featuredImage?: string | null;
  categories?: string[];
  healthStatus?: string;
  source?: 'wp' | 'html' | 'rss';
  author?: string | null;
};
type Discovery = {
  items: Candidate[];
  partialCursor: number | null;
  wpComplete: boolean;
  sitemapOffset: number;
  singleImport?: boolean;
};

export function eligibleForCampaign(
  a: Pick<Article, 'publishDate' | 'categories' | 'createdAt'>,
  c: IngestSettings,
) {
  if (c.ingestStartDate && (a.publishDate ?? a.createdAt) < c.ingestStartDate) return false;
  const terms = new Set(a.categories.map((v) => v.trim().toLowerCase()));
  return !c.eligibleCategories.length || c.eligibleCategories.some((v) => terms.has(v.trim().toLowerCase()));
}

export function ingestChunks(c: IngestSettings) {
  const cap = Math.min(200, Number(process.env.MAX_BATCH_SIZE) || 200);
  const size = Math.max(1, Math.min(c.ingestChunkSize, cap));
  return Array.from({ length: Math.ceil(c.ingestTargetCount / size) }, (_, i) =>
    Math.min(size, c.ingestTargetCount - i * size),
  );
}

async function emit(tx: Tx, article: Article, versionId: string, campaigns: Campaign[], eventType: string) {
  const data = campaigns
    .filter((c) => eligibleForCampaign(article, c))
    .flatMap((c) =>
      ingestChunks(c).map((targetCount, chunkIndex) => ({
        userId: c.userId,
        websiteId: c.websiteId,
        articleId: article.id,
        articleVersionId: versionId,
        campaignId: c.id,
        policyRevision: c.policyRevision,
        chunkIndex,
        eventType,
        targetCount,
      })),
    );
  if (data.length) await tx.articleVersionEvent.createMany({ data, skipDuplicates: true });
}

async function invalidate(tx: Tx, articleId: string, reason: string) {
  await tx.articleVersionEvent.updateMany({
    where: { articleId, status: { in: ['PENDING', 'QUEUED', 'HELD_CAP'] } },
    data: { status: 'SUPERSEDED' },
  });
  await tx.generationBatch.updateMany({
    where: { articleId, status: { in: ['QUEUED', 'PROCESSING'] } },
    data: { status: 'CANCELLED', errorDetails: reason, reservedCostUsd: 0, leaseOwner: null, leaseUntil: null },
  });
  await tx.externalDelivery.updateMany({
    where: { creative: { articleId }, releaseAt: { gt: new Date() } },
    data: { heldReason: reason },
  });
  const pending = {
    creative: { articleId },
    status: { in: ['SCHEDULED', 'RETRY_WAIT', 'RATE_LIMITED'] },
    externalPinId: null,
  } satisfies Prisma.PinWhereInput;
  await tx.scheduledJob.updateMany({ where: { pin: pending, status: 'PENDING' }, data: { status: 'CANCELLED' } });
  await tx.pin.updateMany({ where: pending, data: { status: 'CANCELLED', lastError: reason } });
  await tx.pinCreative.updateMany({
    where: {
      articleId,
      status: {
        in: ['DRAFT', 'REVIEWED', 'SELECTED', 'APPROVED', 'SCHEDULED', 'AUTO_APPROVED', 'REGENERATE_REQUIRED'],
      },
      pins: { none: { status: { in: ['PROCESSING', 'PUBLISHED', 'NEEDS_ATTENTION'] } } },
    },
    data: { status: 'NEEDS_REVIEW' },
  });
}

// Keep remote I/O outside the lock. Each committed article version includes its
// event rows. If a process stops before the cursor advances, replay is idempotent.
export async function persistDiscovery(
  db: PrismaClient,
  site: Website,
  owner: string,
  startPage: number,
  result: Discovery,
  identity: (url: string) => string,
) {
  const scan = startPage === 1 ? randomUUID() : startPage === site.wpResumePage ? site.wpScanId : null;
  const rows = await db.article.findMany({
    where: { websiteId: site.id },
    select: { id: true, canonicalUrl: true },
  });
  const byKey = new Map(rows.map((a) => [identity(a.canonicalUrl), a.id]));
  let articlesNew = 0,
    articlesUpdated = 0;
  async function fence(tx: Tx) {
    await lockOwner(tx, site.userId);
    await tx.website.update({
      where: { id: site.id, userId: site.userId, syncLeaseOwner: owner, syncLeaseUntil: { gt: new Date() } },
      data: { syncLeaseUntil: new Date(Date.now() + 300000) },
      select: { id: true },
    });
  }
  for (let offset = 0; offset < result.items.length; offset += 25) {
    await db.$transaction(
      async (tx) => {
        await fence(tx);
        const campaigns = await tx.campaign.findMany({
          where: {
            websiteId: site.id,
            userId: site.userId,
            autoGenerateOnIngest: true,
            isActive: true,
            website: { isActive: true },
            user: { isActive: true },
          },
        });
        for (const item of result.items.slice(offset, offset + 25)) {
          if (!matchesWebsite(item.canonicalUrl, site.baseUrl)) continue;
          const key = identity(item.canonicalUrl);
          const id = byKey.get(key);
          const prior = id ? await tx.article.findUnique({ where: { id } }) : null;
          // A summary from another source must not replace full WordPress copy.
          if (prior?.wpScanId && item.source !== 'wp' && !result.singleImport) continue;
          const categories = item.categories?.length ? [...new Set(item.categories)] : (prior?.categories ?? []);
          const contentHash = createHash('sha256')
            .update(JSON.stringify([key, item.title.trim(), item.content.trim()]))
            .digest('hex');
          const fields = {
            title: item.title,
            content: item.content,
            excerpt: item.excerpt,
            categories,
            featuredImage: item.featuredImage ?? prior?.featuredImage,
            author: item.author ?? prior?.author,
            publishDate: item.publishDate ?? prior?.publishDate,
            wordCount: item.content.trim().split(/\s+/).filter(Boolean).length,
            contentHash,
            healthStatus: item.healthStatus ?? 'HEALTHY',
            wpScanId: item.source === 'wp' ? scan : undefined,
            isDeleted: false,
            removedAt: null,
          };
          if (
            prior &&
            !prior.isDeleted &&
            !prior.removedAt &&
            prior.title === item.title &&
            (prior.content === item.content || prior.content === item.legacyContent)
          ) {
            if (
              (item.source === 'wp' && prior.wpScanId !== fields.wpScanId) ||
              prior.content !== item.content ||
              prior.contentHash !== contentHash ||
              JSON.stringify(categories) !== JSON.stringify(prior.categories)
            )
              await tx.article.update({ where: { id: prior.id }, data: fields });
            continue;
          }
          const article = prior
            ? await tx.article.update({ where: { id: prior.id }, data: fields })
            : await tx.article.create({
                data: { ...fields, websiteId: site.id, canonicalUrl: item.canonicalUrl },
              });
          byKey.set(key, article.id);
          if (prior) {
            await invalidate(tx, prior.id, 'SOURCE_ARTICLE_CHANGED');
            articlesUpdated++;
          } else articlesNew++;
          const v = await tx.articleVersion.create({
            data: { articleId: article.id, title: article.title, content: article.content, contentHash },
          });
          if (article.healthStatus === 'HEALTHY')
            await emit(tx, article, v.id, campaigns, prior ? 'UPDATED' : 'CREATED');
        }
      },
      { timeout: 30000 },
    );
  }
  await db.$transaction(
    async (tx) => {
      await fence(tx);
      if (result.singleImport) return;
      if (scan && result.wpComplete && !result.partialCursor) {
        const missing = await tx.article.findMany({
          where: { websiteId: site.id, isDeleted: false, wpScanId: { not: scan } },
          select: { id: true },
        });
        for (const a of missing) {
          await tx.article.update({ where: { id: a.id }, data: { isDeleted: true, removedAt: new Date() } });
          await invalidate(tx, a.id, 'SOURCE_ARTICLE_REMOVED');
        }
      }
      await tx.website.update({
        where: { id: site.id, syncLeaseOwner: owner },
        data: {
          wpResumePage: result.partialCursor ?? 1,
          wpScanId: result.partialCursor ? scan : null,
          sitemapOffset: result.sitemapOffset,
        },
      });
    },
    { timeout: 30000 },
  );
  return {
    articlesNew,
    articlesUpdated,
    articlesFound: result.items.length,
    importedId:
      result.singleImport && result.items[0] ? byKey.get(identity(result.items[0].canonicalUrl)) : undefined,
  };
}

export async function backfillPage(db: PrismaClient, campaignId: string, userId: string) {
  return db.$transaction(
    async (tx) => {
      await lockOwner(tx, userId);
      const c = await tx.campaign.findFirst({
        where: {
          id: campaignId,
          userId,
          isActive: true,
          autoGenerateOnIngest: true,
          backfillMode: 'HISTORICAL',
          backfillCursor: { not: null },
          website: { userId, isActive: true },
          user: { isActive: true },
        },
      });
      if (!c) return 0;
      const articles = await tx.article.findMany({
        where: { websiteId: c.websiteId, isDeleted: false, removedAt: null, id: { gt: c.backfillCursor! } },
        orderBy: { id: 'asc' },
        take: 50,
        include: { versions: { orderBy: [{ detectedAt: 'desc' }, { id: 'desc' }], take: 1 } },
      });
      for (const a of articles) {
        if (!eligibleForCampaign(a, c) || !['HEALTHY', 'UNCHECKED'].includes(a.healthStatus)) continue;
        const v =
          a.versions[0] ??
          (await tx.articleVersion.create({
            data: { articleId: a.id, contentHash: a.contentHash, title: a.title, content: a.content },
          }));
        await emit(tx, a, v.id, [c], 'BACKFILL');
      }
      await tx.campaign.update({
        where: { id: c.id },
        data: { backfillCursor: articles.length === 50 ? articles[49]!.id : null },
      });
      return articles.length;
    },
    { timeout: 30000 },
  );
}

// Use the same durable generation queue as manual batches. Automatic drafts are
// offline by default and never reserve paid provider work or publish a Pin.
export async function drainArticleEvents(db: PrismaClient, userId?: string, limit = 40) {
  const backfills = await db.campaign.findMany({
    where: {
      userId,
      isActive: true,
      autoGenerateOnIngest: true,
      backfillMode: 'HISTORICAL',
      backfillCursor: { not: null },
      website: { isActive: true },
      user: { isActive: true },
    },
    orderBy: { updatedAt: 'asc' },
    take: 5,
    select: { id: true, userId: true },
  });
  for (const c of backfills) await backfillPage(db, c.id, c.userId);
  const events = await db.articleVersionEvent.findMany({
    where: { userId, status: 'PENDING', campaign: { isActive: true }, website: { isActive: true } },
    orderBy: [{ createdAt: 'asc' }, { articleId: 'asc' }, { chunkIndex: 'asc' }],
    take: limit,
    select: { id: true, userId: true },
  });
  let created = 0;
  for (const e of events)
    created += await db.$transaction(async (tx) => {
      await lockOwner(tx, e.userId);
      const ev = await tx.articleVersionEvent.findFirst({
        where: { id: e.id, status: 'PENDING' },
        include: {
          campaign: { include: { niche: true, user: { select: { isActive: true } } } },
          website: true,
          article: true,
          articleVersion: true,
        },
      });
      if (!ev) return 0;
      const c = ev.campaign,
        a = ev.article;
      async function hold(status: string) {
        await tx.articleVersionEvent.update({ where: { id: e.id }, data: { status } });
        return 0;
      }
      if (!c.isActive || !ev.website.isActive) return 0;
      if (
        !c.autoGenerateOnIngest ||
        c.policyRevision !== ev.policyRevision ||
        c.userId !== ev.userId ||
        !c.user.isActive ||
        c.websiteId !== a.websiteId ||
        ev.website.id !== c.websiteId ||
        ev.website.userId !== e.userId ||
        c.niche.userId !== e.userId ||
        a.isDeleted ||
        a.removedAt ||
        !['HEALTHY', 'UNCHECKED'].includes(a.healthStatus) ||
        ev.articleVersion.articleId !== a.id ||
        ev.articleVersion.content !== a.content ||
        ev.articleVersion.title !== a.title ||
        !eligibleForCampaign(a, c) ||
        !matchesWebsite(a.canonicalUrl, ev.website.baseUrl)
      )
        return hold('SUPERSEDED');
      const count = await tx.pinCreative.count({ where: { articleId: a.id, status: { not: 'ARCHIVED' } } });
      const pending = await tx.generationBatch.findMany({
        where: { articleId: a.id, status: { in: ['QUEUED', 'PROCESSING'] } },
        select: { requestedCount: true, generatedCount: true },
      });
      const remaining =
        (Number(process.env.MAX_CREATIVES_PER_ARTICLE) || 100) -
        count -
        pending.reduce((n, b) => n + Math.max(0, b.requestedCount - b.generatedCount), 0);
      if (remaining < ev.targetCount || ev.targetCount > (Number(process.env.MAX_BATCH_SIZE) || 200))
        return hold('HELD_CAP');
      const batchId = randomUUID();
      const payload = {
        batchId,
        articleId: a.id,
        campaignId: c.id,
        userId: c.userId,
        sourceEventId: ev.id,
        policyRevision: c.policyRevision,
        topicBrief: a.title,
        destinationUrl: a.canonicalUrl,
        requestedCount: ev.targetCount,
        provider: 'offline',
        allowFailover: false,
        nicheName: c.niche.name,
        brandName: ev.website.name,
        brandColors: c.brandColors,
        targetKeywords: c.targetKeywords,
        qualityThreshold: c.qualityThreshold,
        offlineOffset: ingestChunks(c)
          .slice(0, ev.chunkIndex)
          .reduce((n, v) => n + v, 0),
        chunkIndex: ev.chunkIndex,
      };
      await tx.generationBatch.create({
        data: {
          id: batchId,
          userId: c.userId,
          campaignId: c.id,
          articleId: a.id,
          topicBrief: a.title,
          destinationUrl: a.canonicalUrl,
          requestedCount: ev.targetCount,
          provider: 'offline',
          queueJobId: 'generate_' + batchId,
          queueCheckAt: new Date(),
          jobPayload: payload,
        },
      });
      await tx.articleVersionEvent.update({
        where: { id: ev.id },
        data: { status: 'QUEUED', generationBatchId: batchId },
      });
      return 1;
    });
  return created;
}
