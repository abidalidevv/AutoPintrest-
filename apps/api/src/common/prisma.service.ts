import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@pinpilot/database';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      log:
        process.env.NODE_ENV === 'development'
          ? [
              { emit: 'stdout', level: 'warn' },
              { emit: 'stdout', level: 'error' },
            ]
          : [{ emit: 'stdout', level: 'error' }],
    });
  }

  async onModuleInit(): Promise<void> {
    this.logger.log('Connecting to PostgreSQL database via Prisma...');
    try {
      await this.$connect();
      this.logger.log('Successfully connected to PostgreSQL database.');
    } catch (error) {
      this.logger.error('Failed to connect to PostgreSQL database on startup', error);
      throw error;
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.logger.log('Disconnecting from PostgreSQL database...');
    await this.$disconnect();
    this.logger.log('Successfully disconnected from PostgreSQL database.');
  }

  /**
   * Health check query to verify database connectivity and measure latency
   */
  async isHealthy(): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
    const start = performance.now();
    try {
      await this.$queryRaw`SELECT 1`;
      const latencyMs = Math.round((performance.now() - start) * 100) / 100;
      return { ok: true, latencyMs };
    } catch (err: unknown) {
      const latencyMs = Math.round((performance.now() - start) * 100) / 100;
      const errorMessage = err instanceof Error ? err.message : String(err);
      this.logger.error(`Database health check failed (${latencyMs}ms): ${errorMessage}`);
      return { ok: false, latencyMs, error: errorMessage };
    }
  }
}
