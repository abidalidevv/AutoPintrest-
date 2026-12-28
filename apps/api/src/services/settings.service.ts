import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import {
  stockPhotoService,
  EngineTelemetry,
  ApiKeyPool,
  GroqProvider,
  OpenRouterProvider,
  CerebrasProvider,
  GeminiProvider,
  OpenAIProvider,
} from '@pinpilot/ai';
import { loadRootEnv, saveRootSettings } from '@pinpilot/config';
import { getSharedRedis } from '../common/redis.service.js';
import { UpdateSettingsDto, TestStockProviderDto, TestAiProviderDto } from '../dto/settings.dto.js';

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

export interface AiProviderMeta {
  provider: string;
  displayName: string;
  configured: boolean;
  keyCount: number;
  maskedKey: string;
}

export interface SystemSettingsResponse {
  dryRun: boolean;
  monthlyBudget: number;
  defaultTextProvider: string;
  defaultImageSource: 'auto' | 'stock' | 'ai';
  preferredStockProvider: string;
  r2PublicUrl: string;
  maxConcurrentRenders: number;
  stockCacheTtlMinutes: number;
  parallelStockSearch: boolean;
  aiProviders: Record<string, AiProviderMeta>;
  providers: Record<string, ProviderMeta>;
}

function parseMonthlyBudgetEnv(): number {
  const raw = process.env.MONTHLY_AI_BUDGET_USD;
  if (raw === undefined || raw.trim() === '') return 50.0;
  const parsed = parseFloat(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 50.0;
}

@Injectable()
export class SettingsService {
  private runtimeConfig = {
    dryRun: process.env.DRY_RUN_DEFAULT !== 'false',
    monthlyBudget: parseMonthlyBudgetEnv(),
    defaultTextProvider: process.env.DEFAULT_TEXT_PROVIDER || 'auto',
    defaultImageSource: (process.env.DEFAULT_IMAGE_SOURCE as any) || 'auto',
    preferredStockProvider: (process.env.STOCK_PHOTO_PROVIDER as any) || 'auto',
    r2PublicUrl: process.env.R2_PUBLIC_URL || 'http://localhost:4000/uploads',
    groqApiKey: process.env.GROQ_API_KEY || '',
    cerebrasApiKey: process.env.CEREBRAS_API_KEY || '',
    openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    openaiApiKey: process.env.OPENAI_API_KEY || '',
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
      monthlyBudget: parseMonthlyBudgetEnv(),
      defaultTextProvider: process.env.DEFAULT_TEXT_PROVIDER || 'auto',
      defaultImageSource: (process.env.DEFAULT_IMAGE_SOURCE as any) || 'auto',
      preferredStockProvider: (process.env.STOCK_PHOTO_PROVIDER as any) || 'auto',
      r2PublicUrl: process.env.R2_PUBLIC_URL || 'http://localhost:4000/uploads',
      groqApiKey: process.env.GROQ_API_KEY || '',
      cerebrasApiKey: process.env.CEREBRAS_API_KEY || '',
      openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
      geminiApiKey: process.env.GEMINI_API_KEY || '',
      openaiApiKey: process.env.OPENAI_API_KEY || '',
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
    const pool = new ApiKeyPool(key);
    return pool.maskedSummary;
  }

  private buildAiMeta(provider: string, displayName: string, rawKey: string): AiProviderMeta {
    const pool = new ApiKeyPool(rawKey);
    return {
      provider,
      displayName,
      configured: pool.hasKeys,
      keyCount: pool.count,
      maskedKey: pool.maskedSummary,
    };
  }

  getSettings(): SystemSettingsResponse {
    return {
      dryRun: this.runtimeConfig.dryRun,
      monthlyBudget: this.runtimeConfig.monthlyBudget,
      defaultTextProvider: this.runtimeConfig.defaultTextProvider,
      defaultImageSource: this.runtimeConfig.defaultImageSource,
      preferredStockProvider: this.runtimeConfig.preferredStockProvider,
      r2PublicUrl: this.runtimeConfig.r2PublicUrl,
      maxConcurrentRenders: this.runtimeConfig.maxConcurrentRenders,
      stockCacheTtlMinutes: this.runtimeConfig.stockCacheTtlMinutes,
      parallelStockSearch: this.runtimeConfig.parallelStockSearch,
      aiProviders: {
        groq: this.buildAiMeta('groq', 'Groq Cloud (Fast Pool)', this.runtimeConfig.groqApiKey),
        cerebras: this.buildAiMeta('cerebras', 'Cerebras Inference', this.runtimeConfig.cerebrasApiKey),
        openrouter: this.buildAiMeta('openrouter', 'OpenRouter (:free / All Models)', this.runtimeConfig.openrouterApiKey),
        gemini: this.buildAiMeta('gemini', 'Google Gemini (AI Studio)', this.runtimeConfig.geminiApiKey),
        openai: this.buildAiMeta('openai', 'OpenAI API', this.runtimeConfig.openaiApiKey),
      },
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
        openverse: {
          source: 'openverse',
          displayName: 'Openverse Commons',
          configured: true,
          maskedKey: 'No Key Required (Public API)',
          rateLimit: '1,000 requests / hour',
          monthlyQuota: '600M+ CC/PD Assets',
          license: 'Creative Commons / CC0',
        },
        nasa: {
          source: 'nasa',
          displayName: 'NASA Image Library',
          configured: true,
          maskedKey: 'No Key Required (Public API)',
          rateLimit: '1,000 requests / hour',
          monthlyQuota: 'Unlimited Space/Science Media',
          license: 'Public Domain (NASA)',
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

    if (dto.r2PublicUrl !== undefined) {
      this.runtimeConfig.r2PublicUrl = dto.r2PublicUrl.trim();
      process.env.R2_PUBLIC_URL = dto.r2PublicUrl.trim();
    }

    if (dto.groqApiKey !== undefined) {
      this.runtimeConfig.groqApiKey = dto.groqApiKey.trim();
      process.env.GROQ_API_KEY = dto.groqApiKey.trim();
    }

    if (dto.cerebrasApiKey !== undefined) {
      this.runtimeConfig.cerebrasApiKey = dto.cerebrasApiKey.trim();
      process.env.CEREBRAS_API_KEY = dto.cerebrasApiKey.trim();
    }

    if (dto.openrouterApiKey !== undefined) {
      this.runtimeConfig.openrouterApiKey = dto.openrouterApiKey.trim();
      process.env.OPENROUTER_API_KEY = dto.openrouterApiKey.trim();
    }

    if (dto.geminiApiKey !== undefined) {
      this.runtimeConfig.geminiApiKey = dto.geminiApiKey.trim();
      process.env.GEMINI_API_KEY = dto.geminiApiKey.trim();
    }

    if (dto.openaiApiKey !== undefined) {
      this.runtimeConfig.openaiApiKey = dto.openaiApiKey.trim();
      process.env.OPENAI_API_KEY = dto.openaiApiKey.trim();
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

    // Apply the restrictive direction first. Never acknowledge an unconfirmed worker policy.
    if (this.runtimeConfig.dryRun) await this.syncToRedis();
    await this.persistToEnv();
    if (!this.runtimeConfig.dryRun) await this.syncToRedis();

    return this.getSettings();
  }

  private async syncToRedis(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const redis = await getSharedRedis();
      if (!redis) throw new Error('Redis offline');
      await redis.set('pinpilot:publishing_paused', 'true', 'NX');
      const result = await redis.set(RUNTIME_SETTINGS_REDIS_KEY, JSON.stringify({
        dryRun: this.runtimeConfig.dryRun,
        monthlyBudget: this.runtimeConfig.monthlyBudget,
        preferredStockProvider: this.runtimeConfig.preferredStockProvider,
        parallelStockSearch: this.runtimeConfig.parallelStockSearch,
        stockCacheTtlMinutes: this.runtimeConfig.stockCacheTtlMinutes,
        maxConcurrentRenders: this.runtimeConfig.maxConcurrentRenders,
        defaultImageSource: this.runtimeConfig.defaultImageSource,
        defaultTextProvider: this.runtimeConfig.defaultTextProvider,
        r2PublicUrl: this.runtimeConfig.r2PublicUrl,
      }));
      if (result !== 'OK') throw new Error('Missing Redis acknowledgement');
    } catch {
      throw new ServiceUnavailableException('Worker settings were not confirmed. Check Redis and save again.');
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

  async testAiProvider(dto: TestAiProviderDto): Promise<{
    success: boolean;
    provider: string;
    model?: string;
    latencyMs: number;
    sample?: string;
    error?: string;
  }> {
    const start = Date.now();
    const rawKey =
      dto.apiKey !== undefined && dto.apiKey.trim().length > 0
        ? dto.apiKey.trim()
        : dto.provider === 'groq'
          ? this.runtimeConfig.groqApiKey
          : dto.provider === 'cerebras'
            ? this.runtimeConfig.cerebrasApiKey
            : dto.provider === 'openrouter'
              ? this.runtimeConfig.openrouterApiKey
              : dto.provider === 'gemini'
                ? this.runtimeConfig.geminiApiKey
                : this.runtimeConfig.openaiApiKey;

    if (!rawKey || !rawKey.trim()) {
      return {
        success: false,
        provider: dto.provider,
        latencyMs: 0,
        error: `No API key configured for ${dto.provider}.`,
      };
    }

    try {
      const adapter =
        dto.provider === 'groq'
          ? new GroqProvider(rawKey)
          : dto.provider === 'cerebras'
            ? new CerebrasProvider(rawKey)
            : dto.provider === 'openrouter'
              ? new OpenRouterProvider(rawKey)
              : dto.provider === 'gemini'
                ? new GeminiProvider(rawKey)
                : new OpenAIProvider(rawKey);

      const res = await adapter.generateText({
        systemPrompt: 'Reply concisely in 2 words.',
        userPrompt: 'Say: Connection OK',
        maxTokens: 20,
        temperature: 0.1,
      });

      return {
        success: true,
        provider: res.provider,
        model: res.model,
        latencyMs: Date.now() - start,
        sample: res.text.trim().slice(0, 60) || 'OK',
      };
    } catch (err: any) {
      return {
        success: false,
        provider: dto.provider,
        latencyMs: Date.now() - start,
        error: err?.message || 'AI connection failed',
      };
    }
  }

  private async persistToEnv(): Promise<void> {
    try {
      const values: Record<string, string> = {};
      const setVar = (key: string, value: string) => { values[key] = value; };
      setVar('DEFAULT_TEXT_PROVIDER', this.runtimeConfig.defaultTextProvider);
      setVar('GROQ_API_KEY', this.runtimeConfig.groqApiKey);
      setVar('CEREBRAS_API_KEY', this.runtimeConfig.cerebrasApiKey);
      setVar('OPENROUTER_API_KEY', this.runtimeConfig.openrouterApiKey);
      setVar('GEMINI_API_KEY', this.runtimeConfig.geminiApiKey);
      setVar('OPENAI_API_KEY', this.runtimeConfig.openaiApiKey);
      setVar('R2_PUBLIC_URL', this.runtimeConfig.r2PublicUrl);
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

      await saveRootSettings(values);
    } catch (err: any) {
      throw new ServiceUnavailableException('Local settings could not be saved.');
    }
  }
}
