import { http } from '../api-client';

export interface AutomationRule {
  id: string;
  name: string;
  triggerType: string;
  conditionsJson: any;
  actionType: string;
  actionConfigJson: any;
  isEnabled: boolean;
  runCount: number;
  lastRunAt: string | null;
  campaignId: string;
  createdAt: string;
  updatedAt: string;
  campaign?: {
    id: string;
    name: string;
  };
}

export interface AutomationRuleListResponse {
  data: AutomationRule[];
  total: number;
}

export const automationApi = {
  list: async (): Promise<AutomationRuleListResponse> => {
    return http.get<AutomationRuleListResponse>('/automation-rules');
  },

  toggle: async (id: string): Promise<{ success: boolean; rule: AutomationRule }> => {
    return http.post<{ success: boolean; rule: AutomationRule }>(`/automation-rules/${id}/toggle`);
  },

  runOnce: async (
    id: string,
  ): Promise<{ success: boolean; message: string; executedAt: string }> => {
    return http.post<{ success: boolean; message: string; executedAt: string }>(
      `/automation-rules/${id}/run`,
    );
  },
};
