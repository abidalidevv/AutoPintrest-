import { http } from '../api-client';

export interface Website {
  id: string;
  name: string;
  domain: string;
  baseUrl: string;
  feedUrl: string | null;
  sitemapUrl: string | null;
  scrapeFrequencyMinutes: number;
  trackingPrefix: string | null;
  ga4PropertyId?: string | null;
  adsenseAccountId?: string | null;
  isActive: boolean;
  userId: string;
  createdAt: string;
  updatedAt: string;
  _count?: {
    articles: number;
    campaigns: number;
  };
}

export interface CreateWebsiteInput {
  name: string;
  baseUrl: string;
  domain?: string;
  sitemapUrl?: string;
  feedUrl?: string;
  scrapeFrequencyMinutes?: number;
  trackingPrefix?: string;
  isActive?: boolean;
}

export interface UpdateWebsiteInput {
  name?: string;
  baseUrl?: string;
  sitemapUrl?: string;
  feedUrl?: string;
  scrapeFrequencyMinutes?: number;
  trackingPrefix?: string;
  isActive?: boolean;
}

export interface WebsiteListResponse {
  data: Website[];
  total: number;
}

export const websitesApi = {
  list: async (): Promise<WebsiteListResponse> => {
    return http.get<WebsiteListResponse>('/websites');
  },

  get: async (id: string): Promise<Website> => {
    return http.get<Website>(`/websites/${id}`);
  },

  create: async (data: CreateWebsiteInput): Promise<Website> => {
    return http.post<Website>('/websites', data);
  },

  update: async (id: string, data: UpdateWebsiteInput): Promise<Website> => {
    return http.patch<Website>(`/websites/${id}`, data);
  },

  delete: async (id: string): Promise<{ success: boolean; message: string }> => {
    return http.delete<{ success: boolean; message: string }>(`/websites/${id}`);
  },

  sync: async (id: string): Promise<{ success: boolean; jobId: string; status?: string; error?: string; message: string }> => {
    return http.post<{ success: boolean; jobId: string; status?: string; error?: string; message: string }>(`/websites/${id}/sync`);
  },

  importUrl: async (
    id: string,
    url: string,
  ): Promise<{ success: boolean; message: string; articleId: string }> => {
    return http.post<{ success: boolean; message: string; articleId: string }>(
      `/websites/${id}/import-url`,
      { url },
    );
  },
};
