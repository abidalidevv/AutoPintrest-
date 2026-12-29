import { randomUUID } from 'node:crypto';
import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service.js';
import { awaitHandoff, getSharedQueue } from '../common/redis.service.js';
import { AuditService } from './audit.service.js';
import { IngestPolicyDto, CreateCampaignDto, UpdateCampaignDto, GenerateBatchDto } from '../dto/campaign.dto.js';
import { ApprovalMode, BatchStatus, lockOwner, eligibleForCampaign, ingestChunks, type Campaign } from '@pinpilot/database';

const GENERATION_QUEUE_NAME = 'pin-generation';

function campaignCap(data: Partial<CreateCampaignDto> | UpdateCampaignDto) {
  if (data.dailyPinCap != null && data.dailyPinBudget != null && data.dailyPinCap !== data.dailyPinBudget) {
    throw new BadRequestException('Conflicting dailyPinBudget and dailyPinCap values.');
  }
  return data.dailyPinCap ?? data.dailyPinBudget;
}

function policy(c: Campaign, d: IngestPolicyDto = {}) {
  const categories = d.eligibleCategories?.map(v => v.trim().toLowerCase());
  if (categories?.some(v => !v)) throw new BadRequestException('Category names cannot be empty.');
  return {
    autoGenerateOnIngest: d.autoGenerateOnIngest ?? c.autoGenerateOnIngest,
    ingestTargetCount: d.ingestTargetCount ?? c.ingestTargetCount,
    ingestChunkSize: d.ingestChunkSize ?? c.ingestChunkSize,
    backfillMode: d.backfillMode ?? c.backfillMode,
    eligibleCategories: categories ? [...new Set(categories)].sort() : c.eligibleCategories,
    ingestStartDate: d.ingestStartDate === undefined ? c.ingestStartDate : d.ingestStartDate ? new Date(d.ingestStartDate) : null,
  };
}

@Injectable()
export class CampaignsService {
  constructor(
    private readonly prisma: PrismaService = new PrismaService(),
    private readonly auditService: AuditService = new AuditService(prisma),
  ) {}

