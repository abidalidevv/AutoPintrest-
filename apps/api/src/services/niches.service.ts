import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { NicheDto, DEMO_NICHES, DEMO_USER } from '@pinpilot/shared';

@Injectable()
export class NichesService {
  private niches: Array<NicheDto & { userId: string }> = DEMO_NICHES.map((n) => ({
    ...n,
    userId: DEMO_USER.id,
  }));

  async findByUser(userId: string): Promise<NicheDto[]> {
    return this.niches.filter((n) => n.userId === userId);
  }

  async findById(id: string, userId: string): Promise<NicheDto> {
    const niche = this.niches.find((n) => n.id === id);
    if (!niche) {
      throw new NotFoundException(`Niche with ID '${id}' not found.`);
    }
    if (niche.userId !== userId) {
      throw new ForbiddenException('Access denied: You do not own this niche.');
    }
    return niche;
  }

  async create(data: Partial<NicheDto>, userId: string): Promise<NicheDto> {
    if (!data.name) {
      throw new BadRequestException('Niche name is required.');
    }

    const newNiche: NicheDto & { userId: string } = {
      id: `niche_${Date.now()}`,
      userId,
      name: data.name,
      description: data.description,
      audienceProfile: data.audienceProfile,
      targetCountry: data.targetCountry || 'US',
      language: data.language || 'en',
      keywordSeeds: data.keywordSeeds || [],
      brandVoice: data.brandVoice,
      visualStyle: data.visualStyle,
    };

    this.niches.push(newNiche);
    return newNiche;
  }
}
