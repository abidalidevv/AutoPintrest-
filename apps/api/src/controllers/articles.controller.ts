import { Controller, Get, Post, Param, Body, Query } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { DEMO_ARTICLES } from '@pinpilot/shared';

@ApiTags('Articles')
@Controller('articles')
export class ArticlesController {
  private articles = [...DEMO_ARTICLES];

  @Get()
  @ApiOperation({ summary: 'List articles with filters' })
  findAll(@Query('websiteId') websiteId?: string) {
    let result = this.articles;
    if (websiteId) {
      result = result.filter((a) => a.websiteId === websiteId);
    }
    return { data: result, total: result.length };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get article details' })
  findOne(@Param('id') id: string) {
    const article = this.articles.find((a) => a.id === id) || this.articles[0];
    return article;
  }

  @Post(':id/analyze')
  @ApiOperation({ summary: 'Trigger AI article semantic analysis' })
  analyze(@Param('id') id: string) {
    return {
      success: true,
      articleId: id,
      analysis: {
        main_topic: 'Open Crumb Sourdough Technique',
        search_intent: 'Informational & Recipe How-To',
        primary_keywords: ['sourdough open crumb', 'bread hydration', 'artisan baking tips'],
        content_angles: [
          { angle: 'Listicle', headline: '5 Sourdough Hydration Secrets' },
          { angle: 'Troubleshooting', headline: 'Why Your Sourdough Is Dense' },
          { angle: 'Step-by-Step', headline: 'The Step-by-Step Open Crumb Guide' },
        ],
      },
    };
  }
}
