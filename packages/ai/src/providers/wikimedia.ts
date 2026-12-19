import { BaseStockAdapter } from './base-stock-adapter.js';
import { StockPhoto, StockSearchOptions } from './stock-photo.types.js';

/**
 * Wikimedia Commons API Adapter
 * Official Documentation: https://www.mediawiki.org/wiki/API:Opensearch
 * 100% Free, Public Domain & Creative Commons (CC-BY / CC0), No API Key Required
 */
export class WikimediaStockAdapter extends BaseStockAdapter {
  readonly name = 'wikimedia' as const;
  readonly displayName = 'Wikimedia Commons';
  readonly defaultLicense = 'PublicDomain' as const;
  readonly attributionRequired = true;
  readonly rateLimitPerHour = 2500;

  get isConfigured(): boolean {
    return true; // No API key required for public search API
  }

  async executeSearch(options: StockSearchOptions): Promise<StockPhoto[]> {
    // Keep concise search terms so Wikimedia Commons returns clean photography
    const rawTokens = options.query
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !/^(how|the|for|and|with|you|your|guide|tips|why|are|avoid|best|try|create)$/i.test(w))
      .slice(0, 4);
    const query = (rawTokens.join(' ') || options.query).trim();
    if (!query) return [];

    const perPage = Math.min(Math.max(options.perPage || 15, 3), 30);

    const url = new URL('https://commons.wikimedia.org/w/api.php');
    url.searchParams.set('action', 'query');
    url.searchParams.set('generator', 'search');
    url.searchParams.set('gsrsearch', `${query} filetype:bitmap`);
    url.searchParams.set('gsrnamespace', '6'); // File namespace
    url.searchParams.set('gsrlimit', perPage.toString());
    url.searchParams.set('prop', 'imageinfo');
    url.searchParams.set('iiprop', 'url|size|extmetadata|dimensions|mime');
    url.searchParams.set('format', 'json');
    url.searchParams.set('origin', '*');

    const response = await fetch(url.toString(), {
      headers: {
        'User-Agent': 'PinPilot-AI/1.0 (https://pinpilot.local; contact@pinpilot.local)',
      },
      signal: AbortSignal.timeout(4000),
    });

    if (!response.ok) {
      const errorText = await response.text();
      const err: any = new Error(`Wikimedia API returned HTTP ${response.status}: ${errorText.slice(0, 100)}`);
      err.status = response.status;
      throw err;
    }

    const data = (await response.json()) as any;
    const pages = data.query?.pages;
    if (!pages || typeof pages !== 'object') {
      return [];
    }

    const results: StockPhoto[] = [];
    for (const pageId of Object.keys(pages)) {
      const page = pages[pageId];
      const info = page.imageinfo?.[0];
      if (!info || !info.url) continue;

      // Skip vector/document/video/diagram files that Sharp cannot cleanly cover-crop or look unappealing
      const lowerUrl = String(info.url).toLowerCase();
      const mime = String(info.mime || '').toLowerCase();
      if (
        lowerUrl.endsWith('.svg') ||
        lowerUrl.endsWith('.tif') ||
        lowerUrl.endsWith('.tiff') ||
        lowerUrl.endsWith('.pdf') ||
        mime.includes('svg') ||
        mime.includes('tiff') ||
        mime.includes('pdf')
      ) {
        continue;
      }
      if (/diagram|chart|map|logo|icon|screenshot/i.test(page.title || '')) continue;

      const width = info.width || 1000;
      const height = info.height || 1500;
      if (width < 450 || height < 450) continue;

      // Filter for portrait / near-square vertical preference (height >= width * 0.85)
      if (width > height * 1.15) continue;

      const meta = info.extmetadata || {};
      const author = meta.Artist?.value?.replace(/<[^>]*>?/gm, '').trim() || 'Wikimedia Contributor';
      const licenseName = meta.LicenseShortName?.value || 'CC-BY-SA';
      const credit = meta.Credit?.value?.replace(/<[^>]*>?/gm, '').trim() || author;

      results.push({
        id: `wikimedia-${pageId}`,
        url: info.url,
        portraitUrl: info.url,
        photographer: author,
        photographerUrl: info.descriptionurl || 'https://commons.wikimedia.org',
        source: 'wikimedia',
        width,
        height,
        alt: page.title?.replace('File:', '') || query,
        license: 'CC-BY',
        attributionRequired: true,
        attributionHtml: `Image via <a href="${info.descriptionurl || 'https://commons.wikimedia.org'}">Wikimedia Commons</a> (${licenseName}) by ${author}`,
      });
    }

    return results;
  }
}
