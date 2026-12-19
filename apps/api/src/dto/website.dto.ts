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
  importFrequencyMin?: number = 60;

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
