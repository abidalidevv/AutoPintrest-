import { ValidateIf, IsISO8601, ArrayMaxSize, IsIn, MaxLength, IsTimeZone, IsString, IsNotEmpty, IsUUID, IsEnum, IsOptional, IsInt, Min, Max, IsArray, IsBoolean } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ApprovalMode } from '@pinpilot/database';

export class CreateCampaignDto {
  @ApiPropertyOptional({ example: '3a1a1f3c-8436-4c4f-b302-311fec224f80' })
  @IsOptional()
  @IsString()
  websiteId?: string;

  @ApiPropertyOptional({ example: '8b2b2f4d-9547-5d5f-c413-422gfd335g91' })
  @IsOptional()
  @IsString()
  nicheId?: string;

  @ApiProperty({ example: 'Sourdough Mastery Campaign' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: '5 Easy Sourdough Scoring Techniques for Open Crumb' })
  @IsOptional()
  @IsString()
  topicBrief?: string;

  @ApiPropertyOptional({ example: ['sourdough scoring', 'open crumb', 'dutch oven'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetKeywords?: string[];

  @ApiPropertyOptional({ example: 'https://mybakery.com/sourdough-guide' })
  @IsOptional()
  @IsString()
  destinationUrl?: string;

  @ApiPropertyOptional({ example: ['#2563eb', '#f59e0b'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  brandColors?: string[];

  @ApiPropertyOptional({ example: 'https://mybakery.com/logo.png' })
  @IsOptional()
  @IsString()
  brandLogoUrl?: string;

  @ApiPropertyOptional({ example: 'Warm rustic natural lighting with bold serif typography' })
  @IsOptional()
  @IsString()
  visualStyle?: string;

  @ApiPropertyOptional({ example: 'Passionate home bakers seeking open crumb perfection' })
  @IsOptional()
  @IsString()
  audienceInstructions?: string;

  @ApiPropertyOptional({ default: 'US' })
  @IsOptional()
  @IsString()
  targetCountry?: string;

  @ApiPropertyOptional({ enum: ApprovalMode, default: ApprovalMode.MANUAL_REVIEW })
  @IsOptional()
  @IsEnum(ApprovalMode)
  approvalMode?: ApprovalMode = ApprovalMode.MANUAL_REVIEW;

  @ApiPropertyOptional({ default: 80 })
  @IsOptional()
  @IsInt()
  @Min(50)
  @Max(100)
  qualityThreshold?: number = 80;

  @ApiPropertyOptional({ default: 5 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  dailyPinCap?: number;

  @ApiPropertyOptional({ default: 5 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  dailyPinBudget?: number;

  @IsOptional()
  @IsTimeZone()
  timeZone?: string;

  @ApiPropertyOptional({ maximum: 168 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(168)
  pinIntervalHours?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ default: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  creativeCount?: number = 25;

  @ApiPropertyOptional({ example: 'utm_source=pinterest&utm_medium=organic&utm_campaign={campaign_name}' })
  @IsOptional()
  @IsString()
  utmTemplate?: string;
}

export class GenerateBatchDto {
  @ApiProperty({ example: 25, description: 'Number of creative concepts to generate (supports 1 to 1,000+)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  count!: number;

  @ApiPropertyOptional({ description: 'Optional source article ID to link generated creatives' })
  @IsOptional()
  @IsString()
  articleId?: string;

  @ApiPropertyOptional({ example: '5 Easy Sourdough Scoring Techniques for Beginners' })
  @IsOptional()
  @IsString()
  topicBrief?: string;

  @ApiPropertyOptional({ example: ['sourdough scoring', 'open crumb', 'dutch oven'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetKeywords?: string[];

  @ApiPropertyOptional({ example: 'https://mybakery.com/sourdough-guide' })
  @IsOptional()
  @IsString()
  destinationUrl?: string;

  @ApiPropertyOptional({ example: 'auto', enum: ['auto', 'offline', 'groq', 'cerebras', 'openrouter', 'openai', 'gemini'] })
  @IsOptional()
  @IsString()
  provider?: 'auto' | 'offline' | 'groq' | 'cerebras' | 'openrouter' | 'openai' | 'gemini';

  @ApiPropertyOptional({ example: false, description: 'Allow automatic failover to other configured providers when an explicit provider fails' })
  @IsOptional()
  @IsBoolean()
  allowFailover?: boolean;

  @ApiPropertyOptional({ example: 3 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  concurrency?: number;

  @ApiPropertyOptional({ example: 80 })
  @IsOptional()
  @IsInt()
  @Min(50)
  @Max(100)
  qualityThreshold?: number;
}

export class IngestPolicyDto {
  @ValidateIf((_, v) => v !== undefined) @IsBoolean()
  autoGenerateOnIngest?: boolean;

  @IsOptional() @IsISO8601({ strict: true })
  ingestStartDate?: string | null;

  @ValidateIf((_, v) => v !== undefined) @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) @MaxLength(100, { each: true })
  eligibleCategories?: string[];

  @ValidateIf((_, v) => v !== undefined) @IsIn(['NEW_ONLY', 'HISTORICAL'])
  backfillMode?: 'NEW_ONLY' | 'HISTORICAL';

  @ValidateIf((_, v) => v !== undefined) @IsInt() @Min(1) @Max(100)
  ingestTargetCount?: number;

  @ValidateIf((_, v) => v !== undefined) @IsInt() @Min(1) @Max(200)
  ingestChunkSize?: number;
}

export class UpdateCampaignDto extends IngestPolicyDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ enum: ApprovalMode })
  @IsOptional()
  @IsEnum(ApprovalMode)
  approvalMode?: ApprovalMode;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(50)
  @Max(100)
  qualityThreshold?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  dailyPinCap?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  dailyPinBudget?: number;

  @IsOptional()
  @IsTimeZone()
  timeZone?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(168)
  pinIntervalHours?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(15)
  creativeCount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  utmTemplate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  isActive?: boolean;

  @ApiPropertyOptional({ enum: ['PINTEREST_API', 'EXISTING_RSS', 'CSV_EXPORT', 'SANDBOX_DRY_RUN', 'WORDPRESS_CONNECTOR'] })
  @ValidateIf((_, v) => v !== undefined && v !== null && v !== '')
  @IsIn(['PINTEREST_API', 'EXISTING_RSS', 'CSV_EXPORT', 'SANDBOX_DRY_RUN', 'WORDPRESS_CONNECTOR'])
  preferredPublishingMethod?: 'PINTEREST_API' | 'EXISTING_RSS' | 'CSV_EXPORT' | 'SANDBOX_DRY_RUN' | 'WORDPRESS_CONNECTOR' | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  wpConnectorEnabled?: boolean;
}
