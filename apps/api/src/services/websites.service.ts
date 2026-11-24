import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from './audit.service.js';
import { CreateWebsiteDto, UpdateWebsiteDto } from '../dto/website.dto.js';
import { PlatformType } from '@pinpilot/database';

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

    const newWebsite = await this.prisma.website.create({
      data: {
        userId,
        name: data.name || domain,
        domain,
        baseUrl: data.baseUrl || `https://${domain}`,
        platform: data.platform || PlatformType.WORDPRESS,
        rssUrl: data.rssUrl || null,
        sitemapUrl: data.sitemapUrl || null,
        wpRestUrl: data.wpRestUrl || null,
        defaultLanguage: data.defaultLanguage || 'en',
        targetCountry: data.targetCountry || 'US',
        timezone: data.timezone || 'UTC',
        importFrequencyMin: data.importFrequencyMin || 60,
        isActive: true,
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
      articlesCount: 0,
    };
  }

  async update(id: string, data: UpdateWebsiteDto, userId: string) {
    await this.findById(id, userId); // Ownership enforcement

    const updated = await this.prisma.website.update({
      where: { id },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.baseUrl ? { baseUrl: data.baseUrl } : {}),
        ...(data.platform ? { platform: data.platform } : {}),
        ...(data.rssUrl !== undefined ? { rssUrl: data.rssUrl } : {}),
        ...(data.sitemapUrl !== undefined ? { sitemapUrl: data.sitemapUrl } : {}),
        ...(data.wpRestUrl !== undefined ? { wpRestUrl: data.wpRestUrl } : {}),
        ...(data.defaultLanguage ? { defaultLanguage: data.defaultLanguage } : {}),
        ...(data.targetCountry ? { targetCountry: data.targetCountry } : {}),
        ...(data.timezone ? { timezone: data.timezone } : {}),
        ...(data.importFrequencyMin ? { importFrequencyMin: data.importFrequencyMin } : {}),
      },
    });

    await this.auditService.logAction({
      userId,
      action: 'WEBSITE_UPDATED',
      resourceType: 'WEBSITE',
      resourceId: updated.id,
      diffJson: data,
    });

    return updated;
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
}
