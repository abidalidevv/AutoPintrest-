import { IsString, IsNotEmpty, IsUUID, IsUrl, IsOptional, IsEnum, IsArray, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PinStatus } from '@pinpilot/database';

export class CreateCreativeDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID(undefined, { message: 'articleId must be a valid UUID' })
  articleId?: string;

  @ApiProperty()
  @IsUUID(undefined, { message: 'campaignId must be a valid UUID' })
  campaignId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  conceptId?: string;

  @ApiProperty({ example: '10 Sourdough Secrets' })
  @IsString()
  @IsNotEmpty()
  title!: string;

  @ApiProperty({ example: 'Master sourdough baking with these 10 tips.' })
  @IsString()
  @IsNotEmpty()
  description!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  altText?: string;

  @ApiProperty({ example: 'https://mysourdough.com/article-1?utm_source=pinterest' })
  @IsUrl({ require_tld: false })
  destinationUrl!: string;

  @ApiProperty({ example: 'bold-hero' })
  @IsString()
  @IsNotEmpty()
  templateId!: string;

  @ApiProperty({ example: 'https://images.unsplash.com/photo-1' })
  @IsUrl({ require_tld: false })
  imageUrl!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl({ require_tld: false })
  thumbnailUrl?: string;

  @ApiPropertyOptional({ enum: PinStatus, default: PinStatus.DRAFT })
  @IsOptional()
  @IsEnum(PinStatus)
  status?: PinStatus = PinStatus.DRAFT;
}

export class UpdateCreativeDto {
  @ApiPropertyOptional({ example: 'Updated Pin Title' })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional({ example: 'Updated Pin Description with keywords' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: 'https://example.com/updated-link' })
  @IsOptional()
  @IsUrl({ require_tld: false })
  destinationUrl?: string;

  @ApiPropertyOptional({ example: 'Accessible graphic overlay' })
  @IsOptional()
  @IsString()
  altText?: string;
}

export class RejectCreativeDto {
  @ApiPropertyOptional({ example: 'Image resolution too low' })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class BulkActionDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT', 'SELECT', 'REVIEW', 'ARCHIVE', 'REGENERATE'] })
  @IsEnum(['APPROVE', 'REJECT', 'SELECT', 'REVIEW', 'ARCHIVE', 'REGENERATE'])
  action!: 'APPROVE' | 'REJECT' | 'SELECT' | 'REVIEW' | 'ARCHIVE' | 'REGENERATE';

  @ApiProperty({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  ids!: string[];

  @ApiPropertyOptional({ example: 'Bulk editorial rejection' })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class CreativeQueryDto {
  @ApiPropertyOptional({ enum: PinStatus })
  @IsOptional()
  @IsEnum(PinStatus)
  status?: PinStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  batchId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  campaignId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  nicheId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  endDate?: string;

  @ApiPropertyOptional({ enum: ['newest', 'oldest', 'quality_desc', 'quality_asc'] })
  @IsOptional()
  @IsEnum(['newest', 'oldest', 'quality_desc', 'quality_asc'])
  sortBy?: 'newest' | 'oldest' | 'quality_desc' | 'quality_asc' = 'newest';

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 24 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 24;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class PreviewRenderDto {
  @ApiProperty()
  @IsUUID(undefined, { message: 'websiteId must be a valid UUID' })
  websiteId!: string;

  @ApiPropertyOptional({ default: 'editorial-cover' })
  @IsOptional()
  @IsString()
  templateId?: string = 'editorial-cover';

  @ApiProperty({ example: 'Growing Aromatic Sage on Terracotta Balconies' })
  @IsString()
  @IsNotEmpty()
  headline!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subtitle?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  steps?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  imageUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  primaryColor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  secondaryColor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  surfaceColor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  accentColor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  brandFontSans?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  brandFontSerif?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  brandLogoUrl?: string;

  @ApiPropertyOptional({ enum: ['attention', 'entropy', 'center', 'top'] })
  @IsOptional()
  @IsEnum(['attention', 'entropy', 'center', 'top'])
  cropPosition?: 'attention' | 'entropy' | 'center' | 'top';
}
