import { IsString, IsNotEmpty, IsUUID, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class GoogleCallbackDto {
  @ApiProperty({ description: 'Google OAuth authorization code' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ description: 'Cryptographic single-use OAuth state token' })
  @IsString()
  @IsNotEmpty()
  state!: string;
}

export class AssociateWebsiteGa4Dto {
  @ApiProperty({ description: 'Target website UUID' })
  @IsUUID(undefined, { message: 'websiteId must be a valid UUID' })
  @IsNotEmpty()
  websiteId!: string;

  @ApiProperty({ description: 'GA4 Property ID (e.g., properties/123456789 or 123456789)' })
  @IsString()
  @IsNotEmpty()
  ga4PropertyId!: string;

  @ApiPropertyOptional({ description: 'Human-readable GA4 Property Name' })
  @IsOptional()
  @IsString()
  ga4PropertyName?: string;
}

export class AssociateWebsiteAdSenseDto {
  @ApiProperty({ description: 'Target website UUID' })
  @IsUUID(undefined, { message: 'websiteId must be a valid UUID' })
  @IsNotEmpty()
  websiteId!: string;

  @ApiProperty({ description: 'AdSense Account ID (e.g., accounts/pub-1234567890123456)' })
  @IsString()
  @IsNotEmpty()
  adsenseAccountId!: string;

  @ApiPropertyOptional({ description: 'Human-readable AdSense Account Name' })
  @IsOptional()
  @IsString()
  adsenseAccountName?: string;
}
