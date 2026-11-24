import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  creativesApi,
  CreativeFilterParams,
  UpdateCreativeInput,
} from '@/lib/api/creatives.api';

export const CREATIVES_QUERY_KEY = ['creatives'];

export function useCreatives(params?: CreativeFilterParams) {
  return useQuery({
    queryKey: [...CREATIVES_QUERY_KEY, params],
    queryFn: () => creativesApi.list(params),
  });
}

export function useCreative(id: string) {
  return useQuery({
    queryKey: [...CREATIVES_QUERY_KEY, id],
    queryFn: () => creativesApi.get(id),
    enabled: !!id,
  });
}

export function useUpdateCreative() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateCreativeInput }) =>
      creativesApi.update(id, input),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: CREATIVES_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: [...CREATIVES_QUERY_KEY, variables.id] });
    },
  });
}

export function useReviewCreative() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => creativesApi.review(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CREATIVES_QUERY_KEY });
    },
  });
}

export function useSelectCreative() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => creativesApi.select(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CREATIVES_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['publishing'] });
    },
  });
}

export function useApproveCreative() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => creativesApi.approve(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CREATIVES_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['publishing'] });
      queryClient.invalidateQueries({ queryKey: ['analytics', 'overview'] });
    },
  });
}

export function useRejectCreative() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      creativesApi.reject(id, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CREATIVES_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['analytics', 'overview'] });
    },
  });
}

export function useArchiveCreative() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => creativesApi.archive(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CREATIVES_QUERY_KEY });
    },
  });
}

export function useRegenerateCreative() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => creativesApi.regenerate(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CREATIVES_QUERY_KEY });
    },
  });
}

export function useBulkActionCreatives() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      ids,
      action,
      reason,
    }: {
      ids: string[];
      action: 'APPROVE' | 'REJECT' | 'SELECT' | 'REVIEW' | 'ARCHIVE' | 'REGENERATE';
      reason?: string;
    }) => creativesApi.bulkAction(ids, action, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CREATIVES_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['publishing'] });
      queryClient.invalidateQueries({ queryKey: ['analytics', 'overview'] });
    },
  });
}

export function useBulkSelectCreatives() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => creativesApi.bulkSelect(ids),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CREATIVES_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['publishing'] });
    },
  });
}
