import { BaseStockAdapter } from './base-stock-adapter.js';
import { StockPhoto, StockSearchOptions } from './stock-photo.types.js';

/**
 * Openverse API Adapter (WordPress.org Creative Commons & Public Domain Search Engine)
 * Documentation: https://api.openverse.org/v1/
 * 100% Free, Zero API Key Required for search
 */
export class OpenverseStockAdapter extends BaseStockAdapter {
  readonly name = 'openverse' as const;
  readonly displayName = 'Openverse Commons';
  readonly defaultLicense = 'CC-BY' as const;
  readonly attributionRequired = true;
  readonly rateLimitPerHour = 1000;

  get isConfigured(): boolean {
    return true;
  }

  async executeSearch(options: StockSearchOptions): Promise<StockPhoto[]> {
    const query = options.query.trim();
    if (!query) return [];

    const perPage = Math.min(Math.max(options.perPage || 15, 3), 20);
    const page = Math.max(options.page || 1, 1);

    const url = new URL('https://api.openverse.org/v1/images/');
    url.searchParams.set('q', query);
    url.searchParams.set('aspect_ratio', 'tall');
    url.searchParams.set('page_size', perPage.toString());
    url.searchParams.set('page', page.toString());

    const response = await fetch(url.toString(), {
      headers: { 'User-Agent': 'PinPilot-AI/1.0' },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      const errorText = await response.text();
      const err: any = new Error(`Openverse API HTTP ${response.status}: ${errorText.slice(0, 100)}`);
      err.status = response.status;
      throw err;
    }

    const data = (await response.json()) as any;
    if (!Array.isArray(data.results)) return [];

    return data.results
      .filter(
        (p: any) =>
          p.url &&
          !String(p.url).toLowerCase().endsWith('.svg') &&
          (!p.width || Number(p.width) >= 600) &&
          (!p.height || Number(p.height) >= 600),
      )
      .map((p: any) => ({
        id: `openverse-${p.id}`,
        url: p.url,
        portraitUrl: p.url,
        photographer: p.creator || 'Openverse Creator',
        photographerUrl: p.creator_url || p.foreign_landing_url || 'https://openverse.org',
        source: 'openverse',
        width: p.width || 1000,
        height: p.height || 1500,
        alt: p.title || query,
        license: p.license === 'cc0' || p.license === 'pdm' ? 'PublicDomain' : 'CC-BY',
        attributionRequired: !(p.license === 'cc0' || p.license === 'pdm'),
        attributionHtml: `Image by <a href="${p.foreign_landing_url || 'https://openverse.org'}">${p.creator || 'Creator'}</a> via Openverse`,
      }));
  }
}
