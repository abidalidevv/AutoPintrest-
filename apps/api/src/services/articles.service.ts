import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import crypto from 'crypto';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from './audit.service.js';
import { CreateArticleDto } from '../dto/article.dto.js';
import { BulkTopicIdeator } from '@pinpilot/ai';

@Injectable()
export class ArticlesService {
  constructor(
    private readonly prisma: PrismaService = new PrismaService(),
    private readonly auditService: AuditService = new AuditService(prisma),
  ) {}

  async findByUser(userId: string, websiteId?: string, limit = 50, offset = 0, search?: string) {
    const cleanSearch = (search || '').trim();
    const take = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const skip = Math.max(Number(offset) || 0, 0);
    const where: any = {
      website: { userId },
      ...(websiteId ? { websiteId } : {}),
      isDeleted: false,
      ...(cleanSearch
        ? {
            OR: [
              { title: { contains: cleanSearch, mode: 'insensitive' } },
              { canonicalUrl: { contains: cleanSearch, mode: 'insensitive' } },
              { categories: { hasSome: [cleanSearch] } },
            ],
          }
        : {}),
    };

    const [articles, total] = await Promise.all([
      this.prisma.article.findMany({
        where,
        select: {
          id: true,
          websiteId: true,
          canonicalUrl: true,
          title: true,
          excerpt: true,
          author: true,
          publishDate: true,
          featuredImage: true,
          categories: true,
          tags: true,
          wordCount: true,
          contentHash: true,
          healthStatus: true,
          createdAt: true,
          updatedAt: true,
          website: { select: { id: true, name: true, domain: true } },
          _count: { select: { creatives: true, analyses: true } },
        },
        orderBy: { createdAt: 'desc' },
        take,
        skip,
      }),
      this.prisma.article.count({ where }),
    ]);

    return {
      data: articles.map((a) => ({
        ...a,
        creativesCount: a._count.creatives,
        analysesCount: a._count.analyses,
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

  /**
   * Performs semantic analysis and generates distinct Pinterest Pin concepts persisted in PostgreSQL.
   */
  async analyzeArticle(id: string, userId: string) {
    const article = await this.findById(id, userId);

    const provider = (process.env.DEFAULT_TEXT_PROVIDER || 'auto') as any;
    const ideator = new BulkTopicIdeator(provider);
    const seedKeywords = [
      ...(article.tags || []),
      ...(article.categories || []),
    ].slice(0, 6);

    const ideation = await ideator.generateConcepts({
      topicBrief: `${article.title}${article.excerpt ? ` — ${article.excerpt}` : ''}`,
      nicheName: article.website?.name || 'Lifestyle',
      targetKeywords: seedKeywords,
      destinationUrl: article.canonicalUrl,
      count: 5,
      provider,
      allowFailover: true,
      concurrency: 2,
    });

    const resolvedProvider = ideation.provider || String(provider);
    const resolvedModel = ideation.model || `${resolvedProvider}-concept-engine`;

    const primaryKeywords = Array.from(
      new Set([
        ...seedKeywords,
        ...ideation.concepts.flatMap((c) => c.keywords || []),
      ]),
    ).slice(0, 8);

    const analysis = await this.prisma.articleAnalysis.create({
      data: {
        articleId: article.id,
        mainTopic: article.title,
        searchIntent: 'Inspirational & Informational Discovery',
        audience: 'Pinterest visual planners and high-intent blog readers',
        articleSummary: article.excerpt || article.content.slice(0, 320),
        keyPoints: article.categories.length > 0 ? article.categories : ['Actionable Guide', 'Visual Tutorial'],
        primaryKeywords,
        secondaryKeywords: ideation.concepts.map((c) => c.angle).slice(0, 5),
        contentAngles: ideation.concepts as any,
        claimsToVerify: [],
        recommendedBoard: article.categories[0] || article.website?.name || 'Featured Ideas',
        rawJson: { provider: resolvedProvider, model: resolvedModel, concepts: ideation.concepts, costUsd: ideation.totalTokenCostUsd } as any,
        provider: resolvedProvider,
        model: resolvedModel,
        concepts: {
          create: ideation.concepts.map((concept) => ({
            angleType: concept.angle || 'listicle',
            headline: concept.overlayHeadline || concept.title,
            conceptHook: concept.description,
            targetKeywords: concept.keywords || [],
            visualSuggestion: concept.visualSuggestion || article.featuredImage || null,
          })),
        },
      },
      include: { concepts: true },
    });

    await this.auditService?.logAction({
      userId,
      action: 'ARTICLE_ANALYZED',
      resourceType: 'ARTICLE',
      resourceId: article.id,
      diffJson: { analysisId: analysis.id, conceptsCount: analysis.concepts.length },
    });

    return {
      success: true,
      articleId: article.id,
      title: article.title,
      analysisId: analysis.id,
      analysis,
      concepts: analysis.concepts,
      message: `Semantic analysis complete: ${analysis.concepts.length} distinct Pinterest Pin concepts created.`,
    };
  }
}
