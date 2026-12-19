export type StockPhotoSource =
  | 'pexels'
  | 'unsplash'
  | 'pixabay'
  | 'openverse'
  | 'nasa'
  | 'wikimedia'
  | 'flickr'
  | 'freepik'
  | 'curated';

export type StockPhotoLicense =
  | 'Pexels'
  | 'Unsplash'
  | 'Pixabay'
  | 'PublicDomain'
  | 'CC0'
  | 'CC-BY'
  | 'Freepik';

export interface StockPhoto {
  id: string;
  url: string;
  portraitUrl: string;
  photographer: string;
  photographerUrl?: string;
  source: StockPhotoSource;
  width: number;
  height: number;
  alt?: string;
  license: StockPhotoLicense;
  attributionRequired: boolean;
  attributionHtml?: string;
  downloadTrackingUrl?: string;
}

export interface StockSearchOptions {
  query: string;
  perPage?: number;
  page?: number;
  apiKey?: string;
}

export interface ProviderStats {
  source: StockPhotoSource;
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
  licenseType: StockPhotoLicense;
  attributionRequired: boolean;
}

export interface StockPhotoAdapter {
  readonly name: StockPhotoSource;
  readonly displayName: string;
  readonly isConfigured: boolean;
  readonly defaultLicense: StockPhotoLicense;
  readonly attributionRequired: boolean;
  readonly rateLimitPerHour: number;

  getStats(): ProviderStats;
  search(options: StockSearchOptions): Promise<StockPhoto[]>;
  triggerDownloadTracking?(photo: StockPhoto): Promise<void>;
}
