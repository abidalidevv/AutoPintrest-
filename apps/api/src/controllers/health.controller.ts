import { Controller, Get, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { PrismaService } from '../common/prisma.service.js';
import { getSharedRedis } from '../common/redis.service.js';

@ApiTags('Operations')
@Controller('health')
export class HealthController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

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
    let redisOk = false;
    try {
      const redis = await getSharedRedis();
      redisOk = redis ? (await redis.ping()) === 'PONG' : false;
    } catch {
      redisOk = false;
    }
    const allOk = dbHealth.ok && (process.env.NODE_ENV === 'test' || redisOk);
    return {
      status: allOk ? 'ready' : 'degraded',
      database: dbHealth.ok ? 'connected' : 'disconnected',
      databaseLatencyMs: dbHealth.latencyMs,
      ...(dbHealth.error ? { databaseError: dbHealth.error } : {}),
      redis: redisOk ? 'connected' : 'disconnected',
      storage: 'ready',
    };
  }
}
