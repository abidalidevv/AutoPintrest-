import { BaseStockAdapter } from './base-stock-adapter.js';
import { StockPhoto, StockSearchOptions } from './stock-photo.types.js';
import { ApiKeyPool } from './key-pool.js';

/**
 * Pixabay API Adapter
 * Official Documentation: https://pixabay.com/api/docs/
 * Free limit: 100 requests/minute (~6,000 requests/hour, completely free)
 * Native 'orientation=vertical' filter for 2:3 Pinterest layout
 */
export class PixabayStockAdapter extends BaseStockAdapter {
  readonly name = 'pixabay' as const;
  readonly displayName = 'Pixabay API';
  readonly defaultLicense = 'Pixabay' as const;
  readonly attributionRequired = false;
  readonly rateLimitPerHour = 6000;

  private keyPool: ApiKeyPool;

  constructor(apiKey?: string) {
    super();
    this.keyPool = new ApiKeyPool(apiKey || process.env.PIXABAY_API_KEY || '');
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

    const perPage = Math.min(Math.max(options.perPage || 15, 3), 50);
    const page = Math.max(options.page || 1, 1);
    const query = options.query.trim();

    if (!query) return [];

    const url = new URL('https://pixabay.com/api/');
    url.searchParams.set('key', key);
    url.searchParams.set('q', query);
    url.searchParams.set('orientation', 'vertical');
    url.searchParams.set('image_type', 'photo');
    url.searchParams.set('safesearch', 'true');
    url.searchParams.set('per_page', perPage.toString());
    url.searchParams.set('page', page.toString());

    const response = await fetch(url.toString(), {
      headers: { 'User-Agent': 'PinPilot-AI/1.0' },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      if (response.status === 429) this.keyPool.markRateLimited(key);
      const errorText = await response.text();
      const err: any = new Error(`Pixabay API returned HTTP ${response.status}: ${errorText.slice(0, 100)}`);
      err.status = response.status;
      throw err;
    }

    const data = (await response.json()) as any;
    if (!data.hits || !Array.isArray(data.hits)) {
      return [];
    }

    return data.hits.map((p: any) => ({
      id: `pixabay-${p.id}`,
      url: p.largeImageURL || p.webformatURL,
      portraitUrl: p.largeImageURL || p.webformatURL,
      photographer: p.user || 'Pixabay Creator',
      photographerUrl: p.pageURL || 'https://pixabay.com',
      source: 'pixabay',
      width: p.imageWidth || 1000,
      height: p.imageHeight || 1500,
      alt: p.tags || query,
      license: 'Pixabay',
      attributionRequired: false,
      attributionHtml: `Image by <a href="${p.pageURL || 'https://pixabay.com'}">${p.user || 'Creator'}</a> from Pixabay`,
    }));
  }
}
