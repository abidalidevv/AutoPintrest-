import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from './audit.service.js';
import { CreateNicheDto, UpdateNicheDto } from '../dto/niche.dto.js';

@Injectable()
export class NichesService {
  constructor(
    private readonly prisma: PrismaService = new PrismaService(),
    private readonly auditService: AuditService = new AuditService(prisma),
  ) {}

  async findByUser(userId: string) {
    const niches = await this.prisma.niche.findMany({
      where: { userId },
      include: {
        _count: {
          select: { campaigns: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return niches.map((n) => ({
      ...n,
      keywords: n.keywordSeeds,
      targetAudience: n.audienceProfile,
      toneOfVoice: n.brandVoice,
      campaignsCount: n._count.campaigns,
    }));
  }

  async findById(id: string, userId: string) {
    const niche = await this.prisma.niche.findUnique({
      where: { id },
      include: {
        _count: {
          select: { campaigns: true },
        },
      },
    });

    if (!niche) {
      throw new NotFoundException(`Niche with ID '${id}' not found.`);
    }

    if (niche.userId !== userId) {
      throw new ForbiddenException('Access denied: You do not own this niche.');
    }

    return {
      ...niche,
      keywords: niche.keywordSeeds,
      targetAudience: niche.audienceProfile,
      toneOfVoice: niche.brandVoice,
      campaignsCount: niche._count.campaigns,
    };
  }

  async create(data: Partial<CreateNicheDto>, userId: string) {
    if (!data.name || data.name.trim() === '') {
      throw new BadRequestException('Niche name is required.');
    }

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

    const keywords = (data.keywordSeeds && data.keywordSeeds.length > 0)
      ? data.keywordSeeds
      : ((data as any).keywords || []);

    const newNiche = await this.prisma.niche.create({
      data: {
        userId,
        name: data.name.trim(),
        description: data.description || null,
        audienceProfile: data.audienceProfile || (data as any).targetAudience || null,
        targetCountry: data.targetCountry || 'US',
        language: data.language || 'en',
        keywordSeeds: keywords,
        brandVoice: data.brandVoice || (data as any).toneOfVoice || null,
        visualStyle: data.visualStyle || null,
        contentExclusions: data.contentExclusions || [],
      },
    });

    this.auditService.logAction({
      userId,
      action: 'NICHE_CREATED',
      resourceType: 'NICHE',
      resourceId: newNiche.id,
      diffJson: { name: newNiche.name },
    });

    return {
      ...newNiche,
      keywords: newNiche.keywordSeeds,
      targetAudience: newNiche.audienceProfile,
      toneOfVoice: newNiche.brandVoice,
      campaignsCount: 0,
    };
  }

  async update(id: string, data: UpdateNicheDto, userId: string) {
    await this.findById(id, userId); // Ownership enforcement

    const resolvedAudience = data.audienceProfile !== undefined ? data.audienceProfile : data.targetAudience;
    const resolvedKeywords = data.keywordSeeds !== undefined ? data.keywordSeeds : data.keywords;
    const resolvedVoice = data.brandVoice !== undefined ? data.brandVoice : data.toneOfVoice;

    const updated = await this.prisma.niche.update({
      where: { id },
      data: {
        ...(data.name ? { name: data.name.trim() } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(resolvedAudience !== undefined ? { audienceProfile: resolvedAudience } : {}),
        ...(data.targetCountry ? { targetCountry: data.targetCountry } : {}),
        ...(data.language ? { language: data.language } : {}),
        ...(resolvedKeywords ? { keywordSeeds: resolvedKeywords } : {}),
        ...(resolvedVoice !== undefined ? { brandVoice: resolvedVoice } : {}),
        ...(data.visualStyle !== undefined ? { visualStyle: data.visualStyle } : {}),
        ...(data.contentExclusions ? { contentExclusions: data.contentExclusions } : {}),
      },
    });

    await this.auditService.logAction({
      userId,
      action: 'NICHE_UPDATED',
      resourceType: 'NICHE',
      resourceId: updated.id,
      diffJson: data,
    });

    return {
      ...updated,
      keywords: updated.keywordSeeds,
      targetAudience: updated.audienceProfile,
      toneOfVoice: updated.brandVoice,
    };
  }

  async delete(id: string, userId: string) {
    await this.findById(id, userId); // Ownership enforcement

    await this.prisma.niche.delete({
      where: { id },
    });

    await this.auditService.logAction({
      userId,
      action: 'NICHE_DELETED',
      resourceType: 'NICHE',
      resourceId: id,
    });

    return { success: true, message: `Niche '${id}' deleted successfully.` };
  }
}
