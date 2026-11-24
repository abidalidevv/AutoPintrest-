import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  websitesApi,
  CreateWebsiteInput,
  UpdateWebsiteInput,
} from '@/lib/api/websites.api';

export const WEBSITES_QUERY_KEY = ['websites'];

export function useWebsites() {
  return useQuery({
    queryKey: WEBSITES_QUERY_KEY,
    queryFn: () => websitesApi.list(),
  });
}

export function useCreateWebsite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateWebsiteInput) => websitesApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: WEBSITES_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['analytics', 'overview'] });
    },
  });
}

export function useUpdateWebsite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateWebsiteInput }) =>
      websitesApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: WEBSITES_QUERY_KEY });
    },
  });
}

export function useDeleteWebsite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => websitesApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: WEBSITES_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['analytics', 'overview'] });
    },
  });
}

export function useSyncWebsite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => websitesApi.sync(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['articles'] });
      queryClient.invalidateQueries({ queryKey: WEBSITES_QUERY_KEY });
    },
  });
}

export function useImportUrl() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, url }: { id: string; url: string }) =>
      websitesApi.importUrl(id, url),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['articles'] });
      queryClient.invalidateQueries({ queryKey: WEBSITES_QUERY_KEY });
    },
  });
}
