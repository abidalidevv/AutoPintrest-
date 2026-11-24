import { StockPhoto, StockPhotoSource, StockProvider, StockSearchOptions } from './stock-photo.types.js';
import { PexelsStockProvider } from './pexels.js';
import { UnsplashStockProvider } from './unsplash.js';
import { PixabayStockProvider } from './pixabay.js';
import { ImageAIProvider, ImageGenerationInput, GeneratedImageResult } from '../interfaces.js';

/**
 * Curated high-res vertical (2:3 / 1000x1500) royalty-free photo pool for instant offline
 * or zero-configuration development, categorized by popular Pinterest niches.
 */
export const CURATED_PORTRAIT_PHOTOS: Record<string, string[]> = {
  food: [
    'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1567620905732-2d1ec7ab7445?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1000&h=1500&q=85',
  ],
  decor: [
    'https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?auto=format&fit=crop&w=1000&h=1500&q=85',
  ],
  fitness: [
    'https://images.unsplash.com/photo-1517838277536-f5f99be501cd?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=1000&h=1500&q=85',
  ],
  fashion: [
    'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=1000&h=1500&q=85',
  ],
  finance: [
    'https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1559526324-4b87b5e36e44?auto=format&fit=crop&w=1000&h=1500&q=85',
  ],
  general: [
    'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1499750310107-5fef28a66643?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=1000&h=1500&q=85',
  ],
};

export class StockPhotoService implements ImageAIProvider {
  readonly name = 'stock-photo-engine';
  private pexels: PexelsStockProvider;
  private unsplash: UnsplashStockProvider;
  private pixabay: PixabayStockProvider;
  private preferredProvider: StockPhotoSource | 'auto' = 'auto';

  constructor(config?: {
    pexelsApiKey?: string;
    unsplashAccessKey?: string;
    pixabayApiKey?: string;
    preferredProvider?: StockPhotoSource | 'auto';
  }) {
    this.pexels = new PexelsStockProvider(config?.pexelsApiKey);
    this.unsplash = new UnsplashStockProvider(config?.unsplashAccessKey);
    this.pixabay = new PixabayStockProvider(config?.pixabayApiKey);
    this.preferredProvider = config?.preferredProvider || (process.env.STOCK_PHOTO_PROVIDER as any) || 'auto';
  }

  updateCredentials(config: {
    pexelsApiKey?: string;
    unsplashAccessKey?: string;
    pixabayApiKey?: string;
    preferredProvider?: StockPhotoSource | 'auto';
  }): void {
    if (config.pexelsApiKey !== undefined) this.pexels.setApiKey(config.pexelsApiKey);
    if (config.unsplashAccessKey !== undefined) this.unsplash.setAccessKey(config.unsplashAccessKey);
    if (config.pixabayApiKey !== undefined) this.pixabay.setApiKey(config.pixabayApiKey);
    if (config.preferredProvider) this.preferredProvider = config.preferredProvider;
  }

  getConfigStatus(): {
    preferredProvider: StockPhotoSource | 'auto';
    pexels: { configured: boolean; keyMasked: string };
    unsplash: { configured: boolean; keyMasked: string };
    pixabay: { configured: boolean; keyMasked: string };
  } {
    const mask = (key: string) => {
      if (!key) return '';
      if (key.length <= 6) return '••••••';
      return `${key.slice(0, 3)}••••${key.slice(-3)}`;
    };

    return {
      preferredProvider: this.preferredProvider,
      pexels: {
        configured: this.pexels.isConfigured,
        keyMasked: mask(process.env.PEXELS_API_KEY || ''),
      },
      unsplash: {
        configured: this.unsplash.isConfigured,
        keyMasked: mask(process.env.UNSPLASH_ACCESS_KEY || ''),
      },
      pixabay: {
        configured: this.pixabay.isConfigured,
        keyMasked: mask(process.env.PIXABAY_API_KEY || ''),
      },
    };
  }

  /**
   * Search portrait stock photos across active providers with automatic cascading fallback
   */
  async searchPortraitPhotos(query: string, options?: { perPage?: number; provider?: StockPhotoSource | 'auto' }): Promise<StockPhoto[]> {
    const targetProvider = options?.provider || this.preferredProvider;
    const perPage = options?.perPage || 10;

    // 1. If a specific provider is requested, try it first
    if (targetProvider === 'pexels' && this.pexels.isConfigured) {
      const photos = await this.pexels.search({ query, perPage });
      if (photos.length > 0) return photos;
    } else if (targetProvider === 'unsplash' && this.unsplash.isConfigured) {
      const photos = await this.unsplash.search({ query, perPage });
      if (photos.length > 0) return photos;
    } else if (targetProvider === 'pixabay' && this.pixabay.isConfigured) {
      const photos = await this.pixabay.search({ query, perPage });
      if (photos.length > 0) return photos;
    }

    // 2. Cascade across configured providers: Pexels -> Unsplash -> Pixabay
    if (this.pexels.isConfigured) {
      const photos = await this.pexels.search({ query, perPage });
      if (photos.length > 0) return photos;
    }

    if (this.unsplash.isConfigured) {
      const photos = await this.unsplash.search({ query, perPage });
      if (photos.length > 0) return photos;
    }

    if (this.pixabay.isConfigured) {
      const photos = await this.pixabay.search({ query, perPage });
      if (photos.length > 0) return photos;
    }

    // 3. Fallback to curated royalty-free portrait photography pool
    return this.getCuratedFallbackPhotos(query, perPage);
  }

