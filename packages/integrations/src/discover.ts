import { WordPressClient } from './wordpress/client.js';
import { RssParser } from './rss/parser.js';
import { articleBody, cleanHtmlText, extractArticleFromHtml } from './extractor.js';
import { validateSafeUrl, safeFetchText, SSRFSecurityError } from './ssrf-guard.js';
import { linkIdentity } from './slots.js';

function isUtilityPageUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    const p = u.pathname.toLowerCase();
    if (p === '' || p === '/') return true;
    return /\/(sitemap|html-sitemap|sitemap-index|privacy-policy|privacy|terms|terms-of-service|terms-and-conditions|disclaimer|editorial-policy|corrections-policy|cookie-policy|affiliate-disclosure|disclosure|advertising-policy|gdpr|ccpa|copyright|dmca|about|about-us|contact|contact-us|advertise|cart|checkout|my-account|wp-admin|wp-login|category|tag|author|wp-content|feed)(\/|$)/i.test(
      p,
    );
  } catch {
    return false;
  }
}
async function collectSitemapPageUrls(sitemapUrl: string, depth = 1): Promise<string[]> {
  await validateSafeUrl(sitemapUrl);
  const res = await safeFetchText(sitemapUrl, 5 * 1024 * 1024, 15000);
  if (!res.ok) return [];
  const xml = res.text;
  const locs = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?(https?:\/\/[^<\s\]]+)(?:\]\]>)?\s*<\/loc>/gi)].map((m) =>
    m[1].trim(),
  );

  if (depth > 0 && /<sitemapindex/i.test(xml)) {
    const postSitemaps = locs
      .filter((u) => /post|article|blog|news/i.test(u) || !/user|author|tag|category/i.test(u))
      .sort((a, b) => (/posts-post|post-sitemap/i.test(a) ? 0 : 1) - (/posts-post|post-sitemap/i.test(b) ? 0 : 1))
      .slice(0, 15);
    const nested: string[] = [];
    for (const child of postSitemaps) {
      try {
        nested.push(...(await collectSitemapPageUrls(child, depth - 1)));
        if (nested.length >= 10000) break;
      } catch {}
    }
    return nested;
  }

  return locs.filter((u) => !/\.(xml|jpg|jpeg|png|webp|gif|pdf)(\?|$)/i.test(u) && !isUtilityPageUrl(u));
}
export interface DiscoveredArticle {
  legacyContent?: string;
  canonicalUrl: string;
  title: string;
  excerpt: string;
  content: string;
  featuredImage?: string | null;
  publishDate?: Date | null;
  categories?: string[];
  source?: 'wp' | 'rss' | 'html';
}

