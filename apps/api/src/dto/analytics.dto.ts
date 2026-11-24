import { IsString, IsOptional, IsUUID, IsEnum } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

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
