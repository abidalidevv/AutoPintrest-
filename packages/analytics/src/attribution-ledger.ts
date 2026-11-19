import { GA4ReportRow } from './ga4.js';
import { AdSenseDailyReport } from './adsense.js';
import { PinterestPinAnalytics } from './pinterest-analytics.js';

export interface CreativeCostData {
  creativeId: string;
  aiTextCostUsd: number;
  aiVisionCostUsd: number;
  hostingCostShareUsd?: number;
}

export interface AttributionLedgerEntry {
  creativeId: string;
  articleId?: string;
  destinationUrl: string;

  // UPSTREAM PINTEREST METRICS (Never conflate with downstream sessions)
  pinterestImpressions: number;
  pinterestPinClicks: number;
  pinterestOutboundClicks: number;
  pinterestSaves: number;
  pinterestOutboundCtr: number;

  // DOWNSTREAM WEBSITE METRICS (GA4)
  ga4Sessions: number;
  ga4EngagedSessions: number;
  ga4Pageviews: number;
  ga4BounceRate: number;

  // REVENUE & ATTRIBUTION (Strictly labeled ESTIMATED ALLOCATION)
  revenueAttributionType: 'ESTIMATED_ALLOCATION' | 'UNAVAILABLE';
  sessionShareRatio: number;
  estimatedAllocatedRevenueUsd: number;

  // UNIT ECONOMICS & NET MARGIN
  aiComputeCostUsd: number;
  hostingCostShareUsd: number;
  totalCostUsd: number;
  estimatedNetProfitUsd: number;
  netUnitMarginPercent: number;
  estimatedRpmUsd: number;
}

export interface AttributionLedgerSummary {
  totalCreatives: number;
  totalPinterestImpressions: number;
  totalPinterestOutboundClicks: number;
  totalGa4Sessions: number;
  totalGa4EngagedSessions: number;
  totalSiteAdSenseRevenueUsd: number;
  totalEstimatedAllocatedRevenueUsd: number;
  totalOperatingCostsUsd: number;
  totalEstimatedNetProfitUsd: number;
  overallNetMarginPercent: number;
  revenueLabel: 'ESTIMATED ALLOCATION';
}

