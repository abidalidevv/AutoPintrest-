import { Injectable } from '@nestjs/common';
import { stockPhotoService, EngineTelemetry } from '@pinpilot/ai';
import { loadRootEnv, resolveRootEnvPath } from '@pinpilot/config';
import { Redis } from 'ioredis';
import { UpdateSettingsDto, TestStockProviderDto } from '../dto/settings.dto.js';
import fs from 'node:fs/promises';

export const RUNTIME_SETTINGS_REDIS_KEY = 'pinpilot:runtime_settings';

export interface ProviderMeta {
  source: string;
  displayName: string;
  configured: boolean;
  maskedKey: string;
  rateLimit: string;
  monthlyQuota: string;
  license: string;
}

export interface SystemSettingsResponse {
  dryRun: boolean;
  monthlyBudget: number;
  defaultTextProvider: string;
  defaultImageSource: 'auto' | 'stock' | 'ai';
  preferredStockProvider: string;
  maxConcurrentRenders: number;
  stockCacheTtlMinutes: number;
  parallelStockSearch: boolean;
  providers: Record<string, ProviderMeta>;
}

@Injectable()
export class SettingsService {
  private runtimeConfig = {
    dryRun: process.env.DRY_RUN_DEFAULT !== 'false',
    monthlyBudget: parseFloat(process.env.MONTHLY_AI_BUDGET_USD || '50.00'),
    defaultTextProvider: process.env.DEFAULT_TEXT_PROVIDER || 'gemini',
    defaultImageSource: (process.env.DEFAULT_IMAGE_SOURCE as any) || 'auto',
    preferredStockProvider: (process.env.STOCK_PHOTO_PROVIDER as any) || 'auto',
    pexelsApiKey: process.env.PEXELS_API_KEY || '',
    unsplashAccessKey: process.env.UNSPLASH_ACCESS_KEY || '',
    pixabayApiKey: process.env.PIXABAY_API_KEY || '',
    flickrApiKey: process.env.FLICKR_API_KEY || '',
    freepikApiKey: process.env.FREEPIK_API_KEY || '',
    maxConcurrentRenders: parseInt(process.env.MAX_CONCURRENT_RENDERS || '3', 10),
    stockCacheTtlMinutes: parseInt(process.env.STOCK_CACHE_TTL_MINUTES || '720', 10),
    parallelStockSearch: process.env.PARALLEL_STOCK_SEARCH !== 'false',
  };

  constructor() {
    loadRootEnv();
    this.runtimeConfig = {
      dryRun: process.env.DRY_RUN_DEFAULT !== 'false',
      monthlyBudget: parseFloat(process.env.MONTHLY_AI_BUDGET_USD || '50.00'),
      defaultTextProvider: process.env.DEFAULT_TEXT_PROVIDER || 'gemini',
      defaultImageSource: (process.env.DEFAULT_IMAGE_SOURCE as any) || 'auto',
      preferredStockProvider: (process.env.STOCK_PHOTO_PROVIDER as any) || 'auto',
      pexelsApiKey: process.env.PEXELS_API_KEY || '',
      unsplashAccessKey: process.env.UNSPLASH_ACCESS_KEY || '',
      pixabayApiKey: process.env.PIXABAY_API_KEY || '',
      flickrApiKey: process.env.FLICKR_API_KEY || '',
      freepikApiKey: process.env.FREEPIK_API_KEY || '',
      maxConcurrentRenders: parseInt(process.env.MAX_CONCURRENT_RENDERS || '3', 10),
      stockCacheTtlMinutes: parseInt(process.env.STOCK_CACHE_TTL_MINUTES || '720', 10),
      parallelStockSearch: process.env.PARALLEL_STOCK_SEARCH !== 'false',
    };

    // Sync credentials to stock photo service
    stockPhotoService.updateCredentials({
      pexelsApiKey: this.runtimeConfig.pexelsApiKey,
      unsplashAccessKey: this.runtimeConfig.unsplashAccessKey,
      pixabayApiKey: this.runtimeConfig.pixabayApiKey,
      flickrApiKey: this.runtimeConfig.flickrApiKey,
      freepikApiKey: this.runtimeConfig.freepikApiKey,
      preferredProvider: this.runtimeConfig.preferredStockProvider as any,
      parallelSearchEnabled: this.runtimeConfig.parallelStockSearch,
      cacheTtlMinutes: this.runtimeConfig.stockCacheTtlMinutes,
    });
  }