export async function discoverArticles(
  website: {
    platform: string;
    baseUrl: string;
    wpRestUrl: string | null;
    rssUrl: string | null;
    sitemapUrl: string | null;
    sitemapOffset: number;
  },
  options: { startPage: number; maxPages: number },
) {
  let partialCursor: number | null = null;
  let wpWarning: string | undefined;
  let wpComplete = false;
  let answered = false;
  const candidateByKey = new Map<string, DiscoveredArticle>();
  function local(url: string) {
    try {
      const dest = new URL(url);
      return (
        ['https:', 'http:'].includes(dest.protocol) &&
        !dest.username &&
        !dest.password &&
        dest.host.replace(/^www\./, '') === new URL(website.baseUrl).host.replace(/^www\./, '')
      );
    } catch {
      return false;
    }
  }
  function registerCandidate(item: DiscoveredArticle) {
    if (!local(item.canonicalUrl) || isUtilityPageUrl(item.canonicalUrl)) return;
    const key = linkIdentity(item.canonicalUrl);
    if (item.publishDate && !Number.isFinite(+item.publishDate)) item.publishDate = null;
    if (!candidateByKey.has(key)) candidateByKey.set(key, item);
  }
  // 1. WordPress REST API (resumable paginated backfill)
  const wpEndpoint =
    website.wpRestUrl ||
    (website.platform === 'WORDPRESS' ? `${website.baseUrl.replace(/\/$/, '')}/wp-json` : null);
  if (wpEndpoint) {
    try {
      const cleanWpBase = wpEndpoint.replace(/\/wp\/v2\/posts\/?$/i, '').replace(/\/$/, '');
      await validateSafeUrl(`${cleanWpBase}/wp/v2/posts`);
      const wpClient = new WordPressClient(cleanWpBase);
      const wpRes = await wpClient.fetchPostsWithResume({
        startPage: options?.startPage ?? 1,
        maxPages: options?.maxPages ?? 50,
        perPage: 50,
        allowPartial: true,
      });
      partialCursor = wpRes.nextResumePage;
      wpWarning = wpRes.errorMessage;
      answered = wpRes.pagesFetched > 0 || wpRes.completed;
      wpComplete =
        wpRes.completed &&
        !!wpRes.totalPagesHeader &&
        wpRes.lastCompletedPage === wpRes.totalPagesHeader &&
        wpRes.posts.every((p) => !!p.link && local(p.link));
      for (const p of wpRes.posts) {
        const title = cleanHtmlText(p.title?.rendered || 'Untitled Post');
        const { content, legacyContent } = articleBody(p.content?.rendered || p.excerpt?.rendered || title);
        const excerpt = cleanHtmlText(p.excerpt?.rendered || content.slice(0, 220));
        const embeddedMedia = p._embedded?.['wp:featuredmedia']?.[0]?.source_url || null;
        if (p.link) {
          registerCandidate({
            canonicalUrl: p.link,
            source: 'wp',
            categories:
              p._embedded?.['wp:term']
                ?.flat()
                .filter((t) => t.taxonomy === 'category')
                .map((t) => t.name)
                .filter(Boolean) ?? [],
            title,
            excerpt,
            content: content || excerpt || title,
            legacyContent,
            featuredImage: p.jetpack_featured_media_url || embeddedMedia || null,
            publishDate: p.date ? new Date(p.date) : null,
          });
        }
      }
    } catch (wpErr: any) {
      if (wpErr instanceof SSRFSecurityError) throw wpErr;
      wpWarning = wpErr?.message;
      partialCursor = options.startPage;
      wpComplete = false;
    }
  }

  // 2. RSS/Atom feed discovery (reconcile additional URLs cleanly)
  try {
    const rssTarget = website.rssUrl || `${website.baseUrl.replace(/\/$/, '')}/feed`;
    await validateSafeUrl(rssTarget);
    const parser = new RssParser();
    const feedItems = await parser.parseFeed(rssTarget);
    if (feedItems.length) answered = true;
    for (const item of feedItems.slice(0, 200)) {
      const cleanDesc = cleanHtmlText(item.description || item.title);
      registerCandidate({
        canonicalUrl: item.link,
        source: 'rss',
        title: cleanHtmlText(item.title),
        excerpt: cleanDesc.slice(0, 240),
        content: item.orderedContent || cleanDesc || item.title,
        legacyContent: item.orderedContent ? cleanDesc : undefined,
        publishDate: item.pubDate ? new Date(item.pubDate) : null,
      });
    }
  } catch (rssErr: any) {
    if (rssErr instanceof SSRFSecurityError) throw rssErr;
  }

  const sitemapUrls = new Map<string, string>();
  for (const sm of new Set([
    website.sitemapUrl,
    ...['wp-sitemap.xml', 'sitemap.xml'].map((s) => new URL(s, website.baseUrl).href),
  ])) {
    if (!sm) continue;
    try {
      const urls = await collectSitemapPageUrls(sm, 2);
      for (const u of urls)
        if (local(u) && !candidateByKey.has(linkIdentity(u))) sitemapUrls.set(linkIdentity(u), u);
      if (urls.length) break;
    } catch {
      /* Optional sitemap unavailable */
    }
  }
  const all = [...sitemapUrls.values()];
  const offset = website.sitemapOffset < all.length ? website.sitemapOffset : 0;
  const sitemapBatch = all.slice(offset, offset + 25);
  for (let i = 0; i < sitemapBatch.length; i += 4) {
    const slice = sitemapBatch.slice(i, i + 4);
    const extracted = await Promise.allSettled(slice.map((u) => extractArticleFromHtml(u)));
    for (const r of extracted) {
      if (r.status === 'fulfilled' && r.value.wordCount >= 30) {
        registerCandidate({
          canonicalUrl: r.value.canonicalUrl,
          source: 'html',
          title: r.value.title,
          excerpt: r.value.excerpt,
          content: r.value.content,
          legacyContent: r.value.legacyContent,
          featuredImage: r.value.featuredImage,
          publishDate: r.value.publishDate ? new Date(r.value.publishDate) : null,
        });
      }
    }
  }
  if (!answered && !candidateByKey.size) throw new Error(wpWarning || 'No usable article source responded.');
  return {
    items: [...candidateByKey.values()],
    partialCursor,
    wpComplete,
    sitemapOffset: offset + 25 < all.length ? offset + 25 : 0,
  };
}
