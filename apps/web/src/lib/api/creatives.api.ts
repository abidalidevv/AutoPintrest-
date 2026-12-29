import { http } from '../api-client';

export type PinStatus =
  | 'DRAFT'
  | 'NEEDS_REVIEW'
  | 'REVIEWED'
  | 'SELECTED'
  | 'APPROVED'
  | 'SCHEDULED'
  | 'PUBLISHED'
  | 'REJECTED'
  | 'FAILED'
  | 'ARCHIVED'
  | 'REGENERATE_REQUIRED';

export interface PinCreative {
  id: string;
  articleId?: string | null;
  campaignId: string;
  batchId?: string | null;
  title: string;
  description: string;
  altText?: string | null;
  destinationUrl: string;
  imageUrl: string;
  thumbnailUrl?: string | null;
  renderPayloadJson?: any;
  status: PinStatus;
  qualityScore: number | null;
  confidenceScore?: number | null;
  rejectionReason: string | null;
  conceptNumber?: number | null;
  createdAt: string;
  updatedAt: string;
  article?: {
    id: string;
    title: string;
    canonicalUrl?: string;
  } | null;
  campaign?: {
    id: string;
    name: string;
    nicheId?: string;
    website?: { id?: string; domain: string };
    niche?: {
      id: string;
      name: string;
    };
  };
  batch?: {
    id: string;
    status: string;
    topicBrief: string;
    provider?: string;
    model?: string;
  } | null;
  qualityCheck?: {
    id: string;
    totalScore: number;
    relevanceScore: number;
    accuracyScore: number;
    visualScore: number;
    copyScore: number;
    keywordScore: number;
    originalityScore: number;
    technicalScore: number;
    hardFails: string[];
    reasons: string[];
  } | null;
  mediaAssets?: Array<{
    id: string;
    publicUrl: string;
    hostingState: string;
    hostingError?: string | null;
    verifiedAt?: string | null;
    nextCheckAt?: string | null;
    width: number;
    height: number;
    mimeType: string;
  }>;
}

export interface CreativeListResponse {
  data: PinCreative[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CreativeFilterParams {
  status?: PinStatus;
  batchId?: string;
  campaignId?: string;
  nicheId?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
  sortBy?: 'newest' | 'oldest' | 'quality_desc' | 'quality_asc';
  page?: number;
  limit?: number;
  offset?: number;
}

export interface UpdateCreativeInput {
  title?: string;
  description?: string;
  destinationUrl?: string;
  altText?: string;
}

export const creativesApi = {
  list: async (params?: CreativeFilterParams): Promise<CreativeListResponse> => {
    return http.get<CreativeListResponse>('/creatives', { params });
  },

  get: async (id: string): Promise<PinCreative> => {
    return http.get<PinCreative>(`/creatives/${id}`);
  },

  update: async (id: string, input: UpdateCreativeInput): Promise<PinCreative> => {
    return http.patch<PinCreative>(`/creatives/${id}`, input);
  },

  review: async (id: string): Promise<PinCreative> => {
    return http.post<PinCreative>(`/creatives/${id}/review`);
  },

  select: async (id: string): Promise<PinCreative> => {
    return http.post<PinCreative>(`/creatives/${id}/select`);
  },

  approve: async (id: string): Promise<PinCreative> => {
    return http.post<PinCreative>(`/creatives/${id}/approve`);
  },

  reject: async (id: string, reason?: string): Promise<PinCreative> => {
    return http.post<PinCreative>(`/creatives/${id}/reject`, { reason });
  },

  archive: async (id: string): Promise<PinCreative> => {
    return http.post<PinCreative>(`/creatives/${id}/archive`);
  },

  regenerate: async (id: string): Promise<PinCreative> => {
    return http.post<PinCreative>(`/creatives/${id}/regenerate`);
  },

  bulkSelect: async (
    ids: string[],
  ): Promise<{ success: boolean; modifiedCount: number; selectedCount: number }> => {
    return http.post('/creatives/bulk-select', { ids });
  },

  bulkAction: async (
    ids: string[],
    action: 'APPROVE' | 'REJECT' | 'SELECT' | 'REVIEW' | 'ARCHIVE' | 'REGENERATE',
    reason?: string,
  ): Promise<{ success: boolean; modifiedCount: number; status: PinStatus }> => {
    return http.post('/creatives/bulk-action', {
      ids,
      action,
      reason,
    });
  },

  previewRender: async (payload: {
    websiteId: string;
    templateId?: string;
    headline: string;
    subtitle?: string;
    steps?: string[];
    imageUrl?: string;
    primaryColor?: string;
    secondaryColor?: string;
    surfaceColor?: string;
    accentColor?: string;
    brandFontSans?: string;
    brandFontSerif?: string;
    brandLogoUrl?: string;
    cropPosition?: 'attention' | 'entropy' | 'center' | 'top';
  }): Promise<{
    width: number;
    height: number;
    layout: string;
    requiresReview: boolean;
    reason?: string;
    previewDataUrl: string;
    mobilePreviewDataUrl: string;
  }> => {
    return http.post('/creatives/preview-render', payload);
  },
};
