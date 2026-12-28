import { describe, it, expect } from 'vitest';
import {
  GA4Client,
  AdSenseClient,
  PinterestAnalyticsClient,
  AttributionLedger,
  CreativeCostData,
} from '../packages/analytics/src/index.js';

describe('Milestone M8: Analytics Sync & Attribution Ledger', () => {
  describe('Google Analytics 4 (GA4) Data API Client', () => {
    it('queries Pinterest-filtered landing pages and extracts session metrics', async () => {
      const client = new GA4Client(); // Mock/sandbox mode without token
      const rows = await client.getPinterestTrafficReport({
        propertyId: 'properties/123456789',
        startDate: '2026-11-01',
        endDate: '2026-11-19',
      });

      expect(rows.length).toBeGreaterThan(0);
      const first = rows[0];
      expect(first.creativeId).toBeDefined();
      expect(first.sessions).toBeGreaterThan(0);
      expect(first.engagedSessions).toBeLessThanOrEqual(first.sessions);
      expect(first.bounceRate).toBeGreaterThanOrEqual(0);
      expect(first.bounceRate).toBeLessThanOrEqual(1);
    });
  });

  describe('Google AdSense Management API Client', () => {
    it('queries site-level earnings and RPM reports', async () => {
      const client = new AdSenseClient();
      const reports = await client.getDailyReport({
        accountId: 'accounts/pub-987654321',
        domain: 'deliciouseats.com',
        startDate: '2026-11-19',
        endDate: '2026-11-19',
      });

      expect(reports.length).toBe(1);
      const report = reports[0];
      expect(report.domain).toBe('deliciouseats.com');
      expect(report.estimatedEarningsUsd).toBe(48.75);
      expect(report.adImpressions).toBe(8200);
      expect(report.pageRpmUsd).toBe(19.9);
    });
  });

  describe('Pinterest API v5 Analytics Client', () => {
    it('queries pin-level impressions, saves, and clicks', async () => {
      const client = new PinterestAnalyticsClient();
      const analytics = await client.getPinAnalytics({
        pinId: 'pin_8877665544',
        creativeId: 'crt_pie_02',
        startDate: '2026-11-01',
        endDate: '2026-11-19',
      });

      expect(analytics.impressions).toBe(4200);
      expect(analytics.pinClicks).toBe(280);
      expect(analytics.outboundClicks).toBe(140);
      expect(analytics.saves).toBe(52);
      expect(analytics.outboundCtr).toBeCloseTo(0.0333, 4);
    });
  });

  describe('Attribution Ledger & Metric Segregation', () => {
    const pinterestData = [
      {
        pinId: 'pin_101',
        creativeId: 'crt_pie_02',
        impressions: 5000,
        pinClicks: 350,
        outboundClicks: 230,
        saves: 70,
        outboundCtr: 0.046,
        startDate: '2026-11-19',
        endDate: '2026-11-19',
      },
      {
        pinId: 'pin_102',
        creativeId: 'crt_pasta_01',
        impressions: 4000,
        pinClicks: 220,
        outboundClicks: 150,
        saves: 40,
        outboundCtr: 0.0375,
        startDate: '2026-11-19',
        endDate: '2026-11-19',
      },
    ];

    const ga4Data = [
      {
        landingPage: '/apple-pie',
        creativeId: 'crt_pie_02',
        campaignId: 'cmp_baking',
        sessions: 215,
        engagedSessions: 165,
        pageviews: 430,
        bounceRate: 0.23,
        averageEngagementTimeSeconds: 112.0,
      },
      {
        landingPage: '/healthy-pasta-salad',
        creativeId: 'crt_pasta_01',
        campaignId: 'cmp_recipes',
        sessions: 142,
        engagedSessions: 98,
        pageviews: 284,
        bounceRate: 0.31,
        averageEngagementTimeSeconds: 84.5,
      },
    ];

    const adSenseReport = {
      date: '2026-11-19',
      domain: 'deliciouseats.com',
      estimatedEarningsUsd: 50.0, // $50 total site earnings
      adImpressions: 8000,
      pageviews: 2500,
      pageRpmUsd: 20.0,
      adClicks: 90,
    };

    const costs: CreativeCostData[] = [
      {
        creativeId: 'crt_pie_02',
        aiTextCostUsd: 0.006,
        aiVisionCostUsd: 0.04,
        hostingCostShareUsd: 0.004, // total = $0.05
      },
      {
        creativeId: 'crt_pasta_01',
        aiTextCostUsd: 0.005,
        aiVisionCostUsd: 0.04,
        hostingCostShareUsd: 0.005, // total = $0.05
      },
    ];

    it('strictly separates upstream Pinterest clicks from downstream GA4 sessions', () => {
      const { entries } = AttributionLedger.buildLedger({
        pinterestData,
        ga4Data,
        adSenseReport,
        costs,
      });

      expect(entries.length).toBe(2);

      const pieEntry = entries.find((e) => e.creativeId === 'crt_pie_02')!;
      // Upstream Pinterest metrics
      expect(pieEntry.pinterestOutboundClicks).toBe(230);
      expect(pieEntry.pinterestPinClicks).toBe(350);

      // Downstream GA4 metrics
      expect(pieEntry.ga4Sessions).toBe(215);
      expect(pieEntry.ga4EngagedSessions).toBe(165);

      // CRITICAL HARD RULE: Verify upstream clicks and downstream sessions are distinct fields and not conflated
      expect(pieEntry.pinterestOutboundClicks).not.toBe(pieEntry.ga4Sessions);
      expect(pieEntry.pinterestOutboundClicks).toBeGreaterThan(pieEntry.ga4Sessions); // Natural click-to-session drop-off
    });

    it('enforces ESTIMATED ALLOCATION label on creative revenue', () => {
      const { entries, summary } = AttributionLedger.buildLedger({
        pinterestData,
        ga4Data,
        adSenseReport,
        costs,
      });

      for (const entry of entries) {
        expect(entry.revenueAttributionType).toBe('ESTIMATED_ALLOCATION');
      }

      expect(summary.revenueLabel).toBe('ESTIMATED ALLOCATION');
    });

    it('accurately apportions revenue based on GA4 session share and calculates net unit profit', () => {
      const { entries, summary } = AttributionLedger.buildLedger({
        pinterestData,
        ga4Data,
        adSenseReport,
        costs,
      });

      // Total sessions = 215 + 142 = 357
      // Pie session share = 215 / 357 = ~60.224%
      // Pie allocated revenue = 60.224% * $50.00 = ~$30.112
      const pieEntry = entries.find((e) => e.creativeId === 'crt_pie_02')!;
      expect(pieEntry.sessionShareRatio).toBeCloseTo(215 / 357, 3);
      expect(pieEntry.estimatedAllocatedRevenueUsd).toBeCloseTo(30.112, 1);

      // Cost = $0.05 -> Net Profit = $30.11 - $0.05 = $30.06
      expect(pieEntry.totalCostUsd).toBe(0.05);
      expect(pieEntry.estimatedNetProfitUsd).toBeGreaterThan(30.0);
      expect(pieEntry.netUnitMarginPercent).toBeGreaterThan(99);
      expect(pieEntry.netUnitMarginPercent).toBeLessThanOrEqual(100);
      expect(pieEntry.roiPercent).toBeGreaterThan(50000); // Massive positive ROI on organic traffic

      // Summary checks
      expect(summary.totalGa4Sessions).toBe(357);
      expect(summary.totalSiteAdSenseRevenueUsd).toBe(50.0);
      expect(summary.totalOperatingCostsUsd).toBe(0.1);
      expect(summary.totalEstimatedNetProfitUsd).toBeCloseTo(49.9, 1);
    });
  });
});
