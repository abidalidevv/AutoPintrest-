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
  lastPublishAt?: string | null;
  lastApiCheckAt?: string | null;
  boards?: PinterestBoard[];
  totalPinsPublished?: number;
}

export interface PinterestStatusResponse {
  connected: boolean;
  accessTier: string;
  isTrialSandbox?: boolean;
  accountsCount?: number;
  account?: PinterestAccount;
  accounts?: PinterestAccount[];
  boards?: PinterestBoard[];
  rateLimits?: {
    callsRemaining: number;
    quotaTotal: number;
    resetInSeconds: number;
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

  disconnect: async (accountId: string): Promise<{ success: boolean; message: string }> => {
    return http.delete<{ success: boolean; message: string }>(`/integrations/pinterest/accounts/${accountId}`);
  },
};
