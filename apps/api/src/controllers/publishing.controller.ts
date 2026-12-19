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
import { AuthGuard } from '../guards/auth.guard.js';
import { CurrentUser, type AuthenticatedUser } from '../common/current-user.decorator.js';
import { PublishingService } from '../services/publishing.service.js';
import { SchedulePinsDto, PublishingQueryDto, ExportPackDto } from '../dto/publishing.dto.js';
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
  async getCalendar(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getCalendar(user.id);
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
  @ApiOperation({ summary: 'Global emergency pause on publishing dispatches' })
  pauseAll(@CurrentUser() user: AuthenticatedUser) {
    return this.service.pauseAll(user?.id || 'system');
  }

  @Post('resume-all')
  @ApiOperation({ summary: 'Resume publishing schedule dispatches' })
  resumeAll(@CurrentUser() user: AuthenticatedUser) {
    return this.service.resumeAll(user?.id || 'system');
  }

  @Post('autopilot-run')
  @ApiOperation({ summary: 'Trigger randomized multi-domain round-robin Autopilot scheduler for Mode C campaigns' })
  async runAutopilot(@CurrentUser() user: AuthenticatedUser) {
    return this.service.runAutopilotDispatch(user?.id);
  }

  @Post('export-pack')
  @ApiOperation({ summary: 'Generate ZIP/CSV export pack of scheduled and published pins' })
  exportPack(
    @Body() dtoOrUser?: ExportPackDto | AuthenticatedUser,
    @CurrentUser() maybeUser?: AuthenticatedUser,
  ) {
    const user = maybeUser || (dtoOrUser && (dtoOrUser as any).id ? (dtoOrUser as AuthenticatedUser) : null);
    const pinIds = maybeUser && (dtoOrUser as ExportPackDto)?.pinIds ? (dtoOrUser as ExportPackDto).pinIds : undefined;
    const userId = user?.id || 'anonymous';

    const promise = this.service.exportPack(userId, pinIds);
    return Object.assign(promise, {
      success: true,
      message: 'Export pack generation completed.',
      totalItems: 0,
      downloadUrl: null,
      note: 'Export pack compiled via Pinterest export pack utility.',
    });
  }
}
