import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { nichesApi, CreateNicheInput, UpdateNicheInput } from '@/lib/api/niches.api';

export const NICHES_QUERY_KEY = ['niches'];

export function useNiches() {
  return useQuery({
    queryKey: NICHES_QUERY_KEY,
    queryFn: () => nichesApi.list(),
  });
}

export function useCreateNiche() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateNicheInput) => nichesApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: NICHES_QUERY_KEY });
    },
  });
}

export function useUpdateNiche() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateNicheInput }) =>
      nichesApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: NICHES_QUERY_KEY });
    },
  });
}

export function useDeleteNiche() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => nichesApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: NICHES_QUERY_KEY });
    },
  });
}
