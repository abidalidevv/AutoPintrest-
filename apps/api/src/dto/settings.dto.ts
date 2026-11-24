import { IsString, IsOptional, IsBoolean, IsNumber, IsIn } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateSettingsDto {
  @ApiPropertyOptional({ description: 'Global dry-run publishing mode' })
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;

  @ApiPropertyOptional({ description: 'Monthly AI compute budget cap in USD' })
  @IsOptional()
  @IsNumber()
  monthlyBudget?: number;

  @ApiPropertyOptional({ description: 'Default AI text provider', enum: ['gemini', 'openai'] })
  @IsOptional()
  @IsIn(['gemini', 'openai'])
  defaultTextProvider?: 'gemini' | 'openai';

  @ApiPropertyOptional({ description: 'Default image generation source', enum: ['auto', 'stock', 'ai'] })
  @IsOptional()
  @IsIn(['auto', 'stock', 'ai'])
  defaultImageSource?: 'auto' | 'stock' | 'ai';

  @ApiPropertyOptional({
    description: 'Preferred stock photo API provider',
    enum: ['auto', 'pexels', 'unsplash', 'pixabay', 'wikimedia', 'flickr', 'freepik', 'curated'],
  })
  @IsOptional()
  @IsIn(['auto', 'pexels', 'unsplash', 'pixabay', 'wikimedia', 'flickr', 'freepik', 'curated'])
  preferredStockProvider?: 'auto' | 'pexels' | 'unsplash' | 'pixabay' | 'wikimedia' | 'flickr' | 'freepik' | 'curated';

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
    enum: ['pexels', 'unsplash', 'pixabay', 'wikimedia', 'flickr', 'freepik', 'curated'],
  })
  @IsIn(['pexels', 'unsplash', 'pixabay', 'wikimedia', 'flickr', 'freepik', 'curated'])
  provider!: 'pexels' | 'unsplash' | 'pixabay' | 'wikimedia' | 'flickr' | 'freepik' | 'curated';

  @ApiPropertyOptional({ description: 'API Key to test (if empty, tests currently configured key)' })
  @IsOptional()
  @IsString()
  apiKey?: string;

  @ApiPropertyOptional({ description: 'Search keyword to test with', default: 'living room' })
  @IsOptional()
  @IsString()
  query?: string;
}
