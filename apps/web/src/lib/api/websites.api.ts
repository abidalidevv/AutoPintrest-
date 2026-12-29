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
  brandPrimaryColor?: string | null;
  brandSecondaryColor?: string | null;
  brandSurfaceColor?: string | null;
  brandAccentColor?: string | null;
  brandFontSans?: string;
  brandFontSerif?: string;
  brandLogoUrl?: string | null;
  preferredLayouts?: string[];
  cropPosition?: string;
  preferredPublishingMethod?: 'PINTEREST_API' | 'EXISTING_RSS' | 'CSV_EXPORT' | 'SANDBOX_DRY_RUN' | 'WORDPRESS_CONNECTOR';
  wpConnectorEnabled?: boolean;
  wpConnectorUrl?: string | null;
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

export interface ProbeUrlResult {
  ok: boolean;
  state: 'ok' | 'warning' | 'failed';
  statusCode?: number;
  latencyMs: number;
  message: string;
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

  probeUrl: async (url: string): Promise<ProbeUrlResult> => {
    return http.post<ProbeUrlResult>('/websites/probe-url', { url });
  },

  autoDetect: async (url: string): Promise<{
    name: string;
    domain: string;
    baseUrl: string;
    feedUrl: string;
    sitemapUrl: string;
    wpRestUrl: string;
    detected: boolean;
  }> => {
    return http.post('/websites/auto-detect', { url });
  },

  bulkImport: async (urls: string[], scrapeFrequencyMinutes = 60): Promise<{
    total: number;
    createdCount: number;
    skippedCount: number;
    failedCount: number;
    results: Array<{ url: string; domain?: string; status: string; reason?: string }>;
  }> => {
    return http.post('/websites/bulk-import', { urls, scrapeFrequencyMinutes });
  },

  updateBrandKit: async (
    id: string,
    data: {
      primaryColor?: string;
      secondaryColor?: string;
      surfaceColor?: string;
      accentColor?: string;
      fontSans?: string;
      fontSerif?: string;
      logoUrl?: string;
      preferredLayouts?: string[];
      cropPosition?: 'attention' | 'entropy' | 'center' | 'top';
    },
  ): Promise<Website> => {
    return http.patch<Website>(`/websites/${id}/brand-kit`, data);
  },

  getWordPressConnector: async (id: string) => {
    return http.get<WordPressConnectorStatus>(`/websites/${id}/wordpress-connector`);
  },

  configureWordPressConnector: async (
    id: string,
    data: {
      preferredPublishingMethod?: PublishingMethod;
      enabled?: boolean;
      autoSchedule?: boolean;
      defaultBoard?: string;
      connectorUrl?: string;
      rotateToken?: boolean;
    },
  ) => {
    return http.patch<{ status: WordPressConnectorStatus; pairingTokenOnce?: string }>(
      `/websites/${id}/wordpress-connector`,
      data,
    );
  },

  testWordPressConnector: async (id: string) => {
    return http.post<{
      ok: boolean;
      status?: number;
      pluginVersion?: string;
      itemCount?: number;
      mediaCount?: number;
      dueCount?: number;
      scheduledCount?: number;
      rssFeedUrl?: string;
      message?: string;
    }>(`/websites/${id}/wordpress-connector/test`);
  },

  testWordPressConnectorUpload: async (id: string) => {
    return http.post<{
      ok: boolean;
      url: string;
      attachmentId: number;
      bytes: number;
      deduplicated: boolean;
    }>(`/websites/${id}/wordpress-connector/test-upload`);
  },

  pushWordPressConnector: async (
    id: string,
    data: {
      creativeIds: string[];
      boardName?: string;
      campaignId?: string;
      dryRun?: boolean;
      releaseAt?: string;
      intervalMinutes?: number;
    },
  ) => {
    return http.post<{
      dryRun: boolean;
      channel: string;
      rssFeedUrl: string;
      boardRssFeedUrl: string;
      pushedCount: number;
      wouldPushCount?: number;
      failedCount?: number;
      blockedCount: number;
      blocked?: Array<{ creativeId: string; reason: string; existingChannel?: string }>;
      failed?: Array<{ creativeId: string; reason: string }>;
    }>(`/websites/${id}/wordpress-connector/push`, data);
  },
};

export type PublishingMethod =
  | 'PINTEREST_API'
  | 'EXISTING_RSS'
  | 'CSV_EXPORT'
  | 'SANDBOX_DRY_RUN'
  | 'WORDPRESS_CONNECTOR';

export interface WordPressConnectorStatus {
  websiteId: string;
  websiteName: string;
  preferredPublishingMethod: PublishingMethod;
  wpConnectorEnabled: boolean;
  autoSchedule: boolean;
  defaultBoard: string;
  connectorUrl: string;
  rssFeedUrl: string;
  boards: Array<{
    boardName: string;
    boardSlug: string;
    dueCount: number;
    scheduledCount: number;
    rssUrl: string;
  }>;
  hasToken: boolean;
  persistentPairing: boolean;
  verifiedAt: string | null;
  lastPushAt: string | null;
  lastError: string | null;
  deliveredViaWordPressConnector: number;
  scheduledOnWordPress: number;
  deliveredViaOtherChannels: number;
  note: string;
}
