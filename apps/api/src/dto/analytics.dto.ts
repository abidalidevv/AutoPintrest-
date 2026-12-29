import { IsString, IsOptional, IsUUID, IsEnum, IsInt, Min, Max, IsArray, ArrayMinSize } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AnalyticsQueryDto {
  @ApiPropertyOptional({ description: 'Filter by Website UUID' })
  @IsOptional()
  @IsUUID(undefined, { message: 'websiteId must be a valid UUID' })
  websiteId?: string;

  @ApiPropertyOptional({ description: 'Filter by Campaign UUID' })
  @IsOptional()
  @IsUUID(undefined, { message: 'campaignId must be a valid UUID' })
  campaignId?: string;

  @ApiPropertyOptional({ description: 'Start date in YYYY-MM-DD format' })
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiPropertyOptional({ description: 'End date in YYYY-MM-DD format' })
  @IsOptional()
  @IsString()
  endDate?: string;

  @ApiPropertyOptional({ description: 'Aggregation period', enum: ['daily', 'weekly', 'monthly'], default: 'daily' })
  @IsOptional()
  @IsEnum(['daily', 'weekly', 'monthly'])
  period?: 'daily' | 'weekly' | 'monthly';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class ApprovePresetRecommendationDto {
  @ApiProperty()
  @IsUUID(undefined, { message: 'websiteId must be a valid UUID' })
  websiteId!: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  recommendedLayouts!: string[];
}

export class SyncAnalyticsDto {
  @ApiPropertyOptional({ description: 'Optional website UUID to sync specifically' })
  @IsOptional()
  @IsUUID(undefined, { message: 'websiteId must be a valid UUID' })
  websiteId?: string;

  @ApiPropertyOptional({ description: 'Start date in YYYY-MM-DD format' })
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiPropertyOptional({ description: 'End date in YYYY-MM-DD format' })
  @IsOptional()
  @IsString()
  endDate?: string;
}
