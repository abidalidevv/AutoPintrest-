import { http } from '../api-client';

export interface StockProviderMeta {
  configured: boolean;
  maskedKey: string;
  rateLimit: string;
  monthlyQuota: string;
}

export interface SystemSettings {
  dryRun: boolean;
  monthlyBudget: number;
  defaultTextProvider: string;
  defaultImageSource: 'auto' | 'stock' | 'ai';
  preferredStockProvider: 'auto' | 'pexels' | 'unsplash' | 'pixabay';
  pexels: StockProviderMeta;
  unsplash: StockProviderMeta;
  pixabay: StockProviderMeta;
}

export interface UpdateSettingsInput {
  dryRun?: boolean;
  monthlyBudget?: number;
  defaultTextProvider?: 'gemini' | 'openai';
  defaultImageSource?: 'auto' | 'stock' | 'ai';
  preferredStockProvider?: 'auto' | 'pexels' | 'unsplash' | 'pixabay';
  pexelsApiKey?: string;
  unsplashAccessKey?: string;
  pixabayApiKey?: string;
}

export interface TestStockInput {
  provider: 'pexels' | 'unsplash' | 'pixabay' | 'curated';
  apiKey?: string;
  query?: string;
}

export interface TestStockResult {
  success: boolean;
  photo?: {
    id: string;
    url: string;
    portraitUrl: string;
    photographer: string;
    photographerUrl?: string;
    source: string;
    width: number;
    height: number;
    alt?: string;
  };
  error?: string;
}

export const settingsApi = {
  getSettings: () => http.get<SystemSettings>('/settings'),
  updateSettings: (data: UpdateSettingsInput) => http.patch<SystemSettings>('/settings', data),
  testStockProvider: (data: TestStockInput) => http.post<TestStockResult>('/settings/test-stock', data),
};
