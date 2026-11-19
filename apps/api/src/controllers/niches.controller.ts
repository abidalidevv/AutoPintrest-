import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { DEMO_NICHES, NicheDto } from '@pinpilot/shared';

@ApiTags('Niches')
@Controller('niches')
export class NichesController {
  private niches = [...DEMO_NICHES];

  @Get()
  @ApiOperation({ summary: 'List all niches' })
  findAll() {
    return { data: this.niches, total: this.niches.length };
  }

  @Post()
  @ApiOperation({ summary: 'Create a new niche' })
  create(@Body() body: any) {
    const newNiche: NicheDto = {
      id: `niche_demo_${Date.now()}`,
      name: body.name || 'New Niche',
      description: body.description,
      audienceProfile: body.audienceProfile,
      targetCountry: body.targetCountry || 'US',
      language: body.language || 'en',
      keywordSeeds: body.keywordSeeds || [],
      brandVoice: body.brandVoice,
      visualStyle: body.visualStyle,
    };
    this.niches.push(newNiche);
    return newNiche;
  }
}
