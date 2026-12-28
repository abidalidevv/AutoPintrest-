import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from './audit.service.js';
import { CreateWebsiteDto, UpdateWebsiteDto } from '../dto/website.dto.js';
import { PlatformType, PinStatus } from '@pinpilot/database';
import {
  WordPressClient,
  RssParser,
  extractArticleFromHtml,
  computeContentHash,
  cleanHtmlText,
  validateSafeUrl,
  safeFetch,
  safeFetchText,
  linkIdentity,
  SSRFSecurityError,
} from '@pinpilot/integrations';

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

@Injectable()
export class WebsitesService {
  private readonly syncInFlight = new Map<string, Promise<any>>();

  constructor(
    private readonly prisma: PrismaService = new PrismaService(),
    private readonly auditService: AuditService = new AuditService(prisma),
  ) {}

  async findByUser(userId: string) {
    const sites = await this.prisma.website.findMany({
      where: { userId },
      include: {
        _count: {
          select: { articles: true, campaigns: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return sites.map((s) => ({
      ...s,
      feedUrl: s.rssUrl,
      scrapeFrequencyMinutes: s.importFrequencyMin,
      articlesCount: s._count.articles,
      campaignsCount: s._count.campaigns,
    }));
  }

  async findById(id: string, userId: string) {
    const site = await this.prisma.website.findUnique({
      where: { id },
      include: {
        _count: {
          select: { articles: true, campaigns: true },
        },
      },
    });

    if (!site) {
      throw new NotFoundException(`Website with ID '${id}' not found.`);
    }

    if (site.userId !== userId) {
      throw new ForbiddenException('Access denied: You do not own this website resource.');
    }

    return {
      ...site,
      feedUrl: site.rssUrl,
      scrapeFrequencyMinutes: site.importFrequencyMin,
      articlesCount: site._count.articles,
      campaignsCount: site._count.campaigns,
    };
  }

  async create(data: Partial<CreateWebsiteDto>, userId: string) {
    let domain = data.domain;
    if (!domain && data.baseUrl) {
      try {
        domain = new URL(data.baseUrl).hostname.replace(/^www\./, '');
      } catch {
        // fallback
      }
    }

    if (!domain) {
      throw new BadRequestException('Website domain is required.');
    }

    // Ensure user exists in PostgreSQL to satisfy foreign key constraint
    await this.prisma.user.upsert({
      where: { id: userId },
      create: {
        id: userId,
        email: `${userId}@pinpilot.local`,
        fullName: `User ${userId}`,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy',
      },
      update: {},
    });

    const existing = await this.prisma.website.findUnique({
      where: { domain },
    });

    if (existing) {
      throw new BadRequestException(`Website domain '${domain}' is already registered.`);
    }

    if (
      data.importFrequencyMin !== undefined &&
      data.scrapeFrequencyMinutes !== undefined &&
      data.importFrequencyMin !== data.scrapeFrequencyMinutes
    ) {
      throw new BadRequestException('Conflicting sync frequencies supplied.');
    }

    const resolvedRssUrl = data.rssUrl ?? data.feedUrl ?? null;
    const resolvedImportFrequency = data.scrapeFrequencyMinutes ?? data.importFrequencyMin ?? 60;

    const newWebsite = await this.prisma.website.create({
      data: {
        userId,
        name: data.name || domain,
        domain,
        baseUrl: data.baseUrl || `https://${domain}`,
        platform: data.platform || PlatformType.WORDPRESS,
        rssUrl: resolvedRssUrl,
        sitemapUrl: data.sitemapUrl || null,
        wpRestUrl: data.wpRestUrl || null,
        defaultLanguage: data.defaultLanguage || 'en',
        targetCountry: data.targetCountry || 'US',
        timezone: data.timezone || 'UTC',
        importFrequencyMin: resolvedImportFrequency,
        isActive: data.isActive ?? true,
      },
    });

    this.auditService.logAction({
      userId,
      action: 'WEBSITE_CREATED',
      resourceType: 'WEBSITE',
      resourceId: newWebsite.id,
      diffJson: { domain: newWebsite.domain, name: newWebsite.name },
    });

    return {
      ...newWebsite,
      feedUrl: newWebsite.rssUrl,
      scrapeFrequencyMinutes: newWebsite.importFrequencyMin,
      articlesCount: 0,
    };
  }

  async update(id: string, data: UpdateWebsiteDto, userId: string) {
    await this.findById(id, userId); // Ownership enforcement

    const resolvedRss = data.rssUrl !== undefined ? data.rssUrl : data.feedUrl;
    const resolvedFreq = data.importFrequencyMin ?? data.scrapeFrequencyMinutes;

    const updated = await this.prisma.website.update({
      where: { id },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.baseUrl ? { baseUrl: data.baseUrl } : {}),
        ...(data.platform ? { platform: data.platform } : {}),
        ...(resolvedRss !== undefined ? { rssUrl: resolvedRss } : {}),
        ...(data.sitemapUrl !== undefined ? { sitemapUrl: data.sitemapUrl } : {}),
        ...(data.wpRestUrl !== undefined ? { wpRestUrl: data.wpRestUrl } : {}),
        ...(data.defaultLanguage ? { defaultLanguage: data.defaultLanguage } : {}),
        ...(data.targetCountry ? { targetCountry: data.targetCountry } : {}),
        ...(data.timezone ? { timezone: data.timezone } : {}),
        ...(resolvedFreq ? { importFrequencyMin: resolvedFreq } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
    });

    await this.auditService.logAction({
      userId,
      action: 'WEBSITE_UPDATED',
      resourceType: 'WEBSITE',
      resourceId: updated.id,
      diffJson: data,
    });

    return {
      ...updated,
      feedUrl: updated.rssUrl,
      scrapeFrequencyMinutes: updated.importFrequencyMin,
    };
  }

  async delete(id: string, userId: string) {
    await this.findById(id, userId); // Ownership enforcement

    await this.prisma.website.delete({
      where: { id },
    });

    await this.auditService.logAction({
      userId,
      action: 'WEBSITE_DELETED',
      resourceType: 'WEBSITE',
      resourceId: id,
    });

    return { success: true, message: `Website '${id}' deleted successfully.` };
  }

  /**
   * Synchronizes articles from WordPress REST, RSS feed, and XML Sitemap with deduplication, versioning, and SSRF protection.
   */
  async syncWebsite(id: string, userId: string, options?: { startPage?: number; maxPages?: number }) {
    const website = await this.findById(id, userId);

    const existingPromise = this.syncInFlight.get(website.id);
    if (existingPromise && !options?.startPage) {
      return existingPromise;
    }

    const task = this.executeWebsiteSync(website, userId, options).finally(() => {
      this.syncInFlight.delete(website.id);
    });
    if (!options?.startPage) {
      this.syncInFlight.set(website.id, task);
    }
    return task;
  }

  private async executeWebsiteSync(
    website: Awaited<ReturnType<WebsitesService['findById']>>,
    userId: string,
    options?: { startPage?: number; maxPages?: number },
  ) {
    const syncLog = await this.prisma.websiteSync.create({
      data: {
        websiteId: website.id,
        status: 'SYNCING',
      },
    });

    let articlesFound = 0;
    let articlesNew = 0;
    let articlesUpdated = 0;
    let partialCursor: number | null = null;
    let wpWarning: string | undefined;

    try {
      const candidateByKey = new Map<
        string,
        {
          canonicalUrl: string;
          title: string;
          excerpt: string;
          content: string;
          featuredImage?: string | null;
          author?: string | null;
          publishDate?: Date | null;
        }
      >();
      const registerCandidate = (item: {
        canonicalUrl: string;
        title: string;
        excerpt: string;
        content: string;
        featuredImage?: string | null;
        author?: string | null;
        publishDate?: Date | null;
      }) => {
        if (!item.canonicalUrl || isUtilityPageUrl(item.canonicalUrl)) return;
        let identityKey = item.canonicalUrl.trim();
        try {
          identityKey = linkIdentity(item.canonicalUrl);
        } catch {}
        if (!candidateByKey.has(identityKey)) {
          candidateByKey.set(identityKey, item);
        }
      };

      // 1. WordPress REST API (resumable paginated backfill)
      const wpEndpoint =
        website.wpRestUrl ||
        (website.platform === PlatformType.WORDPRESS ? `${website.baseUrl.replace(/\/$/, '')}/wp-json` : null);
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
          for (const p of wpRes.posts) {
            const title = cleanHtmlText(p.title?.rendered || 'Untitled Post');
            const content = cleanHtmlText(p.content?.rendered || p.excerpt?.rendered || title);
            const excerpt = cleanHtmlText(p.excerpt?.rendered || content.slice(0, 220));
            const embeddedMedia = p._embedded?.['wp:featuredmedia']?.[0]?.source_url || null;
            if (p.link) {
              registerCandidate({
                canonicalUrl: p.link,
                title,
                excerpt,
                content: content || excerpt || title,
                featuredImage: p.jetpack_featured_media_url || embeddedMedia || null,
                publishDate: p.date ? new Date(p.date) : null,
              });
            }
          }
        } catch (wpErr: any) {
          if (wpErr instanceof SSRFSecurityError) throw wpErr;
          wpWarning = wpErr?.message;
        }
      }

      // 2. RSS/Atom feed discovery (reconcile additional URLs cleanly)
      try {
        const rssTarget = website.rssUrl || `${website.baseUrl.replace(/\/$/, '')}/feed`;
        await validateSafeUrl(rssTarget);
        const parser = new RssParser();
        const feedItems = await parser.parseFeed(rssTarget);
        for (const item of feedItems.slice(0, 200)) {
          const cleanDesc = cleanHtmlText(item.description || item.title);
          registerCandidate({
            canonicalUrl: item.link,
            title: cleanHtmlText(item.title),
            excerpt: cleanDesc.slice(0, 240),
            content: cleanDesc || item.title,
            publishDate: item.pubDate ? new Date(item.pubDate) : null,
          });
        }
      } catch (rssErr: any) {
        if (rssErr instanceof SSRFSecurityError) throw rssErr;
      }

      // 3. XML Sitemap discovery (always check archive URLs not already discovered by WP/RSS, capped per run)
      const sitemapCandidates = [
        website.sitemapUrl,
        `${website.baseUrl.replace(/\/$/, '')}/wp-sitemap.xml`,
        `${website.baseUrl.replace(/\/$/, '')}/sitemap.xml`,
      ].filter(Boolean) as string[];

      const sitemapUrls = new Set<string>();
      for (const smUrl of sitemapCandidates) {
        try {
          const urls = await this.collectSitemapPageUrls(smUrl, 2);
          for (const u of urls) {
            let key = u;
            try {
              key = linkIdentity(u);
            } catch {}
            if (!candidateByKey.has(key)) {
              sitemapUrls.add(u);
            }
            if (sitemapUrls.size >= 40) break;
          }
          if (sitemapUrls.size > 0) break;
        } catch {}
      }

      const sitemapBatch = [...sitemapUrls].slice(0, 25);
      for (let i = 0; i < sitemapBatch.length; i += 4) {
        const slice = sitemapBatch.slice(i, i + 4);
        const extracted = await Promise.allSettled(slice.map((u) => extractArticleFromHtml(u)));
        for (const r of extracted) {
          if (r.status === 'fulfilled' && r.value.wordCount >= 30) {
            registerCandidate({
              canonicalUrl: r.value.canonicalUrl,
              title: r.value.title,
              excerpt: r.value.excerpt,
              content: r.value.content,
              featuredImage: r.value.featuredImage,
              publishDate: r.value.publishDate ? new Date(r.value.publishDate) : null,
            });
          }
        }
      }

      const candidateItems = Array.from(candidateByKey.values());
      if (candidateItems.length === 0) {
        throw new Error(
          wpWarning || 'Could not discover posts via WordPress REST, RSS feed, or XML Sitemap.',
        );
      }

      articlesFound = candidateItems.length;

      // Batch-fetch existing website articles once (prevents N+1 per-item queries and normalizes canonical identity)
      const existingArticles = await this.prisma.article.findMany({
        where: { websiteId: website.id },
        select: {
          id: true,
          canonicalUrl: true,
          contentHash: true,
          featuredImage: true,
        },
      });
      const existingByIdentity = new Map<string, (typeof existingArticles)[number]>();
      for (const ex of existingArticles) {
        existingByIdentity.set(ex.canonicalUrl, ex);
        try {
          existingByIdentity.set(linkIdentity(ex.canonicalUrl), ex);
        } catch {}
      }

      for (const item of candidateItems) {
        const contentHash = computeContentHash(item.canonicalUrl, item.title, item.content);
        const wordCount = item.content.split(/\s+/).filter(Boolean).length;
        let idKey = item.canonicalUrl;
        try {
          idKey = linkIdentity(item.canonicalUrl);
        } catch {}
        const existing = existingByIdentity.get(idKey) || existingByIdentity.get(item.canonicalUrl);

        if (!existing) {
          const created = await this.prisma.article.create({
            data: {
              websiteId: website.id,
              canonicalUrl: item.canonicalUrl,
              title: item.title,
              excerpt: item.excerpt,
              content: item.content,
              featuredImage: item.featuredImage || null,
              author: item.author || null,
              publishDate: item.publishDate || null,
              wordCount,
              contentHash,
              healthStatus: 'HEALTHY',
              versions: {
                create: {
                  contentHash,
                  title: item.title,
                  content: item.content,
                },
              },
            },
          });
          existingByIdentity.set(idKey, {
            id: created.id,
            canonicalUrl: created.canonicalUrl,
            contentHash,
            featuredImage: created.featuredImage,
          });
          articlesNew++;
        } else if (existing.contentHash !== contentHash) {
          await this.prisma.$transaction(async (tx) => {
            await tx.article.update({
              where: { id: existing.id },
              data: {
                title: item.title,
                excerpt: item.excerpt,
                content: item.content,
                featuredImage: item.featuredImage ?? existing.featuredImage,
                wordCount,
                contentHash,
                healthStatus: 'HEALTHY',
              },
            });
            await tx.articleVersion.create({
              data: {
                articleId: existing.id,
                contentHash,
                title: item.title,
                content: item.content,
              },
            });
            // Flag unscheduled draft/approved creatives for re-review when source content changed
            await tx.pinCreative.updateMany({
              where: {
                articleId: existing.id,
                status: { in: [PinStatus.DRAFT, PinStatus.REVIEWED, PinStatus.SELECTED, PinStatus.APPROVED] },
                externalDelivery: null,
              },
              data: { status: PinStatus.NEEDS_REVIEW },
            });
          });
          existing.contentHash = contentHash;
          articlesUpdated++;
        }
      }

      const completedSync = await this.prisma.websiteSync.update({
        where: { id: syncLog.id },
        data: {
          status: 'COMPLETED',
          articlesFound,
          articlesNew,
          articlesUpdated,
          errorMessage: partialCursor ? `Partial resume cursor: page ${partialCursor}` : null,
          completedAt: new Date(),
        },
      });

      await this.prisma.website.update({
        where: { id: website.id },
        data: {
          lastSyncAt: new Date(),
          lastSyncError: partialCursor ? `Resumable at page ${partialCursor}` : null,
        },
      });

      await this.auditService.logAction({
        userId,
        action: 'WEBSITE_SYNCED',
        resourceType: 'WEBSITE',
        resourceId: website.id,
        diffJson: { articlesFound, articlesNew, articlesUpdated, nextResumePage: partialCursor },
      });

      return {
        success: true,
        jobId: completedSync.id,
        status: 'COMPLETED',
        articlesFound,
        articlesNew,
        articlesUpdated,
        nextResumePage: partialCursor,
        message: `Synced ${articlesFound} article(s): ${articlesNew} new, ${articlesUpdated} updated.${
          partialCursor ? ` Resumable from page ${partialCursor}.` : ''
        }`,
      };
    } catch (err: any) {
      if (err instanceof SSRFSecurityError && !err.message.includes('DNS resolution failure')) {
        await this.prisma.websiteSync.update({
          where: { id: syncLog.id },
          data: {
            status: 'FAILED',
            errorMessage: err.message,
            completedAt: new Date(),
          },
        });
        throw new BadRequestException(err.message);
      }

      const errorMessage = err?.message || 'Unable to reach remote website feed.';
      await this.prisma.websiteSync.update({
        where: { id: syncLog.id },
        data: {
          status: 'FAILED',
          errorMessage,
          completedAt: new Date(),
        },
      });

      return {
        success: false,
        jobId: syncLog.id,
        status: 'FAILED',
        articlesFound: 0,
        articlesNew: 0,
        articlesUpdated: 0,
        error: errorMessage,
        message: `Feed sync could not fetch articles from ${website.domain}: ${errorMessage}`,
      };
    }
  }

  /**
   * Extracts and persists a single article URL into the website's library using SSRF-guarded HTML extraction.
   */
  async importUrl(id: string, url: string, userId: string) {
    const website = await this.findById(id, userId);

    try {
      await validateSafeUrl(url);
    } catch (err: any) {
      throw new BadRequestException(err?.message || 'Blocked unsafe URL.');
    }

    const extracted = await extractArticleFromHtml(url);
    if (extracted.healthStatus === 'ERROR' && (!extracted.content || extracted.wordCount < 5)) {
      throw new BadRequestException(
        `Could not extract readable content from '${url}': ${extracted.healthMessage || 'Unreachable or empty page.'}`,
      );
    }

    const saved = await this.prisma.article.upsert({
      where: {
        websiteId_canonicalUrl: {
          websiteId: website.id,
          canonicalUrl: extracted.canonicalUrl,
        },
      },
      create: {
        websiteId: website.id,
        canonicalUrl: extracted.canonicalUrl,
        title: extracted.title,
        excerpt: extracted.excerpt,
        content: extracted.content,
        featuredImage: extracted.featuredImage || null,
        author: extracted.author || null,
        publishDate: extracted.publishDate ? new Date(extracted.publishDate) : null,
        wordCount: extracted.wordCount,
        contentHash: extracted.contentHash,
        healthStatus: extracted.healthStatus,
      },
      update: {
        title: extracted.title,
        excerpt: extracted.excerpt,
        content: extracted.content,
        featuredImage: extracted.featuredImage || null,
        wordCount: extracted.wordCount,
        contentHash: extracted.contentHash,
        healthStatus: extracted.healthStatus,
      },
    });

    await this.auditService.logAction({
      userId,
      action: 'ARTICLE_IMPORTED_URL',
      resourceType: 'ARTICLE',
      resourceId: saved.id,
      diffJson: { websiteId: website.id, url: saved.canonicalUrl },
    });

    return {
      success: true,
      articleId: saved.id,
      article: saved,
      message: `Imported "${saved.title}" (${saved.wordCount} words) into library.`,
    };
  }

  /**
   * Probes a remote HTTP/HTTPS URL with SSRF protection to report live status (200 OK / warning / failed).
   */
  async probeUrl(url: string): Promise<{
    ok: boolean;
    state: 'ok' | 'warning' | 'failed';
    statusCode?: number;
    latencyMs: number;
    message: string;
  }> {
    const start = Date.now();
    const trimmed = (url || '').trim();
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return { ok: false, state: 'warning', latencyMs: 0, message: 'Invalid URL format' };
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, state: 'failed', latencyMs: 0, message: 'Only HTTP/HTTPS URLs supported' };
    }

    try {
      await validateSafeUrl(trimmed);
    } catch (err: any) {
      return {
        ok: false,
        state: 'failed',
        statusCode: 400,
        latencyMs: Date.now() - start,
        message: err?.message || 'Blocked unsafe URL',
      };
    }

    try {
      let res = await safeFetch(
        trimmed,
        { method: 'HEAD', headers: { 'User-Agent': 'PinPilot-LinkProbe/1.0' } },
        3,
        5000,
      );

      if (res.status === 405 || res.status === 403 || res.status === 501) {
        res = await safeFetch(
          trimmed,
          { method: 'GET', headers: { 'User-Agent': 'PinPilot-LinkProbe/1.0', Range: 'bytes=0-1023' } },
          3,
          5000,
        );
        await res.body?.cancel().catch(() => {});
      }

      const latencyMs = Date.now() - start;
      if (res.ok) {
        return {
          ok: true,
          state: 'ok',
          statusCode: res.status,
          latencyMs,
          message: `OK (${res.status})`,
        };
      }
      if (res.status === 429 || (res.status >= 300 && res.status < 400)) {
        return {
          ok: false,
          state: 'warning',
          statusCode: res.status,
          latencyMs,
          message: `Status ${res.status}`,
        };
      }
      return {
        ok: false,
        state: 'failed',
        statusCode: res.status,
        latencyMs,
        message: `HTTP ${res.status}`,
      };
    } catch (err: any) {
      return {
        ok: false,
        state: 'failed',
        latencyMs: Date.now() - start,
        message: err?.name === 'TimeoutError' ? 'Timed out' : err?.message || 'Unreachable',
      };
    }
  }

  private async collectSitemapPageUrls(sitemapUrl: string, depth = 1): Promise<string[]> {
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
          nested.push(...(await this.collectSitemapPageUrls(child, depth - 1)));
          if (nested.length >= 250) break;
        } catch {}
      }
      return nested;
    }

    return locs.filter(
      (u) => !/\.(xml|jpg|jpeg|png|webp|gif|pdf)(\?|$)/i.test(u) && !isUtilityPageUrl(u),
    );
  }

  /**
   * Auto-discovers site name, canonical baseUrl, RSS feed URL, XML sitemap URL, and WordPress REST URL.
   */
  async autoDetect(rawInput: string): Promise<{
    name: string;
    domain: string;
    baseUrl: string;
    feedUrl: string;
    sitemapUrl: string;
    wpRestUrl: string;
    detected: boolean;
  }> {
    const normalizedInput = /^https?:\/\//i.test(rawInput.trim())
      ? rawInput.trim()
      : `https://${rawInput.trim()}`;
    const parsed = new URL(normalizedInput);
    const baseUrl = `${parsed.protocol}//${parsed.host}`;
    const domain = parsed.hostname.replace(/^www\./, '');

    await validateSafeUrl(baseUrl);

    let siteName = domain;
    let feedUrl = '';
    let sitemapUrl = '';
    let wpRestUrl = '';
    let detected = false;

    try {
      const homeRes = await safeFetch(baseUrl);
      if (homeRes.ok) {
        detected = true;
        const html = await homeRes.text();
        const ogName =
          html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i) ||
          html.match(/<title[^>]*>([^<]+)<\/title>/i);
        if (ogName?.[1]) {
          siteName = cleanHtmlText(ogName[1]).split(/\s+[\|\-\–\—]\s+/)[0].trim().slice(0, 80) || domain;
        }
        const rssMatch = html.match(
          /<link[^>]+type=["']application\/(?:rss|atom)\+xml["'][^>]+href=["']([^"']+)["']/i,
        );
        if (rssMatch?.[1]) {
          feedUrl = new URL(rssMatch[1], baseUrl).toString();
        }
      }
    } catch {}

    const checks = await Promise.all([
      feedUrl
        ? Promise.resolve(feedUrl)
        : (async () => {
            for (const c of [`${baseUrl}/feed/`, `${baseUrl}/rss.xml`, `${baseUrl}/atom.xml`]) {
              const p = await this.probeUrl(c);
              if (p.ok) return c;
            }
            return '';
          })(),
      (async () => {
        for (const s of [`${baseUrl}/wp-sitemap.xml`, `${baseUrl}/sitemap_index.xml`, `${baseUrl}/sitemap.xml`]) {
          const p = await this.probeUrl(s);
          if (p.ok) return s;
        }
        return '';
      })(),
      (async () => {
        const p = await this.probeUrl(`${baseUrl}/wp-json/wp/v2/posts?per_page=1`);
        return p.ok ? `${baseUrl}/wp-json` : '';
      })(),
    ]);

    feedUrl = checks[0];
    sitemapUrl = checks[1];
    wpRestUrl = checks[2];

    return {
      name: siteName,
      domain,
      baseUrl,
      feedUrl,
      sitemapUrl,
      wpRestUrl,
      detected: detected || Boolean(feedUrl || sitemapUrl || wpRestUrl),
    };
  }

  /**
   * Bulk imports up to 100 website URLs concurrently using auto-detection (with domain fallback).
   */
  async bulkImport(urls: string[], userId: string, scrapeFrequencyMinutes = 60) {
    const cleaned = [...new Set(urls.map((u) => u.trim()).filter(Boolean))].slice(0, 100);
    const results: Array<{ url: string; domain?: string; status: 'created' | 'skipped' | 'failed'; reason?: string; websiteId?: string }> = [];

    for (let i = 0; i < cleaned.length; i += 5) {
      const batch = cleaned.slice(i, i + 5);
      await Promise.all(
        batch.map(async (rawUrl) => {
          try {
            const info = await this.autoDetect(rawUrl);
            const existing = await this.prisma.website.findUnique({ where: { domain: info.domain } });
            if (existing) {
              results.push({ url: rawUrl, domain: info.domain, status: 'skipped', reason: 'Domain already registered', websiteId: existing.id });
              return;
            }
            const created = await this.create(
              {
                name: info.name,
                domain: info.domain,
                baseUrl: info.baseUrl,
                feedUrl: info.feedUrl || undefined,
                sitemapUrl: info.sitemapUrl || undefined,
                wpRestUrl: info.wpRestUrl || undefined,
                scrapeFrequencyMinutes,
              },
              userId,
            );
            results.push({ url: rawUrl, domain: info.domain, status: 'created', websiteId: created.id });
            if (process.env.NODE_ENV !== 'test') {
              void this.syncWebsite(created.id, userId).catch(() => {});
            }
          } catch (err: any) {
            results.push({ url: rawUrl, status: 'failed', reason: err?.message || 'Import failed' });
          }
        }),
      );
    }

    return {
      total: cleaned.length,
      createdCount: results.filter((r) => r.status === 'created').length,
      skippedCount: results.filter((r) => r.status === 'skipped').length,
      failedCount: results.filter((r) => r.status === 'failed').length,
      results,
    };
  }
}
