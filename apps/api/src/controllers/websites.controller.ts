import { Controller, Get, Post, Patch, Delete, Param, Body } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { DEMO_WEBSITES, WebsiteDto } from '@pinpilot/shared';

@ApiTags('Websites')
@Controller('websites')
export class WebsitesController {
  private websites = [...DEMO_WEBSITES];

  @Get()
  @ApiOperation({ summary: 'List all registered websites' })
  findAll() {
    return { data: this.websites, total: this.websites.length };
  }

  @Post()
  @ApiOperation({ summary: 'Register a new website' })
  create(@Body() body: any) {
    const newWebsite: WebsiteDto = {
      id: `web_demo_${Date.now()}`,
      name: body.name || 'New Website',
      domain: body.domain || 'example.com',
      baseUrl: body.baseUrl || 'https://example.com',
      platform: body.platform || 'WORDPRESS',
      rssUrl: body.rssUrl,
      defaultLanguage: body.defaultLanguage || 'en',
      targetCountry: body.targetCountry || 'US',
      timezone: body.timezone || 'UTC',
      importFrequencyMin: body.importFrequencyMin || 60,
      isActive: true,
      articlesCount: 0,
      lastSyncAt: null,
    };
    this.websites.unshift(newWebsite);
    return newWebsite;
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get website by ID' })
  findOne(@Param('id') id: string) {
    const site = this.websites.find((w) => w.id === id) || this.websites[0];
    return site;
  }

  @Post(':id/sync')
  @ApiOperation({ summary: 'Trigger feed synchronization' })
  sync(@Param('id') id: string) {
    return {
      success: true,
      jobId: `sync_${id}_${Date.now()}`,
      message: 'Background feed discovery initiated.',
    };
  }

  @Post(':id/import-url')
  @ApiOperation({ summary: 'Import individual article URL' })
  importUrl(@Param('id') id: string, @Body() body: { url: string }) {
    return {
      success: true,
      message: `Article at ${body.url} queued for extraction and health check.`,
      articleId: `art_demo_${Date.now()}`,
    };
  }
}