  /**
   * Resolves the single best high-resolution portrait photo for a given keyword or topic brief
   */
  async getBestPortraitPhoto(query: string, categoryHint?: string): Promise<StockPhoto> {
    const searchTerms = [
      query,
      categoryHint,
      query.split(' ').slice(0, 3).join(' '),
      'aesthetic background',
    ].filter(Boolean) as string[];

    for (const term of searchTerms) {
      const results = await this.searchPortraitPhotos(term, { perPage: 5 });
      if (results.length > 0) {
        return results[0];
      }
    }

    // Guaranteed fallback
    const curated = this.getCuratedFallbackPhotos(categoryHint || query, 1);
    return curated[0];
  }

  /**
   * Test an individual provider's API key with a live test query
   */
  async testProviderKey(
    provider: StockPhotoSource,
    apiKey: string,
    testQuery = 'living room'
  ): Promise<{ success: boolean; photo?: StockPhoto; error?: string }> {
    if (!apiKey || !apiKey.trim()) {
      return { success: false, error: 'API Key is empty or missing.' };
    }

    try {
      let results: StockPhoto[] = [];
      if (provider === 'pexels') {
        results = await this.pexels.search({ query: testQuery, apiKey, perPage: 1 });
      } else if (provider === 'unsplash') {
        results = await this.unsplash.search({ query: testQuery, apiKey, perPage: 1 });
      } else if (provider === 'pixabay') {
        results = await this.pixabay.search({ query: testQuery, apiKey, perPage: 1 });
      } else {
        return { success: true, photo: this.getCuratedFallbackPhotos(testQuery, 1)[0] };
      }

      if (results.length > 0) {
        return { success: true, photo: results[0] };
      } else {
        return {
          success: false,
          error: `No portrait photos returned by ${provider}. Verify API key credentials and quota.`,
        };
      }
    } catch (err: any) {
      return { success: false, error: err.message || 'API verification failed.' };
    }
  }

  /**
   * Implementation of standard ImageAIProvider interface so it can drop into existing image generation pipelines
   */
  async generateImage(input: ImageGenerationInput): Promise<GeneratedImageResult> {
    const photo = await this.getBestPortraitPhoto(input.prompt);
    return {
      imageUrl: photo.portraitUrl,
      provider: `stock-${photo.source}`,
      model: `${photo.source}-portrait-v1`,
      estimatedCostUsd: 0.0, // 100% Free
    };
  }

  private getCuratedFallbackPhotos(query: string, count: number): StockPhoto[] {
    const q = query.toLowerCase();
    let category = 'general';

    if (q.includes('fit') || q.includes('workout') || q.includes('gym') || q.includes('yoga') || q.includes('exercise') || q.includes('health')) {
      category = 'fitness';
    } else if (q.includes('food') || q.includes('recipe') || q.includes('cook') || q.includes('bread') || q.includes('keto') || q.includes('bake') || q.includes('meal')) {
      category = 'food';
    } else if (q.includes('decor') || q.includes('interior') || q.includes('furniture') || q.includes('living room') || q.includes('bedroom') || q.includes('home design')) {
      category = 'decor';
    } else if (q.includes('fashion') || q.includes('style') || q.includes('dress') || q.includes('outfit')) {
      category = 'fashion';
    } else if (q.includes('money') || q.includes('finance') || q.includes('save') || q.includes('invest') || q.includes('business')) {
      category = 'finance';
    }

    const pool = CURATED_PORTRAIT_PHOTOS[category] || CURATED_PORTRAIT_PHOTOS.general;
    const selected = pool.slice(0, count);

    return selected.map((url, idx) => ({
      id: `curated-${category}-${idx}`,
      url,
      portraitUrl: url,
      photographer: 'Unsplash Community (Royalty-Free)',
      photographerUrl: 'https://unsplash.com',
      source: 'curated',
      width: 1000,
      height: 1500,
      alt: `${category} inspiration`,
    }));
  }
}

// Global singleton instance for system-wide access
export const stockPhotoService = new StockPhotoService();
