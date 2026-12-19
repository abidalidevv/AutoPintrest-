import { BaseStockAdapter } from './base-stock-adapter.js';
import { StockPhoto, StockSearchOptions } from './stock-photo.types.js';
import { ApiKeyPool } from './key-pool.js';

/**
 * Unsplash API Adapter
 * Official Documentation: https://unsplash.com/documentation
 * Free limit: 50 requests/hour (Demo), up to 5,000 requests/hour (Production)
 * Native 'orientation=portrait' filter for 2:3 Pinterest layout
 */
export class UnsplashStockAdapter extends BaseStockAdapter {
  readonly name = 'unsplash' as const;
  readonly displayName = 'Unsplash API';
  readonly defaultLicense = 'Unsplash' as const;
  readonly attributionRequired = true;
  readonly rateLimitPerHour = 50;

  private keyPool: ApiKeyPool;

  constructor(accessKey?: string) {
    super();
    this.keyPool = new ApiKeyPool(accessKey || process.env.UNSPLASH_ACCESS_KEY || '');
  }

  get isConfigured(): boolean {
    return this.keyPool.hasKeys;
  }

  setAccessKey(key: string): void {
    this.keyPool.setKeys(key);
  }

  async executeSearch(options: StockSearchOptions): Promise<StockPhoto[]> {
    const key = options.apiKey ? options.apiKey.trim() : this.keyPool.nextKey();
    if (!key) return [];

    const perPage = Math.min(Math.max(options.perPage || 15, 1), 30);
    const page = Math.max(options.page || 1, 1);
    const query = options.query.trim();

    if (!query) return [];

    const url = new URL('https://api.unsplash.com/search/photos');
    url.searchParams.set('query', query);
    url.searchParams.set('orientation', 'portrait');
    url.searchParams.set('per_page', perPage.toString());
    url.searchParams.set('page', page.toString());

    const response = await fetch(url.toString(), {
      headers: {
        Authorization: `Client-ID ${key}`,
        'Accept-Version': 'v1',
        'User-Agent': 'PinPilot-AI/1.0',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      if (response.status === 429) this.keyPool.markRateLimited(key);
      const errorText = await response.text();
      const err: any = new Error(`Unsplash API returned HTTP ${response.status}: ${errorText.slice(0, 100)}`);
      err.status = response.status;
      throw err;
    }

    const data = (await response.json()) as any;
    if (!data.results || !Array.isArray(data.results)) {
      return [];
    }

    return data.results.map((p: any) => ({
      id: `unsplash-${p.id}`,
      url: p.urls?.regular || p.urls?.full || p.urls?.small,
      portraitUrl: p.urls?.regular || p.urls?.full,
      photographer: p.user?.name || 'Unsplash Creator',
      photographerUrl: p.user?.links?.html || 'https://unsplash.com',
      source: 'unsplash',
      width: p.width || 1000,
      height: p.height || 1500,
      alt: p.alt_description || query,
      license: 'Unsplash',
      attributionRequired: true,
      attributionHtml: `Photo by <a href="${p.user?.links?.html || 'https://unsplash.com'}?utm_source=pinpilot&utm_medium=referral">${p.user?.name || 'Creator'}</a> on <a href="https://unsplash.com?utm_source=pinpilot&utm_medium=referral">Unsplash</a>`,
      downloadTrackingUrl: p.links?.download_location,
    }));
  }

  async triggerDownloadTracking(photo: StockPhoto): Promise<void> {
    if (photo.downloadTrackingUrl && this.isConfigured) {
      try {
        await fetch(photo.downloadTrackingUrl, {
          headers: { Authorization: `Client-ID ${this.keyPool.primaryKey}` },
          signal: AbortSignal.timeout(4000),
        });
      } catch (err: any) {
        console.warn(`[Unsplash] Download tracking notification error: ${err.message}`);
      }
    }
  }
}
