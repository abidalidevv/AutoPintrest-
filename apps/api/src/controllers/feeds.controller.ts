import { Controller, Get, Header, Inject, Param } from '@nestjs/common';
import { PublishingService } from '../services/publishing.service.js';

@Controller('feeds/pinterest')
export class FeedsController {
  constructor(@Inject(PublishingService) private readonly publishing: PublishingService) {}

  @Get('site/:feedId.xml')
  @Header('Content-Type', 'application/rss+xml; charset=utf-8')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  feed(@Param('feedId') feedId: string) {
    return this.publishing.external.feed(feedId);
  }
}
