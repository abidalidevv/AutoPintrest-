import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service.js';
import { awaitHandoff, getSharedQueue } from '../common/redis.service.js';
import { AuditService } from './audit.service.js';
import { CreateCreativeDto, UpdateCreativeDto, CreativeQueryDto, PreviewRenderDto } from '../dto/creative.dto.js';
import { PinStatus } from '@pinpilot/database';
import { renderPinToPng, selectCompatibleEditorialLayout, sharp } from '@pinpilot/pin-render';

export const VALID_PIN_TRANSITIONS: Record<PinStatus, PinStatus[]> = {
  [PinStatus.DRAFT]: [PinStatus.REVIEWED, PinStatus.SELECTED, PinStatus.APPROVED, PinStatus.REJECTED, PinStatus.ARCHIVED, PinStatus.REGENERATE_REQUIRED],
  [PinStatus.NEEDS_REVIEW]: [PinStatus.REVIEWED, PinStatus.SELECTED, PinStatus.APPROVED, PinStatus.REJECTED, PinStatus.ARCHIVED, PinStatus.REGENERATE_REQUIRED],
  [PinStatus.REVIEWED]: [PinStatus.SELECTED, PinStatus.APPROVED, PinStatus.REJECTED, PinStatus.ARCHIVED, PinStatus.REGENERATE_REQUIRED, PinStatus.DRAFT],
  [PinStatus.SELECTED]: [PinStatus.APPROVED, PinStatus.SCHEDULED, PinStatus.REVIEWED, PinStatus.REJECTED, PinStatus.ARCHIVED, PinStatus.REGENERATE_REQUIRED, PinStatus.DRAFT],
  [PinStatus.APPROVED]: [PinStatus.SCHEDULED, PinStatus.SELECTED, PinStatus.REVIEWED, PinStatus.REJECTED, PinStatus.ARCHIVED, PinStatus.DRAFT],
  [PinStatus.SCHEDULED]: [PinStatus.PUBLISHED, PinStatus.FAILED, PinStatus.CANCELLED, PinStatus.APPROVED, PinStatus.SELECTED, PinStatus.DRAFT],
  [PinStatus.PUBLISHED]: [], // Terminal state
  [PinStatus.REJECTED]: [PinStatus.DRAFT, PinStatus.REVIEWED, PinStatus.APPROVED, PinStatus.ARCHIVED],
  [PinStatus.FAILED]: [PinStatus.DRAFT, PinStatus.REGENERATE_REQUIRED, PinStatus.ARCHIVED],
  [PinStatus.ARCHIVED]: [PinStatus.DRAFT, PinStatus.REVIEWED],
  [PinStatus.REGENERATE_REQUIRED]: [PinStatus.DRAFT, PinStatus.ARCHIVED],
  [PinStatus.ANALYZING]: [PinStatus.GENERATED, PinStatus.FAILED],
  [PinStatus.GENERATED]: [PinStatus.EVALUATING, PinStatus.DRAFT, PinStatus.FAILED],
  [PinStatus.EVALUATING]: [PinStatus.NEEDS_REVIEW, PinStatus.AUTO_APPROVED, PinStatus.REJECTED],
  [PinStatus.AUTO_APPROVED]: [PinStatus.SCHEDULED, PinStatus.APPROVED],
  [PinStatus.DRY_RUN_READY]: [PinStatus.PROCESSING, PinStatus.CANCELLED],
  [PinStatus.PROCESSING]: [PinStatus.PUBLISHED, PinStatus.FAILED, PinStatus.RETRY_WAIT],
  [PinStatus.RETRY_WAIT]: [PinStatus.PROCESSING, PinStatus.FAILED],
  [PinStatus.AUTH_REQUIRED]: [PinStatus.SCHEDULED, PinStatus.CANCELLED],
  [PinStatus.RATE_LIMITED]: [PinStatus.SCHEDULED, PinStatus.PROCESSING],
  [PinStatus.CANCELLED]: [PinStatus.DRAFT, PinStatus.ARCHIVED],
  [PinStatus.NEEDS_ATTENTION]: [PinStatus.DRAFT, PinStatus.REVIEWED, PinStatus.ARCHIVED],
};

