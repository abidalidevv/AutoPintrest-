import { IsString, IsNotEmpty, IsUrl, IsUUID, IsOptional, IsArray, IsInt } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateArticleDto {
  @ApiProperty({ example: '3a1a1f3c-8436-4c4f-b302-311fec224f80' })
  @IsUUID(undefined, { message: 'websiteId must be a valid UUID' })
  websiteId!: string;

  @ApiProperty({ example: 'https://mysourdough.com/article-1' })
  @IsUrl({ require_tld: false })
  canonicalUrl!: string;

  @ApiProperty({ example: '10 Secrets to High Hydration Sourdough' })
  @IsString()
  @IsNotEmpty()
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  excerpt?: string;

  @ApiProperty({ example: 'Complete article body content here...' })
  @IsString()
  @IsNotEmpty()
  content!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl({ require_tld: false })
  featuredImage?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  author?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  categories?: string[] = [];

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[] = [];

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  wordCount?: number = 0;
}
