import { IsString, IsOptional, IsBoolean, IsNumber, IsIn, Matches } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class PinStorageDto {
  @IsString()
  @Matches(/^(default|[C-Z])$/)
  drive!: string;
}

const STOCK_PROVIDERS = [
  'auto',
  'pexels',
  'unsplash',
  'pixabay',
  'openverse',
  'nasa',
  'wikimedia',
  'flickr',
  'freepik',
  'curated',
] as const;

const TESTABLE_STOCK_PROVIDERS = [
  'pexels',
  'unsplash',
  'pixabay',
  'openverse',
  'nasa',
  'wikimedia',
  'flickr',
  'freepik',
  'curated',
] as const;

const AI_PROVIDERS = ['auto', 'groq', 'cerebras', 'openrouter', 'gemini', 'openai'] as const;

export class UpdateSettingsDto {
  @ApiPropertyOptional({ description: 'Global dry-run publishing mode' })
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;

  @ApiPropertyOptional({ description: 'Monthly AI compute budget cap in USD' })
  @IsOptional()
  @IsNumber()
  monthlyBudget?: number;

  @ApiPropertyOptional({ description: 'Default AI text provider', enum: AI_PROVIDERS })
  @IsOptional()
  @IsIn(AI_PROVIDERS)
  defaultTextProvider?: 'auto' | 'groq' | 'cerebras' | 'openrouter' | 'gemini' | 'openai';

  @ApiPropertyOptional({ description: 'Default image generation source', enum: ['auto', 'stock', 'ai'] })
  @IsOptional()
  @IsIn(['auto', 'stock', 'ai'])
  defaultImageSource?: 'auto' | 'stock' | 'ai';

  @ApiPropertyOptional({
    description: 'Preferred stock photo API provider',
    enum: STOCK_PROVIDERS,
  })
  @IsOptional()
  @IsIn(STOCK_PROVIDERS)
  preferredStockProvider?: (typeof STOCK_PROVIDERS)[number];

  @ApiPropertyOptional({ description: 'Public HTTPS Base URL for hosted Pin images (Cloudflare R2 / CDN)' })
  @IsOptional()
  @IsString()
  r2PublicUrl?: string;

  @ApiPropertyOptional({ description: 'Groq API Key(s) — comma-separated for pool' })
  @IsOptional()
  @IsString()
  groqApiKey?: string;

  @ApiPropertyOptional({ description: 'Cerebras API Key(s) — comma-separated for pool' })
  @IsOptional()
  @IsString()
  cerebrasApiKey?: string;

  @ApiPropertyOptional({ description: 'OpenRouter API Key(s) — comma-separated for pool' })
  @IsOptional()
  @IsString()
  openrouterApiKey?: string;

  @ApiPropertyOptional({ description: 'Google Gemini API Key(s) — comma-separated for pool' })
  @IsOptional()
  @IsString()
  geminiApiKey?: string;

  @ApiPropertyOptional({ description: 'OpenAI API Key(s) — comma-separated for pool' })
  @IsOptional()
  @IsString()
  openaiApiKey?: string;

  @ApiPropertyOptional({ description: 'Pexels API Key' })
  @IsOptional()
  @IsString()
  pexelsApiKey?: string;

  @ApiPropertyOptional({ description: 'Unsplash Access Key' })
  @IsOptional()
  @IsString()
  unsplashAccessKey?: string;

  @ApiPropertyOptional({ description: 'Pixabay API Key' })
  @IsOptional()
  @IsString()
  pixabayApiKey?: string;

  @ApiPropertyOptional({ description: 'Flickr API Key' })
  @IsOptional()
  @IsString()
  flickrApiKey?: string;

  @ApiPropertyOptional({ description: 'Freepik API Key' })
  @IsOptional()
  @IsString()
  freepikApiKey?: string;

  @ApiPropertyOptional({ description: 'Maximum parallel Sharp image renders in worker (1-8)', default: 3 })
  @IsOptional()
  @IsNumber()
  maxConcurrentRenders?: number;

  @ApiPropertyOptional({ description: 'Stock photo search result cache TTL in minutes', default: 720 })
  @IsOptional()
  @IsNumber()
  stockCacheTtlMinutes?: number;

  @ApiPropertyOptional({ description: 'Enable parallel scatter-gather search across active providers', default: true })
  @IsOptional()
  @IsBoolean()
  parallelStockSearch?: boolean;
}

export class TestStockProviderDto {
  @ApiProperty({
    description: 'Stock provider to test',
    enum: TESTABLE_STOCK_PROVIDERS,
  })
  @IsIn(TESTABLE_STOCK_PROVIDERS)
  provider!: (typeof TESTABLE_STOCK_PROVIDERS)[number];

  @ApiPropertyOptional({ description: 'API Key to test (if empty, tests currently configured key)' })
  @IsOptional()
  @IsString()
  apiKey?: string;

  @ApiPropertyOptional({ description: 'Search keyword to test with', default: 'living room' })
  @IsOptional()
  @IsString()
  query?: string;
}

export class TestAiProviderDto {
  @ApiProperty({
    description: 'AI text provider to test',
    enum: ['groq', 'cerebras', 'openrouter', 'gemini', 'openai'],
  })
  @IsIn(['groq', 'cerebras', 'openrouter', 'gemini', 'openai'])
  provider!: 'groq' | 'cerebras' | 'openrouter' | 'gemini' | 'openai';

  @ApiPropertyOptional({ description: 'Optional API key(s) to test' })
  @IsOptional()
  @IsString()
  apiKey?: string;
}
