import { Controller, Get, Header, Inject, Param, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { PublishingService } from '../services/publishing.service.js';

@Controller('feeds/pinterest')
export class FeedsController {
  constructor(@Inject(PublishingService) private readonly publishing: PublishingService) {}

  @Get('site/:feedId.xml')
  @Header('Content-Type', 'application/rss+xml; charset=utf-8')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  feed(@Param('feedId') feedId: string, @Res({ passthrough: true }) res?: Response, @Query('after') after?: string) {
    res?.set({
      'Cache-Control': 'private, no-store, no-cache, must-revalidate',
      'X-Robots-Tag': 'noindex, nofollow',
    });
    return this.publishing.external.feed(feedId, after);
  }
}
