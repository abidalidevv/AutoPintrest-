import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { analyticsApi, type AnalyticsQueryParams } from '@/lib/api/analytics.api';

export const ANALYTICS_QUERY_KEY = ['analytics'];

export function useAnalyticsOverview(params?: AnalyticsQueryParams) {
  return useQuery({
    queryKey: [...ANALYTICS_QUERY_KEY, 'overview', params],
    queryFn: () => analyticsApi.getOverview(params),
  });
}

export function useAnalyticsTimeSeries(params?: AnalyticsQueryParams) {
  return useQuery({
    queryKey: [...ANALYTICS_QUERY_KEY, 'timeseries', params],
    queryFn: () => analyticsApi.getTimeSeries(params),
  });
}

export function useAttributionLedger(params?: AnalyticsQueryParams) {
  return useQuery({
    queryKey: [...ANALYTICS_QUERY_KEY, 'attribution-ledger', params],
    queryFn: () => analyticsApi.getAttributionLedger(params),
  });
}

export function useTopPins(limit = 10) {
  return useQuery({
    queryKey: [...ANALYTICS_QUERY_KEY, 'top-pins', limit],
    queryFn: () => analyticsApi.getTopPins(limit),
  });
}

export function useTopCampaigns() {
  return useQuery({
    queryKey: [...ANALYTICS_QUERY_KEY, 'top-campaigns'],
    queryFn: () => analyticsApi.getTopCampaigns(),
  });
}

export function useSyncAnalytics() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data?: { startDate?: string; endDate?: string }) => analyticsApi.sync(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ANALYTICS_QUERY_KEY });
    },
  });
}
