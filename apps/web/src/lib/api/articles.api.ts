import { http } from '../api-client';

export interface Article {
  id: string;
  websiteId: string;
  url: string;
  title: string;
  excerpt: string | null;
  author: string | null;
  publishedAt: string | null;
  featuredImageUrl: string | null;
  categories: string[];
  tags: string[];
  rawHtmlHash: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  website?: {
    id: string;
    name: string;
    domain: string;
  };
  _count?: {
    creatives: number;
  };
}

export interface ArticleListResponse {
  data: Article[];
  total: number;
}

export interface ArticleFilterParams {
  websiteId?: string;
  limit?: number;
  offset?: number;
}

export const articlesApi = {
  list: async (params?: ArticleFilterParams): Promise<ArticleListResponse> => {
    return http.get<ArticleListResponse>('/articles', { params });
  },

  get: async (id: string): Promise<Article> => {
    return http.get<Article>(`/articles/${id}`);
  },

  analyze: async (
    id: string,
  ): Promise<{ success: boolean; articleId: string; title: string; message: string }> => {
    return http.post<{ success: boolean; articleId: string; title: string; message: string }>(
      `/articles/${id}/analyze`,
    );
  },
};
