import { StockPhoto, StockProvider, StockSearchOptions } from './stock-photo.types.js';

/**
 * Unsplash API Stock Provider
 * Official Documentation: https://unsplash.com/documentation
 * Free limit: 50 requests/hour (Demo), up to 5,000 requests/hour (Production)
 * Features native 'orientation=portrait' filter for 2:3 Pinterest layout
 */
export class UnsplashStockProvider implements StockProvider {
  readonly name = 'unsplash' as const;
  private accessKey: string;

  constructor(accessKey?: string) {
    this.accessKey = accessKey || process.env.UNSPLASH_ACCESS_KEY || '';
  }

  get isConfigured(): boolean {
    return Boolean(this.accessKey && this.accessKey.trim().length > 0);
  }

  setAccessKey(key: string): void {
    this.accessKey = key.trim();
  }

  async search(options: StockSearchOptions): Promise<StockPhoto[]> {
    const key = options.apiKey || this.accessKey;
    if (!key) {
      return [];
    }

    const perPage = Math.min(Math.max(options.perPage || 10, 1), 30);
    const page = Math.max(options.page || 1, 1);
    const query = options.query.trim();

    if (!query) return [];

    const url = new URL('https://api.unsplash.com/search/photos');
    url.searchParams.set('query', query);
    url.searchParams.set('orientation', 'portrait');
    url.searchParams.set('per_page', perPage.toString());
    url.searchParams.set('page', page.toString());

    try {
      const response = await fetch(url.toString(), {
        headers: {
          Authorization: `Client-ID ${key}`,
          'Accept-Version': 'v1',
          'User-Agent': 'PinPilot-AI/1.0',
        },
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.warn(`[UnsplashProvider] Search returned HTTP ${response.status}: ${errorText.slice(0, 150)}`);
        return [];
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
      }));
    } catch (err: any) {
      console.warn(`[UnsplashProvider] Search error: ${err.message}`);
      return [];
    }
  }
}
