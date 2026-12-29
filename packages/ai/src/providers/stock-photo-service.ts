import {
  StockPhoto,
  StockPhotoSource,
  StockSearchOptions,
  StockPhotoAdapter,
  ProviderStats,
} from './stock-photo.types.js';
import { PexelsStockAdapter } from './pexels.js';
import { UnsplashStockAdapter } from './unsplash.js';
import { PixabayStockAdapter } from './pixabay.js';
import { WikimediaStockAdapter } from './wikimedia.js';
import { FlickrStockAdapter } from './flickr.js';
import { FreepikStockAdapter } from './freepik.js';
import { OpenverseStockAdapter } from './openverse.js';
import { NasaStockAdapter } from './nasa.js';
import { CuratedStockAdapter } from './curated.js';
import { ImageAIProvider, ImageGenerationInput, GeneratedImageResult } from '../interfaces.js';

interface CacheEntry {
  photos: StockPhoto[];
  timestamp: number;
}

export interface EngineTelemetry {
  totalQueries: number;
  cacheHits: number;
  cacheMisses: number;
  cacheHitRatio: number;
  cachedQueriesCount: number;
  totalPinsRendered: number;
  avgRenderLatencyMs: number;
  preferredProvider: StockPhotoSource | 'auto';
  parallelSearchEnabled: boolean;
  providers: ProviderStats[];
}

export class StockPhotoService implements ImageAIProvider {
  readonly name = 'stock-photo-engine';

  private pexels: PexelsStockAdapter;
  private unsplash: UnsplashStockAdapter;
  private pixabay: PixabayStockAdapter;
  private wikimedia: WikimediaStockAdapter;
  private flickr: FlickrStockAdapter;
  private freepik: FreepikStockAdapter;
  private openverse: OpenverseStockAdapter;
  private nasa: NasaStockAdapter;
  private curated: CuratedStockAdapter;

  private adapters: Map<StockPhotoSource, StockPhotoAdapter>;
  private cache = new Map<string, CacheEntry>();
  private cacheTtlMs = 12 * 60 * 60 * 1000; // 12 hours

  private preferredProvider: StockPhotoSource | 'auto' = 'auto';
  private parallelSearchEnabled = true;

  // Global Telemetry Counters
  private totalQueries = 0;
  private cacheHits = 0;
  private cacheMisses = 0;
  private totalPinsRendered = 0;
  private totalRenderLatencyMs = 0;

  constructor(config?: {
    pexelsApiKey?: string;
    unsplashAccessKey?: string;
    pixabayApiKey?: string;
    flickrApiKey?: string;
    freepikApiKey?: string;
    preferredProvider?: StockPhotoSource | 'auto';
    parallelSearchEnabled?: boolean;
    cacheTtlMinutes?: number;
  }) {
    this.pexels = new PexelsStockAdapter(config?.pexelsApiKey);
    this.unsplash = new UnsplashStockAdapter(config?.unsplashAccessKey);
    this.pixabay = new PixabayStockAdapter(config?.pixabayApiKey);
    this.wikimedia = new WikimediaStockAdapter();
    this.flickr = new FlickrStockAdapter(config?.flickrApiKey);
    this.freepik = new FreepikStockAdapter(config?.freepikApiKey);
    this.openverse = new OpenverseStockAdapter();
    this.nasa = new NasaStockAdapter();
    this.curated = new CuratedStockAdapter();

    this.adapters = new Map<StockPhotoSource, StockPhotoAdapter>([
      ['pexels', this.pexels],
      ['unsplash', this.unsplash],
      ['pixabay', this.pixabay],
      ['openverse', this.openverse],
      ['nasa', this.nasa],
      ['wikimedia', this.wikimedia],
      ['flickr', this.flickr],
      ['freepik', this.freepik],
      ['curated', this.curated],
    ]);

    this.preferredProvider = config?.preferredProvider || (process.env.STOCK_PHOTO_PROVIDER as any) || 'auto';
    this.parallelSearchEnabled = config?.parallelSearchEnabled !== undefined ? config.parallelSearchEnabled : true;
    if (config?.cacheTtlMinutes) {
      this.cacheTtlMs = config.cacheTtlMinutes * 60 * 1000;
    }
  }

