import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  campaignsApi,
  CreateCampaignInput,
  UpdateCampaignInput,
} from '@/lib/api/campaigns.api';

export const CAMPAIGNS_QUERY_KEY = ['campaigns'];

export function useCampaigns() {
  return useQuery({
    queryKey: CAMPAIGNS_QUERY_KEY,
    queryFn: () => campaignsApi.list(),
  });
}

export function useCreateCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateCampaignInput) => campaignsApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CAMPAIGNS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['analytics', 'overview'] });
    },
  });
}

export function useUpdateCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateCampaignInput }) =>
      campaignsApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CAMPAIGNS_QUERY_KEY });
    },
  });
}

export function useToggleCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      isActive ? campaignsApi.pause(id) : campaignsApi.resume(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CAMPAIGNS_QUERY_KEY });
    },
  });
}

export function useDeleteCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => campaignsApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CAMPAIGNS_QUERY_KEY });
    },
  });
}

export function useGenerateBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ campaignId, data }: { campaignId: string; data: any }) =>
      campaignsApi.generateBatch(campaignId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: CAMPAIGNS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['campaign-batches', variables.campaignId] });
      queryClient.invalidateQueries({ queryKey: ['creatives'] });
    },
  });
}

export function useCampaignBatches(campaignId: string) {
  return useQuery({
    queryKey: ['campaign-batches', campaignId],
    queryFn: () => campaignsApi.listBatches(campaignId),
    enabled: !!campaignId,
    refetchInterval: (query) => {
      const rows = (query.state.data as any)?.data;
      if (!Array.isArray(rows)) return false;
      const hasActive = rows.some((b: any) => b.status === 'QUEUED' || b.status === 'PROCESSING');
      return hasActive ? 3000 : false;
    },
  });
}
