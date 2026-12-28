import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { publishingApi, SchedulePinsPayload, ExportPackPayload } from '@/lib/api/publishing.api';

export const PUBLISHING_QUERY_KEY = ['publishing'];

export function usePublishingStatus(enabled = true) {
  return useQuery({
    queryKey: [...PUBLISHING_QUERY_KEY, 'status'],
    queryFn: () => publishingApi.getStatus(),
    enabled,
  });
}

export function usePublishingQueue(params?: { status?: string; page?: number; limit?: number }) {
  return useQuery({
    queryKey: [...PUBLISHING_QUERY_KEY, 'queue', params],
    queryFn: () => publishingApi.getQueue(params),
  });
}

export function usePublishingCalendar() {
  return useQuery({
    queryKey: [...PUBLISHING_QUERY_KEY, 'calendar'],
    queryFn: () => publishingApi.getCalendar(),
  });
}

export function useSchedulePins() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: SchedulePinsPayload) => publishingApi.schedule(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PUBLISHING_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['creatives'] });
    },
  });
}

export function useCancelScheduledPin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pinId: string) => publishingApi.cancel(pinId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PUBLISHING_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['creatives'] });
    },
  });
}

export function usePublishNowPin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pinId: string) => publishingApi.publishNow(pinId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PUBLISHING_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['creatives'] });
      queryClient.invalidateQueries({ queryKey: ['pinterest'] });
    },
  });
}

export function usePauseAll() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => publishingApi.pauseAll(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PUBLISHING_QUERY_KEY });
    },
  });
}

export function useResumeAll() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => publishingApi.resumeAll(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PUBLISHING_QUERY_KEY });
    },
  });
}

export function useExportPack() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ExportPackPayload) => publishingApi.exportPack(payload),
    onSuccess: (res) => {
      if (res.confirmed) {
        queryClient.invalidateQueries({ queryKey: PUBLISHING_QUERY_KEY });
        queryClient.invalidateQueries({ queryKey: ['creatives'] });
      }
    },
  });
}

export function useExternalReceipts() {
  return useQuery({
    queryKey: [...PUBLISHING_QUERY_KEY, 'receipts'],
    queryFn: () => publishingApi.getReceipts(),
  });
}
