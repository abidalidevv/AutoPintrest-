import { BaseStockAdapter } from './base-stock-adapter.js';
import { StockPhoto, StockSearchOptions } from './stock-photo.types.js';
import { ApiKeyPool } from './key-pool.js';

/**
 * Pexels API Adapter
 * Official Documentation: https://www.pexels.com/api/documentation/
 * Free limit: 200 requests/hour, 20,000 requests/month (100% free)
 * Native 'orientation=portrait' filter for 2:3 Pinterest layout
 */
export class PexelsStockAdapter extends BaseStockAdapter {
  readonly name = 'pexels' as const;
  readonly displayName = 'Pexels API';
  readonly defaultLicense = 'Pexels' as const;
  readonly attributionRequired = false;
  readonly rateLimitPerHour = 200;

  private keyPool: ApiKeyPool;

  constructor(apiKey?: string) {
    super();
    this.keyPool = new ApiKeyPool(apiKey || process.env.PEXELS_API_KEY || '');
  }

  get isConfigured(): boolean {
    return this.keyPool.hasKeys;
  }

  setApiKey(key: string): void {
    this.keyPool.setKeys(key);
  }

  async executeSearch(options: StockSearchOptions): Promise<StockPhoto[]> {
    const key = options.apiKey ? options.apiKey.trim() : this.keyPool.nextKey();
    if (!key) return [];

    const perPage = Math.min(Math.max(options.perPage || 15, 1), 50);
    const page = Math.max(options.page || 1, 1);
    const query = options.query.trim();

    if (!query) return [];

    const url = new URL('https://api.pexels.com/v1/search');
    url.searchParams.set('query', query);
    url.searchParams.set('orientation', 'portrait');
    url.searchParams.set('per_page', perPage.toString());
    url.searchParams.set('page', page.toString());

    const response = await fetch(url.toString(), {
      headers: {
        Authorization: key,
        'User-Agent': 'PinPilot-AI/1.0',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      if (response.status === 429) this.keyPool.markRateLimited(key);
      const errorText = await response.text();
      const err: any = new Error(`Pexels API returned HTTP ${response.status}: ${errorText.slice(0, 100)}`);
      err.status = response.status;
      throw err;
    }

    const data = (await response.json()) as any;
    if (!data.photos || !Array.isArray(data.photos)) {
      return [];
    }

    return data.photos.map((p: any) => ({
      id: `pexels-${p.id}`,
      url: p.src?.large2x || p.src?.large || p.src?.original,
      portraitUrl: p.src?.portrait || p.src?.large2x || p.src?.original,
      photographer: p.photographer || 'Pexels Contributor',
      photographerUrl: p.photographer_url || 'https://www.pexels.com',
      source: 'pexels',
      width: p.width || 1000,
      height: p.height || 1500,
      alt: p.alt || query,
      license: 'Pexels',
      attributionRequired: false,
      attributionHtml: `Photo by <a href="${p.photographer_url || 'https://www.pexels.com'}">${p.photographer || 'Pexels'}</a> on Pexels`,
    }));
  }
}
