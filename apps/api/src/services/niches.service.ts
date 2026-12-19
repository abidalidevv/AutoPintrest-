import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from './audit.service.js';
import { CreateNicheDto, UpdateNicheDto } from '../dto/niche.dto.js';
import { GroqProvider, CerebrasProvider, OpenRouterProvider, GeminiProvider, OpenAIProvider } from '@pinpilot/ai';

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

  /**
   * Auto-generates Niche metadata (name, description, audience, keywords, board) from a user's website/articles
   * using any configured AI key pool with deterministic offline fallback.
   */
  async autoFill(userId: string, websiteId?: string, topicHint?: string) {
    const website = websiteId
      ? await this.prisma.website.findFirst({ where: { id: websiteId, userId }, include: { articles: { take: 8, orderBy: { createdAt: 'desc' } } } })
      : await this.prisma.website.findFirst({ where: { userId }, include: { articles: { take: 8, orderBy: { createdAt: 'desc' } } }, orderBy: { createdAt: 'desc' } });

    const sampleTitles = (website?.articles || []).map((a) => a.title).filter(Boolean);
    const contextText = [
      website ? `Website: ${website.name} (${website.domain})` : '',
      topicHint ? `Topic Hint: ${topicHint}` : '',
      sampleTitles.length ? `Recent Articles:\n- ${sampleTitles.join('\n- ')}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const providers = [
      { key: process.env.GROQ_API_KEY, make: () => new GroqProvider() },
      { key: process.env.CEREBRAS_API_KEY, make: () => new CerebrasProvider() },
      { key: process.env.OPENROUTER_API_KEY, make: () => new OpenRouterProvider() },
      { key: process.env.GEMINI_API_KEY, make: () => new GeminiProvider() },
      { key: process.env.OPENAI_API_KEY, make: () => new OpenAIProvider() },
    ].filter((p) => (p.key || '').trim().length > 0);

    for (const entry of providers) {
      try {
        const ai = entry.make();
        const res = await ai.generateStructured<{
          name: string;
          description: string;
          targetAudience: string;
          keywords: string[];
          suggestedBoardName: string;
        }>({
          systemPrompt: 'You are a Pinterest SEO strategist. Generate concise niche metadata in valid JSON.',
          userPrompt: `Analyze this website context and generate Pinterest Niche fields:\n${contextText || 'General Lifestyle & Blog'}`,
          schemaDescription: '{ "name": string, "description": string, "targetAudience": string, "keywords": string[6], "suggestedBoardName": string }',
          validator: (raw: any) => ({
            name: String(raw?.name || website?.name || topicHint || 'Blog Niche').trim(),
            description: String(raw?.description || `Helpful tips and practical guides for ${website?.name || topicHint || 'readers'}.`).trim(),
            targetAudience: String(raw?.targetAudience || 'Engaged Pinterest readers looking for practical guides and inspiration').trim(),
            keywords: Array.isArray(raw?.keywords) ? raw.keywords.map(String).slice(0, 8) : [],
            suggestedBoardName: String(raw?.suggestedBoardName || `${website?.name || 'Featured'} Tips & Guides`).trim(),
          }),
        });
        if (res.data?.name && res.data.keywords.length > 0) {
          return { ...res.data, providerUsed: res.usage.provider };
        }
      } catch {
        // Cascade cleanly to next provider or deterministic fallback
      }
    }

    // Deterministic offline fallback from website name & article headings
    const words = `${website?.name || ''} ${topicHint || ''} ${sampleTitles.join(' ')}`
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 3 && !/^(how|your|with|from|that|this|what|guide|tips|small|space|make|easy|best|online|http|https)$/i.test(w));
    const uniqueKw = [...new Set(words)].slice(0, 6);
    const label = website?.name || topicHint || 'Evergreen Blog Tips';

    return {
      name: `${label} & Practical Guides`,
      description: sampleTitles.length
        ? `Curated how-to guides and inspiration covering ${sampleTitles[0]}.`
        : `High-value visual guides and tutorials for ${label}.`,
      targetAudience: `Home & lifestyle enthusiasts interested in ${uniqueKw.slice(0, 3).join(', ') || label}`,
      keywords: uniqueKw.length > 0 ? uniqueKw : [label.toLowerCase(), 'tips', 'how to guide', 'checklist'],
      suggestedBoardName: `${label} Ideas & Guides`,
      providerUsed: 'offline-analyzer',
    };
  }
}
