import { http } from '../api-client';

export interface Niche {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  targetAudience: string | null;
  keywords: string[];
  brandColors: string[];
  brandFonts: string[];
  toneOfVoice: string | null;
  suggestedBoardName: string | null;
  userId: string;
  createdAt: string;
  updatedAt: string;
  _count?: {
    campaigns: number;
  };
}

export interface CreateNicheInput {
  name: string;
  slug?: string;
  description?: string;
  targetAudience?: string;
  keywords?: string[];
  brandColors?: string[];
  brandFonts?: string[];
  toneOfVoice?: string;
  suggestedBoardName?: string;
}

export interface UpdateNicheInput {
  name?: string;
  slug?: string;
  description?: string;
  targetAudience?: string;
  keywords?: string[];
  brandColors?: string[];
  brandFonts?: string[];
  toneOfVoice?: string;
  suggestedBoardName?: string;
}

export interface NicheListResponse {
  data: Niche[];
  total: number;
}

export const nichesApi = {
  list: async (): Promise<NicheListResponse> => {
    return http.get<NicheListResponse>('/niches');
  },

  get: async (id: string): Promise<Niche> => {
    return http.get<Niche>(`/niches/${id}`);
  },

  create: async (data: CreateNicheInput): Promise<Niche> => {
    return http.post<Niche>('/niches', data);
  },

  update: async (id: string, data: UpdateNicheInput): Promise<Niche> => {
    return http.patch<Niche>(`/niches/${id}`, data);
  },

  delete: async (id: string): Promise<{ success: boolean; message: string }> => {
    return http.delete<{ success: boolean; message: string }>(`/niches/${id}`);
  },

  autoFill: async (data: { websiteId?: string; topicHint?: string }): Promise<{
    name: string;
    description: string;
    targetAudience: string;
    keywords: string[];
    suggestedBoardName: string;
    providerUsed: string;
  }> => {
    return http.post('/niches/auto-fill', data);
  },
};
