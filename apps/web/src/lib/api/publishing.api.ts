import { http } from '../api-client';

export interface ScheduledPinSlot {
  id: string;
  scheduledFor: string;
  title: string;
  boardName: string;
  status: string;
  channel?: 'PINTEREST_API' | 'CSV' | 'RSS';
  externalPinId?: string | null;
  externalPinUrl?: string | null;
}

export interface PublishingQueueItem {
  id: string;
  status: string;
  scheduledFor: string;
  publishedAt: string | null;
  pinterestPinId: string | null;
  pinterestPinUrl?: string | null;
  idempotencyKey?: string;
  lastError?: string | null;
  creative?: {
    id: string;
    title: string;
    description?: string;
    imageUrl: string;
    destinationUrl: string;
    status?: string;
    qualityScore?: number;
  };
  account?: {
    id: string;
    username: string;
    displayName: string | null;
    avatarUrl: string | null;
    accessTier: string;
  };
  board?: {
    id: string;
    name: string;
    externalBoardId?: string;
  };
  job?: {
    id: string;
    status: string;
    attempts: number;
  };
}

export interface PublishingQueueResponse {
  isPausedAll: boolean;
  degraded?: boolean;
  data: PublishingQueueItem[];
  total: number;
}

export interface CalendarResponse {
  isPausedAll?: boolean;
  scheduledSlots: ScheduledPinSlot[];
}

export interface SchedulePinsPayload {
  creativeIds: string[];
  accountId: string;
  boardId: string;
  scheduledFor?: string;
  intervalMinutes?: number;
  publishNow?: boolean;
  confirmRoute?: boolean;
  preview?: boolean;
}

export interface ExportPackPayload {
  websiteId: string;
  creativeIds: string[];
  boardName: string;
  channel: 'CSV' | 'RSS';
  scheduledFor: string;
  intervalMinutes: number;
  previewId?: string;
}

export interface ExternalDeliveryReceipt {
  id: string;
  batchId: string;
  creativeId: string;
  websiteId: string;
  channel: 'CSV' | 'RSS';
  feedId?: string | null;
  boardName: string;
  releaseAt: string;
  title: string;
  imageUrl: string;
  imageBytes: number;
  destinationUrl: string;
}

export const publishingApi = {
  getStatus: async (): Promise<{ isPausedAll: boolean }> => {
    return http.get<{ isPausedAll: boolean }>('/publishing/status');
  },

  getQueue: async (params?: { status?: string; page?: number; limit?: number }): Promise<PublishingQueueResponse> => {
    return http.get<PublishingQueueResponse>('/publishing/queue', { params });
  },

  getCalendar: async (): Promise<CalendarResponse> => {
    return http.get<CalendarResponse>('/publishing/calendar');
  },

  schedule: async (data: SchedulePinsPayload): Promise<{
    success: boolean;
    message: string;
    count: number;
    pins: any[];
  }> => {
    return http.post<{
      success: boolean;
      message: string;
      count: number;
      pins: any[];
    }>('/publishing/schedule', data);
  },

  cancel: async (pinId: string): Promise<{ success: boolean; message: string }> => {
    return http.post<{ success: boolean; message: string }>(`/publishing/${pinId}/cancel`);
  },

  publishNow: async (pinId: string): Promise<{
    success: boolean;
    pinId: string;
    externalPinId?: string;
    externalPinUrl?: string;
    status: string;
  }> => {
    return http.post<{
      success: boolean;
      pinId: string;
      externalPinId?: string;
      externalPinUrl?: string;
      status: string;
    }>(`/publishing/${pinId}/publish-now`);
  },

  pauseAll: async (): Promise<{ success: boolean; isPausedAll?: boolean; message: string }> => {
    return http.post<{ success: boolean; isPausedAll?: boolean; message: string }>('/publishing/pause-all');
  },

  resumeAll: async (): Promise<{ success: boolean; isPausedAll?: boolean; message: string }> => {
    return http.post<{ success: boolean; isPausedAll?: boolean; message: string }>('/publishing/resume-all');
  },

  runAutopilot: async (): Promise<{
    success: boolean;
    scheduledCount: number;
    skippedDueToCap: number;
    skippedDueTo24hCooldown: number;
    message: string;
  }> => {
    return http.post('/publishing/autopilot-run');
  },

  exportPack: async (payload: ExportPackPayload): Promise<{
    success: boolean;
    preview: boolean;
    confirmed: boolean;
    previewId?: string;
    batchId?: string;
    message?: string;
    totalItems: number;
    csvContent?: string | null;
    csvPreview?: string | null;
    headers: string[];
    rows: string[][];
    feedUrl?: string | null;
    localPreviewUrl?: string | null;
    isPublicReachable?: boolean;
    setupBlocker?: string | null;
  }> => {
    return http.post('/publishing/export-pack', payload);
  },

  getReceipts: async (): Promise<{
    success: boolean;
    total: number;
    data: ExternalDeliveryReceipt[];
  }> => {
    return http.get('/publishing/receipts');
  },

  downloadReceiptCsv: async (receiptOrBatchId: string): Promise<{
    success: boolean;
    batchId: string;
    totalItems: number;
    csvContent: string;
    headers: string[];
  }> => {
    return http.get(`/publishing/receipts/${receiptOrBatchId}/csv`);
  },

  setupSiteFeed: async (websiteId: string): Promise<{
    success: boolean;
    websiteId: string;
    origin: string;
    challenge: string;
    enabled: boolean;
    dueCount?: number;
    capacityWarning?: string | null;
    isPublicReachable?: boolean;
    setupBlocker?: string | null;
    boardName?: string | null;
    verifiedAt?: string | null;
    feedUrl?: string | null;
    localPreviewUrl?: string | null;
    metaTag: string;
    wellKnownPath: string;
  }> => {
    return http.post('/publishing/feed/setup', { websiteId });
  },

  enableSiteFeed: async (payload: {
    websiteId: string;
    boardName: string;
    claimed: boolean;
  }): Promise<{
    success: boolean;
    enabled: boolean;
    websiteId: string;
    origin: string;
    boardName: string | null;
    feedUrl: string | null;
  }> => {
    return http.post('/publishing/feed/enable', payload);
  },

  disableSiteFeed: async (websiteId: string): Promise<{ success: boolean; enabled: boolean; websiteId: string }> => {
    return http.post('/publishing/feed/disable', { websiteId });
  },
};
