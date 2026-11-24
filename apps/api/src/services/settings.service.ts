import { Injectable } from '@nestjs/common';
import { stockPhotoService } from '@pinpilot/ai';
import { UpdateSettingsDto, TestStockProviderDto } from '../dto/settings.dto.js';
import fs from 'node:fs/promises';
import path from 'node:path';

export interface SystemSettingsResponse {
  dryRun: boolean;
  monthlyBudget: number;
  defaultTextProvider: string;
  defaultImageSource: 'auto' | 'stock' | 'ai';
  preferredStockProvider: 'auto' | 'pexels' | 'unsplash' | 'pixabay';
  pexels: {
    configured: boolean;
    maskedKey: string;
    rateLimit: string;
    monthlyQuota: string;
  };
  unsplash: {
    configured: boolean;
    maskedKey: string;
    rateLimit: string;
    monthlyQuota: string;
  };
  pixabay: {
    configured: boolean;
    maskedKey: string;
    rateLimit: string;
    monthlyQuota: string;
  };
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
  };

  constructor() {
    // Sync credentials to stock photo service
    stockPhotoService.updateCredentials({
      pexelsApiKey: this.runtimeConfig.pexelsApiKey,
      unsplashAccessKey: this.runtimeConfig.unsplashAccessKey,
      pixabayApiKey: this.runtimeConfig.pixabayApiKey,
      preferredProvider: this.runtimeConfig.preferredStockProvider,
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
      pexels: {
        configured: Boolean(this.runtimeConfig.pexelsApiKey && this.runtimeConfig.pexelsApiKey.trim().length > 0),
        maskedKey: this.mask(this.runtimeConfig.pexelsApiKey),
        rateLimit: '200 requests / hour',
        monthlyQuota: '20,000 / month (100% Free)',
      },
      unsplash: {
        configured: Boolean(this.runtimeConfig.unsplashAccessKey && this.runtimeConfig.unsplashAccessKey.trim().length > 0),
        maskedKey: this.mask(this.runtimeConfig.unsplashAccessKey),
        rateLimit: '50 req/hr (Demo) to 5,000 req/hr (Production)',
        monthlyQuota: 'High Capacity (100% Free)',
      },
      pixabay: {
        configured: Boolean(this.runtimeConfig.pixabayApiKey && this.runtimeConfig.pixabayApiKey.trim().length > 0),
        maskedKey: this.mask(this.runtimeConfig.pixabayApiKey),
        rateLimit: '100 requests / minute (~6,000 / hour)',
        monthlyQuota: 'Unlimited Commercial (100% Free)',
      },
    };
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

    // Update stock photo service credentials
    stockPhotoService.updateCredentials({
      pexelsApiKey: this.runtimeConfig.pexelsApiKey,
      unsplashAccessKey: this.runtimeConfig.unsplashAccessKey,
      pixabayApiKey: this.runtimeConfig.pixabayApiKey,
      preferredProvider: this.runtimeConfig.preferredStockProvider,
    });

    // Persist to .env if possible
    await this.persistToEnv();

    return this.getSettings();
  }

  async testStockProvider(dto: TestStockProviderDto) {
    const key =
      dto.apiKey !== undefined && dto.apiKey.trim().length > 0
        ? dto.apiKey.trim()
        : dto.provider === 'pexels'
          ? this.runtimeConfig.pexelsApiKey
          : dto.provider === 'unsplash'
            ? this.runtimeConfig.unsplashAccessKey
            : this.runtimeConfig.pixabayApiKey;

    return await stockPhotoService.testProviderKey(dto.provider as any, key, dto.query || 'living room');
  }

  private async persistToEnv(): Promise<void> {
    try {
      const envPath = path.resolve(process.cwd(), '.env');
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
      setVar('STOCK_PHOTO_PROVIDER', this.runtimeConfig.preferredStockProvider);
      setVar('DEFAULT_IMAGE_SOURCE', this.runtimeConfig.defaultImageSource);
      setVar('DRY_RUN_DEFAULT', this.runtimeConfig.dryRun.toString());
      setVar('MONTHLY_AI_BUDGET_USD', this.runtimeConfig.monthlyBudget.toString());

      await fs.writeFile(envPath, content, 'utf-8');
    } catch (err: any) {
      console.warn(`[SettingsService] Could not persist .env: ${err.message}`);
    }
  }
}
