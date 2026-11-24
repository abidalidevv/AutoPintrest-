import { StockPhoto, StockProvider, StockSearchOptions } from './stock-photo.types.js';

/**
 * Pexels API Stock Provider
 * Official Documentation: https://www.pexels.com/api/documentation/
 * Free limit: 200 requests/hour, 20,000 requests/month (100% free)
 * Features native 'orientation=portrait' filter for 2:3 Pinterest layout
 */
export class PexelsStockProvider implements StockProvider {
  readonly name = 'pexels' as const;
  private apiKey: string;

  constructor(apiKey?: string) {
    this.apiKey = apiKey || process.env.PEXELS_API_KEY || '';
  }

  get isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  setApiKey(key: string): void {
    this.apiKey = key.trim();
  }

  async search(options: StockSearchOptions): Promise<StockPhoto[]> {
    const key = options.apiKey || this.apiKey;
    if (!key) {
      return [];
    }

    const perPage = Math.min(Math.max(options.perPage || 10, 1), 50);
    const page = Math.max(options.page || 1, 1);
    const query = options.query.trim();

    if (!query) return [];

    const url = new URL('https://api.pexels.com/v1/search');
    url.searchParams.set('query', query);
    url.searchParams.set('orientation', 'portrait');
    url.searchParams.set('per_page', perPage.toString());
    url.searchParams.set('page', page.toString());

    try {
      const response = await fetch(url.toString(), {
        headers: {
          Authorization: key,
          'User-Agent': 'PinPilot-AI/1.0',
        },
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.warn(`[PexelsProvider] Search returned HTTP ${response.status}: ${errorText.slice(0, 150)}`);
        return [];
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
      }));
    } catch (err: any) {
      console.warn(`[PexelsProvider] Search error: ${err.message}`);
      return [];
    }
  }
}
