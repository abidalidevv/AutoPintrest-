import { http } from '../api-client';

export interface Article {
  id: string;
  websiteId: string;
  canonicalUrl: string;
  url?: string;
  title: string;
  excerpt: string | null;
  content?: string;
  author: string | null;
  publishDate: string | null;
  publishedAt?: string | null;
  featuredImage: string | null;
  featuredImageUrl?: string | null;
  categories: string[];
  tags: string[];
  wordCount?: number;
  contentHash: string | null;
  rawHtmlHash?: string | null;
  healthStatus: string;
  status?: string;
  creativesCount?: number;
  analysesCount?: number;
  createdAt: string;
  updatedAt: string;
  website?: {
    id: string;
    name: string;
    domain: string;
  };
  _count?: {
    creatives: number;
    analyses?: number;
  };
}

export interface ArticleListResponse {
  data: Article[];
  total: number;
}

export interface ArticleFilterParams {
  websiteId?: string;
  search?: string;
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