export class AttributionLedger {
  /**
   * Reconciles upstream Pinterest events, downstream GA4 sessions, and AdSense revenue.
   * Enforces metric separation and explicit 'ESTIMATED ALLOCATION' revenue tags.
   */
  static buildLedger(options: {
    pinterestData: PinterestPinAnalytics[];
    ga4Data: GA4ReportRow[];
    adSenseReport: AdSenseDailyReport;
    costs: CreativeCostData[];
  }): { entries: AttributionLedgerEntry[]; summary: AttributionLedgerSummary } {
    const { pinterestData, ga4Data, adSenseReport, costs } = options;

    // 1. Calculate total site-level GA4 sessions across all Pinterest traffic
    const totalSiteGa4Sessions = ga4Data.reduce((acc, row) => acc + row.sessions, 0);

    // Map helpers
    const ga4ByCreative = new Map<string, GA4ReportRow>();
    for (const row of ga4Data) {
      if (row.creativeId) {
        ga4ByCreative.set(row.creativeId, row);
      }
    }

    const costsByCreative = new Map<string, CreativeCostData>();
    for (const cost of costs) {
      costsByCreative.set(cost.creativeId, cost);
    }

    const entries: AttributionLedgerEntry[] = [];

    let sumPinterestImpressions = 0;
    let sumPinterestOutboundClicks = 0;
    let sumGa4Sessions = 0;
    let sumGa4EngagedSessions = 0;
    let sumAllocatedRevenue = 0;
    let sumOperatingCosts = 0;
    let sumNetProfit = 0;

    for (const pin of pinterestData) {
      const creativeId = pin.creativeId || pin.pinId;
      const ga4 = ga4ByCreative.get(creativeId);
      const cost = costsByCreative.get(creativeId) || {
        creativeId,
        aiTextCostUsd: 0.005,
        aiVisionCostUsd: 0.04,
        hostingCostShareUsd: 0.002,
      };

      const creativeGa4Sessions = ga4?.sessions || 0;
      const sessionShare =
        totalSiteGa4Sessions > 0 ? creativeGa4Sessions / totalSiteGa4Sessions : 0;

      // Revenue calculated strictly as proportional session share
      const estimatedAllocatedRevenue = Number(
        (sessionShare * adSenseReport.estimatedEarningsUsd).toFixed(4)
      );

      const aiComputeCost = cost.aiTextCostUsd + cost.aiVisionCostUsd;
      const hostingCost = cost.hostingCostShareUsd || 0;
      const totalCost = Number((aiComputeCost + hostingCost).toFixed(4));
      const netProfit = Number((estimatedAllocatedRevenue - totalCost).toFixed(4));

      const marginPercent =
        totalCost > 0
          ? Number(((netProfit / totalCost) * 100).toFixed(2))
          : 0;

      const estimatedRpm =
        creativeGa4Sessions > 0
          ? Number(((estimatedAllocatedRevenue / creativeGa4Sessions) * 1000).toFixed(2))
          : 0;

      const entry: AttributionLedgerEntry = {
        creativeId,
        destinationUrl: ga4?.landingPage || 'unknown',
        // Upstream Pinterest metrics
        pinterestImpressions: pin.impressions,
        pinterestPinClicks: pin.pinClicks,
        pinterestOutboundClicks: pin.outboundClicks,
        pinterestSaves: pin.saves,
        pinterestOutboundCtr: pin.outboundCtr,
        // Downstream GA4 metrics
        ga4Sessions: creativeGa4Sessions,
        ga4EngagedSessions: ga4?.engagedSessions || 0,
        ga4Pageviews: ga4?.pageviews || 0,
        ga4BounceRate: ga4?.bounceRate || 0,
        // Attribution and unit economics
        revenueAttributionType: 'ESTIMATED_ALLOCATION',
        sessionShareRatio: Number(sessionShare.toFixed(4)),
        estimatedAllocatedRevenueUsd: estimatedAllocatedRevenue,
        aiComputeCostUsd: Number(aiComputeCost.toFixed(4)),
        hostingCostShareUsd: Number(hostingCost.toFixed(4)),
        totalCostUsd: totalCost,
        estimatedNetProfitUsd: netProfit,
        netUnitMarginPercent: marginPercent,
        estimatedRpmUsd: estimatedRpm,
      };

      entries.push(entry);

      sumPinterestImpressions += pin.impressions;
      sumPinterestOutboundClicks += pin.outboundClicks;
      sumGa4Sessions += creativeGa4Sessions;
      sumGa4EngagedSessions += entry.ga4EngagedSessions;
      sumAllocatedRevenue += estimatedAllocatedRevenue;
      sumOperatingCosts += totalCost;
      sumNetProfit += netProfit;
    }

    const overallMargin =
      sumOperatingCosts > 0
        ? Number(((sumNetProfit / sumOperatingCosts) * 100).toFixed(2))
        : 0;

    const summary: AttributionLedgerSummary = {
      totalCreatives: entries.length,
      totalPinterestImpressions: sumPinterestImpressions,
      totalPinterestOutboundClicks: sumPinterestOutboundClicks,
      totalGa4Sessions: sumGa4Sessions,
      totalGa4EngagedSessions: sumGa4EngagedSessions,
      totalSiteAdSenseRevenueUsd: adSenseReport.estimatedEarningsUsd,
      totalEstimatedAllocatedRevenueUsd: Number(sumAllocatedRevenue.toFixed(4)),
      totalOperatingCostsUsd: Number(sumOperatingCosts.toFixed(4)),
      totalEstimatedNetProfitUsd: Number(sumNetProfit.toFixed(4)),
      overallNetMarginPercent: overallMargin,
      revenueLabel: 'ESTIMATED ALLOCATION',
    };

    return { entries, summary };
  }
}
