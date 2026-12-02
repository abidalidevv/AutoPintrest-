import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { automationApi, CreateAutomationRuleInput } from '@/lib/api/automation.api';

export const AUTOMATION_QUERY_KEY = ['automation-rules'];

export function useAutomationRules() {
  return useQuery({
    queryKey: AUTOMATION_QUERY_KEY,
    queryFn: () => automationApi.list(),
  });
}

export function useCreateAutomationRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateAutomationRuleInput) => automationApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AUTOMATION_QUERY_KEY });
    },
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
      queryClient.invalidateQueries({ queryKey: ['creatives'] });
    },
  });
}

export function useDeleteAutomationRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => automationApi.remove(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AUTOMATION_QUERY_KEY });
    },
  });
}
