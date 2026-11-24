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

  @ApiPropertyOptional({ description: 'Preferred stock photo API provider', enum: ['auto', 'pexels', 'unsplash', 'pixabay'] })
  @IsOptional()
  @IsIn(['auto', 'pexels', 'unsplash', 'pixabay'])
  preferredStockProvider?: 'auto' | 'pexels' | 'unsplash' | 'pixabay';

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
}

export class TestStockProviderDto {
  @ApiProperty({ description: 'Stock provider to test', enum: ['pexels', 'unsplash', 'pixabay', 'curated'] })
  @IsIn(['pexels', 'unsplash', 'pixabay', 'curated'])
  provider!: 'pexels' | 'unsplash' | 'pixabay' | 'curated';

  @ApiPropertyOptional({ description: 'API Key to test (if empty, tests currently configured key)' })
  @IsOptional()
  @IsString()
  apiKey?: string;

  @ApiPropertyOptional({ description: 'Search keyword to test with', default: 'living room' })
  @IsOptional()
  @IsString()
  query?: string;
}
