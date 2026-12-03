import { http } from '../api-client';

export interface GoogleAccount {
  id: string;
  email: string;
  name?: string;
  pictureUrl?: string;
  scopes: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GA4Property {
  propertyId: string;
  displayName: string;
  createTime?: string;
}

export interface AdSenseAccount {
  accountId: string;
  displayName: string;
}

export interface AdSenseSite {
  domain: string;
  state: string;
}

export interface ConnectGoogleResponse {
  authorizationUrl: string;
  state: string;
  redirectUri: string;
  isConfigured?: boolean;
  sandboxCallbackUrl?: string;
  note: string;
}

export const googleApi = {
  getConnectUrl: async (): Promise<ConnectGoogleResponse> => {
    return http.get<ConnectGoogleResponse>('/integrations/google/connect');
  },

  handleCallback: async (code: string, state: string): Promise<any> => {
    return http.post<any>('/integrations/google/callback', { code, state });
  },

  getAccounts: async (): Promise<{ success: boolean; data: GoogleAccount[]; total: number }> => {
    return http.get<{ success: boolean; data: GoogleAccount[]; total: number }>('/integrations/google/accounts');
  },

  getGa4Properties: async (googleAccountId: string): Promise<{ success: boolean; data: GA4Property[]; total: number }> => {
    return http.get<{ success: boolean; data: GA4Property[]; total: number }>(
      `/integrations/google/accounts/${googleAccountId}/ga4-properties`,
    );
  },

  getAdSenseAccounts: async (googleAccountId: string): Promise<{ success: boolean; data: AdSenseAccount[]; total: number }> => {
    return http.get<{ success: boolean; data: AdSenseAccount[]; total: number }>(
      `/integrations/google/accounts/${googleAccountId}/adsense-accounts`,
    );
  },

  associateGa4: async (websiteId: string, ga4PropertyId: string): Promise<{ success: boolean; message: string }> => {
    return http.post<{ success: boolean; message: string }>('/integrations/google/associate-website/ga4', {
      websiteId,
      ga4PropertyId,
    });
  },

  associateAdSense: async (websiteId: string, adsenseAccountId: string): Promise<{ success: boolean; message: string }> => {
    return http.post<{ success: boolean; message: string }>('/integrations/google/associate-website/adsense', {
      websiteId,
      adsenseAccountId,
    });
  },

  disconnect: async (googleAccountId: string): Promise<{ success: boolean; message: string }> => {
    return http.delete<{ success: boolean; message: string }>(`/integrations/google/accounts/${googleAccountId}`);
  },
};
