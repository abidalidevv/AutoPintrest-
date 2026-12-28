import { http } from '../api-client';

export interface PinterestBoard {
  id: string;
  name: string;
  description: string | null;
  externalBoardId: string;
  privacy: string;
  pinCount: number;
  isSyncActive: boolean;
}

export interface PinterestAccount {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  accessTier: string;
  grantedScopes?: string[];
  lastBoardSyncAt?: string | null;
  boardsStale?: boolean;
  connectionState?: string;
  expiresAt?: string | null;
  lastPublishAt?: string | null;
  lastApiCheckAt?: string | null;
  boards?: PinterestBoard[];
  totalPinsPublished?: number;
}

export interface PinterestStatusResponse {
  connected: boolean;
  accountsCount?: number;
  credentialsConfigured?: boolean;
  maskedAppId?: string;
  accessTier: string;
  isTrialSandbox?: boolean;
  account?: PinterestAccount;
  accounts?: PinterestAccount[];
  boards?: PinterestBoard[];
  rateLimits?: {
    callsRemaining: number | null;
    quotaTotal: number | null;
    resetInSeconds: number | null;
  };
  circuitBreakerStatus?: string;
  message?: string;
}

export const pinterestApi = {
  getStatus: async (): Promise<PinterestStatusResponse> => {
    return http.get<PinterestStatusResponse>('/integrations/pinterest/status');
  },

  getConnectUrl: async (): Promise<{
    authorizationUrl: string;
    state: string;
    redirectUri: string;
    isConfigured?: boolean;
    sandboxCallbackUrl?: string;
    note: string;
  }> => {
    return http.get<{
      authorizationUrl: string;
      state: string;
      redirectUri: string;
      isConfigured?: boolean;
      sandboxCallbackUrl?: string;
      note: string;
    }>('/integrations/pinterest/connect');
  },

  callback: async (code: string, state: string): Promise<{ success: boolean; message: string; account: PinterestAccount }> => {
    return http.post<{ success: boolean; message: string; account: PinterestAccount }>('/integrations/pinterest/callback', {
      code,
      state,
    });
  },

  getAccounts: async (): Promise<{ success: boolean; data: PinterestAccount[]; total: number }> => {
    return http.get<{ success: boolean; data: PinterestAccount[]; total: number }>('/integrations/pinterest/accounts');
  },

  syncBoards: async (accountId?: string): Promise<{
    success: boolean;
    boardsSynced: number;
    boards: PinterestBoard[];
  }> => {
    if (accountId) {
      return http.post<{
        success: boolean;
        boardsSynced: number;
        boards: PinterestBoard[];
      }>(`/integrations/pinterest/accounts/${accountId}/sync-boards`);
    }
    return http.post<{
      success: boolean;
      boardsSynced: number;
      boards: PinterestBoard[];
    }>('/integrations/pinterest/sync-boards');
  },

  disconnectPreview: (id: string) =>
    http.get<{ boards: number; pins: number; pendingJobs: number; isActive: boolean }>(
      '/integrations/pinterest/accounts/' + encodeURIComponent(id) + '/disconnect-preview',
    ),

  disconnect: async (accountId: string): Promise<{ success: boolean; message: string }> => {
    return http.delete<{ success: boolean; message: string }>(`/integrations/pinterest/accounts/${accountId}`);
  },

  saveCredentials: async (
    appId: string,
    appSecret: string,
  ): Promise<{ success: boolean; isConfigured: boolean; maskedAppId: string }> => {
    return http.post<{ success: boolean; isConfigured: boolean; maskedAppId: string }>(
      '/integrations/pinterest/credentials',
      { appId, appSecret },
    );
  },

  connectToken: async (payload: {
    accessToken?: string;
    authCode?: string;
    refreshToken?: string;
    usernameHint?: string;
  }): Promise<{ success: boolean; message: string; account: PinterestAccount }> => {
    return http.post<{ success: boolean; message: string; account: PinterestAccount }>(
      '/integrations/pinterest/connect-token',
      payload,
    );
  },
};