  updateCredentials(config: {
    pexelsApiKey?: string;
    unsplashAccessKey?: string;
    pixabayApiKey?: string;
    flickrApiKey?: string;
    freepikApiKey?: string;
    preferredProvider?: StockPhotoSource | 'auto';
    parallelSearchEnabled?: boolean;
    cacheTtlMinutes?: number;
  }): void {
    if (config.pexelsApiKey !== undefined) this.pexels.setApiKey(config.pexelsApiKey);
    if (config.unsplashAccessKey !== undefined) this.unsplash.setAccessKey(config.unsplashAccessKey);
    if (config.pixabayApiKey !== undefined) this.pixabay.setApiKey(config.pixabayApiKey);
    if (config.flickrApiKey !== undefined) this.flickr.setApiKey(config.flickrApiKey);
    if (config.freepikApiKey !== undefined) this.freepik.setApiKey(config.freepikApiKey);
    if (config.preferredProvider) this.preferredProvider = config.preferredProvider;
    if (config.parallelSearchEnabled !== undefined) this.parallelSearchEnabled = config.parallelSearchEnabled;
    if (config.cacheTtlMinutes) this.cacheTtlMs = config.cacheTtlMinutes * 60 * 1000;
  }

  recordRenderMetrics(latencyMs: number): void {
    this.totalPinsRendered++;
    this.totalRenderLatencyMs += latencyMs;
  }

  getTelemetry(): EngineTelemetry {
    const providerStats: ProviderStats[] = Array.from(this.adapters.values()).map((a) => a.getStats());
    const totalRequests = this.cacheHits + this.cacheMisses;
    const hitRatio = totalRequests > 0 ? Number((this.cacheHits / totalRequests).toFixed(3)) : 0;
    const avgRenderLatencyMs =
      this.totalPinsRendered > 0 ? Math.round(this.totalRenderLatencyMs / this.totalPinsRendered) : 0;

    return {
      totalQueries: this.totalQueries,
      cacheHits: this.cacheHits,
      cacheMisses: this.cacheMisses,
      cacheHitRatio: hitRatio,
      cachedQueriesCount: this.cache.size,
      totalPinsRendered: this.totalPinsRendered,
      avgRenderLatencyMs,
      preferredProvider: this.preferredProvider,
      parallelSearchEnabled: this.parallelSearchEnabled,
      providers: providerStats,
    };
  }

  /**
   * Search portrait stock photos with multi-result response caching and automatic fallback
   */
  async searchPortraitPhotos(
    query: string,
    options?: { perPage?: number; page?: number; provider?: StockPhotoSource | 'auto'; skipCache?: boolean; fallbackHint?: string }
  ): Promise<StockPhoto[]> {
    this.totalQueries++;
    const q = query.trim().toLowerCase();
    if (!q) return [];

    const targetProvider = options?.provider || this.preferredProvider;
    const perPage = options?.perPage || 15;
    const page = Math.max(options?.page || 1, 1);
    const cacheKey = `${targetProvider}:${page}:${q}`;

    // 1. Check in-memory LRU Cache
    if (!options?.skipCache) {
      const cached = this.cache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < this.cacheTtlMs) {
        this.cacheHits++;
        return cached.photos.slice(0, perPage);
      }
    }

    this.cacheMisses++;
    let photos: StockPhoto[] = [];

    // 2. If a specific provider is requested, query it directly
    if (targetProvider !== 'auto') {
      const adapter = this.adapters.get(targetProvider);
      if (adapter && adapter.isConfigured) {
        photos = await adapter.search({ query, perPage, page });
      }
    }

