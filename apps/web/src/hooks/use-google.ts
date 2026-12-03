import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { googleApi } from '@/lib/api/google.api';

export const GOOGLE_QUERY_KEY = ['google-integrations'];

export function useGoogleAccounts() {
  return useQuery({
    queryKey: [...GOOGLE_QUERY_KEY, 'accounts'],
    queryFn: async () => {
      const res = await googleApi.getAccounts();
      return res.data;
    },
  });
}

export function useGa4Properties(googleAccountId?: string) {
  return useQuery({
    queryKey: [...GOOGLE_QUERY_KEY, 'ga4-properties', googleAccountId],
    queryFn: async () => {
      if (!googleAccountId) return [];
      const res = await googleApi.getGa4Properties(googleAccountId);
      return res.data;
    },
    enabled: !!googleAccountId,
  });
}

export function useAdSenseAccounts(googleAccountId?: string) {
  return useQuery({
    queryKey: [...GOOGLE_QUERY_KEY, 'adsense-accounts', googleAccountId],
    queryFn: async () => {
      if (!googleAccountId) return [];
      const res = await googleApi.getAdSenseAccounts(googleAccountId);
      return res.data;
    },
    enabled: !!googleAccountId,
  });
}

export function useConnectGoogle() {
  return useMutation({
    mutationFn: () => googleApi.getConnectUrl(),
  });
}

export function useGoogleCallback() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ code, state }: { code: string; state: string }) =>
      googleApi.handleCallback(code, state),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: GOOGLE_QUERY_KEY });
    },
  });
}

export function useAssociateGa4() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ websiteId, ga4PropertyId }: { websiteId: string; ga4PropertyId: string }) =>
      googleApi.associateGa4(websiteId, ga4PropertyId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['websites'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
    },
  });
}

export function useAssociateAdSense() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ websiteId, adsenseAccountId }: { websiteId: string; adsenseAccountId: string }) =>
      googleApi.associateAdSense(websiteId, adsenseAccountId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['websites'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
    },
  });
}

export function useDisconnectGoogle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (accountId: string) => googleApi.disconnect(accountId),
    onSuccess: (_res, accountId) => {
      queryClient.removeQueries({ queryKey: [...GOOGLE_QUERY_KEY, 'ga4-properties', accountId] });
      queryClient.removeQueries({ queryKey: [...GOOGLE_QUERY_KEY, 'adsense-accounts', accountId] });
      queryClient.setQueryData(
        [...GOOGLE_QUERY_KEY, 'accounts'],
        (prev: Array<{ id: string }> | undefined) =>
          Array.isArray(prev) ? prev.filter((a) => a.id !== accountId) : [],
      );
      queryClient.invalidateQueries({ queryKey: [...GOOGLE_QUERY_KEY, 'accounts'] });
    },
  });
}
