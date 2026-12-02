import { http } from '../api-client';

export interface AutomationRule {
  id: string;
  name: string;
  triggerEvent: string;
  conditionsJson: any;
  actionsJson: any;
  ruleType?: string;
  configJson?: any;
  triggerType?: string;
  actionType?: string;
  actionConfigJson?: any;
  isEnabled: boolean;
  runCount: number;
  lastRunAt?: string | null;
  campaignId: string;
  createdAt: string;
  updatedAt: string;
  campaign?: {
    id: string;
    name: string;
  };
}

export interface CreateAutomationRuleInput {
  campaignId: string;
  name: string;
  ruleType: string;
  configJson?: Record<string, any>;
  isEnabled?: boolean;
}

export interface AutomationRuleListResponse {
  data: AutomationRule[];
  total: number;
}

export const automationApi = {
  list: async (): Promise<AutomationRuleListResponse> => {
    return http.get<AutomationRuleListResponse>('/automation-rules');
  },

  create: async (data: CreateAutomationRuleInput): Promise<{ success: boolean; rule: AutomationRule }> => {
    return http.post<{ success: boolean; rule: AutomationRule }>('/automation-rules', data);
  },

  toggle: async (id: string): Promise<{ success: boolean; rule: AutomationRule }> => {
    return http.post<{ success: boolean; rule: AutomationRule }>(`/automation-rules/${id}/toggle`);
  },

  runOnce: async (
    id: string,
  ): Promise<{ success: boolean; affectedCount?: number; message: string; executedAt: string }> => {
    return http.post<{ success: boolean; affectedCount?: number; message: string; executedAt: string }>(
      `/automation-rules/${id}/run`,
    );
  },

  remove: async (id: string): Promise<{ success: boolean; message: string }> => {
    return http.delete<{ success: boolean; message: string }>(`/automation-rules/${id}`);
  },
};
