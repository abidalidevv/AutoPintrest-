import { describe, it, expect, vi } from 'vitest';
import {
  PexelsStockAdapter,
  UnsplashStockAdapter,
  PixabayStockAdapter,
  WikimediaStockAdapter,
  FlickrStockAdapter,
  FreepikStockAdapter,
  CuratedStockAdapter,
  StockPhotoService,
  stockPhotoService,
  CURATED_PORTRAIT_PHOTOS,
} from '../packages/ai/src/index.js';
import { renderPinToPng, PIN_TEMPLATES, sharp } from '../packages/pin-render/src/index.js';

describe('7-Provider Unified Stock Photography Engine & Telemetry', () => {
  describe('1. PexelsStockAdapter', () => {
    it('initializes with unconfigured status when no API key is provided', () => {
      const pexels = new PexelsStockAdapter('');
      expect(pexels.isConfigured).toBe(false);
      expect(pexels.name).toBe('pexels');
    });

    it('parses valid Pexels portrait search results and sets Pexels license', async () => {
      const pexels = new PexelsStockAdapter('mock-pexels-key');
      const mockResponse = {
        photos: [
          {
            id: 12345,
            width: 3000,
            height: 4500,
            photographer: 'Jane Doe',
            photographer_url: 'https://pexels.com/@janedoe',
            src: {
              portrait: 'https://images.pexels.com/photos/12345/portrait.jpeg',
              large2x: 'https://images.pexels.com/photos/12345/large2x.jpeg',
            },
            alt: 'Cozy modern living room',
          },
        ],
      };

      const originalFetch = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockResponse,
      }) as any;

      try {
        const results = await pexels.search({ query: 'living room', perPage: 5 });
        expect(results.length).toBe(1);
        expect(results[0].id).toBe('pexels-12345');
        expect(results[0].source).toBe('pexels');
        expect(results[0].license).toBe('Pexels');
        expect(results[0].portraitUrl).toBe('https://images.pexels.com/photos/12345/portrait.jpeg');
      } finally {
        global.fetch = originalFetch;
      }
    });
  });

  describe('2. UnsplashStockAdapter', () => {
    it('initializes with unconfigured status and tracks required attribution', () => {
      const unsplash = new UnsplashStockAdapter('');
      expect(unsplash.isConfigured).toBe(false);
      expect(unsplash.name).toBe('unsplash');
      expect(unsplash.attributionRequired).toBe(true);
    });

    it('parses valid Unsplash results and handles download tracking URL', async () => {
      const unsplash = new UnsplashStockAdapter('mock-unsplash-key');
      const mockResponse = {
        results: [
          {
            id: 'photo-abc',
            width: 2400,
            height: 3600,
            user: { name: 'Alex Smith', links: { html: 'https://unsplash.com/@alex' } },
            urls: {
              regular: 'https://images.unsplash.com/photo-abc-regular',
              full: 'https://images.unsplash.com/photo-abc-full',
            },
            links: { download_location: 'https://api.unsplash.com/photos/photo-abc/download' },
            alt_description: 'Rustic sourdough loaf',
          },
        ],
      };

      const originalFetch = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockResponse,
      }) as any;

      try {
        const results = await unsplash.search({ query: 'sourdough', perPage: 5 });
        expect(results.length).toBe(1);
        expect(results[0].id).toBe('unsplash-photo-abc');
        expect(results[0].downloadTrackingUrl).toBe('https://api.unsplash.com/photos/photo-abc/download');
        expect(results[0].license).toBe('Unsplash');
      } finally {
        global.fetch = originalFetch;
      }
    });
  });

  describe('3. PixabayStockAdapter', () => {
    it('parses Pixabay vertical photos and sets high hourly quota', async () => {
      const pixabay = new PixabayStockAdapter('mock-pixabay-key');
      expect(pixabay.rateLimitPerHour).toBe(6000);

      const mockResponse = {
        hits: [
          {
            id: 998877,
            imageWidth: 2000,
            imageHeight: 3000,
            user: 'ChefMaria',
            largeImageURL: 'https://pixabay.com/get/sample_large.jpg',
            webformatURL: 'https://pixabay.com/get/sample_web.jpg',
            tags: 'healthy, salad, food',
          },
        ],
      };

      const originalFetch = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockResponse,
      }) as any;

      try {
        const results = await pixabay.search({ query: 'healthy salad', perPage: 5 });
        expect(results.length).toBe(1);
        expect(results[0].id).toBe('pixabay-998877');
        expect(results[0].source).toBe('pixabay');
        expect(results[0].license).toBe('Pixabay');
      } finally {
        global.fetch = originalFetch;
      }
    });
  });

  describe('4. WikimediaStockAdapter (Open API)', () => {
    it('is configured out of the box without requiring API keys', () => {
      const wiki = new WikimediaStockAdapter();
      expect(wiki.isConfigured).toBe(true);
      expect(wiki.name).toBe('wikimedia');
      expect(wiki.attributionRequired).toBe(true);
    });

    it('parses MediaWiki API response and maps public domain metadata', async () => {
      const wiki = new WikimediaStockAdapter();
      const mockResponse = {
        query: {
          pages: {
            '101': {
              title: 'File:Living_Room_Interior.jpg',
              imageinfo: [
                {
                  url: 'https://upload.wikimedia.org/wikipedia/commons/1/10/Living_Room.jpg',
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Living_Room.jpg',
                  width: 1200,
                  height: 1800,
                  extmetadata: {
                    Artist: { value: 'John Smith' },
                    LicenseShortName: { value: 'CC-BY-SA 4.0' },
                  },
                },
              ],
            },
          },
        },
      };

      const originalFetch = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockResponse,
      }) as any;

      try {
        const results = await wiki.search({ query: 'living room' });
        expect(results.length).toBe(1);
        expect(results[0].id).toBe('wikimedia-101');
        expect(results[0].source).toBe('wikimedia');
        expect(results[0].photographer).toBe('John Smith');
        expect(results[0].license).toBe('CC-BY');
      } finally {
        global.fetch = originalFetch;
      }
    });
  });

  describe('5. FlickrStockAdapter (Creative Commons Commercial)', () => {
    it('filters for commercial licenses and maps photographer', async () => {
      const flickr = new FlickrStockAdapter('mock-flickr-key');
      const mockResponse = {
        stat: 'ok',
        photos: {
          photo: [
            {
              id: '54321',
              owner: '12345@N01',
              ownername: 'PhotographyPro',
              title: 'Modern Kitchen Remodel',
              url_l: 'https://live.staticflickr.com/kitchen_large.jpg',
              width_l: 1024,
              height_l: 1536,
            },
          ],
        },
      };

      const originalFetch = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockResponse,
      }) as any;

      try {
        const results = await flickr.search({ query: 'kitchen' });
        expect(results.length).toBe(1);
        expect(results[0].id).toBe('flickr-54321');
        expect(results[0].source).toBe('flickr');
        expect(results[0].photographer).toBe('PhotographyPro');
      } finally {
        global.fetch = originalFetch;
      }
    });
  });

  describe('6. FreepikStockAdapter', () => {
    it('parses Freepik API response with vertical orientation filters', async () => {
      const freepik = new FreepikStockAdapter('mock-freepik-key');
      const mockResponse = {
        data: [
          {
            id: 777,
            title: 'Nordic Style Living Room',
            url: 'https://freepik.com/free-photo/nordic-living-room_777.htm',
            author: { name: 'InteriorStudio', url: 'https://freepik.com/author/interiorstudio' },
            image: { source: { url: 'https://img.freepik.com/free-photo/nordic_777.jpg' } },
          },
        ],
      };

      const originalFetch = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockResponse,
      }) as any;

      try {
        const results = await freepik.search({ query: 'living room' });
        expect(results.length).toBe(1);
        expect(results[0].id).toBe('freepik-777');
        expect(results[0].source).toBe('freepik');
        expect(results[0].license).toBe('Freepik');
      } finally {
        global.fetch = originalFetch;
      }
    });
  });

  describe('7. Unified StockPhotoService: Caching, Deduplication & Telemetry', () => {
    it('caches multi-result searches and returns cached photos on subsequent calls', async () => {
      const service = new StockPhotoService({
        preferredProvider: 'curated',
      });

      // First call: cache miss
      const first = await service.searchPortraitPhotos('sourdough recipes', { perPage: 5 });
      expect(first.length).toBeGreaterThan(0);

      // Second call with same keyword: cache hit!
      const second = await service.searchPortraitPhotos('sourdough recipes', { perPage: 5 });
      expect(second).toEqual(first);

      const telemetry = service.getTelemetry();
      expect(telemetry.cacheHits).toBeGreaterThanOrEqual(1);
      expect(telemetry.cachedQueriesCount).toBeGreaterThanOrEqual(1);
    });

    it('deduplicates photos sequentially across a batch of pins', async () => {
      const service = new StockPhotoService({ preferredProvider: 'curated' });
      const usedUrls = new Set<string>();

      const pin1Photo = await service.getBestPortraitPhoto('living room decor', 'decor', usedUrls);
      const pin2Photo = await service.getBestPortraitPhoto('living room decor', 'decor', usedUrls);

      expect(pin1Photo.portraitUrl).toBeDefined();
      expect(pin2Photo.portraitUrl).toBeDefined();
      expect(usedUrls.size).toBe(2);
      // Pin 1 and Pin 2 must receive different background photos
      expect(pin1Photo.portraitUrl).not.toEqual(pin2Photo.portraitUrl);
    });

    it('reports engine telemetry including provider health statuses and render stats', () => {
      const service = new StockPhotoService();
      service.recordRenderMetrics(450);
      service.recordRenderMetrics(550);

      const telemetry = service.getTelemetry();
      expect(telemetry.totalPinsRendered).toBe(2);
      expect(telemetry.avgRenderLatencyMs).toBe(500);
      expect(telemetry.providers.length).toBe(7);

      const wikimediaStats = telemetry.providers.find((p) => p.source === 'wikimedia');
      expect(wikimediaStats).toBeDefined();
      expect(wikimediaStats?.isConfigured).toBe(true);
    });

    it('trips circuit breaker on simulated 429 rate limit errors', async () => {
      const pexels = new PexelsStockAdapter('test-key');
      const originalFetch = global.fetch;

      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        text: async () => 'Rate limit exceeded',
      }) as any;

      try {
        await pexels.search({ query: 'coffee' });
        const stats = pexels.getStats();
        expect(stats.isCircuitOpen).toBe(true);
        expect(stats.circuitOpenUntil).toBeDefined();
        expect(stats.requestsRateLimited).toBe(1);
      } finally {
        global.fetch = originalFetch;
      }
    });
  });

  describe('8. Controlled Photo Compositing with Sharp', () => {
    it('composites a photo buffer with styled SVG overlay into exact 1000x1500 PNG', async () => {
      const mockPhotoBuffer = await sharp({
        create: {
          width: 800,
          height: 1200,
          channels: 3,
          background: { r: 60, g: 90, b: 140 },
        },
      })
        .jpeg()
        .toBuffer();

      const renderedBuffer = await renderPinToPng({
        templateId: 'headline-hero',
        headline: '10 High Protein Breakfast Ideas',
        subtitle: 'Quick and nutritious recipes for busy mornings',
        domain: 'healthykitchen.com',
        brandName: 'Healthy Kitchen',
        imageBuffer: mockPhotoBuffer,
      });

      expect(renderedBuffer).toBeInstanceOf(Buffer);
      const meta = await sharp(renderedBuffer).metadata();
      expect(meta.width).toBe(1000);
      expect(meta.height).toBe(1500);
      expect(meta.format).toBe('png');
    });
  });
});