    // 3. Parallel or Priority Cascading Search
    if (photos.length === 0) {
      if (this.parallelSearchEnabled) {
        // Parallel scatter-gather across active, healthy external providers
        const isSpaceQuery = /\b(nasa|space|planet|galaxy|stars?|cosmos|rocket|moon|mars|nebula|earth|astronomy)\b/i.test(query);
        const activeAdapters = [
          this.pexels,
          this.unsplash,
          this.pixabay,
          this.openverse,
          ...(isSpaceQuery ? [this.nasa] : []),
          this.wikimedia,
          this.flickr,
          this.freepik,
        ].filter((a) => a.isConfigured);

        if (activeAdapters.length > 0) {
          const promises = activeAdapters.map((a) =>
            a.search({ query, perPage: Math.ceil(perPage / activeAdapters.length) + 2, page })
          );
          const settled = await Promise.allSettled(promises);
          const collected: StockPhoto[] = [];

          for (const res of settled) {
            if (res.status === 'fulfilled' && res.value.length > 0) {
              collected.push(...res.value);
            }
          }

          // Deduplicate collected photos by URL or ID
          const seen = new Set<string>();
          photos = collected.filter((p) => {
            if (seen.has(p.portraitUrl)) return false;
            seen.add(p.portraitUrl);
            return true;
          });
        }
      } else {
        // Sequential cascading: Pexels -> Unsplash -> Pixabay -> Wikimedia -> Flickr -> Freepik
        const chain = [this.pexels, this.unsplash, this.pixabay, this.wikimedia, this.flickr, this.freepik];
        for (const adapter of chain) {
          if (adapter.isConfigured) {
            photos = await adapter.search({ query, perPage, page });
            if (photos.length > 0) break;
          }
        }
      }

      // Drop obviously off-topic public results (e.g., "air conditioner" for "bedroom plants")
      if (photos.length > 0) {
        const stem = (w: string) => w.replace(/(?:ies)$/, 'y').replace(/(?:es|s)$/, '');
        const hintWords = new Set(
          `${query} ${options?.fallbackHint || ''}`
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter((w) => w.length >= 4 && !['with', 'from', 'that', 'this', 'best', 'guide', 'tips', 'home'].includes(w))
            .map(stem),
        );
        const domainWords: Record<string, string[]> = {
          garden: ['plant', 'herb', 'soil', 'leaf', 'flower', 'compost', 'terracotta', 'balcony', 'grow', 'garden', 'succulent', 'foliage', 'houseplant', 'fern', 'potted', 'botanical', 'indoor', 'green', 'greenery'],
          food: ['recipe', 'cook', 'bake', 'bread', 'sourdough', 'kitchen', 'meal', 'breakfast'],
          decor: ['room', 'bedroom', 'living', 'interior', 'furniture', 'lighting', 'shelf', 'decor'],
        };
        const expanded = new Set(hintWords);
        for (const words of Object.values(domainWords)) {
          if (words.some((w) => hintWords.has(w))) words.forEach((w) => expanded.add(w));
        }
        if (expanded.size > 0) {
          const matched = photos.filter((p) => {
            const altTokens = (p.alt || '')
              .toLowerCase()
              .replace(/[^a-z0-9\s]/g, ' ')
              .split(/\s+/)
              .filter((w) => w.length >= 4)
              .map(stem);
            return altTokens.some((tok) => expanded.has(tok));
          });
          if (matched.length > 0) {
            photos = matched;
          } else {
            // None of the public unauthenticated results matched the actual topic; use curated niche pool cleanly
            photos = [];
          }
        }
      }
    }

    // 4. Guaranteed fallback to Curated pool if all external APIs fail or return off-topic candidates
    if (photos.length === 0) {
      photos = await this.curated.search({
        query: `${query} ${options?.fallbackHint || ''}`.trim(),
        perPage,
        page,
      });
    }

