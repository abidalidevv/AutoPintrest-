import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import crypto from 'crypto';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from './audit.service.js';
import { CreateArticleDto } from '../dto/article.dto.js';

@Injectable()
export class ArticlesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async findByUser(userId: string, websiteId?: string, limit = 50, offset = 0) {
    const articles = await this.prisma.article.findMany({
      where: {
        website: { userId },
        ...(websiteId ? { websiteId } : {}),
        isDeleted: false,
      },
      include: {
        website: { select: { id: true, name: true, domain: true } },
        _count: { select: { creatives: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 100),
      skip: offset,
    });

    const total = await this.prisma.article.count({
      where: {
        website: { userId },
        ...(websiteId ? { websiteId } : {}),
        isDeleted: false,
      },
    });

    return {
      data: articles.map((a) => ({
        ...a,
        creativesCount: a._count.creatives,
      })),
      total,
    };
  }

  async findById(id: string, userId: string) {
    const article = await this.prisma.article.findUnique({
      where: { id },
      include: {
        website: { select: { id: true, name: true, domain: true, userId: true } },
        creatives: true,
        analyses: true,
      },
    });

    if (!article || article.isDeleted) {
      throw new NotFoundException(`Article with ID '${id}' not found.`);
    }

    if (article.website.userId !== userId) {
      throw new ForbiddenException('Access denied: You do not own this article resource.');
    }

    return article;
  }

  async create(data: CreateArticleDto, userId: string) {
    const website = await this.prisma.website.findUnique({
      where: { id: data.websiteId },
    });

    if (!website || website.userId !== userId) {
      throw new ForbiddenException('Access denied: Target website does not belong to your account.');
    }

    const contentHash = crypto.createHash('sha256').update(data.content).digest('hex');

    const article = await this.prisma.article.upsert({
      where: {
        websiteId_canonicalUrl: {
          websiteId: data.websiteId,
          canonicalUrl: data.canonicalUrl,
        },
      },
      create: {
        websiteId: data.websiteId,
        canonicalUrl: data.canonicalUrl,
        title: data.title,
        excerpt: data.excerpt || null,
        content: data.content,
        featuredImage: data.featuredImage || null,
        author: data.author || null,
        categories: data.categories || [],
        tags: data.tags || [],
        wordCount: data.wordCount || data.content.split(/\s+/).length,
        contentHash,
        healthStatus: 'HEALTHY',
      },
      update: {
        title: data.title,
        excerpt: data.excerpt || null,
        content: data.content,
        featuredImage: data.featuredImage || null,
        wordCount: data.wordCount || data.content.split(/\s+/).length,
        contentHash,
      },
    });

    await this.auditService.logAction({
      userId,
      action: 'ARTICLE_INGESTED',
      resourceType: 'ARTICLE',
      resourceId: article.id,
      diffJson: { canonicalUrl: article.canonicalUrl, title: article.title },
    });

    return article;
  }
}
