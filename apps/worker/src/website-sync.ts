import { prisma, PlatformType, PinStatus } from '@pinpilot/database';
import {
  WordPressClient,
  RssParser,
  cleanHtmlText,
  computeContentHash,
  validateSafeUrl,
  linkIdentity,
  SSRFSecurityError,
} from '@pinpilot/integrations';

/**
 * Periodically syncs active websites whose importFrequencyMin schedule is due.
 */
function isUtilityPageUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    const p = u.pathname.toLowerCase();
    if (p === '' || p === '/') return true;
    return /\/(sitemap|html-sitemap|sitemap-index|privacy-policy|privacy|terms|terms-of-service|terms-and-conditions|disclaimer|editorial-policy|corrections-policy|cookie-policy|affiliate-disclosure|disclosure|advertising-policy|gdpr|ccpa|copyright|dmca|about|about-us|contact|contact-us|advertise|cart|checkout|my-account|wp-admin|wp-login|category|tag|author|wp-content|feed)(\/|$)/i.test(p);
  } catch {
    return false;
  }
}

export async function syncDueWebsites(now = new Date(), limit = 25): Promise<number> {
  const candidates = await prisma.website.findMany({
    where: { isActive: true },
    orderBy: [{ lastSyncAt: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }],
    take: limit,
  });

  const dueSites = candidates.filter((website) => {
    const freqMs = Math.max(website.importFrequencyMin || 60, 5) * 60_000;
    return !website.lastSyncAt || website.lastSyncAt.getTime() + freqMs <= now.getTime();
  });

  let syncedCount = 0;

  const syncSingleWebsite = async (website: (typeof dueSites)[number]): Promise<boolean> => {

    const syncLog = await prisma.websiteSync.create({
      data: { websiteId: website.id, status: 'SYNCING' },
    });

    try {
      const items = new Map<
        string,
        { canonicalUrl: string; title: string; excerpt: string; content: string; featuredImage?: string | null; publishDate?: Date | null }
      >();
      const wpEndpoint =
        website.wpRestUrl ||
        (website.platform === PlatformType.WORDPRESS ? `${website.baseUrl.replace(/\/$/, '')}/wp-json` : null);

      if (wpEndpoint) {
        try {
          const cleanWpBase = wpEndpoint.replace(/\/wp\/v2\/posts\/?$/i, '').replace(/\/$/, '');
          await validateSafeUrl(`${cleanWpBase}/wp/v2/posts`);
          const wpClient = new WordPressClient(cleanWpBase);
          const res = await wpClient.fetchPostsWithResume({ startPage: 1, maxPages: 10, perPage: 50, allowPartial: true });
          for (const p of res.posts) {
            if (!p.link || isUtilityPageUrl(p.link)) continue;
            const title = cleanHtmlText(p.title?.rendered || 'Untitled Post');
            const content = cleanHtmlText(p.content?.rendered || p.excerpt?.rendered || title);
            const excerpt = cleanHtmlText(p.excerpt?.rendered || content.slice(0, 220));
            const key = linkIdentity(p.link);
            if (!items.has(key)) {
              items.set(key, {
                canonicalUrl: p.link,
                title,
                excerpt,
                content: content || excerpt || title,
                featuredImage: p.jetpack_featured_media_url || p._embedded?.['wp:featuredmedia']?.[0]?.source_url || null,
                publishDate: p.date ? new Date(p.date) : null,
              });
            }
          }
        } catch (err: any) {
          if (err instanceof SSRFSecurityError) throw err;
        }
      }

      if (website.rssUrl || items.size === 0) {
        try {
          const rssTarget = website.rssUrl || `${website.baseUrl.replace(/\/$/, '')}/feed`;
          await validateSafeUrl(rssTarget);
          const feedItems = await new RssParser().parseFeed(rssTarget);
          for (const item of feedItems.slice(0, 100)) {
            if (!item.link || isUtilityPageUrl(item.link)) continue;
            const key = linkIdentity(item.link);
            if (!items.has(key)) {
              const desc = cleanHtmlText(item.description || item.title);
              items.set(key, {
                canonicalUrl: item.link,
                title: cleanHtmlText(item.title),
                excerpt: desc.slice(0, 240),
                content: desc || item.title,
                publishDate: item.pubDate ? new Date(item.pubDate) : null,
              });
            }
          }
        } catch (err: any) {
          if (err instanceof SSRFSecurityError) throw err;
        }
      }

      const existing = await prisma.article.findMany({
        where: { websiteId: website.id },
        select: { id: true, canonicalUrl: true, contentHash: true, featuredImage: true },
      });
      const existingByKey = new Map(existing.map((e) => [linkIdentity(e.canonicalUrl), e]));

      let articlesNew = 0;
      let articlesUpdated = 0;

      for (const [key, item] of items) {
        const contentHash = computeContentHash(item.canonicalUrl, item.title, item.content);
        const wordCount = item.content.split(/\s+/).filter(Boolean).length;
        const found = existingByKey.get(key);

        if (!found) {
          await prisma.article.create({
            data: {
              websiteId: website.id,
              canonicalUrl: item.canonicalUrl,
              title: item.title,
              excerpt: item.excerpt,
              content: item.content,
              featuredImage: item.featuredImage || null,
              publishDate: item.publishDate || null,
              wordCount,
              contentHash,
              healthStatus: 'HEALTHY',
              versions: {
                create: { contentHash, title: item.title, content: item.content },
              },
            },
          });
          articlesNew++;
        } else if (found.contentHash !== contentHash) {
          await prisma.$transaction(async (tx) => {
            await tx.article.update({
              where: { id: found.id },
              data: {
                title: item.title,
                excerpt: item.excerpt,
                content: item.content,
                featuredImage: item.featuredImage ?? found.featuredImage,
                wordCount,
                contentHash,
                healthStatus: 'HEALTHY',
              },
            });
            await tx.articleVersion.create({
              data: { articleId: found.id, contentHash, title: item.title, content: item.content },
            });
            await tx.pinCreative.updateMany({
              where: {
                articleId: found.id,
                status: { in: [PinStatus.DRAFT, PinStatus.REVIEWED, PinStatus.SELECTED, PinStatus.APPROVED] },
                externalDelivery: null,
              },
              data: { status: PinStatus.NEEDS_REVIEW },
            });
          });
          articlesUpdated++;
        }
      }

      await prisma.websiteSync.update({
        where: { id: syncLog.id },
        data: {
          status: 'COMPLETED',
          articlesFound: items.size,
          articlesNew,
          articlesUpdated,
          completedAt: new Date(),
        },
      });
      await prisma.website.update({
        where: { id: website.id },
        data: { lastSyncAt: new Date(), lastSyncError: null },
      });
      return true;
    } catch (err: any) {
      await prisma.websiteSync.update({
        where: { id: syncLog.id },
        data: { status: 'FAILED', errorMessage: err?.message || 'Scheduled sync error', completedAt: new Date() },
      });
      await prisma.website.update({
        where: { id: website.id },
        data: { lastSyncAt: new Date(), lastSyncError: err?.message || 'Scheduled sync error' },
      });
      return false;
    }
  };

  for (let i = 0; i < dueSites.length; i += 3) {
    const chunk = dueSites.slice(i, i + 3);
    const settled = await Promise.allSettled(chunk.map((site) => syncSingleWebsite(site)));
    for (const res of settled) {
      if (res.status === 'fulfilled' && res.value) syncedCount++;
    }
  }

  return syncedCount;
}