@Injectable()
export class CreativesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) { }

  validateStatusTransition(currentStatus: PinStatus, targetStatus: PinStatus): void {
    if (currentStatus === targetStatus) return;

    const allowed = VALID_PIN_TRANSITIONS[currentStatus] || [];
    if (!allowed.includes(targetStatus)) {
      throw new BadRequestException(
        `Invalid creative status transition: Cannot transition from '${currentStatus}' to '${targetStatus}'.`
      );
    }
  }

  // Read-only retention inventory. No deletion or upload requests are issued.
  async assetInventory(userId: string, after?: string) {
    const rows = await this.prisma.mediaAsset.findMany({
      where: { creative: { campaign: { userId } }, ...(after ? { id: { gt: after } } : {}) },
      orderBy: { id: 'asc' }, take: 101,
      select: {
        id: true, storageKey: true, fileSize: true, sha256Hash: true, hostingState: true, verifiedAt: true,
        creative: { select: { id: true, status: true, externalDelivery: { select: { id: true } },
          pins: { take: 1, select: { id: true } } } },
      },
    });
    const items = rows.slice(0, 100).map(({ creative, ...asset }) => ({
      ...asset, creativeId: creative.id,
      disposition: creative.externalDelivery || creative.pins.length || creative.status !== PinStatus.ARCHIVED
        ? 'KEEP' : 'REVIEW_ARCHIVED',
    }));
    return { dryRun: true, items, next: rows.length > 100 ? items[99]!.id : null };
  }

  async findByUser(userId: string, query?: CreativeQueryDto) {
    const limit = Math.min(Math.max(query?.limit ?? 24, 1), 100);
    const page = Math.max(query?.page ?? 1, 1);
    const skip = query?.offset !== undefined ? query.offset : (page - 1) * limit;

    const where: any = {
      campaign: { userId },
    };

    if (query?.status) {
      where.status = query.status;
    }

    if (query?.batchId) {
      where.batchId = query.batchId;
    }

    if (query?.campaignId) {
      where.campaignId = query.campaignId;
    }

    if (query?.nicheId) {
      where.campaign = { ...where.campaign, nicheId: query.nicheId };
    }

    if (query?.search && query.search.trim()) {
      const term = query.search.trim();
      where.OR = [
        { title: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
        { destinationUrl: { contains: term, mode: 'insensitive' } },
      ];
    }

    if (query?.startDate || query?.endDate) {
      where.createdAt = {};
      if (query.startDate) {
        where.createdAt.gte = new Date(query.startDate);
      }
      if (query.endDate) {
        where.createdAt.lte = new Date(query.endDate);
      }
    }

    let orderBy: any = { createdAt: 'desc' };
    if (query?.sortBy === 'oldest') {
      orderBy = { createdAt: 'asc' };
    } else if (query?.sortBy === 'quality_desc') {
      orderBy = { qualityScore: 'desc' };
    } else if (query?.sortBy === 'quality_asc') {
      orderBy = { qualityScore: 'asc' };
    }

    const [creatives, total] = await Promise.all([
      this.prisma.pinCreative.findMany({
        where,
        include: {
          externalDelivery: { select: { channel: true, releaseAt: true, batchId: true } },
          article: { select: { id: true, title: true, canonicalUrl: true } },
          campaign: {
            select: {
              id: true,
              name: true,
              nicheId: true,
              website: { select: { id: true, domain: true } },
              niche: { select: { id: true, name: true } },
            },
          },
          batch: { select: { id: true, status: true, topicBrief: true, provider: true } },
          qualityCheck: true,
          mediaAssets: { select: { id: true, publicUrl: true, hostingState: true, hostingError: true, verifiedAt: true, nextCheckAt: true, width: true, height: true, mimeType: true } },
        },
        orderBy,
        take: limit,
        skip,
      }),
      this.prisma.pinCreative.count({ where }),
    ]);

    return {
      data: creatives,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async findById(id: string, userId: string) {
    const creative = await this.prisma.pinCreative.findUnique({
      where: { id },
      include: {
        article: { select: { id: true, title: true, canonicalUrl: true } },
        campaign: {
          select: {
            id: true,
            name: true,
            userId: true,
            nicheId: true,
            niche: { select: { id: true, name: true } },
          },
        },
        batch: { select: { id: true, status: true, topicBrief: true, provider: true, model: true } },
        qualityCheck: true,
        mediaAssets: true,
      },
    });

    if (!creative) {
      throw new NotFoundException(`Creative with ID '${id}' not found.`);
    }

    if (creative.campaign.userId !== userId) {
      throw new ForbiddenException('Access denied: You do not own this creative.');
    }

    return creative;
  }

  async create(data: CreateCreativeDto, userId: string) {
    const campaign = await this.prisma.campaign.findUnique({
      where: { id: data.campaignId },
    });
    if (!campaign || campaign.userId !== userId) {
      throw new ForbiddenException('Access denied: Target campaign does not belong to your account.');
    }

    if (data.articleId) {
      const article = await this.prisma.article.findUnique({
        where: { id: data.articleId },
        include: { website: true },
      });
      if (!article || article.website.userId !== userId) {
        throw new ForbiddenException('Access denied: Target article does not belong to your account.');
      }
    }

    const creative = await this.prisma.pinCreative.create({
      data: {
        articleId: data.articleId || null,
        campaignId: data.campaignId,
        conceptId: data.conceptId || null,
        title: data.title,
        description: data.description,
        altText: data.altText || null,
        destinationUrl: data.destinationUrl,
        templateId: data.templateId,
        imageUrl: data.imageUrl,
        thumbnailUrl: data.thumbnailUrl || null,
        status: data.status || PinStatus.DRAFT,
      },
      include: {
        article: { select: { id: true, title: true } },
        campaign: { select: { id: true, name: true } },
      },
    });

    await this.auditService.logAction({
      userId,
      action: 'CREATIVE_CREATED',
      resourceType: 'CREATIVE',
      resourceId: creative.id,
      diffJson: { title: creative.title, templateId: creative.templateId },
    });

    return creative;
  }

  async update(id: string, data: UpdateCreativeDto, userId: string) {
    const existing = await this.findById(id, userId);

    if (existing.status === PinStatus.PUBLISHED) {
      throw new BadRequestException('Cannot modify metadata of already published pins.');
    }

    if (existing.status === PinStatus.SCHEDULED || existing.status === PinStatus.PROCESSING) {
      throw new BadRequestException('Cancel scheduled deliveries before editing this creative.');
    }
    const updated = await this.prisma.pinCreative.update({
      where: { id, externalDelivery: null, updatedAt: existing.updatedAt, pins: { none: {
        status: { in: ['SCHEDULED', 'PROCESSING', 'RETRY_WAIT', 'RATE_LIMITED'] },
      } } },
      data: {
        status: PinStatus.DRAFT,
        title: data.title !== undefined ? data.title.trim() : undefined,
        description: data.description !== undefined ? data.description.trim() : undefined,
        destinationUrl: data.destinationUrl !== undefined ? data.destinationUrl.trim() : undefined,
        altText: data.altText !== undefined ? data.altText.trim() : undefined,
      },
      include: {
        campaign: { select: { id: true, name: true } },
        qualityCheck: true,
      },
    });

    await this.auditService.logAction({
      userId,
      action: 'CREATIVE_METADATA_UPDATED',
      resourceType: 'CREATIVE',
      resourceId: id,
      diffJson: {
        previous: { title: existing.title, description: existing.description, destinationUrl: existing.destinationUrl },
        updated: { title: updated.title, description: updated.description, destinationUrl: updated.destinationUrl },
      },
    });

    return updated;
  }

  async review(id: string, userId: string) {
    const existing = await this.findById(id, userId);
    this.validateStatusTransition(existing.status, PinStatus.REVIEWED);

    const updated = await this.prisma.pinCreative.update({
      where: { id, externalDelivery: null, updatedAt: existing.updatedAt, status: existing.status },
      data: {
        status: PinStatus.REVIEWED,
      },
      include: {
        campaign: { select: { id: true, name: true } },
      },
    });

    await this.auditService.logAction({
      userId,
      action: 'CREATIVE_REVIEWED',
      resourceType: 'CREATIVE',
      resourceId: id,
    });

    return { success: true, ...updated, creative: updated };
  }

  async select(id: string, userId: string) {
    const existing = await this.findById(id, userId);
    this.validateStatusTransition(existing.status, PinStatus.SELECTED);

    const updated = await this.prisma.pinCreative.update({
      where: { id, externalDelivery: null, updatedAt: existing.updatedAt, status: existing.status },
      data: {
        status: PinStatus.SELECTED,
      },
      include: {
        campaign: { select: { id: true, name: true } },
      },
    });

    await this.auditService.logAction({
      userId,
      action: 'CREATIVE_SELECTED',
      resourceType: 'CREATIVE',
      resourceId: id,
    });

    return { success: true, ...updated, creative: updated };
  }

  async approve(id: string, userId: string) {
    const existing = await this.findById(id, userId);
    this.validateStatusTransition(existing.status, PinStatus.APPROVED);

    const updated = await this.prisma.pinCreative.update({
      where: { id, externalDelivery: null, updatedAt: existing.updatedAt, status: existing.status },
      data: {
        status: PinStatus.APPROVED,
        rejectionReason: null,
      },
      include: {
        campaign: { select: { id: true, name: true } },
      },
    });

    await this.auditService.logAction({
      userId,
      action: 'CREATIVE_APPROVED',
      resourceType: 'CREATIVE',
      resourceId: id,
    });

    return { success: true, ...updated, creative: updated };
  }

  async reject(id: string, reason = 'Operator rejected', userId: string) {
    const existing = await this.findById(id, userId);
    this.validateStatusTransition(existing.status, PinStatus.REJECTED);

    const updated = await this.prisma.pinCreative.update({
      where: { id, externalDelivery: null, updatedAt: existing.updatedAt, status: existing.status },
      data: {
        status: PinStatus.REJECTED,
        rejectionReason: reason,
      },
      include: {
        campaign: { select: { id: true, name: true } },
      },
    });

    await this.auditService.logAction({
      userId,
      action: 'CREATIVE_REJECTED',
      resourceType: 'CREATIVE',
      resourceId: id,
      diffJson: { reason },
    });

    return { success: true, ...updated, creative: updated };
  }

  async archive(id: string, userId: string) {
    const existing = await this.findById(id, userId);
    this.validateStatusTransition(existing.status, PinStatus.ARCHIVED);

    const updated = await this.prisma.pinCreative.update({
      where: { id, externalDelivery: null, updatedAt: existing.updatedAt, status: existing.status },
      data: {
        status: PinStatus.ARCHIVED,
      },
      include: {
        campaign: { select: { id: true, name: true } },
      },
    });

    await this.auditService.logAction({
      userId,
      action: 'CREATIVE_ARCHIVED',
      resourceType: 'CREATIVE',
      resourceId: id,
    });

    return { success: true, ...updated, creative: updated };
  }

  async regenerate(id: string, userId: string) {
    const existing = await this.findById(id, userId);
    this.validateStatusTransition(existing.status, PinStatus.REGENERATE_REQUIRED);

    const updated = await this.prisma.pinCreative.update({
      where: { id, externalDelivery: null, updatedAt: existing.updatedAt, status: existing.status },
      data: {
        status: PinStatus.REGENERATE_REQUIRED,
      },
      include: {
        campaign: { select: { id: true, name: true } },
      },
    });

    await this.auditService.logAction({
      userId,
      action: 'CREATIVE_REGENERATE_REQUESTED',
      resourceType: 'CREATIVE',
      resourceId: id,
    });

    if (process.env.NODE_ENV !== 'test') {
      try {
        await awaitHandoff(
          getSharedQueue('pin-generation').add(
            'regenerate-creative',
            { creativeId: id, userId },
            { jobId: `regen_${id}_${Date.now()}`, removeOnComplete: 200, removeOnFail: 100 },
          ),
        );
      } catch {}
    }

    return { success: true, ...updated, creative: updated };
  }

  async bulkSelect(ids: string[], userId: string) {
    return this.bulkAction(ids, 'SELECT', userId);
  }

  async bulkAction(
    ids: string[],
    action: 'APPROVE' | 'REJECT' | 'SELECT' | 'REVIEW' | 'ARCHIVE' | 'REGENERATE',
    userId: string,
    reason?: string,
  ) {
    const cleanIds = (ids || []).filter((id): id is string => Boolean(id && typeof id === 'string' && id.trim().length > 0));
    if (cleanIds.length === 0) {
      throw new BadRequestException('At least one valid creative ID must be provided.');
    }

    // Ensure all items belong to this user
    const ownedCreatives = await this.prisma.pinCreative.findMany({
      where: {
        id: { in: cleanIds },
        campaign: { userId },
      },
      select: { id: true, status: true, updatedAt: true },
    });

    if (ownedCreatives.length !== cleanIds.length) {
      throw new ForbiddenException('Access denied: One or more selected creatives do not belong to your account.');
    }

    let targetStatus: PinStatus;
    if (action === 'APPROVE') targetStatus = PinStatus.APPROVED;
    else if (action === 'SELECT') targetStatus = PinStatus.SELECTED;
    else if (action === 'REVIEW') targetStatus = PinStatus.REVIEWED;
    else if (action === 'ARCHIVE') targetStatus = PinStatus.ARCHIVED;
    else if (action === 'REGENERATE') targetStatus = PinStatus.REGENERATE_REQUIRED;
    else targetStatus = PinStatus.REJECTED;

    // Validate transitions for all creatives
    for (const item of ownedCreatives) {
      this.validateStatusTransition(item.status, targetStatus);
    }

    const rejectionReason = action === 'REJECT' ? (reason || 'Bulk operator rejection') : null;

    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.pinCreative.updateMany({
        where: { externalDelivery: null, OR: ownedCreatives.map(({ id, status, updatedAt }) => ({ id, status, updatedAt })) },
        data: {
          status: targetStatus,
          rejectionReason,
        },
      });
      if (changed.count !== cleanIds.length) {
        throw new BadRequestException('A creative changed while reviewing. Refresh before trying again.');
      }

      await tx.auditLog.create({
        data: {
          userId,
          action: `CREATIVE_BULK_${action}`,
          resourceType: 'CREATIVE',
          diffJson: { count: cleanIds.length, ids: cleanIds, targetStatus, reason: rejectionReason },
        },
      });
    });

    if (action === 'REGENERATE' && process.env.NODE_ENV !== 'test') {
      for (const cid of cleanIds) {
        try {
          await awaitHandoff(
            getSharedQueue('pin-generation').add(
              'regenerate-creative',
              { creativeId: cid, userId },
              { jobId: `regen_${cid}_${Date.now()}`, removeOnComplete: 200, removeOnFail: 100 },
            ),
          );
        } catch {}
      }
    }

    return {
      success: true,
      modifiedCount: cleanIds.length,
      updatedCount: cleanIds.length,
      selectedCount: cleanIds.length,
      status: targetStatus,
    };
  }

  /**
   * Renders an isolated Studio PNG + narrow mobile preview using the website's saved Brand Kit
   * without mutating any existing drafts or approved creatives.
   */
  async previewRender(dto: PreviewRenderDto, userId: string) {
    const site = await this.prisma.website.findFirst({
      where: { id: dto.websiteId, userId },
    });
    if (!site) {
      throw new NotFoundException(`Website with ID '${dto.websiteId}' not found.`);
    }

    const sampleArtwork = await sharp(
      Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1200">
          <defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="${site.brandPrimaryColor || '#345553'}"/><stop offset="1" stop-color="${site.brandSurfaceColor || '#D8E2CF'}"/></linearGradient></defs>
          <rect width="1000" height="1200" fill="url(#bg)"/>
          <circle cx="500" cy="540" r="280" fill="${site.brandAccentColor || '#AF5035'}" opacity="0.45"/>
        </svg>`,
      ),
    )
      .png()
      .toBuffer();

    const secondaryB = await sharp(
      Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1200"><rect width="1000" height="1200" fill="#134E4A"/><circle cx="400" cy="500" r="260" fill="#FBF5E8"/></svg>`),
    ).png().toBuffer();
    const secondaryC = await sharp(
      Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1200"><rect width="1000" height="1200" fill="#5A4634"/><rect x="180" y="220" width="640" height="640" fill="#D8E2CF"/></svg>`),
    ).png().toBuffer();

    const requested = dto.templateId || site.preferredLayouts[0] || 'editorial-cover';
    const compatibility = selectCompatibleEditorialLayout(requested, {
      photoCount: dto.imageUrl ? 1 : 3,
      stepCount: dto.steps?.length ?? (requested === 'editorial-cheat-sheet' || requested === 'photo-strip' ? 3 : 0),
      beforeAfterEvidence: requested === 'two-photo-comparison' && !dto.imageUrl,
      preferredLayouts: site.preferredLayouts,
    });

    const brandInk = dto.secondaryColor || dto.primaryColor || site.brandSecondaryColor || site.brandPrimaryColor;
    const brandSurface = dto.surfaceColor || site.brandSurfaceColor;
    const brandColors = brandInk && brandSurface ? [brandInk, brandSurface] : undefined;

    const fullPng = await renderPinToPng({
      templateId: compatibility.layout,
      headline: dto.headline,
      subtitle: dto.subtitle,
      domain: site.baseUrl || site.domain,
      brandName: site.name,
      brandColors,
      brandAccentColor: dto.accentColor || site.brandAccentColor || undefined,
      brandFontSans: dto.brandFontSans || site.brandFontSans || undefined,
      brandFontSerif: dto.brandFontSerif || site.brandFontSerif || undefined,
      brandLogoUrl: dto.brandLogoUrl !== undefined ? (dto.brandLogoUrl.trim() || undefined) : (site.brandLogoUrl || undefined),
      cropPosition: ((dto.cropPosition || site.cropPosition) as any) || 'attention',
      imageUrl: dto.imageUrl || undefined,
      imageBuffer: dto.imageUrl ? undefined : sampleArtwork,
      secondaryImageBuffers: dto.imageUrl ? undefined : [secondaryB, secondaryC],
      beforeAfterEvidence: compatibility.layout === 'two-photo-comparison',
      steps: dto.steps?.length ? dto.steps : ['Prepare container', 'Use loose mix', 'Water at dawn'],
    });
    const mobilePng = await sharp(fullPng).resize(160, 240, { fit: 'cover' }).png().toBuffer();

    return {
      width: 1000,
      height: 1500,
      layout: compatibility.layout,
      requiresReview: compatibility.requiresReview,
      reason: compatibility.reason,
      previewDataUrl: `data:image/png;base64,${fullPng.toString('base64')}`,
      mobilePreviewDataUrl: `data:image/png;base64,${mobilePng.toString('base64')}`,
    };
  }
}
