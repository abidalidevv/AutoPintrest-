import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { automationApi } from '@/lib/api/automation.api';

export const AUTOMATION_QUERY_KEY = ['automation-rules'];

export function useAutomationRules() {
  return useQuery({
    queryKey: AUTOMATION_QUERY_KEY,
    queryFn: () => automationApi.list(),
  });
}

export function useToggleAutomationRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => automationApi.toggle(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AUTOMATION_QUERY_KEY });
    },
  });
}

export function useRunAutomationRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => automationApi.runOnce(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AUTOMATION_QUERY_KEY });
    },
  });
}
