import {
  StockPhotoAdapter,
  StockPhotoSource,
  StockPhotoLicense,
  ProviderStats,
  StockSearchOptions,
  StockPhoto,
} from './stock-photo.types.js';

export abstract class BaseStockAdapter implements StockPhotoAdapter {
  abstract readonly name: StockPhotoSource;
  abstract readonly displayName: string;
  abstract readonly defaultLicense: StockPhotoLicense;
  abstract readonly attributionRequired: boolean;
  abstract readonly rateLimitPerHour: number;

  protected requestsTotal = 0;
  protected requestsSuccess = 0;
  protected requestsFailed = 0;
  protected requestsRateLimited = 0;
  protected consecutiveFailures = 0;
  protected lastLatencyMs = 0;
  protected totalLatencyMs = 0;
  protected isCircuitOpen = false;
  protected circuitOpenUntil: Date | null = null;
  protected hourlyRequestsCount = 0;
  protected quotaResetTime: Date = new Date(Date.now() + 3600000);

  abstract get isConfigured(): boolean;
  abstract executeSearch(options: StockSearchOptions): Promise<StockPhoto[]>;

  protected checkQuotaReset(): void {
    const now = new Date();
    if (now >= this.quotaResetTime) {
      this.hourlyRequestsCount = 0;
      this.quotaResetTime = new Date(now.getTime() + 3600000);
      if (this.isCircuitOpen && this.circuitOpenUntil && now >= this.circuitOpenUntil) {
        this.isCircuitOpen = false;
        this.circuitOpenUntil = null;
        this.consecutiveFailures = 0;
      }
    }
  }

  get isHealthy(): boolean {
    this.checkQuotaReset();
    if (this.isCircuitOpen) {
      if (this.circuitOpenUntil && new Date() >= this.circuitOpenUntil) {
        this.isCircuitOpen = false;
        this.circuitOpenUntil = null;
        this.consecutiveFailures = 0;
        return true;
      }
      return false;
    }
    return this.hourlyRequestsCount < this.rateLimitPerHour;
  }

  getStats(): ProviderStats {
    this.checkQuotaReset();
    return {
      source: this.name,
      displayName: this.displayName,
      isConfigured: this.isConfigured,
      isHealthy: this.isHealthy,
      isCircuitOpen: this.isCircuitOpen,
      circuitOpenUntil: this.circuitOpenUntil ? this.circuitOpenUntil.toISOString() : null,
      requestsTotal: this.requestsTotal,
      requestsSuccess: this.requestsSuccess,
      requestsFailed: this.requestsFailed,
      requestsRateLimited: this.requestsRateLimited,
      lastLatencyMs: Math.round(this.lastLatencyMs),
      avgLatencyMs:
        this.requestsSuccess > 0 ? Math.round(this.totalLatencyMs / this.requestsSuccess) : 0,
      hourlyQuotaLimit: this.rateLimitPerHour,
      hourlyRequestsCount: this.hourlyRequestsCount,
      quotaResetTime: this.quotaResetTime.toISOString(),
      licenseType: this.defaultLicense,
      attributionRequired: this.attributionRequired,
    };
  }

  async search(options: StockSearchOptions): Promise<StockPhoto[]> {
    this.checkQuotaReset();

    if (!this.isConfigured) {
      return [];
    }

    if (!this.isHealthy) {
      console.warn(`[${this.displayName}] Circuit is open or hourly quota exceeded (${this.hourlyRequestsCount}/${this.rateLimitPerHour}). Skipping provider.`);
      return [];
    }

    this.requestsTotal++;
    this.hourlyRequestsCount++;
    const startTime = performance.now();

    try {
      const results = await this.executeSearch(options);
      const latencyMs = performance.now() - startTime;
      this.lastLatencyMs = latencyMs;
      this.totalLatencyMs += latencyMs;
      this.requestsSuccess++;
      this.consecutiveFailures = 0;

      return results;
    } catch (err: any) {
      const latencyMs = performance.now() - startTime;
      this.lastLatencyMs = latencyMs;
      this.requestsFailed++;
      this.consecutiveFailures++;

      const isRateLimit =
        err?.status === 429 ||
        err?.message?.includes('429') ||
        err?.message?.toLowerCase().includes('rate limit');

      if (isRateLimit) {
        this.requestsRateLimited++;
        // Trip circuit breaker for 10 minutes on 429
        this.isCircuitOpen = true;
        this.circuitOpenUntil = new Date(Date.now() + 600000);
        console.warn(`[${this.displayName}] Rate limit encountered (429). Circuit tripped for 10 minutes.`);
      } else if (this.consecutiveFailures >= 3) {
        // Trip circuit breaker for 5 minutes after 3 consecutive failures
        this.isCircuitOpen = true;
        this.circuitOpenUntil = new Date(Date.now() + 300000);
        console.warn(`[${this.displayName}] 3 consecutive failures. Circuit tripped for 5 minutes.`);
      }

      console.warn(`[${this.displayName}] Search error: ${err.message}`);
      return [];
    }
  }
}