  async findByUser(userId: string) {
    const campaigns = await this.prisma.campaign.findMany({
      where: { userId },
      include: {
        website: { select: { id: true, name: true, domain: true } },
        niche: { select: { id: true, name: true } },
        _count: { select: { creatives: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return campaigns.map((c) => ({
      ...c,
      websiteName: c.website.name,
      nicheName: c.niche.name,
      dailyPinBudget: c.dailyPinCap,
      scheduledPinsCount: c._count.creatives,
    }));
  }

  async findById(id: string, userId: string) {
    const campaign = await this.prisma.campaign.findUnique({
      where: { id },
      include: {
        website: { select: { id: true, name: true, domain: true, userId: true } },
        niche: { select: { id: true, name: true, userId: true } },
        _count: { select: { creatives: true } },
      },
    });

    if (!campaign) {
      throw new NotFoundException(`Campaign with ID '${id}' not found.`);
    }

    if (campaign.userId !== userId) {
      throw new ForbiddenException('Access denied: You do not own this campaign.');
    }

    return {
      ...campaign,
      websiteName: campaign.website.name,
      nicheName: campaign.niche.name,
      dailyPinBudget: campaign.dailyPinCap,
      scheduledPinsCount: campaign._count.creatives,
    };
  }

  async create(data: Partial<CreateCampaignDto>, userId: string) {
    if (!data.name) {
      throw new BadRequestException('Campaign name is required.');
    }
    const dailyPinCap = campaignCap(data) ?? 5;
    // Ensure user exists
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

    let nicheId = data.nicheId;
    if (!nicheId) {
      const existingNiche = await this.prisma.niche.findFirst({
        where: { userId },
      });
      if (existingNiche) {
        nicheId = existingNiche.id;
      } else {
        const newNiche = await this.prisma.niche.create({
          data: {
            userId,
            name: 'General',
            targetCountry: data.targetCountry || 'US',
          },
        });
        nicheId = newNiche.id;
      }
    }

    let websiteId = data.websiteId;
    if (!websiteId && data.destinationUrl) {
      try {
        const urlObj = new URL(data.destinationUrl);
        const domain = urlObj.hostname;
        const userSite = await this.prisma.website.findFirst({
          where: { userId, domain },
        });
        if (userSite) {
          websiteId = userSite.id;
        } else {
          const domainTaken = await this.prisma.website.findUnique({
            where: { domain },
          });
          const effectiveDomain = domainTaken ? `${domain}-${userId.slice(0, 8)}` : domain;
          const site = await this.prisma.website.create({
            data: {
              userId,
              name: domain,
              domain: effectiveDomain,
              baseUrl: `${urlObj.protocol}//${urlObj.host}`,
            },
          });
          websiteId = site.id;
        }
      } catch {
        // Fallback below
      }
    }

    if (!websiteId) {
      const defaultDomain = `campaign-${Date.now()}-${userId.slice(0, 8)}.local`;
      const site = await this.prisma.website.create({
        data: {
          userId,
          name: data.name || 'Default Site',
          domain: defaultDomain,
          baseUrl: data.destinationUrl || `https://${defaultDomain}`,
        },
      });
      websiteId = site.id;
    }

    // Check or create stub website for foreign key compatibility
    let website = await this.prisma.website.findUnique({
      where: { id: websiteId },
    });

    if (!website) {
      website = await this.prisma.website.upsert({
        where: { id: websiteId },
        create: {
          id: websiteId,
          userId,
          name: 'Default Website',
          domain: `site-${websiteId}.local`,
          baseUrl: `https://site-${websiteId}.local`,
        },
        update: {},
      });
    }

    if (website.userId !== userId) {
      throw new ForbiddenException('Access denied: Selected website does not belong to your account.');
    }

    // Check or create stub niche for foreign key compatibility
    let niche = await this.prisma.niche.findUnique({
      where: { id: nicheId },
    });

    if (!niche) {
      niche = await this.prisma.niche.upsert({
        where: { id: nicheId },
        create: {
          id: nicheId,
          userId,
          name: 'Default Niche',
          targetCountry: 'US',
        },
        update: {},
      });
    }

    if (niche.userId !== userId) {
      throw new ForbiddenException('Access denied: Selected niche does not belong to your account.');
    }



    const newCampaign = await this.prisma.campaign.create({
      data: {
        userId,
        websiteId,
        nicheId,
        name: data.name.trim(),
        approvalMode: data.approvalMode || ApprovalMode.MANUAL_REVIEW,
        qualityThreshold: data.qualityThreshold ?? 80,
        dailyPinCap, timeZone: data.timeZone ?? 'UTC', pinIntervalHours: data.pinIntervalHours,
        creativeCount: data.creativeCount ?? 25,
        topicBrief: data.topicBrief || null,
        targetKeywords: data.targetKeywords || [],
        destinationUrl: data.destinationUrl || null,
        brandColors: data.brandColors || [],
        brandLogoUrl: data.brandLogoUrl || null,
        visualStyle: data.visualStyle || null,
        audienceInstructions: data.audienceInstructions || null,
        targetCountry: data.targetCountry || 'US',
        utmTemplate: data.utmTemplate || null,
        isActive: data.isActive ?? true,
      },
      include: {
        website: { select: { id: true, name: true, domain: true } },
        niche: { select: { id: true, name: true } },
      },
    });

    this.auditService.logAction({
      userId,
      action: 'CAMPAIGN_CREATED',
      resourceType: 'CAMPAIGN',
      resourceId: newCampaign.id,
      diffJson: { name: newCampaign.name, websiteId, nicheId: data.nicheId },
    });

    return {
      ...newCampaign,
      websiteName: newCampaign.website.name,
      nicheName: newCampaign.niche.name,
      dailyPinBudget: newCampaign.dailyPinCap,
      scheduledPinsCount: 0,
    };
  }

  async generateBatch(campaignId: string, dto: GenerateBatchDto, userId: string) {
    const campaign = await this.findById(campaignId, userId);

    const maxBatchSize = Math.max(1, Number(process.env.MAX_BATCH_SIZE || '200'));
    if (dto.count > maxBatchSize) {
      throw new BadRequestException(
        `Batch size (${dto.count}) exceeds safety ceiling of ${maxBatchSize} creatives per request.`,
      );
    }

    const rawBudget = process.env.MONTHLY_AI_BUDGET_USD;
    const monthlyBudget = rawBudget !== undefined && rawBudget.trim() !== '' && Number.isFinite(Number(rawBudget))
      ? Number(rawBudget)
      : 50;
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);

    const resolvedProvider = (dto.provider || process.env.DEFAULT_TEXT_PROVIDER || 'auto') as any;
    const isOfflineMode = resolvedProvider === 'offline';
    const projectedCostUsd = isOfflineMode ? 0 : Number((Math.max(dto.count * 0.0005, 0.001)).toFixed(6));

    let articleContext: {
      id: string;
      title: string;
      canonicalUrl: string;
      tags: string[];
      websiteId: string;
      websiteName?: string;
    } | null = null;
    if (dto.articleId) {
      const article = await this.prisma.article.findUnique({
        where: { id: dto.articleId },
        include: { website: { select: { id: true, name: true, userId: true } } },
      });
      if (!article || article.website.userId !== userId) {
        throw new ForbiddenException('Access denied: Selected article does not belong to your account.');
      }
      if (article.websiteId !== campaign.websiteId) {
        throw new BadRequestException('Selected article does not belong to this campaign website.');
      }
      articleContext = {
        id: article.id,
        title: article.title,
        canonicalUrl: article.canonicalUrl,
        tags: article.tags || [],
        websiteId: article.website.id,
        websiteName: article.website.name,
      };
    }

    const destinationUrl =
      dto.destinationUrl ||
      articleContext?.canonicalUrl ||
      campaign.destinationUrl ||
      (campaign as any).website?.baseUrl;
    if (!destinationUrl) {
      throw new BadRequestException('Destination URL is required for creative generation.');
    }

    const topicBrief = dto.topicBrief || articleContext?.title || campaign.topicBrief || campaign.name;
    const targetKeywords = (dto.targetKeywords && dto.targetKeywords.length > 0)
      ? dto.targetKeywords
      : articleContext?.tags?.length
        ? articleContext.tags
        : (campaign.websiteId === articleContext?.websiteId ? campaign.targetKeywords || [] : []);

    const effectiveBrandName =
      articleContext?.websiteName || (campaign as any).website?.name || undefined;
    const effectiveNicheName =
      articleContext && articleContext.websiteId !== campaign.websiteId
        ? articleContext.websiteName || 'Blog Guide'
        : (campaign as any).niche?.name || (campaign as any).nicheName || 'General';

    const batchId = randomUUID();
    const queueJobId = 'generate_' + batchId;
    const payload = {
      batchId,
      campaignId,
      userId,
      articleId: articleContext?.id,
      topicBrief,
      nicheName: effectiveNicheName,
      targetAudience: campaign.audienceInstructions || undefined,
      targetKeywords,
      destinationUrl,
      brandName: effectiveBrandName,
      brandColors: campaign.brandColors,
      brandLogoUrl: campaign.brandLogoUrl || undefined,
      visualStyle: campaign.visualStyle || undefined,
      requestedCount: dto.count,
      provider: resolvedProvider,
      allowFailover: dto.allowFailover,
      concurrency: dto.concurrency || 3,
      qualityThreshold: dto.qualityThreshold || campaign.qualityThreshold || 80,
    };

    const batch = await this.prisma.$transaction(async (tx) => {
      await lockOwner(tx, userId);

      const spendAgg = await tx.generationBatch.aggregate({
        where: { userId, createdAt: { gte: monthStart } },
        _sum: { tokenCostUsd: true, imageCostUsd: true, reservedCostUsd: true },
      });
      const spentThisMonth = Number(spendAgg._sum.tokenCostUsd || 0) + Number(spendAgg._sum.imageCostUsd || 0);
      const reservedThisMonth = Number(spendAgg._sum.reservedCostUsd || 0);

      if (!isOfflineMode && (monthlyBudget <= 0 || spentThisMonth + reservedThisMonth + projectedCostUsd > monthlyBudget)) {
        throw new BadRequestException(
          `Monthly AI budget ($${monthlyBudget.toFixed(2)}) reached ($${spentThisMonth.toFixed(4)} used, $${reservedThisMonth.toFixed(4)} reserved). Switch provider to 'offline' for zero-cost drafts or increase budget in Settings.`,
        );
      }

      if (articleContext) {
        const maxPerArticle = Math.max(1, Number(process.env.MAX_CREATIVES_PER_ARTICLE || '100'));
        const existingForArticle = await tx.pinCreative.count({
          where: { articleId: articleContext.id, status: { not: 'ARCHIVED' } },
        });
        const pendingBatchesForArticle = await tx.generationBatch.findMany({
          where: {
            userId,
            articleId: articleContext.id,
            status: { in: [BatchStatus.QUEUED, BatchStatus.PROCESSING] },
          },
          select: { requestedCount: true, generatedCount: true },
        });
        const pendingSlots = pendingBatchesForArticle.reduce(
          (sum, b) => sum + Math.max(0, b.requestedCount - b.generatedCount),
          0,
        );
        if (existingForArticle + pendingSlots + dto.count > maxPerArticle) {
          throw new BadRequestException(
            `Article creative cap reached (${existingForArticle} existing + ${pendingSlots} pending + ${dto.count} requested > ${maxPerArticle} max per article).`,
          );
        }
      }

      return tx.generationBatch.create({
        data: {
          id: batchId,
          queueJobId,
          queueCheckAt: new Date(),
          jobPayload: JSON.parse(JSON.stringify(payload)),
          campaignId,
          userId,
          articleId: articleContext?.id || null,
          topicBrief,
          targetKeywords,
          destinationUrl,
          requestedCount: dto.count,
          reservedCostUsd: projectedCostUsd,
          status: BatchStatus.QUEUED,
          provider: resolvedProvider,
        },
      });
    });
    let queuePending = false;
    try {
      await awaitHandoff(getSharedQueue(GENERATION_QUEUE_NAME).add('generate-batch', payload, {
        jobId: queueJobId, removeOnComplete: 200, removeOnFail: 100,
      }));
    } catch {
      queuePending = true;
    }

    this.auditService.logAction({
      userId,
      action: 'BATCH_GENERATION_QUEUED',
      resourceType: 'GENERATION_BATCH',
      resourceId: batch.id,
      diffJson: { count: dto.count, campaignId },
    });

    return {
      success: true,
      batchId: batch.id,
      status: BatchStatus.QUEUED,
      requestedCount: dto.count,
      queuePending,
      message: queuePending ? 'Batch saved. Queue handoff pending.' : 'Batch queued.',
    };
  }

  async getBatch(campaignId: string, batchId: string, userId: string) {
    await this.findById(campaignId, userId);

    const batch = await this.prisma.generationBatch.findUnique({
      where: { id: batchId },
      omit: { conceptPlan: true, jobPayload: true, leaseOwner: true },
      include: {
        _count: { select: { creatives: true } },
      },
    });

    if (!batch || batch.campaignId !== campaignId) {
      throw new NotFoundException(`Batch with ID '${batchId}' not found.`);
    }

    return {
      ...batch,
      creativesCount: batch._count.creatives,
    };
  }

  async listBatches(campaignId: string, userId: string) {
    await this.findById(campaignId, userId);

    const batches = await this.prisma.generationBatch.findMany({
      where: { campaignId },
      omit: { conceptPlan: true, jobPayload: true, leaseOwner: true },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { creatives: true } },
      },
    });

    return {
      data: batches.map((b) => ({ ...b, creativesCount: b._count.creatives })),
      total: batches.length,
    };
  }

  async estimateBackfill(id: string, userId: string, data: IngestPolicyDto) {
    const c = await this.findById(id, userId);
    const settings = policy(c, data);
    let estimatedArticles = 0;
    let after = '';
    while (settings.backfillMode === 'HISTORICAL') {
      const rows = await this.prisma.article.findMany({
        where: { websiteId: c.websiteId, isDeleted: false, removedAt: null, id: { gt: after } },
        select: { id: true, publishDate: true, createdAt: true, categories: true },
        orderBy: { id: 'asc' }, take: 500,
      });
      estimatedArticles += rows.filter(a => eligibleForCampaign(a, settings)).length;
      if (rows.length < 500) break;
      after = rows[rows.length - 1]!.id;
    }
    const estimatedCreatives = estimatedArticles * settings.ingestTargetCount;
    return { estimatedArticles, estimatedCreatives, estimatedJobs: estimatedArticles * ingestChunks(settings).length,
      estimatedDiskBytes: estimatedCreatives * 1048576, paidCostUsd: 0 };
  }

  async update(id: string, data: UpdateCampaignDto, userId: string) {
    await this.findById(id, userId); // Ownership enforcement

    const dailyPinCap = campaignCap(data);

    const updated = await this.prisma.$transaction(async tx => {
      await lockOwner(tx, userId);
      const current = await tx.campaign.findUniqueOrThrow({ where: { id, userId } });
      const next = policy(current, data);
      const changed = JSON.stringify(next) !== JSON.stringify(policy(current));
      if (current.simulationId && (changed || (data.approvalMode && data.approvalMode !== current.approvalMode))) {
        throw new BadRequestException('Stop the sandbox route before changing the generation or approval policy.');
      }
      return tx.campaign.update({
        where: { id, userId },
        data: {
          ...(changed ? { ...next, policyRevision: { increment: 1 },
            backfillCursor: next.autoGenerateOnIngest && next.backfillMode === 'HISTORICAL' ? '' : null } : {}),
          ...(data.name ? { name: data.name.trim() } : {}),
          ...(data.approvalMode ? { approvalMode: data.approvalMode } : {}),
          ...(data.qualityThreshold !== undefined ? { qualityThreshold: data.qualityThreshold } : {}),
          ...(dailyPinCap !== undefined ? { dailyPinCap } : {}),
          ...(data.timeZone ? { timeZone: data.timeZone } : {}),
          ...(data.pinIntervalHours !== undefined ? { pinIntervalHours: data.pinIntervalHours } : {}),
          ...(data.creativeCount !== undefined ? { creativeCount: data.creativeCount } : {}),
          ...(data.utmTemplate !== undefined ? { utmTemplate: data.utmTemplate } : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
          ...(data.preferredPublishingMethod !== undefined
            ? { preferredPublishingMethod: data.preferredPublishingMethod || null }
            : {}),
          ...(data.wpConnectorEnabled !== undefined
            ? { wpConnectorEnabled: data.wpConnectorEnabled }
            : {}),
        },
        include: {
          website: { select: { id: true, name: true, domain: true } },
          niche: { select: { id: true, name: true } },
          _count: { select: { creatives: true } },
        },
      });
    });

    await this.auditService.logAction({
      userId,
      action: 'CAMPAIGN_UPDATED',
      resourceType: 'CAMPAIGN',
      resourceId: updated.id,
      diffJson: data,
    });

    return {
      ...updated,
      websiteName: updated.website.name,
      nicheName: updated.niche.name,
      scheduledPinsCount: updated._count.creatives,
    };
  }

  async setActive(id: string, userId: string, isActive: boolean) {
    await this.findById(id, userId);
    const updated = await this.prisma.campaign.update({
      where: { id },
      data: { isActive },
      include: {
        website: { select: { id: true, name: true, domain: true } },
        niche: { select: { id: true, name: true } },
      },
    });

    await this.auditService.logAction({
      userId,
      action: updated.isActive ? 'CAMPAIGN_RESUMED' : 'CAMPAIGN_PAUSED',
      resourceType: 'CAMPAIGN',
      resourceId: id,
    });

    return {
      success: true,
      ...updated,
      campaign: {
        ...updated,
        websiteName: updated.website.name,
        nicheName: updated.niche.name,
        dailyPinBudget: updated.dailyPinCap,
      },
      websiteName: updated.website.name,
      nicheName: updated.niche.name,
      dailyPinBudget: updated.dailyPinCap,
    };
  }

  async delete(id: string, userId: string) {
    await this.findById(id, userId); // Ownership enforcement

    await this.prisma.campaign.delete({
      where: { id },
    });

    await this.auditService.logAction({
      userId,
      action: 'CAMPAIGN_DELETED',
      resourceType: 'CAMPAIGN',
      resourceId: id,
    });

    return { success: true, message: `Campaign '${id}' deleted successfully.` };
  }
}
