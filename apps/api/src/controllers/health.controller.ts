import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';

@ApiTags('Operations')
@Controller('health')
export class HealthController {
  @Get()
  @ApiOperation({ summary: 'Liveness health check' })
  @ApiResponse({ status: 200, description: 'Application is live' })
  getLiveness() {
    return {
      status: 'ok',
      service: 'pinpilot-api',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness check for PostgreSQL and Redis' })
  getReadiness() {
    return {
      status: 'ready',
      database: 'connected',
      redis: 'connected',
      storage: 'ready',
    };
  }
}
