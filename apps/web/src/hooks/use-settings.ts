import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { settingsApi, UpdateSettingsInput, TestStockInput } from '../lib/api/settings.api';

export const SETTINGS_QUERY_KEY = ['settings'] as const;
export const TELEMETRY_QUERY_KEY = ['settings', 'telemetry'] as const;

export function useSettings() {
  return useQuery({
    queryKey: SETTINGS_QUERY_KEY,
    queryFn: () => settingsApi.getSettings(),
    staleTime: 60_000,
  });
}

export function useEngineTelemetry(refetchInterval = 10_000) {
  return useQuery({
    queryKey: TELEMETRY_QUERY_KEY,
    queryFn: () => settingsApi.getTelemetry(),
    refetchInterval,
  });
}

export function useUpdateSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: UpdateSettingsInput) => settingsApi.updateSettings(data),
    onSuccess: (updated) => {
      queryClient.setQueryData(SETTINGS_QUERY_KEY, updated);
      queryClient.invalidateQueries({ queryKey: SETTINGS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: TELEMETRY_QUERY_KEY });
    },
  });
}

export function useTestStockProvider() {
  return useMutation({
    mutationFn: (data: TestStockInput) => settingsApi.testStockProvider(data),
  });
}
