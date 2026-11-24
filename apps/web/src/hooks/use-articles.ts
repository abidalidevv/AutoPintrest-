import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { articlesApi, ArticleFilterParams } from '@/lib/api/articles.api';

export const ARTICLES_QUERY_KEY = ['articles'];

export function useArticles(params?: ArticleFilterParams) {
  return useQuery({
    queryKey: [...ARTICLES_QUERY_KEY, params],
    queryFn: () => articlesApi.list(params),
  });
}

export function useArticle(id: string) {
  return useQuery({
    queryKey: [...ARTICLES_QUERY_KEY, id],
    queryFn: () => articlesApi.get(id),
    enabled: !!id,
  });
}

export function useAnalyzeArticle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => articlesApi.analyze(id),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: [...ARTICLES_QUERY_KEY, id] });
      queryClient.invalidateQueries({ queryKey: ['creatives'] });
    },
  });
}
