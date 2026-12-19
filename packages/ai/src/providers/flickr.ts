import { BaseStockAdapter } from './base-stock-adapter.js';
import { StockPhoto, StockSearchOptions } from './stock-photo.types.js';
import { ApiKeyPool } from './key-pool.js';

/**
 * Flickr Creative Commons API Adapter
 * Official Documentation: https://www.flickr.com/services/api/flickr.photos.search.html
 * Commercial-safe Creative Commons & Public Domain filters (Licenses 4, 5, 9, 10)
 * Free limit: 3,600 queries / hour
 */
export class FlickrStockAdapter extends BaseStockAdapter {
  readonly name = 'flickr' as const;
  readonly displayName = 'Flickr Creative Commons';
  readonly defaultLicense = 'CC-BY' as const;
  readonly attributionRequired = true;
  readonly rateLimitPerHour = 3600;

  private keyPool: ApiKeyPool;

  constructor(apiKey?: string) {
    super();
    this.keyPool = new ApiKeyPool(apiKey || process.env.FLICKR_API_KEY || '');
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

    const url = new URL('https://www.flickr.com/services/rest/');
    url.searchParams.set('method', 'flickr.photos.search');
    url.searchParams.set('api_key', key);
    url.searchParams.set('text', query);
    url.searchParams.set('license', '4,5,9,10'); // Commercial allowed
    url.searchParams.set('sort', 'relevance');
    url.searchParams.set('extras', 'url_l,url_c,url_m,owner_name,license,views');
    url.searchParams.set('format', 'json');
    url.searchParams.set('nojsoncallback', '1');
    url.searchParams.set('per_page', perPage.toString());

    const response = await fetch(url.toString(), {
      headers: { 'User-Agent': 'PinPilot-AI/1.0' },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      const errorText = await response.text();
      const err: any = new Error(`Flickr API returned HTTP ${response.status}: ${errorText.slice(0, 100)}`);
      err.status = response.status;
      throw err;
    }

    const data = (await response.json()) as any;
    if (data.stat !== 'ok' || !data.photos?.photo || !Array.isArray(data.photos.photo)) {
      return [];
    }

    return data.photos.photo
      .filter((p: any) => p.url_l || p.url_c || p.url_m)
      .map((p: any) => {
        const photoUrl = p.url_l || p.url_c || p.url_m;
        const pageUrl = `https://www.flickr.com/photos/${p.owner}/${p.id}`;
        const author = p.ownername || 'Flickr Photographer';

        return {
          id: `flickr-${p.id}`,
          url: photoUrl,
          portraitUrl: photoUrl,
          photographer: author,
          photographerUrl: pageUrl,
          source: 'flickr',
          width: p.width_l || 1000,
          height: p.height_l || 1500,
          alt: p.title || query,
          license: 'CC-BY',
          attributionRequired: true,
          attributionHtml: `Photo by <a href="${pageUrl}">${author}</a> on Flickr (CC-BY)`,
        };
      });
  }
}
