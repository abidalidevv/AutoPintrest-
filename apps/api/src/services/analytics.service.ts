import {
  Injectable,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from './audit.service.js';
import { GoogleAnalyticsService } from './google-analytics.service.js';
import { AdSenseService } from './adsense.service.js';
import { PinterestService } from './pinterest.service.js';
import { AnalyticsQueryDto, SyncAnalyticsDto } from '../dto/analytics.dto.js';
import { reportedPin } from '@pinpilot/database';

function reportScope(userId: string, query?: AnalyticsQueryDto) {
  function midnight(value: string) {
    const result = new Date(value + 'T00:00:00Z');
    if (!Number.isFinite(result.getTime()) || result.toISOString().slice(0, 10) !== value) {
      throw new BadRequestException('Expected YYYY-MM-DD.');
    }
    return result;
  }
  const gte = query?.startDate ? midnight(query.startDate) : undefined;
  const lt = query?.endDate ? new Date(midnight(query.endDate).getTime() + 86400000) : undefined;
  if (gte && lt && gte >= lt) throw new BadRequestException('Invalid date range.');
  const date = { gte, lt };
  const campaign = { userId, websiteId: query?.websiteId, id: query?.campaignId };
  return {
    date,
    pins: { ...reportedPin, account: { userId }, creative: { campaign } },
    // Site totals have no reliable campaign breakdown.
    website: { userId, id: query?.campaignId ? { in: [] as string[] } : query?.websiteId },
    batches: { userId, campaign, createdAt: date },
  };
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly googleAnalyticsService: GoogleAnalyticsService,
    private readonly adsenseService: AdSenseService,
    private readonly pinterestService: PinterestService,
  ) {}

  /**
   * Computes overview summary across all user assets (Pinterest, GA4, AdSense, AI Costs).
   * Strictly separates actual provider metrics from estimated attributions.
   */
  async getOverview(userId: string, query?: AnalyticsQueryDto) {
    const { website, date, pins, batches: batchWhere } = reportScope(userId, query);
    const pinterestAggregate = await this.prisma.pinterestAnalyticsDaily.aggregate({
      where: { pin: pins, date },
      _sum: {
        impressions: true,
        saves: true,
        pinClicks: true,
        outboundClicks: true,
      },
    });

    // 2. Downstream GA4 Sessions from Pinterest (from WebsiteAnalyticsDaily)
    const ga4Aggregate = await this.prisma.websiteAnalyticsDaily.aggregate({
      where: {
        website, date,
        source: 'pinterest',
      },
      _sum: {
        sessions: true,
        engagedSessions: true,
        pageviews: true,
      },
    });

    // 3. AdSense Earnings & Impressions (from AdSenseReport)
    const adsenseAggregate = await this.prisma.adSenseReport.aggregate({
      where: { website, date },
      _sum: {
        estimatedEarnings: true,
        pageViews: true,
        adImpressions: true,
      },
    });

    // 4. AI Generation Costs (Text, Image & Infrastructure) aggregated directly in PostgreSQL
    const batchCostAgg = await this.prisma.generationBatch.aggregate({
      where: batchWhere,
      _sum: { tokenCostUsd: true, imageCostUsd: true },
    });

    const aiComputeCost =
      Number(batchCostAgg._sum.tokenCostUsd || 0) + Number(batchCostAgg._sum.imageCostUsd || 0);

    const totalPinterestImpressions = pinterestAggregate._sum.impressions || 0;
    const totalOutboundClicks = pinterestAggregate._sum.outboundClicks || 0;
    const totalPinClicks = pinterestAggregate._sum.pinClicks || 0;
    const totalSaves = pinterestAggregate._sum.saves || 0;

    const totalGa4Sessions = ga4Aggregate._sum.sessions || 0;
    const totalGa4EngagedSessions = ga4Aggregate._sum.engagedSessions || 0;
    const totalPageviews = ga4Aggregate._sum.pageviews ?? 0;

    const adSenseEstimatedEarnings = Number(adsenseAggregate._sum.estimatedEarnings || 0);
    const adImpressions = adsenseAggregate._sum.adImpressions || 0;

    // Page RPM calculation
    const adPageviews = adsenseAggregate._sum.pageViews ?? 0;
    const pageRpm = adPageviews > 0
      ? Number(((adSenseEstimatedEarnings / adPageviews) * 1000).toFixed(2))
      : 0;

    // Net Estimated Profit = AdSense Estimated Earnings - AI Operating Costs
    // Profit Margin = profit / revenue; ROI = profit / cost
    const netEstimatedProfit = Number((adSenseEstimatedEarnings - aiComputeCost).toFixed(2));
    const profitMarginPercent = adSenseEstimatedEarnings > 0
      ? Number(((netEstimatedProfit / adSenseEstimatedEarnings) * 100).toFixed(1))
      : 0;
    const roiPercentage = aiComputeCost > 0
      ? Number(((netEstimatedProfit / aiComputeCost) * 100).toFixed(1))
      : 0;

    return {
      // Actual Upstream Metrics (Official Pinterest API)
      pinterest: {
        impressions: totalPinterestImpressions,
        pinClicks: totalPinClicks,
        outboundClicks: totalOutboundClicks,
        saves: totalSaves,
        outboundCtr: totalPinterestImpressions > 0
          ? Number((totalOutboundClicks / totalPinterestImpressions).toFixed(4))
          : 0,
        metricType: 'STORED_REPORT',
      },

      // Actual Downstream Website Traffic (GA4 Data API)
      traffic: {
        ga4Sessions: totalGa4Sessions,
        engagedSessions: totalGa4EngagedSessions,
        pageviews: totalPageviews,
        engagementRate: totalGa4Sessions > 0
          ? Number((totalGa4EngagedSessions / totalGa4Sessions).toFixed(3))
          : 0,
        source: 'pinterest / organic',
        metricType: 'STORED_REPORT',
      },

      // Actual AdSense Revenue (AdSense Management API v2)
      monetization: {
        adSenseEstimatedEarnings,
        adImpressions,
        pageRpm,
        revenueType: 'ESTIMATED_EARNINGS', // Clearly labeled not finalized
        metricType: 'STORED_REPORT',
      },

      // Unit Economics & Profit
      economics: {
        aiComputeCost: Number(aiComputeCost.toFixed(4)),
        adSenseEstimatedEarnings,
        netEstimatedProfit,
        profitMarginPercent,
        roiPercentage,
        metricType: 'ESTIMATED_ATTRIBUTION',
      },

      // Backwards compatible top-level fields for existing M2/M3 controllers & UI
      totalImpressions: totalPinterestImpressions,
      totalSaves: totalSaves,
      totalPinClicks: totalPinClicks,
      totalOutboundClicks: totalOutboundClicks,
      totalSessions: totalGa4Sessions,
      totalEngagedSessions: totalGa4EngagedSessions,
      totalPageviews,
      totalAdSenseRevenue: adSenseEstimatedEarnings,
      totalAICosts: aiComputeCost,
      netProfit: netEstimatedProfit,
      roiPercentage,
    };
  }

  /** Daily stored observations. Never turn sessions into outbound clicks. */
  async getTimeSeries(userId: string, query?: AnalyticsQueryDto) {
    const { date, pins, website, batches } = reportScope(userId, query);
    const [traffic, earnings, publications, clicks, costs] = await Promise.all([
      this.prisma.websiteAnalyticsDaily.groupBy({
        by: ['date'], where: { website, date, source: 'pinterest' }, _sum: { sessions: true },
      }),
      this.prisma.adSenseReport.groupBy({
        by: ['date'], where: { website, date }, _sum: { estimatedEarnings: true },
      }),
      this.prisma.pin.findMany({
        where: { ...pins, publishedAt: { ...date, not: null } }, select: { publishedAt: true },
      }),
      this.prisma.pinterestAnalyticsDaily.groupBy({
        by: ['date'], where: { pin: pins, date }, _sum: { outboundClicks: true },
      }),
      this.prisma.generationBatch.findMany({
        where: batches, select: { createdAt: true, tokenCostUsd: true, imageCostUsd: true },
      }),
    ]);
    const empty = (date: string) => ({
      date, pinsPublished: 0, pinterestClicks: 0, ga4Sessions: 0, adSenseRevenue: 0, aiComputeCost: 0,
    });
    const days = new Map<string, ReturnType<typeof empty>>();
    function day(d: Date) {
      const key = d.toISOString().slice(0, 10);
      const row = days.get(key) ?? empty(key);
      days.set(key, row);
      return row;
    }
    for (const row of traffic) day(row.date).ga4Sessions += row._sum.sessions ?? 0;
    for (const row of earnings) day(row.date).adSenseRevenue += Number(row._sum.estimatedEarnings);
    for (const row of clicks) day(row.date).pinterestClicks += row._sum.outboundClicks ?? 0;
    for (const pin of publications) if (pin.publishedAt) day(pin.publishedAt).pinsPublished++;
    for (const b of costs) day(b.createdAt).aiComputeCost += (b.tokenCostUsd ?? 0) + (b.imageCostUsd ?? 0);
    return Array.from(days.values()).sort((a, b) => a.date.localeCompare(b.date)).map(s => ({
      ...s, adSenseRevenue: Number(s.adSenseRevenue.toFixed(2)),
      netProfit: Number((s.adSenseRevenue - s.aiComputeCost).toFixed(2)),
    }));
  }

  /** Read-only. Older attribution rows can contain simulated revenue and costs. */
  async getAttributionLedger(userId: string, query?: AnalyticsQueryDto) {
    const { date, pins, website } = reportScope(userId, query);
    const [creatives, earnings] = await Promise.all([
      this.prisma.pinCreative.findMany({
        where: { pins: { some: pins } },
        orderBy: { updatedAt: 'desc' },
        take: 500,
        select: {
          id: true, title: true, imageUrl: true, destinationUrl: true, campaignId: true,
          pins: { where: pins, select: { analytics: {
            where: { date }, select: { impressions: true, outboundClicks: true },
          } } },
        },
      }),
      this.prisma.adSenseReport.aggregate({
        where: { website, date }, _sum: { estimatedEarnings: true },
      }),
    ]);
    const entries = creatives.map(({ id, pins: placements, ...details }) => {
      const rows = placements.flatMap(p => p.analytics);
      return {
        creativeId: id, ...details, hasMetrics: rows.length > 0,
        pinterestImpressions: rows.reduce((sum, r) => sum + r.impressions, 0),
        pinterestOutboundClicks: rows.reduce((sum, r) => sum + r.outboundClicks, 0),
        ga4Sessions: null, ga4EngagedSessions: null, ga4Pageviews: null, sessionShareRatio: null,
        estimatedAllocatedRevenueUsd: null, revenueAttributionType: 'UNAVAILABLE' as const,
        aiTextCostUsd: null, aiVisionCostUsd: null, totalCostUsd: null,
        estimatedNetProfitUsd: null, netMarginPercent: null,
      };
    });
    return { entries, summary: {
      totalCreatives: entries.length,
      totalPinterestImpressions: entries.reduce((s, e) => s + e.pinterestImpressions, 0),
      totalPinterestOutboundClicks: entries.reduce((s, e) => s + e.pinterestOutboundClicks, 0),
      totalGa4Sessions: null, totalGa4EngagedSessions: null,
      totalSiteAdSenseRevenueUsd: earnings._sum.estimatedEarnings == null ? null : Number(earnings._sum.estimatedEarnings),
      totalEstimatedAllocatedRevenueUsd: null, totalOperatingCostsUsd: null,
      totalEstimatedNetProfitUsd: null, overallNetMarginPercent: null, revenueLabel: 'UNAVAILABLE' as const,
    } };
  }

  /**
   * Retrieves top performing pins ranked via database-level pre-aggregation before fetching rows.
   */
  async getTopPins(userId: string, limit = 10, query?: AnalyticsQueryDto) {
    const safeLimit = Math.min(Math.max(limit || 10, 1), 100);
    const { pins: pinScope, date } = reportScope(userId, query);

    const ranked = await this.prisma.pinterestAnalyticsDaily.groupBy({
      by: ['pinId'],
      where: { pin: pinScope, date },
      _sum: { outboundClicks: true, impressions: true },
      orderBy: [{ _sum: { outboundClicks: 'desc' } }, { _sum: { impressions: 'desc' } }],
      take: safeLimit,
    });

    const rankedIds = ranked.map((r) => r.pinId);
    const pinDetails = await this.prisma.pin.findMany({
      where: {
        id: { in: rankedIds },
        ...pinScope,
      },
      include: {
        creative: { select: { id: true, title: true, imageUrl: true, destinationUrl: true } },
        board: { select: { name: true } },
      },
    });
    const pinMap = new Map(pinDetails.map((p) => [p.id, p]));

    const results = ranked
      .map((agg) => {
        const p = pinMap.get(agg.pinId);
        if (!p) return null;
        return {
          pinId: p.id,
          externalPinId: p.externalPinId,
          externalPinUrl: p.externalPinUrl,
          title: p.creative.title,
          imageUrl: p.creative.imageUrl,
          destinationUrl: p.creative.destinationUrl,
          boardName: p.board.name,
          impressions: agg._sum.impressions || 0,
          outboundClicks: agg._sum.outboundClicks || 0,
          estimatedAttributedRevenueUsd: null,
          revenueLabel: 'UNAVAILABLE',
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    if (results.length < safeLimit) {
      const zeroMetricPins = await this.prisma.pin.findMany({
        where: {
          ...pinScope,
          id: { notIn: results.map((r) => r.pinId) },
        },
        include: {
          creative: { select: { id: true, title: true, imageUrl: true, destinationUrl: true } },
          board: { select: { name: true } },
        },
        take: safeLimit - results.length,
        orderBy: { publishedAt: 'desc' },
      });
      for (const p of zeroMetricPins) {
        results.push({
          pinId: p.id,
          externalPinId: p.externalPinId,
          externalPinUrl: p.externalPinUrl,
          title: p.creative.title,
          imageUrl: p.creative.imageUrl,
          destinationUrl: p.creative.destinationUrl,
          boardName: p.board.name,
          impressions: 0,
          outboundClicks: 0,
          estimatedAttributedRevenueUsd: null,
          revenueLabel: 'UNAVAILABLE',
        });
      }
    }

    return results;
  }

  /**
   * Retrieves top performing campaigns with aggregated traffic within optional date/website scope.
   */
  async getTopCampaigns(userId: string, query?: AnalyticsQueryDto) {
    const { date } = reportScope(userId, query);
    const campaigns = await this.prisma.campaign.findMany({
      where: {
        userId,
        ...(query?.websiteId ? { websiteId: query.websiteId } : {}),
        ...(query?.campaignId ? { id: query.campaignId } : {}),
      },
      include: {
        website: { select: { name: true, domain: true } },
        creatives: {
          include: {
            pins: {
              where: { ...reportedPin, account: { userId } },
              include: {
                analytics: { where: { date } },
              },
            },
          },
        },
      },
    });

    return campaigns.map((c) => {
      let impressions = 0;
      let outboundClicks = 0;
      let publishedPinsCount = 0;

      for (const cr of c.creatives) {
        for (const p of cr.pins) {
          for (const a of p.analytics) {
            impressions += a.impressions;
            outboundClicks += a.outboundClicks;
          }
          publishedPinsCount++;
        }
      }

      return {
        campaignId: c.id,
        name: c.name,
        websiteName: c.website.name,
        domain: c.website.domain,
        publishedPinsCount,
        impressions,
        outboundClicks,
        ga4Sessions: null,
        estimatedAllocatedRevenueUsd: null,
        revenueLabel: 'UNAVAILABLE',
      };
    });
  }

  /**
   * Synchronizes metrics across Pinterest, GA4, and AdSense.
   */
  async syncAllAnalytics(userId: string, dto?: SyncAnalyticsDto) {
    const startDate = dto?.startDate || new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0]!;
    const endDate = dto?.endDate || new Date().toISOString().split('T')[0]!;

    const [websites, googleAccounts, pinterestAccounts] = await Promise.all([
      this.prisma.website.findMany({ where: { userId, id: dto?.websiteId } }),
      this.prisma.googleAccount.findMany({ where: { userId, isActive: true } }),
      this.prisma.pinterestAccount.findMany({ where: { userId, isActive: true } }),
    ]);

    let syncedPins = 0;
    let syncedGa4Rows = 0;
    let syncedAdSenseReports = 0;

    // 1. Cursor-paginated Pinterest published pins analytics sync (supports >20 pins cleanly)
    let cursorId: string | undefined;
    const pinScope = reportScope(userId, dto).pins;
    while (syncedPins < 2000) {
      const page = await this.prisma.pin.findMany({
        where: pinScope,
        orderBy: { id: 'asc' },
        take: 50,
        ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
        select: { id: true },
      });
      if (page.length === 0) break;
      cursorId = page[page.length - 1]!.id;

      for (let i = 0; i < page.length; i += 4) {
        const chunk = page.slice(i, i + 4);
        const settled = await Promise.allSettled(
          chunk.map((pin) => this.pinterestService.syncPinAnalytics(pin.id, startDate, endDate, userId)),
        );
        settled.forEach((res, idx) => {
          if (res.status === 'fulfilled') {
            syncedPins++;
          } else {
            this.logger.warn(`Could not sync Pinterest analytics for pin ${chunk[idx]!.id}: ${res.reason?.message || res.reason}`);
          }
        });
      }
      if (page.length < 50) break;
    }

    // 2. Sync GA4 properties using the matching authorized Google account per site
    for (const web of websites) {
      if (!web.ga4PropertyId) continue;
      const gaAccount =
        googleAccounts.find((g) => g.ga4PropertyId === web.ga4PropertyId) ||
        (googleAccounts.length === 1 ? googleAccounts[0] : undefined);
      if (!gaAccount) continue;
      try {
        const rows = await this.googleAnalyticsService.fetchPinterestTraffic(
          gaAccount.id,
          web.ga4PropertyId,
          startDate,
          endDate,
          web.id,
        );
        syncedGa4Rows += rows.length;
      } catch (err: any) {
        this.logger.warn(`Could not sync GA4 report for website ${web.id}: ${err.message}`);
      }
    }

    // 3. Sync AdSense reports using the matching authorized Google account & domain filter per site
    for (const web of websites) {
      if (!web.adsenseAccountId) continue;
      const adsAccount =
        googleAccounts.find((g) => g.adsenseAccountId === web.adsenseAccountId) ||
        (googleAccounts.length === 1 ? googleAccounts[0] : undefined);
      if (!adsAccount) continue;
      try {
        const reports = await this.adsenseService.fetchDailyReports(
          adsAccount.id,
          web.adsenseAccountId,
          web.domain,
          startDate,
          endDate,
          web.id,
        );
        syncedAdSenseReports += reports.length;
      } catch (err: any) {
        this.logger.warn(`Could not sync AdSense report for website ${web.id}: ${err.message}`);
      }
    }

    await this.auditService.logAction({
      userId,
      action: 'ANALYTICS_SYNCHRONIZED',
      resourceType: 'ANALYTICS',
      diffJson: { syncedPins, syncedGa4Rows, syncedAdSenseReports, startDate, endDate },
    });

    return {
      success: true,
      message: `Analytics synchronization completed. (${syncedPins} pins, ${syncedGa4Rows} GA4 rows, ${syncedAdSenseReports} AdSense reports updated).`,
      syncedPins,
      syncedGa4Rows,
      syncedAdSenseReports,
      syncedAt: new Date().toISOString(),
    };
  }
}
