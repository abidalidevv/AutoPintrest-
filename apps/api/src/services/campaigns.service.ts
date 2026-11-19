import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { CampaignDto, DEMO_CAMPAIGNS, DEMO_USER, ApprovalMode } from '@pinpilot/shared';

@Injectable()
export class CampaignsService {
  private campaigns: Array<CampaignDto & { userId: string }> = DEMO_CAMPAIGNS.map((c) => ({
    ...c,
    userId: DEMO_USER.id,
  }));

  async findByUser(userId: string): Promise<CampaignDto[]> {
    return this.campaigns.filter((c) => c.userId === userId);
  }

  async findById(id: string, userId: string): Promise<CampaignDto> {
    const campaign = this.campaigns.find((c) => c.id === id);
    if (!campaign) {
      throw new NotFoundException(`Campaign with ID '${id}' not found.`);
    }
    if (campaign.userId !== userId) {
      throw new ForbiddenException('Access denied: You do not own this campaign.');
    }
    return campaign;
  }

  async create(data: Partial<CampaignDto>, userId: string): Promise<CampaignDto> {
    if (!data.name || !data.websiteId || !data.nicheId) {
      throw new BadRequestException('Campaign name, websiteId, and nicheId are required.');
    }

    const newCamp: CampaignDto & { userId: string } = {
      id: `camp_${Date.now()}`,
      userId,
      websiteId: data.websiteId,
      nicheId: data.nicheId,
      name: data.name,
      approvalMode: data.approvalMode || ApprovalMode.MANUAL_REVIEW,
      qualityThreshold: data.qualityThreshold || 80,
      dailyPinCap: data.dailyPinCap || 5,
      creativeCount: data.creativeCount || 5,
      utmTemplate: data.utmTemplate || 'utm_source=pinterest&utm_medium=organic&utm_campaign={campaign_slug}&utm_content={creative_id}',
      isActive: true,
      websiteName: data.websiteName || 'Linked Website',
      nicheName: data.nicheName || 'Linked Niche',
      scheduledPinsCount: 0,
    };

    this.campaigns.push(newCamp);
    return newCamp;
  }

  async togglePause(id: string, userId: string): Promise<CampaignDto> {
    const camp = await this.findById(id, userId);
    camp.isActive = !camp.isActive;
    return camp;
  }
}