  private mask(key: string): string {
    if (!key || key.trim().length === 0) return '';
    if (key.length <= 6) return '••••••';
    return `${key.slice(0, 3)}••••${key.slice(-3)}`;
  }

  getSettings(): SystemSettingsResponse {
    return {
      dryRun: this.runtimeConfig.dryRun,
      monthlyBudget: this.runtimeConfig.monthlyBudget,
      defaultTextProvider: this.runtimeConfig.defaultTextProvider,
      defaultImageSource: this.runtimeConfig.defaultImageSource,
      preferredStockProvider: this.runtimeConfig.preferredStockProvider,
      maxConcurrentRenders: this.runtimeConfig.maxConcurrentRenders,
      stockCacheTtlMinutes: this.runtimeConfig.stockCacheTtlMinutes,
      parallelStockSearch: this.runtimeConfig.parallelStockSearch,
      providers: {
        pexels: {
          source: 'pexels',
          displayName: 'Pexels API',
          configured: Boolean(this.runtimeConfig.pexelsApiKey && this.runtimeConfig.pexelsApiKey.trim().length > 0),
          maskedKey: this.mask(this.runtimeConfig.pexelsApiKey),
          rateLimit: '200 requests / hour',
          monthlyQuota: '20,000 / month (100% Free)',
          license: 'Pexels License (Commercial)',
        },
        unsplash: {
          source: 'unsplash',
          displayName: 'Unsplash API',
          configured: Boolean(this.runtimeConfig.unsplashAccessKey && this.runtimeConfig.unsplashAccessKey.trim().length > 0),
          maskedKey: this.mask(this.runtimeConfig.unsplashAccessKey),
          rateLimit: '50 req/hr (Demo) to 5,000 req/hr (Production)',
          monthlyQuota: 'High Capacity (100% Free)',
          license: 'Unsplash License (Commercial with Attribution)',
        },
        pixabay: {
          source: 'pixabay',
          displayName: 'Pixabay API',
          configured: Boolean(this.runtimeConfig.pixabayApiKey && this.runtimeConfig.pixabayApiKey.trim().length > 0),
          maskedKey: this.mask(this.runtimeConfig.pixabayApiKey),
          rateLimit: '100 req / minute (~6,000 / hour)',
          monthlyQuota: 'Unlimited Commercial (100% Free)',
          license: 'Pixabay License (Commercial)',
        },
        wikimedia: {
          source: 'wikimedia',
          displayName: 'Wikimedia Commons',
          configured: true,
          maskedKey: 'No Key Required (Public API)',
          rateLimit: '2,500 requests / hour',
          monthlyQuota: 'Unlimited Open Access',
          license: 'Public Domain / CC-BY',
        },
        flickr: {
          source: 'flickr',
          displayName: 'Flickr Creative Commons',
          configured: Boolean(this.runtimeConfig.flickrApiKey && this.runtimeConfig.flickrApiKey.trim().length > 0),
          maskedKey: this.mask(this.runtimeConfig.flickrApiKey),
          rateLimit: '3,600 requests / hour',
          monthlyQuota: 'Commercial CC Allowed',
          license: 'Creative Commons (CC-BY / CC0)',
        },
        freepik: {
          source: 'freepik',
          displayName: 'Freepik API',
          configured: Boolean(this.runtimeConfig.freepikApiKey && this.runtimeConfig.freepikApiKey.trim().length > 0),
          maskedKey: this.mask(this.runtimeConfig.freepikApiKey),
          rateLimit: '1,000 requests / hour',
          monthlyQuota: 'Freepik Commercial',
          license: 'Freepik License',
        },
        curated: {
          source: 'curated',
          displayName: 'Curated Offline Fallback',
          configured: true,
          maskedKey: 'Built-in Local Pool',
          rateLimit: 'Unlimited (Zero Latency)',
          monthlyQuota: 'Unlimited',
          license: 'Public Domain / CC0',
        },
      },
    };
  }

