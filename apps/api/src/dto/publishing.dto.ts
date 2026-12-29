import { IsIn, ArrayMinSize, ArrayMaxSize, ArrayUnique, MaxLength, IsString, IsNotEmpty, IsUUID, IsOptional, IsArray, IsInt, Min, Max, IsBoolean, IsISO8601 } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SandboxRouteDto {
  @IsUUID() campaignId!: string;
  @IsUUID() websiteId!: string;
  @IsBoolean() enabled!: boolean;
  @IsOptional() @IsUUID() accountId?: string;
  @IsOptional() @IsUUID() boardId?: string;
}

export class SchedulePinsDto {
  @ApiProperty({ description: 'Array of selected or approved creative UUIDs to schedule' })
  @IsArray()
  @IsNotEmpty({ each: true })
  @IsUUID(undefined, { each: true, message: 'Each creativeId must be a valid UUID' })
  creativeIds!: string[];

  @ApiProperty({ description: 'Target authorized Pinterest account ID' })
  @IsUUID(undefined, { message: 'accountId must be a valid UUID' })
  @IsNotEmpty()
  accountId!: string;

  @ApiProperty({ description: 'Target Pinterest board ID' })
  @IsUUID(undefined, { message: 'boardId must be a valid UUID' })
  @IsNotEmpty()
  boardId!: string;

  @ApiPropertyOptional({ description: 'Starting scheduled timestamp in ISO format' })
  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true })
  scheduledFor?: string;

  @ApiPropertyOptional({ description: 'Interval in minutes between consecutive pins', default: 60 })
  @IsOptional()
  @IsInt()
  @Min(30)
  @Max(10080)
  @Type(() => Number)
  intervalMinutes?: number;

  @ApiPropertyOptional({ description: 'Immediately dispatch the first or selected pin', default: false })
  @IsOptional()
  @IsBoolean()
  publishNow?: boolean;

  @IsOptional()
  @IsBoolean()
  confirmRoute?: boolean;

  @IsOptional()
  @IsBoolean()
  preview?: boolean;
}

export class PinterestCallbackDto {
  @ApiProperty({ description: 'OAuth 2.0 authorization code from Pinterest' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ description: 'Cryptographic single-use OAuth state token' })
  @IsString()
  @IsNotEmpty()
  state!: string;
}

export class PublishingQueryDto {
  @ApiPropertyOptional({ description: 'Filter by pin status' })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({ description: 'Filter by Pinterest account ID' })
  @IsOptional()
  @IsUUID()
  accountId?: string;

  @ApiPropertyOptional({ description: 'Page number', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ description: 'Page limit', default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class FeedSiteDto {
  @IsUUID() websiteId!: string;
}
export class DisableFeedDto extends FeedSiteDto {
  @IsOptional() @IsBoolean() cancelFutureReleases?: boolean;
}
export class EnableFeedDto extends FeedSiteDto {
  @IsString() @IsNotEmpty() @MaxLength(100) boardName!: string;
  @IsBoolean() claimed!: boolean;
}
export class ExportPackDto extends FeedSiteDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ArrayUnique()
  @IsUUID(undefined, { each: true }) creativeIds!: string[];
  @IsString() @IsNotEmpty() @MaxLength(100) boardName!: string;
  @IsIn(['CSV','RSS']) channel!: 'CSV' | 'RSS';
  @IsISO8601({strict:true,strictSeparator:true}) scheduledFor!: string;
  @IsInt() @Min(30) @Max(10080) intervalMinutes!: number;
  @IsOptional() @IsString() @MaxLength(64) previewId?: string;
}
export class CalendarQueryDto {
  @IsOptional() @IsISO8601({ strict: true }) startDate?: string;
  @IsOptional() @IsISO8601({ strict: true }) endDate?: string;
  @IsOptional() @IsISO8601({ strict: true }) cursorScheduledFor?: string;
  @IsOptional() @IsUUID() cursorId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
  @IsOptional() @IsIn(['true', 'false']) includeExternal?: string;
}
export class ReceiptHistoryQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
  @IsOptional() @IsIn(['CSV', 'RSS']) channel?: 'CSV' | 'RSS';
  @IsOptional() @IsUUID() websiteId?: string;
}

export class PinterestCredentialsDto {
  @ApiProperty({ description: 'Pinterest Developer App ID' })
  @IsString()
  @IsNotEmpty()
  appId!: string;

  @ApiProperty({ description: 'Pinterest Developer App Secret' })
  @IsString()
  @IsNotEmpty()
  appSecret!: string;
}

export class PinterestTokenConnectDto {
  @ApiPropertyOptional({ description: 'Direct Pinterest OAuth v5 access token (pina_...)' })
  @IsOptional()
  @IsString()
  accessToken?: string;

  @ApiPropertyOptional({ description: 'Direct Pinterest authorization code to exchange with App ID/Secret' })
  @IsOptional()
  @IsString()
  authCode?: string;

  @ApiPropertyOptional({ description: 'Optional Pinterest refresh token' })
  @IsOptional()
  @IsString()
  refreshToken?: string;

  @ApiPropertyOptional({ description: 'Optional display/username label fallback' })
  @IsOptional()
  @IsString()
  usernameHint?: string;
}
