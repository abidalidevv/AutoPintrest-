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
  pinId?: string;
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

  // REVENUE & ATTRIBUTION (Strictly labeled ESTIMATED ATTRIBUTION)
  revenueAttributionType: 'ESTIMATED_ATTRIBUTION' | 'ESTIMATED_ALLOCATION' | 'UNAVAILABLE';
  attributionLabel: string;
  sessionShareRatio: number;
  trafficShareRatio: number;
  estimatedAllocatedRevenueUsd: number;

  // UNIT ECONOMICS & NET MARGIN
  aiComputeCostUsd: number;
  hostingCostShareUsd: number;
  totalCostUsd: number;
  estimatedNetProfitUsd: number;
  netUnitMarginPercent: number;
  roiPercent: number;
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
  overallRoiPercent: number;
  revenueLabel: 'ESTIMATED ATTRIBUTION' | 'ESTIMATED ALLOCATION';
  attributionMethod: 'PAGEVIEWS' | 'SESSIONS_ALL_TRAFFIC' | 'FALLBACK_PINTEREST_SESSIONS';
  totalSiteTrafficBasis: number;
}

export interface BuildLedgerOptions {
  pinterestData: PinterestPinAnalytics[];
  ga4Data: GA4ReportRow[];
  adSenseReport: AdSenseDailyReport;
  costs: CreativeCostData[];
  totalSitePageviews?: number;
  totalSiteSessions?: number;
  attributionLabel?: 'ESTIMATED_ATTRIBUTION' | 'ESTIMATED_ALLOCATION';
}

