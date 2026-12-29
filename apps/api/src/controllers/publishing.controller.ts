import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  UseGuards,
  Inject,
  Optional,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiCookieAuth } from '@nestjs/swagger';
import { AuthGuard, OwnerGuard } from '../guards/auth.guard.js';
import { CurrentUser, type AuthenticatedUser } from '../common/current-user.decorator.js';
import { PublishingService } from '../services/publishing.service.js';
import { SandboxRouteDto, SchedulePinsDto, PublishingQueryDto, ExportPackDto, FeedSiteDto, EnableFeedDto, DisableFeedDto, CalendarQueryDto, ReceiptHistoryQueryDto } from '../dto/publishing.dto.js';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from '../services/audit.service.js';
import { PinterestService } from '../services/pinterest.service.js';
import { PinPublisherService } from '../services/pin-publisher.service.js';

@ApiTags('Publishing & Scheduler')
@Controller('publishing')
@UseGuards(AuthGuard)
@ApiCookieAuth()
@ApiBearerAuth()
export class PublishingController {
  private readonly service: PublishingService;

  constructor(
    @Optional() @Inject(PublishingService) private readonly publishingService?: any,
    @Optional() @Inject(AuditService) private readonly auditService?: AuditService,
    @Optional() @Inject(PinterestService) private readonly pinterestService?: PinterestService,
  ) {
    if (publishingService && typeof publishingService === 'object' && 'getQueue' in publishingService) {
      this.service = publishingService;
    } else if (publishingService) {
      const prisma = publishingService as PrismaService;
      const audit = auditService || new AuditService(prisma);
      const ptr = pinterestService || new PinterestService(prisma, audit);
      const publisher = new PinPublisherService(prisma, audit, ptr);
      this.service = new PublishingService(prisma, audit, publisher);
    } else {
      const prisma = new PrismaService();
      const audit = auditService || new AuditService(prisma);
      const ptr = pinterestService || new PinterestService(prisma, audit);
      const publisher = new PinPublisherService(prisma, audit, ptr);
      this.service = new PublishingService(prisma, audit, publisher);
    }
  }

  @Post('sandbox-route')
  @UseGuards(OwnerGuard)
  sandboxRoute(@Body() dto: SandboxRouteDto,@CurrentUser() user: AuthenticatedUser) {
    return this.service.setSandboxRoute(dto, user.id);
  }

  @Post('schedule')
  @ApiOperation({
    summary: 'Schedule selected or approved creatives for publishing to Pinterest board',
    description:
      'STRICT PREREQUISITE: Only creatives in SELECTED or APPROVED status can be scheduled. Unreviewed drafts are strictly rejected.',
  })
  async schedule(
    @Body() dto: SchedulePinsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.schedule(dto, user.id);
  }

  @Get('queue')
  @ApiOperation({ summary: 'Get active publishing queue for authenticated user' })
  async getQueue(
    @Query() queryOrUser?: PublishingQueryDto | AuthenticatedUser,
    @CurrentUser() maybeUser?: AuthenticatedUser,
  ) {
    const user = maybeUser || (queryOrUser && (queryOrUser as any).id ? (queryOrUser as AuthenticatedUser) : null);
    const query = maybeUser ? (queryOrUser as PublishingQueryDto) : {};
    return this.service.getQueue(user!.id, query);
  }

  @Get('calendar')
  @ApiOperation({ summary: 'Get calendar slot preview for scheduled dispatches' })
  async getCalendar(
    @Query() queryOrUser?: CalendarQueryDto | AuthenticatedUser,
    @CurrentUser() maybeUser?: AuthenticatedUser,
  ) {
    const user = maybeUser || (queryOrUser && (queryOrUser as any).id ? (queryOrUser as AuthenticatedUser) : null);
    const query = maybeUser ? (queryOrUser as CalendarQueryDto) : {};
    return this.service.getCalendar(user!.id, query);
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Cancel a scheduled pin and revert creative to APPROVED status' })
  async cancel(
    @Param('id') pinId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.cancel(pinId, user.id);
  }

  @Post(':id/publish-now')
  @ApiOperation({ summary: 'Immediately dispatch a scheduled pin to Pinterest API v5' })
  async publishNow(
    @Param('id') pinId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.publishNow(pinId, user.id);
  }

  @Get('status')
  @ApiOperation({ summary: 'Get global publishing pause status' })
  getStatus() {
    return this.service.getPauseStatus();
  }

  @Post('pause-all')
  @UseGuards(OwnerGuard)
  @ApiOperation({ summary: 'Global emergency pause on publishing dispatches' })
  pauseAll(@CurrentUser() user: AuthenticatedUser) {
    return this.service.pauseAll(user?.id || 'system');
  }

  @Post('resume-all')
  @UseGuards(OwnerGuard)
  @ApiOperation({ summary: 'Resume publishing schedule dispatches' })
  resumeAll(@CurrentUser() user: AuthenticatedUser) {
    return this.service.resumeAll(user?.id || 'system');
  }

  @Post('autopilot-run')
  @ApiOperation({ summary: 'Preview Mode C slots without scheduling or sending' })
  async runAutopilot(
    @CurrentUser() user: AuthenticatedUser,
    @Query('afterId') afterId?: string,
  ) {
    return this.service.runAutopilotDispatch(user?.id, afterId);
  }

  @Post('export-pack')
  @ApiOperation({ summary: 'Preview selected approved creatives or confirm their CSV or RSS release' })
  async exportPack(@Body() dto: ExportPackDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.external.release(user.id, dto);
  }

  @Get('receipts')
  receipts(
    @Query() queryOrUser?: ReceiptHistoryQueryDto | AuthenticatedUser,
    @CurrentUser() maybeUser?: AuthenticatedUser,
  ) {
    const user = maybeUser || (queryOrUser && (queryOrUser as any).id ? (queryOrUser as AuthenticatedUser) : null);
    const query = maybeUser ? (queryOrUser as ReceiptHistoryQueryDto) : {};
    return this.service.external.history(user!.id, query);
  }

  @Get('receipts/:id/csv')
  download(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.external.download(user.id,id);
  }

  @Post('feed/setup')
  @UseGuards(OwnerGuard)
  setup(@Body() dto: FeedSiteDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.external.setup(user.id,dto.websiteId);
  }

  @Post('feed/enable')
  @UseGuards(OwnerGuard)
  enable(@Body() dto: EnableFeedDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.external.enable(user.id,dto);
  }

  @Post('feed/disable')
  @UseGuards(OwnerGuard)
  disable(@Body() dto: DisableFeedDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.external.disable(user.id, dto.websiteId, dto.cancelFutureReleases === true);
  }
}
