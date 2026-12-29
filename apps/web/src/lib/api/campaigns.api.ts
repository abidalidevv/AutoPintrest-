import { http } from '../api-client';

export type ApprovalMode =
  | 'MANUAL_REVIEW'
  | 'QUALITY_GATED'
  | 'FULL_WORKFLOW';

export interface Campaign {
  autoGenerateOnIngest: boolean;
  ingestStartDate: string | null;
  ingestTargetCount: number;
  ingestChunkSize: number;
  backfillMode: 'NEW_ONLY' | 'HISTORICAL';
  eligibleCategories: string[];
  policyRevision: number;
  simulationId?: string | null;
  simulationBoardId?: string | null;
  simulationResult?: string | null;
  preferredPublishingMethod?: 'PINTEREST_API' | 'EXISTING_RSS' | 'CSV_EXPORT' | 'SANDBOX_DRY_RUN' | 'WORDPRESS_CONNECTOR' | null;
  wpConnectorEnabled?: boolean;
  id: string;
  name: string;
  description: string | null;
  dailyPinBudget: number;
  approvalMode: ApprovalMode;
  isActive: boolean;
  pinIntervalHours: number | null;
  timeZone: string;
  maxPinsPerArticle: number;
  topicBrief?: string | null;
  targetKeywords?: string[];
  destinationUrl?: string | null;
  brandColors?: string[];
  brandLogoUrl?: string | null;
  visualStyle?: string | null;
  audienceInstructions?: string | null;
  targetCountry?: string;
  websiteId: string;
  nicheId: string;
  boardId: string | null;
  userId: string;
  createdAt: string;
  updatedAt: string;
  website?: {
    id: string;
    name: string;
    domain: string;
  };
  niche?: {
    id: string;
    name: string;
    slug?: string;
  };
  board?: {
    id: string;
    name: string;
  } | null;
  _count?: {
    creatives: number;
    pins: number;
    automationRules: number;
  };
}

export interface CreateCampaignInput {
  name: string;
  description?: string;
  dailyPinBudget?: number;
  approvalMode?: ApprovalMode;
  isActive?: boolean;
  timeZone?: string;
  pinIntervalHours?: number;
  maxPinsPerArticle?: number;
  topicBrief?: string;
  targetKeywords?: string[];
  destinationUrl?: string;
  brandColors?: string[];
  brandLogoUrl?: string;
  visualStyle?: string;
  audienceInstructions?: string;
  targetCountry?: string;
  creativeCount?: number;
  websiteId?: string;
  nicheId: string;
  boardId?: string;
}

export interface GenerateBatchInput {
  count: number;
  articleId?: string;
  topicBrief?: string;
  targetKeywords?: string[];
  destinationUrl?: string;
  provider?: 'auto' | 'offline' | 'groq' | 'cerebras' | 'openrouter' | 'openai' | 'gemini';
  concurrency?: number;
  qualityThreshold?: number;
}

export interface GenerationBatch {
  id: string;
  campaignId: string;
  topicBrief: string;
  targetKeywords: string[];
  destinationUrl: string;
  requestedCount: number;
  generatedCount: number;
  failedCount: number;
  status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'PARTIALLY_FAILED' | 'FAILED' | 'CANCELLED';
  provider: string;
  model: string;
  tokenCostUsd: number;
  imageCostUsd: number;
  errorDetails?: string | null;
  createdAt: string;
  updatedAt: string;
  creativesCount?: number;
}

export interface UpdateCampaignInput {
  name?: string;
  description?: string;
  dailyPinBudget?: number;
  approvalMode?: ApprovalMode;
  isActive?: boolean;
  timeZone?: string;
  pinIntervalHours?: number;
  maxPinsPerArticle?: number;
  websiteId?: string;
  nicheId?: string;
  boardId?: string;
  preferredPublishingMethod?: 'PINTEREST_API' | 'EXISTING_RSS' | 'CSV_EXPORT' | 'SANDBOX_DRY_RUN' | 'WORDPRESS_CONNECTOR' | null;
  wpConnectorEnabled?: boolean;
}

export interface CampaignListResponse {
  data: Campaign[];
  total: number;
}

export const campaignsApi = {
  list: async (): Promise<CampaignListResponse> => {
    return http.get<CampaignListResponse>('/campaigns');
  },

  get: async (id: string): Promise<Campaign> => {
    return http.get<Campaign>(`/campaigns/${id}`);
  },

  create: async (data: CreateCampaignInput): Promise<Campaign> => {
    return http.post<Campaign>('/campaigns', data);
  },

  update: async (id: string, data: UpdateCampaignInput): Promise<Campaign> => {
    return http.patch<Campaign>(`/campaigns/${id}`, data);
  },

  pause: async (id: string): Promise<Campaign> => {
    return http.post<Campaign>(`/campaigns/${id}/pause`);
  },

  resume: async (id: string): Promise<Campaign> => {
    return http.post<Campaign>(`/campaigns/${id}/resume`);
  },

  delete: async (id: string): Promise<{ success: boolean; message: string }> => {
    return http.delete<{ success: boolean; message: string }>(`/campaigns/${id}`);
  },

  generateBatch: async (
    id: string,
    data: GenerateBatchInput,
  ): Promise<{ success: boolean; batchId: string; status: string; requestedCount: number; message: string }> => {
    return http.post(`/campaigns/${id}/generate`, data);
  },

  getBatch: async (campaignId: string, batchId: string): Promise<GenerationBatch> => {
    return http.get<GenerationBatch>(`/campaigns/${campaignId}/batches/${batchId}`);
  },

  listBatches: async (campaignId: string): Promise<{ data: GenerationBatch[]; total: number }> => {
    return http.get<{ data: GenerationBatch[]; total: number }>(`/campaigns/${campaignId}/batches`);
  },
};
