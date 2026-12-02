import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from './audit.service.js';
import { CreateWebsiteDto, UpdateWebsiteDto } from '../dto/website.dto.js';
import { PlatformType } from '@pinpilot/database';
import {
  WordPressClient,
  RssParser,
  extractArticleFromHtml,
  computeContentHash,
  cleanHtmlText,
  validateSafeUrl,
  SSRFSecurityError,
} from '@pinpilot/integrations';

@Injectable()
export class WebsitesService {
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

    const resolvedRssUrl = data.rssUrl ?? data.feedUrl ?? null;
    const resolvedImportFrequency = data.importFrequencyMin ?? data.scrapeFrequencyMinutes ?? 60;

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
   * Synchronizes articles from the website's WordPress REST API or RSS feed with SSRF protection.
   */
  async syncWebsite(id: string, userId: string) {
    const website = await this.findById(id, userId);

    const syncLog = await this.prisma.websiteSync.create({
      data: {
        websiteId: website.id,
        status: 'SYNCING',
      },
    });

    let articlesFound = 0;
    let articlesNew = 0;
    let articlesUpdated = 0;

    try {
      const candidateItems: Array<{
        canonicalUrl: string;
        title: string;
        excerpt: string;
        content: string;
        featuredImage?: string | null;
        author?: string | null;
        publishDate?: Date | null;
      }> = [];

      // 1. Try WordPress REST API when configured or platform is WORDPRESS
      const wpEndpoint = website.wpRestUrl || (website.platform === PlatformType.WORDPRESS ? `${website.baseUrl.replace(/\/$/, '')}/wp-json` : null);
      if (wpEndpoint) {
        try {
          const cleanWpBase = wpEndpoint.replace(/\/wp\/v2\/posts\/?$/i, '').replace(/\/$/, '');
          await validateSafeUrl(`${cleanWpBase}/wp/v2/posts`);
          const wpClient = new WordPressClient(cleanWpBase);
          const posts = await wpClient.fetchRecentPosts(1, 10);
          for (const p of posts) {
            const title = cleanHtmlText(p.title?.rendered || 'Untitled Post');
            const content = cleanHtmlText(p.content?.rendered || p.excerpt?.rendered || title);
            const excerpt = cleanHtmlText(p.excerpt?.rendered || content.slice(0, 220));
            if (p.link) {
              candidateItems.push({
                canonicalUrl: p.link,
                title,
                excerpt,
                content: content || excerpt || title,
                featuredImage: p.jetpack_featured_media_url || null,
                publishDate: p.date ? new Date(p.date) : null,
              });
            }
          }
        } catch (wpErr: any) {
          if (wpErr instanceof SSRFSecurityError) throw wpErr;
          // Fall back to RSS feed if WordPress REST endpoint is unavailable
        }
      }

      // 2. Fallback or primary RSS feed discovery
      if (candidateItems.length === 0) {
        const rssTarget = website.rssUrl || `${website.baseUrl.replace(/\/$/, '')}/feed`;
        await validateSafeUrl(rssTarget);
        const parser = new RssParser();
        const feedItems = await parser.parseFeed(rssTarget);
        for (const item of feedItems.slice(0, 15)) {
          const cleanDesc = cleanHtmlText(item.description || item.title);
          candidateItems.push({
            canonicalUrl: item.link,
            title: cleanHtmlText(item.title),
            excerpt: cleanDesc.slice(0, 240),
            content: cleanDesc || item.title,
            publishDate: item.pubDate ? new Date(item.pubDate) : null,
          });
        }
      }

      articlesFound = candidateItems.length;

      for (const item of candidateItems) {
        const contentHash = computeContentHash(item.canonicalUrl, item.title, item.content);
        const wordCount = item.content.split(/\s+/).filter(Boolean).length;
        const existing = await this.prisma.article.findUnique({
          where: {
            websiteId_canonicalUrl: {
              websiteId: website.id,
              canonicalUrl: item.canonicalUrl,
            },
          },
        });

        if (!existing) {
          await this.prisma.article.create({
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
            },
          });
          articlesNew++;
        } else if (existing.contentHash !== contentHash) {
          await this.prisma.article.update({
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
          completedAt: new Date(),
        },
      });

      await this.prisma.website.update({
        where: { id: website.id },
        data: { lastSyncAt: new Date(), lastSyncError: null },
      });

      await this.auditService.logAction({
        userId,
        action: 'WEBSITE_SYNCED',
        resourceType: 'WEBSITE',
        resourceId: website.id,
        diffJson: { articlesFound, articlesNew, articlesUpdated },
      });

      return {
        success: true,
        jobId: completedSync.id,
        status: 'COMPLETED',
        articlesFound,
        articlesNew,
        articlesUpdated,
        message: `Synced ${articlesFound} article(s): ${articlesNew} new, ${articlesUpdated} updated.`,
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
}
