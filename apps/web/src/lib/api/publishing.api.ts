import { http } from '../api-client';

export interface ScheduledPinSlot {
  id: string;
  scheduledFor: string;
  title: string;
  boardName: string;
  status: string;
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

  exportPack: async (pinIds?: string[]): Promise<{
    success: boolean;
    message: string;
    totalItems: number;
    csvContent: string;
    jsonManifest: string;
  }> => {
    return http.post<{
      success: boolean;
      message: string;
      totalItems: number;
      csvContent: string;
      jsonManifest: string;
    }>('/publishing/export-pack', { pinIds });
  },
};
