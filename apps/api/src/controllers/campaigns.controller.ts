import { Controller, Get, Post, Patch, Body, Param } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { DEMO_CAMPAIGNS, CampaignDto } from '@pinpilot/shared';

@ApiTags('Campaigns')
@Controller('campaigns')
export class CampaignsController {
  private campaigns = [...DEMO_CAMPAIGNS];

  @Get()
  @ApiOperation({ summary: 'List all campaigns' })
  findAll() {
    return { data: this.campaigns, total: this.campaigns.length };
  }

  @Post()
  @ApiOperation({ summary: 'Create a new campaign' })
  create(@Body() body: any) {
    const newCamp: CampaignDto = {
      id: `camp_demo_${Date.now()}`,
      websiteId: body.websiteId,
      nicheId: body.nicheId,
      name: body.name || 'New Campaign',
      approvalMode: body.approvalMode || 'MANUAL_REVIEW',
      qualityThreshold: body.qualityThreshold || 80,
      dailyPinCap: body.dailyPinCap || 5,
      creativeCount: body.creativeCount || 5,
      utmTemplate: body.utmTemplate,
      isActive: true,
      websiteName: 'Demo Site',
      nicheName: 'Demo Niche',
      scheduledPinsCount: 0,
    };
    this.campaigns.push(newCamp);
    return newCamp;
  }

  @Post(':id/pause')
  @ApiOperation({ summary: 'Pause campaign' })
  pause(@Param('id') id: string) {
    const camp = this.campaigns.find((c) => c.id === id);
    if (camp) camp.isActive = false;
    return { success: true, campaign: camp };
  }

  @Post(':id/resume')
  @ApiOperation({ summary: 'Resume campaign' })
  resume(@Param('id') id: string) {
    const camp = this.campaigns.find((c) => c.id === id);
    if (camp) camp.isActive = true;
    return { success: true, campaign: camp };
  }
}
