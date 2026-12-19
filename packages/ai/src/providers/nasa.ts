import { BaseStockAdapter } from './base-stock-adapter.js';
import { StockPhoto, StockSearchOptions } from './stock-photo.types.js';

/**
 * NASA Image and Video Library API Adapter
 * Documentation: https://images.nasa.gov/docs/images.nasa.gov_api_docs.pdf
 * 100% Free Public Domain Imagery, No API Key Required
 */
export class NasaStockAdapter extends BaseStockAdapter {
  readonly name = 'nasa' as const;
  readonly displayName = 'NASA Image Library';
  readonly defaultLicense = 'PublicDomain' as const;
  readonly attributionRequired = false;
  readonly rateLimitPerHour = 1000;

  get isConfigured(): boolean {
    return true;
  }

  async executeSearch(options: StockSearchOptions): Promise<StockPhoto[]> {
    const query = options.query.trim();
    if (!query) return [];

    const perPage = Math.min(Math.max(options.perPage || 10, 2), 20);
    const url = new URL('https://images-api.nasa.gov/search');
    url.searchParams.set('q', query);
    url.searchParams.set('media_type', 'image');
    url.searchParams.set('page_size', perPage.toString());

    const response = await fetch(url.toString(), {
      headers: { 'User-Agent': 'PinPilot-AI/1.0' },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      const errorText = await response.text();
      const err: any = new Error(`NASA API HTTP ${response.status}: ${errorText.slice(0, 100)}`);
      err.status = response.status;
      throw err;
    }

    const data = (await response.json()) as any;
    const items = data.collection?.items;
    if (!Array.isArray(items)) return [];

    return items
      .map((item: any) => {
        const meta = item.data?.[0] || {};
        const href = item.links?.find((l: any) => l.render === 'image')?.href || item.links?.[0]?.href;
        if (!href) return null;
        return {
          id: `nasa-${meta.nasa_id || Math.random().toString(36).slice(2, 8)}`,
          url: href,
          portraitUrl: href,
          photographer: meta.photographer || meta.center || 'NASA Public Domain',
          photographerUrl: 'https://images.nasa.gov',
          source: 'nasa' as const,
          width: 1000,
          height: 1500,
          alt: meta.title || query,
          license: 'PublicDomain' as const,
          attributionRequired: false,
          attributionHtml: 'Public domain media courtesy of NASA',
        };
      })
      .filter(Boolean) as StockPhoto[];
  }
}