  getEngineTelemetry(): EngineTelemetry {
    return stockPhotoService.getTelemetry();
  }

  async updateSettings(dto: UpdateSettingsDto): Promise<SystemSettingsResponse> {
    if (dto.dryRun !== undefined) {
      this.runtimeConfig.dryRun = dto.dryRun;
      process.env.DRY_RUN_DEFAULT = dto.dryRun.toString();
    }

    if (dto.monthlyBudget !== undefined) {
      this.runtimeConfig.monthlyBudget = dto.monthlyBudget;
      process.env.MONTHLY_AI_BUDGET_USD = dto.monthlyBudget.toString();
    }

    if (dto.defaultTextProvider !== undefined) {
      this.runtimeConfig.defaultTextProvider = dto.defaultTextProvider;
      process.env.DEFAULT_TEXT_PROVIDER = dto.defaultTextProvider;
    }

    if (dto.defaultImageSource !== undefined) {
      this.runtimeConfig.defaultImageSource = dto.defaultImageSource;
      process.env.DEFAULT_IMAGE_SOURCE = dto.defaultImageSource;
    }

    if (dto.preferredStockProvider !== undefined) {
      this.runtimeConfig.preferredStockProvider = dto.preferredStockProvider;
      process.env.STOCK_PHOTO_PROVIDER = dto.preferredStockProvider;
    }

    if (dto.maxConcurrentRenders !== undefined) {
      this.runtimeConfig.maxConcurrentRenders = dto.maxConcurrentRenders;
      process.env.MAX_CONCURRENT_RENDERS = dto.maxConcurrentRenders.toString();
    }

    if (dto.stockCacheTtlMinutes !== undefined) {
      this.runtimeConfig.stockCacheTtlMinutes = dto.stockCacheTtlMinutes;
      process.env.STOCK_CACHE_TTL_MINUTES = dto.stockCacheTtlMinutes.toString();
    }

    if (dto.parallelStockSearch !== undefined) {
      this.runtimeConfig.parallelStockSearch = dto.parallelStockSearch;
      process.env.PARALLEL_STOCK_SEARCH = dto.parallelStockSearch.toString();
    }

    if (dto.pexelsApiKey !== undefined) {
      this.runtimeConfig.pexelsApiKey = dto.pexelsApiKey.trim();
      process.env.PEXELS_API_KEY = dto.pexelsApiKey.trim();
    }

    if (dto.unsplashAccessKey !== undefined) {
      this.runtimeConfig.unsplashAccessKey = dto.unsplashAccessKey.trim();
      process.env.UNSPLASH_ACCESS_KEY = dto.unsplashAccessKey.trim();
    }

    if (dto.pixabayApiKey !== undefined) {
      this.runtimeConfig.pixabayApiKey = dto.pixabayApiKey.trim();
      process.env.PIXABAY_API_KEY = dto.pixabayApiKey.trim();
    }

    if (dto.flickrApiKey !== undefined) {
      this.runtimeConfig.flickrApiKey = dto.flickrApiKey.trim();
      process.env.FLICKR_API_KEY = dto.flickrApiKey.trim();
    }

    if (dto.freepikApiKey !== undefined) {
      this.runtimeConfig.freepikApiKey = dto.freepikApiKey.trim();
      process.env.FREEPIK_API_KEY = dto.freepikApiKey.trim();
    }

    // Update stock photo service credentials
    stockPhotoService.updateCredentials({
      pexelsApiKey: this.runtimeConfig.pexelsApiKey,
      unsplashAccessKey: this.runtimeConfig.unsplashAccessKey,
      pixabayApiKey: this.runtimeConfig.pixabayApiKey,
      flickrApiKey: this.runtimeConfig.flickrApiKey,
      freepikApiKey: this.runtimeConfig.freepikApiKey,
      preferredProvider: this.runtimeConfig.preferredStockProvider as any,
      parallelSearchEnabled: this.runtimeConfig.parallelStockSearch,
      cacheTtlMinutes: this.runtimeConfig.stockCacheTtlMinutes,
    });

    // Persist to .env and sync to Redis for worker process if possible
    await this.persistToEnv();
    await this.syncToRedis();

    return this.getSettings();
  }

