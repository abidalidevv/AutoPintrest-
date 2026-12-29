import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from './audit.service.js';
import { CreateWebsiteDto, UpdateWebsiteDto, UpdateBrandKitDto } from '../dto/website.dto.js';
import { checkContrastRatio, EDITORIAL_FAMILIES } from '@pinpilot/pin-render';
import { PlatformType, matchesWebsite, persistDiscovery } from '@pinpilot/database';
import {
  discoverArticles,
  extractArticleFromHtml,
  cleanHtmlText,
  validateSafeUrl,
  safeFetch,
  linkIdentity,
  SSRFSecurityError,
} from '@pinpilot/integrations';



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
        nextSyncAt: new Date(),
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

  /**
   * Updates an isolated per-site brand kit (palette, fonts, logo, preferred layouts, crop strategy)
   * without touching already-approved creatives or immutable delivery snapshots.
   */
  async updateBrandKit(id: string, data: UpdateBrandKitDto, userId: string) {
    const site = await this.findById(id, userId);

    const validateHex = (label: string, val?: string) => {
      if (val !== undefined && !/^#[0-9a-f]{6}$/i.test(val.trim())) {
        throw new BadRequestException(`${label} must be a valid 6-digit hex color (e.g. #345553).`);
      }
      return val?.trim().toUpperCase();
    };

    const brandPrimaryColor = validateHex('primaryColor', data.primaryColor);
    const brandSecondaryColor = validateHex('secondaryColor', data.secondaryColor);
    const brandSurfaceColor = validateHex('surfaceColor', data.surfaceColor);
    const brandAccentColor = validateHex('accentColor', data.accentColor);

    const inkToCheck = brandSecondaryColor ?? brandPrimaryColor ?? site.brandSecondaryColor ?? site.brandPrimaryColor;
    const bgToCheck = brandSurfaceColor ?? site.brandSurfaceColor;
    if (inkToCheck && bgToCheck && checkContrastRatio(inkToCheck, bgToCheck) < 4.5) {
      throw new BadRequestException(`Contrast between ${inkToCheck} and ${bgToCheck} is below WCAG 4.5:1.`);
    }

    const allowedFamilies = new Set<string>(EDITORIAL_FAMILIES);
    const preferredLayouts =
      data.preferredLayouts !== undefined
        ? data.preferredLayouts.filter((l) => allowedFamilies.has(l))
        : undefined;

    const updated = await this.prisma.website.update({
      where: { id: site.id },
      data: {
        ...(brandPrimaryColor !== undefined ? { brandPrimaryColor } : {}),
        ...(brandSecondaryColor !== undefined ? { brandSecondaryColor } : {}),
        ...(brandSurfaceColor !== undefined ? { brandSurfaceColor } : {}),
        ...(brandAccentColor !== undefined ? { brandAccentColor } : {}),
        ...(data.fontSans !== undefined ? { brandFontSans: data.fontSans.trim() || 'Noto Sans' } : {}),
        ...(data.fontSerif !== undefined ? { brandFontSerif: data.fontSerif.trim() || 'Noto Serif' } : {}),
        ...(data.logoUrl !== undefined ? { brandLogoUrl: data.logoUrl.trim() || null } : {}),
        ...(preferredLayouts !== undefined ? { preferredLayouts } : {}),
        ...(data.cropPosition !== undefined ? { cropPosition: data.cropPosition } : {}),
      },
    });

    await this.auditService.logAction({
      userId,
      action: 'WEBSITE_BRAND_KIT_UPDATED',
      resourceType: 'WEBSITE',
      resourceId: site.id,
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

    const now = new Date();
    const leaseOwner = `manual-${randomUUID()}`;
    const claimed = await this.prisma.website.updateMany({
      where: {
        id: website.id,
        OR: [{ syncLeaseUntil: null }, { syncLeaseUntil: { lte: now } }],
      },
      data: {
        syncLeaseOwner: leaseOwner,
        syncLeaseUntil: new Date(now.getTime() + 5 * 60_000),
      },
    });
    if (claimed.count === 0) {
      throw new BadRequestException('A sync is already running for this website. Wait for completion and retry.');
    }

    const task = this.executeWebsiteSync(website, userId, leaseOwner, options).finally(async () => {
      this.syncInFlight.delete(website.id);
      await this.prisma.website
        .updateMany({
          where: { id: website.id, syncLeaseOwner: leaseOwner },
          data: { syncLeaseOwner: null, syncLeaseUntil: null },
        })
        .catch(() => {});
    });
    if (!options?.startPage) {
      this.syncInFlight.set(website.id, task);
    }
    return task;
  }

  private async executeWebsiteSync(
    website: Awaited<ReturnType<WebsitesService['findById']>>,
    userId: string,
    leaseOwner: string,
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


    try {
      const site = await this.prisma.website.findUniqueOrThrow({ where: { id: website.id, syncLeaseOwner: leaseOwner } });
      const startPage = options?.startPage ?? site.wpResumePage;
      const data = await discoverArticles(site, { startPage, maxPages: options?.maxPages ?? 50 });
      partialCursor = data.partialCursor;
      ({ articlesFound, articlesNew, articlesUpdated } = await persistDiscovery(this.prisma, site, leaseOwner, startPage, data, linkIdentity));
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

      const doneAt = new Date();
      const freqMs = Math.max(website.importFrequencyMin || 60, 5) * 60_000;
      await this.prisma.website.updateMany({
        where: { id: website.id, syncLeaseOwner: leaseOwner },
        data: {
          lastSyncAt: doneAt,
          nextSyncAt: new Date(doneAt.getTime() + freqMs),
          syncRetryCount: 0,
          syncLeaseOwner: null,
          syncLeaseUntil: null,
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
      const failAt = new Date();
      const freqMs = Math.max(website.importFrequencyMin || 60, 5) * 60_000;
      await this.prisma.websiteSync.update({
        where: { id: syncLog.id },
        data: {
          status: 'FAILED',
          errorMessage,
          completedAt: failAt,
        },
      });
      await this.prisma.website.updateMany({
        where: { id: website.id, syncLeaseOwner: leaseOwner },
        data: {
          nextSyncAt: new Date(failAt.getTime() + Math.min(freqMs, 120_000)),
          syncLeaseOwner: null,
          syncLeaseUntil: null,
          lastSyncError: errorMessage,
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

    if (!matchesWebsite(url, website.baseUrl)) throw new BadRequestException('Article URL must belong to this website.');
    const extracted = await extractArticleFromHtml(url);
    if (extracted.healthStatus === 'ERROR' && (!extracted.content || extracted.wordCount < 5)) {
      throw new BadRequestException(
        `Could not extract readable content from '${url}': ${extracted.healthMessage || 'Unreachable or empty page.'}`,
      );
    }

    if (!matchesWebsite(extracted.canonicalUrl, website.baseUrl)) {
      throw new BadRequestException('Canonical article URL must belong to this website.');
    }
    const owner = 'import-' + randomUUID();
    const claim = await this.prisma.website.updateMany({
      where: { id, userId, OR: [{ syncLeaseUntil: null }, { syncLeaseUntil: { lte: new Date() } }] },
      data: { syncLeaseOwner: owner, syncLeaseUntil: new Date(Date.now() + 300000) },
    });
    if (!claim.count) throw new BadRequestException('Website sync is in progress. Please retry after it completes.');
    const saved = await (async () => {
      try {
        const site = await this.prisma.website.findUniqueOrThrow({ where: { id, userId, syncLeaseOwner: owner } });
        const result = await persistDiscovery(this.prisma, site, owner, site.wpResumePage, {
          items: [{ ...extracted, source: 'html', publishDate: extracted.publishDate ? new Date(extracted.publishDate) : null }],
          singleImport: true, partialCursor: null, wpComplete: false, sitemapOffset: site.sitemapOffset,
        }, linkIdentity);
        if (!result.importedId) throw new BadRequestException('Article could not be imported.');
        return this.prisma.article.findUniqueOrThrow({ where: { id: result.importedId, websiteId: id } });
      } finally {
        await this.prisma.website.updateMany({ where: { id, syncLeaseOwner: owner }, data: { syncLeaseOwner: null, syncLeaseUntil: null } });
      }
    })();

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
          siteName = cleanHtmlText(ogName[1]).split(/\s+[\|\-\-\-]\s+/)[0].trim().slice(0, 80) || domain;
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
