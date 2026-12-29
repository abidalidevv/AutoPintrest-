import {
  Controller,
  Get,
  Post,
  Query,
  Body,
  UseGuards,
  Inject,
  Optional,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiCookieAuth } from '@nestjs/swagger';
import { AuthGuard } from '../guards/auth.guard.js';
import { CurrentUser, type AuthenticatedUser } from '../common/current-user.decorator.js';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from '../services/audit.service.js';
import { AnalyticsService } from '../services/analytics.service.js';
import { GoogleAnalyticsService } from '../services/google-analytics.service.js';
import { GoogleAuthService } from '../services/google-auth.service.js';
import { AdSenseService } from '../services/adsense.service.js';
import { PinterestService } from '../services/pinterest.service.js';
import { AnalyticsQueryDto, SyncAnalyticsDto, ApprovePresetRecommendationDto } from '../dto/analytics.dto.js';

@ApiTags('Analytics & Revenue')
@Controller('analytics')
@UseGuards(AuthGuard)
@ApiCookieAuth()
@ApiBearerAuth()
export class AnalyticsController {
  private readonly service: AnalyticsService;

  constructor(
    @Optional() @Inject(AnalyticsService) private readonly analyticsService?: any,
    @Optional() @Inject(AuditService) private readonly auditService?: AuditService,
  ) {
    if (analyticsService && typeof analyticsService === 'object' && 'getOverview' in analyticsService) {
      this.service = analyticsService;
    } else if (analyticsService) {
      const prisma = analyticsService as PrismaService;
      const audit = auditService || new AuditService(prisma);
      const googleAuth = new GoogleAuthService(prisma, audit);
      const ga4 = new GoogleAnalyticsService(prisma, audit, googleAuth);
      const adsense = new AdSenseService(prisma, audit, googleAuth);
      const ptr = new PinterestService(prisma, audit);
      this.service = new AnalyticsService(prisma, audit, ga4, adsense, ptr);
    } else {
      const prisma = new PrismaService();
      const audit = auditService || new AuditService(prisma);
      const googleAuth = new GoogleAuthService(prisma, audit);
      const ga4 = new GoogleAnalyticsService(prisma, audit, googleAuth);
      const adsense = new AdSenseService(prisma, audit, googleAuth);
      const ptr = new PinterestService(prisma, audit);
      this.service = new AnalyticsService(prisma, audit, ga4, adsense, ptr);
    }
  }

  @Get('overview')
  @ApiOperation({ summary: 'High-level performance, traffic and net profit overview' })
  async getOverview(
    @Query() queryOrUser?: AnalyticsQueryDto | AuthenticatedUser,
    @CurrentUser() maybeUser?: AuthenticatedUser,
  ) {
    const user = maybeUser || (queryOrUser && (queryOrUser as any).id ? (queryOrUser as AuthenticatedUser) : null);
    const query = maybeUser ? (queryOrUser as AnalyticsQueryDto) : {};
    return this.service.getOverview(user!.id, query);
  }

  @Get('timeseries')
  @ApiOperation({ summary: '14-day / 30-day time series data for charts' })
  async getTimeSeries(
    @Query() queryOrUser?: AnalyticsQueryDto | AuthenticatedUser,
    @CurrentUser() maybeUser?: AuthenticatedUser,
  ) {
    const user = maybeUser || (queryOrUser && (queryOrUser as any).id ? (queryOrUser as AuthenticatedUser) : null);
    const query = maybeUser ? (queryOrUser as AnalyticsQueryDto) : {};
    return this.service.getTimeSeries(user!.id, query);
  }

  @Get('attribution-ledger')
  @ApiOperation({
    summary: 'Attribution Ledger reconciling Pinterest outbound clicks, GA4 sessions, and AdSense revenue',
    description: 'Enforces strict metric separation and explicit ESTIMATED ALLOCATION labels on creative revenue.',
  })
  async getAttributionLedger(
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.getAttributionLedger(user.id, query);
  }

  @Get('top-pins')
  @ApiOperation({ summary: 'Top performing Pins ranked by clicks and attributed revenue' })
  async getTopPins(
    @Query('limit') limit?: number,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.service.getTopPins(user!.id, limit ? Number(limit) : 10);
  }

  @Get('top-campaigns')
  @ApiOperation({ summary: 'Top campaigns ranked by impressions, traffic, and attributed revenue' })
  async getTopCampaigns(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getTopCampaigns(user.id);
  }

  @Post('sync')
  @ApiOperation({ summary: 'Sync GA4, AdSense and Pinterest metrics' })
  async syncAnalytics(
    @Body() body?: SyncAnalyticsDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const userId = user?.id || 'system';
    return this.service.syncAllAnalytics(userId, body);
  }

  @Get('templates')
  @ApiOperation({ summary: 'Performance breakdown by template family and destination route' })
  async getTemplatePerformance(
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.getTemplatePerformance(user.id, query);
  }

  @Get('recommendations')
  @ApiOperation({ summary: 'Sample-gated layout recommendations requiring explicit owner approval' })
  async getLearningRecommendations(
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.getLearningRecommendations(user.id, query);
  }

  @Post('recommendations/approve')
  @ApiOperation({ summary: 'Apply owner-approved layout recommendation to website preset' })
  async approvePresetRecommendation(
    @Body() body: ApprovePresetRecommendationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.approvePresetRecommendation(body.websiteId, body.recommendedLayouts, user.id);
  }
}
