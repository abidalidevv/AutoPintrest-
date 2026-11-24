import { http } from '../api-client';

export interface AnalyticsOverview {
  totalImpressions: number;
  totalSaves: number;
  totalPinClicks: number;
  totalOutboundClicks: number;
  totalSessions: number;
  totalEngagedSessions: number;
  totalPageviews: number;
  totalAdSenseRevenue: number;
  totalAICosts: number;
  netProfit: number;
  roiPercentage: number;
}

export interface AnalyticsTimeSeriesPoint {
  date: string;
  pinsPublished: number;
  pinterestImpressions: number;
  pinterestClicks: number;
  ga4Sessions: number;
  adSenseRevenue: number;
  aiComputeCost: number;
  netProfit: number;
}

export interface AttributionLedgerEntry {
  pinId?: string;
  creativeId: string;
  title?: string;
  imageUrl?: string;
  destinationUrl?: string;
  boardName?: string;
  campaignId?: string;
  pinterestImpressions: number;
  pinterestOutboundClicks: number;
  ga4Sessions: number;
  ga4EngagedSessions: number;
  ga4Pageviews: number;
  sessionShareRatio: number;
  estimatedAllocatedRevenueUsd: number;
  revenueAttributionType: 'ESTIMATED_ALLOCATION';
  aiTextCostUsd: number;
  aiVisionCostUsd: number;
  totalCostUsd: number;
  estimatedNetProfitUsd: number;
  netMarginPercent: number;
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

export interface AttributionLedgerResponse {
  entries: AttributionLedgerEntry[];
  summary: AttributionLedgerSummary;
}

export interface TopPinItem {
  pinId: string;
  externalPinId?: string;
  externalPinUrl?: string;
  title: string;
  imageUrl?: string;
  destinationUrl: string;
  boardName?: string;
  impressions: number;
  outboundClicks: number;
  estimatedAttributedRevenueUsd: number;
  revenueLabel: string;
}

export interface TopCampaignItem {
  campaignId: string;
  name: string;
  websiteName: string;
  domain: string;
  publishedPinsCount: number;
  impressions: number;
  outboundClicks: number;
  ga4Sessions: number;
  estimatedAllocatedRevenueUsd: number;
  revenueLabel: string;
}

export interface AnalyticsQueryParams {
  websiteId?: string;
  campaignId?: string;
  startDate?: string;
  endDate?: string;
}

export const analyticsApi = {
  getOverview: async (params?: AnalyticsQueryParams): Promise<AnalyticsOverview> => {
    return http.get<AnalyticsOverview>('/analytics/overview', { params });
  },

  getTimeSeries: async (params?: AnalyticsQueryParams): Promise<AnalyticsTimeSeriesPoint[]> => {
    return http.get<AnalyticsTimeSeriesPoint[]>('/analytics/timeseries', { params });
  },

  getAttributionLedger: async (params?: AnalyticsQueryParams): Promise<AttributionLedgerResponse> => {
    return http.get<AttributionLedgerResponse>('/analytics/attribution-ledger', { params });
  },

  getTopPins: async (limit = 10): Promise<TopPinItem[]> => {
    return http.get<TopPinItem[]>('/analytics/top-pins', { params: { limit } });
  },

  getTopCampaigns: async (): Promise<TopCampaignItem[]> => {
    return http.get<TopCampaignItem[]>('/analytics/top-campaigns');
  },

  sync: async (data?: { startDate?: string; endDate?: string }): Promise<{ success: boolean; syncedAt: string; message: string }> => {
    return http.post<{ success: boolean; syncedAt: string; message: string }>('/analytics/sync', data);
  },
};
