import { BadRequestException, Controller, Get, Patch, Post, Body, UseGuards } from '@nestjs/common';
import { PinStorage } from '@pinpilot/config';
import { PinStorageDto } from '../dto/settings.dto.js';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { SettingsService } from '../services/settings.service.js';
import { UpdateSettingsDto, TestStockProviderDto, TestAiProviderDto } from '../dto/settings.dto.js';
import { AuthGuard, OwnerGuard } from '../guards/auth.guard.js';

@ApiTags('Settings')
@ApiBearerAuth()
@UseGuards(AuthGuard, OwnerGuard)
@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get('pin-storage')
  getPinStorage() {
    return new PinStorage().status();
  }

  @Patch('pin-storage')
  setPinStorage(@Body() dto: PinStorageDto) {
    const storage = new PinStorage();
    try {
      storage.select(dto.drive);
    } catch {
      throw new BadRequestException('Drive unavailable. Check the connection, free space and write permission. The previous selection is unchanged.');
    }
    return storage.status();
  }

  @Get()
  @ApiOperation({ summary: 'Get current platform configuration and stock photo provider statuses' })
  @ApiResponse({ status: 200, description: 'Settings retrieved successfully' })
  getSettings() {
    return this.settingsService.getSettings();
  }

  @Get('telemetry')
  @ApiOperation({ summary: 'Get live engine telemetry, image render throughput, cache hit ratio, and provider health' })
  @ApiResponse({ status: 200, description: 'Telemetry retrieved successfully' })
  getTelemetry() {
    return this.settingsService.getEngineTelemetry();
  }

  @Patch()
  @ApiOperation({ summary: 'Update platform configuration, AI provider limits, and free stock photo API keys' })
  @ApiResponse({ status: 200, description: 'Settings updated successfully' })
  updateSettings(@Body() dto: UpdateSettingsDto) {
    return this.settingsService.updateSettings(dto);
  }

  @Post('test-stock')
  @ApiOperation({ summary: 'Test stock photo API provider connection and retrieve a sample portrait image' })
  @ApiResponse({ status: 200, description: 'Stock provider test executed' })
  testStockProvider(@Body() dto: TestStockProviderDto) {
    return this.settingsService.testStockProvider(dto);
  }

  @Post('test-ai')
  @ApiOperation({ summary: 'Test AI text provider API key live' })
  @ApiResponse({ status: 200, description: 'AI provider test executed' })
  testAiProvider(@Body() dto: TestAiProviderDto) {
    return this.settingsService.testAiProvider(dto);
  }
}