    // 5. Store in bounded cache (max 500 entries) for high-speed subsequent batch generation
    if (photos.length > 0) {
      if (this.cache.size >= 500) {
        const oldestKey = this.cache.keys().next().value;
        if (oldestKey) this.cache.delete(oldestKey);
      }
      this.cache.set(cacheKey, {
        photos,
        timestamp: Date.now(),
      });
    }

    return photos;
  }

  /**
   * Resolves a smart, deduplicated portrait photo for bulk batch generation
   * Rotates sequentially across cached results and avoids repeating the same photo across consecutive pins
   */
  async getBestPortraitPhoto(
    query: string,
    categoryHint?: string,
    usedUrlsSet?: Set<string>
  ): Promise<StockPhoto> {
    for (let page = 1; page <= 3; page++) {
      const candidates = await this.searchPortraitPhotos(query, {
        perPage: 20,
        page,
        fallbackHint: categoryHint,
      });

      if (candidates.length > 0) {
        if (usedUrlsSet && usedUrlsSet.size > 0) {
          const unused = candidates.find((c) => !usedUrlsSet.has(c.portraitUrl));
          if (unused) {
            usedUrlsSet.add(unused.portraitUrl);
            this.triggerDownloadTracking(unused);
            return unused;
          }
          if (page < 3) continue; // Try additional pages before repeating or falling back
        }

        const chosen = candidates[Math.floor(Math.random() * candidates.length)];
        if (usedUrlsSet) usedUrlsSet.add(chosen.portraitUrl);
        this.triggerDownloadTracking(chosen);
        return chosen;
      }
      break;
    }

    // Fallback to curated
    const curated = await this.curated.search({ query: categoryHint || query, perPage: 1 });
    const fallbackPhoto = curated[0];
    if (usedUrlsSet) usedUrlsSet.add(fallbackPhoto.portraitUrl);
    return fallbackPhoto;
  }

  private triggerDownloadTracking(photo: StockPhoto): void {
    const adapter = this.adapters.get(photo.source);
    if (adapter && adapter.triggerDownloadTracking) {
      adapter.triggerDownloadTracking(photo).catch(() => {});
    }
  }

  /**
   * Test an individual provider's connection and return sample portrait photo
   */
  async testProviderKey(
    provider: StockPhotoSource,
    apiKey?: string,
    testQuery = 'living room'
  ): Promise<{ success: boolean; photo?: StockPhoto; error?: string }> {
    const adapter = this.adapters.get(provider);
    if (!adapter) {
      return { success: false, error: `Unknown provider '${provider}'.` };
    }

    if (provider !== 'curated' && provider !== 'wikimedia' && provider !== 'openverse' && provider !== 'nasa' && (!apiKey || !apiKey.trim())) {
      if (!adapter.isConfigured) {
        return { success: false, error: `API Key for ${adapter.displayName} is empty or missing.` };
      }
    }

    try {
      const results = await adapter.search({
        query: testQuery,
        apiKey: apiKey?.trim(),
        perPage: 1,
      });

      if (results.length > 0) {
        return { success: true, photo: results[0] };
      } else {
        return {
          success: false,
          error: `No portrait photos returned by ${adapter.displayName}. Check API key and rate limits.`,
        };
      }
    } catch (err: any) {
      return { success: false, error: err.message || 'API connection failed.' };
    }
  }

  /**
   * Drop-in implementation for existing ImageAIProvider interface
   */
  async generateImage(input: ImageGenerationInput): Promise<GeneratedImageResult> {
    const photo = await this.getBestPortraitPhoto(input.prompt);
    return {
      imageUrl: photo.portraitUrl,
      provider: `stock-${photo.source}`,
      model: `${photo.source}-portrait-v1`,
      estimatedCostUsd: 0.0,
    };
  }
}

// Global singleton instance for system-wide access
export const stockPhotoService = new StockPhotoService();
