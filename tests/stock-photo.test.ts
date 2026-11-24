import { describe, it, expect, vi } from 'vitest';
import {
  PexelsStockProvider,
  UnsplashStockProvider,
  PixabayStockProvider,
  StockPhotoService,
  stockPhotoService,
  CURATED_PORTRAIT_PHOTOS,
} from '../packages/ai/src/index.js';
import { renderPinToPng, PIN_TEMPLATES, sharp } from '../packages/pin-render/src/index.js';

describe('Stock Photo Providers & Engine', () => {
  describe('PexelsStockProvider', () => {
    it('initializes with unconfigured status when no API key is provided', () => {
      const pexels = new PexelsStockProvider('');
      expect(pexels.isConfigured).toBe(false);
      expect(pexels.name).toBe('pexels');
    });

    it('returns empty array if unconfigured and no runtime key is provided', async () => {
      const pexels = new PexelsStockProvider('');
      const results = await pexels.search({ query: 'living room' });
      expect(results).toEqual([]);
    });

    it('parses valid Pexels portrait search results', async () => {
      const pexels = new PexelsStockProvider('mock-pexels-key');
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
        expect(results[0].portraitUrl).toBe('https://images.pexels.com/photos/12345/portrait.jpeg');
        expect(results[0].photographer).toBe('Jane Doe');
      } finally {
        global.fetch = originalFetch;
      }
    });
  });

  describe('UnsplashStockProvider', () => {
    it('initializes with unconfigured status when no access key is provided', () => {
      const unsplash = new UnsplashStockProvider('');
      expect(unsplash.isConfigured).toBe(false);
      expect(unsplash.name).toBe('unsplash');
    });

    it('parses valid Unsplash portrait results', async () => {
      const unsplash = new UnsplashStockProvider('mock-unsplash-key');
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
        expect(results[0].source).toBe('unsplash');
        expect(results[0].portraitUrl).toBe('https://images.unsplash.com/photo-abc-regular');
        expect(results[0].photographer).toBe('Alex Smith');
      } finally {
        global.fetch = originalFetch;
      }
    });
  });

  describe('PixabayStockProvider', () => {
    it('initializes with unconfigured status when no API key is provided', () => {
      const pixabay = new PixabayStockProvider('');
      expect(pixabay.isConfigured).toBe(false);
      expect(pixabay.name).toBe('pixabay');
    });

    it('parses valid Pixabay vertical results', async () => {
      const pixabay = new PixabayStockProvider('mock-pixabay-key');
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
        expect(results[0].portraitUrl).toBe('https://pixabay.com/get/sample_large.jpg');
        expect(results[0].photographer).toBe('ChefMaria');
      } finally {
        global.fetch = originalFetch;
      }
    });
  });

  describe('StockPhotoService (Unified Cascading Engine)', () => {
    it('falls back to curated royalty-free portrait photography when no keys are provided', async () => {
      const service = new StockPhotoService({
        pexelsApiKey: '',
        unsplashAccessKey: '',
        pixabayApiKey: '',
      });

      const photo = await service.getBestPortraitPhoto('sourdough bread baking');
      expect(photo).toBeDefined();
      expect(photo.source).toBe('curated');
      expect(photo.portraitUrl).toContain('https://images.unsplash.com');
      expect(photo.width).toBe(1000);
      expect(photo.height).toBe(1500);
    });

    it('returns category-specific curated photos for decor, fitness, and finance', async () => {
      const service = new StockPhotoService();
      const decorPhoto = await service.getBestPortraitPhoto('cozy living room decor');
      expect(decorPhoto.alt).toContain('decor');

      const fitnessPhoto = await service.getBestPortraitPhoto('daily home workout fitness');
      expect(fitnessPhoto.alt).toContain('fitness');

      const financePhoto = await service.getBestPortraitPhoto('personal finance savings');
      expect(financePhoto.alt).toContain('finance');
    });

    it('implements ImageAIProvider interface with 0.0 estimatedCostUsd', async () => {
      const service = new StockPhotoService();
      const result = await service.generateImage({
        prompt: '10 Easy Sourdough Recipes',
      });

      expect(result.imageUrl).toBeDefined();
      expect(result.estimatedCostUsd).toBe(0.0);
      expect(result.provider).toContain('stock-');
    });

    it('rejects empty API keys in testProviderKey', async () => {
      const service = new StockPhotoService();
      const test = await service.testProviderKey('pexels', '');
      expect(test.success).toBe(false);
      expect(test.error).toContain('empty');
    });
  });

  describe('Compositing Stock Photo Background with Pin Typography', () => {
    it('composites a photo buffer with styled SVG overlay into exact 1000x1500 PNG', async () => {
      // Create a solid test image buffer simulating a downloaded 2:3 stock photo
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
      expect(renderedBuffer.length).toBeGreaterThan(1000);

      // Verify metadata with sharp
      const meta = await sharp(renderedBuffer).metadata();
      expect(meta.width).toBe(1000);
      expect(meta.height).toBe(1500);
      expect(meta.format).toBe('png');
    });
  });
});
