import { http } from '../api-client';

export interface StockProviderMeta {
  source: string;
  displayName: string;
  configured: boolean;
  maskedKey: string;
  rateLimit: string;
  monthlyQuota: string;
  license: string;
}

export interface AiProviderMeta {
  provider: string;
  displayName: string;
  configured: boolean;
  keyCount: number;
  maskedKey: string;
}

export interface SystemSettings {
  dryRun: boolean;
  monthlyBudget: number;
  defaultTextProvider: string;
  defaultImageSource: 'auto' | 'stock' | 'ai';
  preferredStockProvider: string;
  r2PublicUrl: string;
  maxConcurrentRenders: number;
  stockCacheTtlMinutes: number;
  parallelStockSearch: boolean;
  aiProviders: Record<string, AiProviderMeta>;
  providers: Record<string, StockProviderMeta>;
}

export interface ProviderStatsTelemetry {
  source: string;
  displayName: string;
  isConfigured: boolean;
  isHealthy: boolean;
  isCircuitOpen: boolean;
  circuitOpenUntil?: string | null;
  requestsTotal: number;
  requestsSuccess: number;
  requestsFailed: number;
  requestsRateLimited: number;
  lastLatencyMs: number;
  avgLatencyMs: number;
  hourlyQuotaLimit: number;
  hourlyRequestsCount: number;
  quotaResetTime: string;
  licenseType: string;
  attributionRequired: boolean;
}

export interface EngineTelemetry {
  totalQueries: number;
  cacheHits: number;
  cacheMisses: number;
  cacheHitRatio: number;
  cachedQueriesCount: number;
  totalPinsRendered: number;
  avgRenderLatencyMs: number;
  preferredProvider: string;
  parallelSearchEnabled: boolean;
  providers: ProviderStatsTelemetry[];
}

export interface UpdateSettingsInput {
  dryRun?: boolean;
  monthlyBudget?: number;
  defaultTextProvider?: 'auto' | 'groq' | 'cerebras' | 'openrouter' | 'gemini' | 'openai';
  defaultImageSource?: 'auto' | 'stock' | 'ai';
  preferredStockProvider?: string;
  r2PublicUrl?: string;
  groqApiKey?: string;
  cerebrasApiKey?: string;
  openrouterApiKey?: string;
  geminiApiKey?: string;
  openaiApiKey?: string;
  pexelsApiKey?: string;
  unsplashAccessKey?: string;
  pixabayApiKey?: string;
  flickrApiKey?: string;
  freepikApiKey?: string;
  maxConcurrentRenders?: number;
  stockCacheTtlMinutes?: number;
  parallelStockSearch?: boolean;
}

export interface TestStockInput {
  provider: 'pexels' | 'unsplash' | 'pixabay' | 'openverse' | 'nasa' | 'wikimedia' | 'flickr' | 'freepik' | 'curated';
  apiKey?: string;
  query?: string;
}

export interface TestAiResult {
  success: boolean;
  provider: string;
  model?: string;
  latencyMs: number;
  sample?: string;
  error?: string;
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

export interface PinStorageStatus {
  active: string;
  options: { drive: string; folder: string; free: number | null }[];
}

export const settingsApi = {
  pinStorage: () => http.get<PinStorageStatus>('/settings/pin-storage'),
  savePinStorage: (drive: string) => http.patch<PinStorageStatus>('/settings/pin-storage', { drive }),
  getSettings: () => http.get<SystemSettings>('/settings'),
  getTelemetry: () => http.get<EngineTelemetry>('/settings/telemetry'),
  updateSettings: (data: UpdateSettingsInput) => http.patch<SystemSettings>('/settings', data),
  testStockProvider: (data: TestStockInput) => http.post<TestStockResult>('/settings/test-stock', data),
  testAiProvider: (data: { provider: 'groq' | 'cerebras' | 'openrouter' | 'gemini' | 'openai'; apiKey?: string }) =>
    http.post<TestAiResult>('/settings/test-ai', data),
};
