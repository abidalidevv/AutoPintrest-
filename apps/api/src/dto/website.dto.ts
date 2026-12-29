import { IsString, IsNotEmpty, IsUrl, IsEnum, IsOptional, IsInt, Min, Max, IsBoolean, IsArray, ArrayMaxSize } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PlatformType } from '@pinpilot/database';

export class CreateWebsiteDto {
  @ApiProperty({ example: 'My Sourdough Blog' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: 'mysourdough.com' })
  @IsOptional()
  @IsString()
  domain?: string;

  @ApiProperty({ example: 'https://mysourdough.com' })
  @IsUrl({ require_tld: false }, { message: 'baseUrl must be a valid URL' })
  baseUrl!: string;

  @ApiPropertyOptional({ enum: PlatformType, default: PlatformType.WORDPRESS })
  @IsOptional()
  @IsEnum(PlatformType)
  platform?: PlatformType = PlatformType.WORDPRESS;

  @ApiPropertyOptional({ example: 'https://mysourdough.com/feed' })
  @IsOptional()
  @IsUrl({ require_tld: false })
  rssUrl?: string;

  @ApiPropertyOptional({ example: 'https://mysourdough.com/feed' })
  @IsOptional()
  @IsUrl({ require_tld: false })
  feedUrl?: string;

  @ApiPropertyOptional({ example: 'https://mysourdough.com/sitemap.xml' })
  @IsOptional()
  @IsUrl({ require_tld: false })
  sitemapUrl?: string;

  @ApiPropertyOptional({ example: 'https://mysourdough.com/wp-json/wp/v2/posts' })
  @IsOptional()
  @IsUrl({ require_tld: false })
  wpRestUrl?: string;

  @ApiPropertyOptional({ default: 'en' })
  @IsOptional()
  @IsString()
  defaultLanguage?: string = 'en';

  @ApiPropertyOptional({ default: 'US' })
  @IsOptional()
  @IsString()
  targetCountry?: string = 'US';

  @ApiPropertyOptional({ default: 'UTC' })
  @IsOptional()
  @IsString()
  timezone?: string = 'UTC';

  @ApiPropertyOptional({ default: 60 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(1440)
  importFrequencyMin?: number;

  @ApiPropertyOptional({ default: 60 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(1440)
  scrapeFrequencyMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  trackingPrefix?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateWebsiteDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl({ require_tld: false })
  baseUrl?: string;

  @ApiPropertyOptional({ enum: PlatformType })
  @IsOptional()
  @IsEnum(PlatformType)
  platform?: PlatformType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl({ require_tld: false })
  rssUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl({ require_tld: false })
  sitemapUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl({ require_tld: false })
  wpRestUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  defaultLanguage?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  targetCountry?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  timezone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl({ require_tld: false })
  feedUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(1440)
  importFrequencyMin?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(1440)
  scrapeFrequencyMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  trackingPrefix?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ImportArticleUrlDto {
  @ApiProperty({ example: 'https://mysourdough.com/open-crumb-recipe' })
  @IsUrl({ require_tld: false }, { message: 'Must be a valid article URL' })
  url!: string;
}

export class ProbeUrlDto {
  @ApiProperty({ example: 'https://gardencrafted.online/feed/' })
  @IsString()
  @IsNotEmpty()
  url!: string;
}

export class AutoDetectWebsiteDto {
  @ApiProperty({ example: 'https://gardencrafted.online' })
  @IsString()
  @IsNotEmpty()
  url!: string;
}

export class BulkImportWebsitesDto {
  @ApiProperty({ example: ['https://gardencrafted.online', 'https://example.com'] })
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  urls!: string[];

  @ApiPropertyOptional({ default: 60 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(1440)
  scrapeFrequencyMinutes?: number = 60;
}

export class UpdateBrandKitDto {
  @ApiPropertyOptional({ example: '#345553' })
  @IsOptional()
  @IsString()
  primaryColor?: string;

  @ApiPropertyOptional({ example: '#134E4A' })
  @IsOptional()
  @IsString()
  secondaryColor?: string;

  @ApiPropertyOptional({ example: '#FBF5E8' })
  @IsOptional()
  @IsString()
  surfaceColor?: string;

  @ApiPropertyOptional({ example: '#AF5035' })
  @IsOptional()
  @IsString()
  accentColor?: string;

  @ApiPropertyOptional({ example: 'Noto Sans' })
  @IsOptional()
  @IsString()
  fontSans?: string;

  @ApiPropertyOptional({ example: 'Noto Serif' })
  @IsOptional()
  @IsString()
  fontSerif?: string;

  @ApiPropertyOptional({ example: 'https://gardencrafted.online/logo.png' })
  @IsOptional()
  @IsString()
  logoUrl?: string;

  @ApiPropertyOptional({ example: ['editorial-cover', 'arch-frame', 'frosted-panel'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  preferredLayouts?: string[];

  @ApiPropertyOptional({ enum: ['attention', 'entropy', 'center', 'top'] })
  @IsOptional()
  @IsEnum(['attention', 'entropy', 'center', 'top'])
  cropPosition?: 'attention' | 'entropy' | 'center' | 'top';
}

export const PUBLISHING_METHODS = [
  'PINTEREST_API',
  'EXISTING_RSS',
  'CSV_EXPORT',
  'SANDBOX_DRY_RUN',
  'WORDPRESS_CONNECTOR',
] as const;

export type PublishingMethod = (typeof PUBLISHING_METHODS)[number];

export class ConfigureWordPressConnectorDto {
  @ApiPropertyOptional({ enum: PUBLISHING_METHODS })
  @IsOptional()
  @IsEnum(PUBLISHING_METHODS)
  preferredPublishingMethod?: PublishingMethod;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ example: 'https://gardencrafted.online/wp-json/pinpilot-connector/v1' })
  @IsOptional()
  @IsString()
  connectorUrl?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  rotateToken?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  autoSchedule?: boolean;

  @ApiPropertyOptional({ example: 'Garden Ideas' })
  @IsOptional()
  @IsString()
  defaultBoard?: string;
}

export class PushWordPressConnectorDto {
  @ApiProperty({ example: ['creative-uuid-1'] })
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  creativeIds!: string[];

  @ApiPropertyOptional({ example: 'Garden Ideas' })
  @IsOptional()
  @IsString()
  boardName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  campaignId?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean = true;

  @ApiPropertyOptional({ example: '2026-12-30T12:00:00Z' })
  @IsOptional()
  @IsString()
  releaseAt?: string;

  @ApiPropertyOptional({ example: 120, description: 'Minutes between scheduled items in a batch' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10080)
  intervalMinutes?: number;
}
