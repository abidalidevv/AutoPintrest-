import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { pinterestApi } from '@/lib/api/pinterest.api';

export const PINTEREST_QUERY_KEY = ['pinterest'];

export function usePinterestStatus() {
  return useQuery({
    queryKey: [...PINTEREST_QUERY_KEY, 'status'],
    queryFn: () => pinterestApi.getStatus(),
  });
}

export function usePinterestAccounts() {
  return useQuery({
    queryKey: [...PINTEREST_QUERY_KEY, 'accounts'],
    queryFn: () => pinterestApi.getAccounts(),
  });
}

export function useSyncPinterestBoards() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (accountId?: string) => pinterestApi.syncBoards(accountId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PINTEREST_QUERY_KEY });
    },
  });
}

export function useDisconnectPinterestAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (accountId: string) => pinterestApi.disconnect(accountId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PINTEREST_QUERY_KEY });
    },
  });
}

export function usePinterestCallback() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ code, state }: { code: string; state: string }) =>
      pinterestApi.callback(code, state),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PINTEREST_QUERY_KEY });
    },
  });
}