  private async syncToRedis(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    let redis: Redis | undefined;
    try {
      redis = new Redis({
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        connectTimeout: 1000,
      });
      await redis.connect();
      await redis.set(RUNTIME_SETTINGS_REDIS_KEY, JSON.stringify(this.runtimeConfig));
    } catch {
      // Redis optional in isolated unit tests
    } finally {
      if (redis) {
        await redis.quit().catch(() => {});
      }
    }
  }

  async testStockProvider(dto: TestStockProviderDto) {
    const key =
      dto.apiKey !== undefined && dto.apiKey.trim().length > 0
        ? dto.apiKey.trim()
        : dto.provider === 'pexels'
          ? this.runtimeConfig.pexelsApiKey
          : dto.provider === 'unsplash'
            ? this.runtimeConfig.unsplashAccessKey
            : dto.provider === 'pixabay'
              ? this.runtimeConfig.pixabayApiKey
              : dto.provider === 'flickr'
                ? this.runtimeConfig.flickrApiKey
                : dto.provider === 'freepik'
                  ? this.runtimeConfig.freepikApiKey
                  : undefined;

    return await stockPhotoService.testProviderKey(dto.provider as any, key, dto.query || 'living room');
  }

  private async persistToEnv(): Promise<void> {
    try {
      const envPath = resolveRootEnvPath();
      let content = await fs.readFile(envPath, 'utf-8').catch(() => '');
      if (!content) return;

      const setVar = (name: string, val: string) => {
        const regex = new RegExp(`^${name}=.*$`, 'm');
        if (regex.test(content)) {
          content = content.replace(regex, `${name}=${val}`);
        } else {
          content += `\n${name}=${val}`;
        }
      };

      setVar('PEXELS_API_KEY', this.runtimeConfig.pexelsApiKey);
      setVar('UNSPLASH_ACCESS_KEY', this.runtimeConfig.unsplashAccessKey);
      setVar('PIXABAY_API_KEY', this.runtimeConfig.pixabayApiKey);
      setVar('FLICKR_API_KEY', this.runtimeConfig.flickrApiKey);
      setVar('FREEPIK_API_KEY', this.runtimeConfig.freepikApiKey);
      setVar('STOCK_PHOTO_PROVIDER', this.runtimeConfig.preferredStockProvider);
      setVar('DEFAULT_IMAGE_SOURCE', this.runtimeConfig.defaultImageSource);
      setVar('DRY_RUN_DEFAULT', this.runtimeConfig.dryRun.toString());
      setVar('MONTHLY_AI_BUDGET_USD', this.runtimeConfig.monthlyBudget.toString());
      setVar('MAX_CONCURRENT_RENDERS', this.runtimeConfig.maxConcurrentRenders.toString());
      setVar('STOCK_CACHE_TTL_MINUTES', this.runtimeConfig.stockCacheTtlMinutes.toString());
      setVar('PARALLEL_STOCK_SEARCH', this.runtimeConfig.parallelStockSearch.toString());

      await fs.writeFile(envPath, content, 'utf-8');
    } catch (err: any) {
      console.warn(`[SettingsService] Could not persist .env: ${err.message}`);
    }
  }
}
