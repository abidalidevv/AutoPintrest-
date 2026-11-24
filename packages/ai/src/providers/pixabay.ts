import { StockPhoto, StockProvider, StockSearchOptions } from './stock-photo.types.js';

/**
 * Pixabay API Stock Provider
 * Official Documentation: https://pixabay.com/api/docs/
 * Free limit: 100 requests/minute (~6,000 requests/hour, completely free)
 * Features native 'orientation=vertical' filter for 2:3 Pinterest layout
 */
export class PixabayStockProvider implements StockProvider {
  readonly name = 'pixabay' as const;
  private apiKey: string;

  constructor(apiKey?: string) {
    this.apiKey = apiKey || process.env.PIXABAY_API_KEY || '';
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

    const perPage = Math.min(Math.max(options.perPage || 10, 3), 50);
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

    try {
      const response = await fetch(url.toString(), {
        headers: {
          'User-Agent': 'PinPilot-AI/1.0',
        },
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.warn(`[PixabayProvider] Search returned HTTP ${response.status}: ${errorText.slice(0, 150)}`);
        return [];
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
      }));
    } catch (err: any) {
      console.warn(`[PixabayProvider] Search error: ${err.message}`);
      return [];
    }
  }
}
