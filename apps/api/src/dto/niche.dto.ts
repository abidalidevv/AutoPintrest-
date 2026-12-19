import { IsString, IsNotEmpty, IsOptional, IsArray } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateNicheDto {
  @ApiProperty({ example: 'Sourdough Baking' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: 'Artisan sourdough baking, fermentation, and scoring techniques.' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: 'Passionate home bakers, foodies, and culinary hobbyists.' })
  @IsOptional()
  @IsString()
  audienceProfile?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  targetAudience?: string;

  @ApiPropertyOptional({ default: 'US' })
  @IsOptional()
  @IsString()
  targetCountry?: string = 'US';

  @ApiPropertyOptional({ default: 'en' })
  @IsOptional()
  @IsString()
  language?: string = 'en';

  @ApiPropertyOptional({ example: ['sourdough bread', 'artisan baking', 'open crumb'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywordSeeds?: string[] = [];

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywords?: string[];

  @ApiPropertyOptional({ example: 'Warm, educational, encouraging' })
  @IsOptional()
  @IsString()
  brandVoice?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  toneOfVoice?: string;

  @ApiPropertyOptional({ example: 'Rustic, high contrast, warm lighting' })
  @IsOptional()
  @IsString()
  visualStyle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  suggestedBoardName?: string;

  @ApiPropertyOptional({ example: ['commercial yeast', 'store bought bread'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  contentExclusions?: string[] = [];
}

export class UpdateNicheDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  audienceProfile?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  targetAudience?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  targetCountry?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  language?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywordSeeds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywords?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  brandVoice?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  toneOfVoice?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  visualStyle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  suggestedBoardName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  contentExclusions?: string[];
}

export class AutoFillNicheDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  websiteId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  topicHint?: string;
}