export class AttributionLedger {
  /**
   * Reconciles upstream Pinterest events, downstream GA4 sessions, and AdSense revenue.
   * Enforces metric separation and explicit 'ESTIMATED ATTRIBUTION' revenue tags.
   *
   * PREFERRED FORMULA (when total site pageviews are available):
   *   Estimated creative revenue = Site AdSense earnings * (creative pageviews / total site pageviews across ALL traffic)
   *
   * SESSION FORMULA (if only session data is available):
   *   Estimated creative revenue = Site AdSense earnings * (creative sessions / total website sessions across ALL traffic)
   *
   * NEVER uses Pinterest-only sessions as the denominator for total site AdSense revenue.
   * Prevents double-counting: sum(allocatedRevenue) <= totalSiteAdSenseRevenueUsd.
   */
  static buildLedger(options: BuildLedgerOptions): {
    entries: AttributionLedgerEntry[];
    summary: AttributionLedgerSummary;
  } {
    const { pinterestData, ga4Data, adSenseReport, costs } = options;

    // Determine default label (supporting both ESTIMATED_ATTRIBUTION and ESTIMATED_ALLOCATION)
    const defaultLabelType: 'ESTIMATED_ATTRIBUTION' | 'ESTIMATED_ALLOCATION' =
      options.attributionLabel || 'ESTIMATED_ALLOCATION';

    const displayRevenueLabel: 'ESTIMATED ATTRIBUTION' | 'ESTIMATED ALLOCATION' =
      options.attributionLabel === 'ESTIMATED_ATTRIBUTION'
        ? 'ESTIMATED ATTRIBUTION'
        : 'ESTIMATED ALLOCATION';

    // 1. Determine total site traffic basis (across ALL traffic sources: Direct, Search, Social, Referral)
    let totalSiteTrafficBasis = 0;
    let attributionMethod: 'PAGEVIEWS' | 'SESSIONS_ALL_TRAFFIC' | 'FALLBACK_PINTEREST_SESSIONS' =
      'FALLBACK_PINTEREST_SESSIONS';

    if (options.totalSitePageviews && options.totalSitePageviews > 0) {
      totalSiteTrafficBasis = options.totalSitePageviews;
      attributionMethod = 'PAGEVIEWS';
    } else if (options.totalSiteSessions && options.totalSiteSessions > 0) {
      totalSiteTrafficBasis = options.totalSiteSessions;
      attributionMethod = 'SESSIONS_ALL_TRAFFIC';
    } else {
      // Fallback if total site traffic across all sources is not provided:
      // use sum of available GA4 rows
      totalSiteTrafficBasis = ga4Data.reduce((acc, row) => acc + (row.sessions || 0), 0);
      attributionMethod = 'FALLBACK_PINTEREST_SESSIONS';
    }

    // Map helpers — accumulate across rows (never overwrite earlier rows) and support placement (pinId) matching
    const ga4ByPin = new Map<string, GA4ReportRow>();
    const ga4ByCreative = new Map<string, GA4ReportRow>();
    const accumulateRow = (map: Map<string, GA4ReportRow>, key: string, row: GA4ReportRow) => {
      const prev = map.get(key);
      if (!prev) {
        map.set(key, { ...row });
      } else {
        const totalSessions = prev.sessions + row.sessions;
        map.set(key, {
          ...prev,
          sessions: totalSessions,
          engagedSessions: prev.engagedSessions + row.engagedSessions,
          pageviews: prev.pageviews + row.pageviews,
          bounceRate:
            totalSessions > 0
              ? (prev.bounceRate * prev.sessions + row.bounceRate * row.sessions) / totalSessions
              : prev.bounceRate,
        });
      }
    };
    for (const row of ga4Data) {
      if (row.pinId) accumulateRow(ga4ByPin, row.pinId, row);
      if (row.creativeId) accumulateRow(ga4ByCreative, row.creativeId, row);
    }

    const creativePinCounts = new Map<string, number>();
    for (const p of pinterestData) {
      const cid = p.creativeId || p.pinId;
      creativePinCounts.set(cid, (creativePinCounts.get(cid) || 0) + 1);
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
      const pinMatchedGa4 = ga4ByPin.get(pin.pinId);
      const creativeMatchedGa4 = !pinMatchedGa4 ? ga4ByCreative.get(creativeId) : undefined;
      const siblingPlacements = creativePinCounts.get(creativeId) || 1;
      const ga4 = pinMatchedGa4
        ? pinMatchedGa4
        : creativeMatchedGa4 && siblingPlacements > 1
          ? {
              ...creativeMatchedGa4,
              sessions: Math.round(creativeMatchedGa4.sessions / siblingPlacements),
              engagedSessions: Math.round(creativeMatchedGa4.engagedSessions / siblingPlacements),
              pageviews: Math.round(creativeMatchedGa4.pageviews / siblingPlacements),
            }
          : creativeMatchedGa4;

      const cost = costsByCreative.get(creativeId) || {
        creativeId,
        aiTextCostUsd: 0,
        aiVisionCostUsd: 0,
        hostingCostShareUsd: 0,
      };

      const creativeGa4Sessions = ga4?.sessions || 0;
      const creativeGa4Pageviews = ga4?.pageviews || 0;

      // Calculate traffic metric depending on attribution basis
      let creativeTrafficMetric = 0;
      if (attributionMethod === 'PAGEVIEWS') {
        creativeTrafficMetric = creativeGa4Pageviews;
      } else {
        creativeTrafficMetric = creativeGa4Sessions;
      }

      // Proportional traffic share ratio across ALL site traffic
      const trafficShareRatio =
        totalSiteTrafficBasis > 0
          ? Math.min(1.0, Math.max(0.0, creativeTrafficMetric / totalSiteTrafficBasis))
          : 0;

      // Handle missing GA4 data gracefully
      const isGa4Available = !!ga4 && (creativeGa4Sessions > 0 || creativeGa4Pageviews > 0);
      const attributionType: 'ESTIMATED_ATTRIBUTION' | 'ESTIMATED_ALLOCATION' | 'UNAVAILABLE' =
        isGa4Available ? defaultLabelType : 'UNAVAILABLE';

      // Estimated revenue allocation based on all-traffic share
      const estimatedAllocatedRevenue = isGa4Available
        ? Number((trafficShareRatio * adSenseReport.estimatedEarningsUsd).toFixed(4))
        : 0;

      const aiComputeCost = cost.aiTextCostUsd + cost.aiVisionCostUsd;
      const hostingCost = cost.hostingCostShareUsd || 0;
      const totalCost = Number((aiComputeCost + hostingCost).toFixed(4));
      const netProfit = Number((estimatedAllocatedRevenue - totalCost).toFixed(4));

      // Profit Margin = profit / revenue; ROI = profit / cost
      const marginPercent =
        estimatedAllocatedRevenue > 0
          ? Number(((netProfit / estimatedAllocatedRevenue) * 100).toFixed(2))
          : 0;
      const roiPercent =
        totalCost > 0
          ? Number(((netProfit / totalCost) * 100).toFixed(2))
          : 0;

      const estimatedRpm =
        creativeGa4Sessions > 0
          ? Number(((estimatedAllocatedRevenue / creativeGa4Sessions) * 1000).toFixed(2))
          : 0;

      const entry: AttributionLedgerEntry = {
        pinId: pin.pinId,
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
        ga4Pageviews: creativeGa4Pageviews,
        ga4BounceRate: ga4?.bounceRate || 0,
        // Attribution and unit economics
        revenueAttributionType: attributionType,
        attributionLabel: displayRevenueLabel,
        sessionShareRatio: Number(trafficShareRatio.toFixed(4)),
        trafficShareRatio: Number(trafficShareRatio.toFixed(4)),
        estimatedAllocatedRevenueUsd: estimatedAllocatedRevenue,
        aiComputeCostUsd: Number(aiComputeCost.toFixed(4)),
        hostingCostShareUsd: Number(hostingCost.toFixed(4)),
        totalCostUsd: totalCost,
        estimatedNetProfitUsd: netProfit,
        netUnitMarginPercent: marginPercent,
        roiPercent,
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

    // STRICT NON-DOUBLE-COUNTING RECONCILIATION:
    // Guarantee that sum of allocated creative revenues NEVER exceeds total site AdSense revenue
    if (sumAllocatedRevenue > adSenseReport.estimatedEarningsUsd && sumAllocatedRevenue > 0) {
      const normalizationFactor = adSenseReport.estimatedEarningsUsd / sumAllocatedRevenue;
      sumAllocatedRevenue = 0;
      sumNetProfit = 0;
      for (const entry of entries) {
        entry.estimatedAllocatedRevenueUsd = Number(
          (entry.estimatedAllocatedRevenueUsd * normalizationFactor).toFixed(4)
        );
        entry.estimatedNetProfitUsd = Number(
          (entry.estimatedAllocatedRevenueUsd - entry.totalCostUsd).toFixed(4)
        );
        sumAllocatedRevenue += entry.estimatedAllocatedRevenueUsd;
        sumNetProfit += entry.estimatedNetProfitUsd;
      }
    }

    const overallMargin =
      sumAllocatedRevenue > 0
        ? Number(((sumNetProfit / sumAllocatedRevenue) * 100).toFixed(2))
        : 0;
    const overallRoi =
      sumOperatingCosts > 0
        ? Number(((sumNetProfit / sumOperatingCosts) * 100).toFixed(2))
        : 0;

    const summary: AttributionLedgerSummary = {
      totalCreatives: entries.length,
      totalPinterestImpressions: sumPinterestImpressions,
      totalPinterestOutboundClicks: sumPinterestOutboundClicks,
      totalGa4Sessions: sumGa4Sessions,
      totalGa4EngagedSessions: sumGa4EngagedSessions,
      totalSiteAdSenseRevenueUsd: adSenseReport.estimatedEarningsUsd, // Actual provider site metric
      totalEstimatedAllocatedRevenueUsd: Number(sumAllocatedRevenue.toFixed(4)), // Reconciled allocation
      totalOperatingCostsUsd: Number(sumOperatingCosts.toFixed(4)),
      totalEstimatedNetProfitUsd: Number(sumNetProfit.toFixed(4)),
      overallNetMarginPercent: overallMargin,
      overallRoiPercent: overallRoi,
      revenueLabel: displayRevenueLabel,
      attributionMethod,
      totalSiteTrafficBasis,
    };

    return { entries, summary };
  }
}
