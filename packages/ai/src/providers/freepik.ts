import { BaseStockAdapter } from './base-stock-adapter.js';
import { StockPhoto, StockSearchOptions } from './stock-photo.types.js';
import { ApiKeyPool } from './key-pool.js';

/**
 * Freepik API Adapter
 * Official Documentation: https://developer.freepik.com/
 * High-quality photo library with vertical orientation filtering
 */
export class FreepikStockAdapter extends BaseStockAdapter {
  readonly name = 'freepik' as const;
  readonly displayName = 'Freepik API';
  readonly defaultLicense = 'Freepik' as const;
  readonly attributionRequired = true;
  readonly rateLimitPerHour = 1000;

  private keyPool: ApiKeyPool;

  constructor(apiKey?: string) {
    super();
    this.keyPool = new ApiKeyPool(apiKey || process.env.FREEPIK_API_KEY || '');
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

    const query = options.query.trim();
    if (!query) return [];

    const perPage = Math.min(Math.max(options.perPage || 15, 3), 30);

    const url = new URL('https://api.freepik.com/v1/resources');
    url.searchParams.set('term', query);
    url.searchParams.set('filters[content_type][photo]', '1');
    url.searchParams.set('filters[orientation][vertical]', '1');
    url.searchParams.set('page', '1');
    url.searchParams.set('limit', perPage.toString());

    const response = await fetch(url.toString(), {
      headers: {
        'x-freepik-api-key': key,
        'User-Agent': 'PinPilot-AI/1.0',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      const errorText = await response.text();
      const err: any = new Error(`Freepik API returned HTTP ${response.status}: ${errorText.slice(0, 100)}`);
      err.status = response.status;
      throw err;
    }

    const data = (await response.json()) as any;
    if (!data.data || !Array.isArray(data.data)) {
      return [];
    }

    return data.data
      .filter((item: any) => item.image?.source?.url)
      .map((item: any) => ({
        id: `freepik-${item.id}`,
        url: item.image?.source?.url,
        portraitUrl: item.image?.source?.url,
        photographer: item.author?.name || 'Freepik Contributor',
        photographerUrl: item.author?.url || 'https://freepik.com',
        source: 'freepik',
        width: 1000,
        height: 1500,
        alt: item.title || query,
        license: 'Freepik',
        attributionRequired: true,
        attributionHtml: `Image by <a href="${item.url || 'https://freepik.com'}">${item.author?.name || 'Freepik'}</a> on Freepik`,
      }));
  }
}
