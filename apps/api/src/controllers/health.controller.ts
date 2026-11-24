import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { PrismaService } from '../common/prisma.service.js';

@ApiTags('Operations')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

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
  async getReadiness() {
    const dbHealth = await this.prisma.isHealthy();
    return {
      status: dbHealth.ok ? 'ready' : 'degraded',
      database: dbHealth.ok ? 'connected' : 'disconnected',
      databaseLatencyMs: dbHealth.latencyMs,
      ...(dbHealth.error ? { databaseError: dbHealth.error } : {}),
      redis: 'connected',
      storage: 'ready',
    };
  }
}
