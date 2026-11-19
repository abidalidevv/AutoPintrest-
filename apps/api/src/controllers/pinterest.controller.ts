import { Controller, Get, Post, Body } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { DEMO_PINTEREST_ACCOUNT, DEMO_BOARDS } from '@pinpilot/shared';

@ApiTags('Pinterest Integration')
@Controller('integrations/pinterest')
export class PinterestController {
  @Get('status')
  @ApiOperation({ summary: 'Get Pinterest integration health and tier status' })
  getStatus() {
    return {
      connected: true,
      account: DEMO_PINTEREST_ACCOUNT,
      boards: DEMO_BOARDS,
      rateLimits: {
        callsRemaining: 940,
        quotaTotal: 1000,
        resetInSeconds: 2420,
      },
      circuitBreakerStatus: 'NORMAL',
    };
  }

  @Get('connect')
  @ApiOperation({ summary: 'Generate OAuth authorization URL' })
  connect() {
    return {
      authorizationUrl: 'https://www.pinterest.com/oauth/?client_id=demo&response_type=code&scope=boards:read,pins:write',
    };
  }

  @Post('sync-boards')
  @ApiOperation({ summary: 'Sync external Pinterest boards' })
  syncBoards() {
    return {
      success: true,
      boardsSynced: DEMO_BOARDS.length,
      boards: DEMO_BOARDS,
    };
  }
}
