import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { getRedisConnectionOptions } from '../packages/config/src/index.js';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { recoverExpired, repairQueues } from '../apps/worker/src/reconciler.js';

const workerRequire = createRequire(new URL('../apps/worker/package.json', import.meta.url));
const { Queue } = workerRequire('bullmq');
const { Redis } = workerRequire('ioredis');

const runRealRedis = process.env.RUN_REAL_REDIS_TEST === 'true';

describe('Phase 9: Real Redis Connectivity & BullMQ Queue Recovery', () => {
  it.skipIf(!runRealRedis)(
    '09.5: Verifies Redis PING, pause flag persistence, and repairQueues idempotent BullMQ recovery',
    async () => {
      const conn = getRedisConnectionOptions();
      const redis = new Redis({ ...conn, maxRetriesPerRequest: 2, connectTimeout: 3000 });
      const queue = new Queue('pin-generation', { connection: conn });
      const prisma = new PrismaService();

      try {
        expect(await redis.ping()).toBe('PONG');
        const testKey = `pinpilot:phase9_probe:${randomUUID()}`;
        await redis.set(testKey, 'paused', 'EX', 60);
        expect(await redis.get(testKey)).toBe('paused');
        await redis.del(testKey);

        await prisma.$connect();
        await queue.waitUntilReady();

        const user = await prisma.user.create({
          data: {
            email: `p9-redis-${randomUUID().slice(0, 8)}@pinpilot.test`,
            passwordHash: 'hash',
            fullName: 'Phase 9 Redis User',
          },
        });
        try {
          const recovered = await recoverExpired(prisma as any, new Date(), user.id);
          const repaired = await repairQueues(
            prisma as any,
            { publishing: queue, generation: queue },
            new Date(),
            user.id,
          );
          expect(recovered).toBe(0);
          expect(repaired).toBe(0);

          // Verify real BullMQ enqueue + idempotency across repeated repairQueues calls
          const site = await prisma.website.create({
            data: { userId: user.id, name: 'R9 Site', domain: `r9-${randomUUID().slice(0, 6)}.example`, baseUrl: 'https://r9.example' },
          });
          const niche = await prisma.niche.create({ data: { userId: user.id, name: 'R9 Niche' } });
          const camp = await prisma.campaign.create({
            data: { userId: user.id, websiteId: site.id, nicheId: niche.id, name: 'R9 Camp' },
          });
          const batchId = randomUUID();
          await prisma.generationBatch.create({
            data: {
              id: batchId,
              campaignId: camp.id,
              userId: user.id,
              topicBrief: 'Redis recovery batch',
              destinationUrl: 'https://r9.example/p',
              requestedCount: 1,
              status: 'QUEUED',
              queueJobId: `generate_${batchId}`,
              jobPayload: { batchId, campaignId: camp.id, userId: user.id, requestedCount: 1 },
            },
          });

          const firstRepair = await repairQueues(
            prisma as any,
            { publishing: queue, generation: queue },
            new Date(Date.now() + 5000),
            user.id,
          );
          expect(firstRepair).toBe(1);
          const bullJob = await queue.getJob(`generate_${batchId}`);
          expect(bullJob).not.toBeNull();

          const secondRepair = await repairQueues(
            prisma as any,
            { publishing: queue, generation: queue },
            new Date(Date.now() + 5000),
            user.id,
          );
          expect(secondRepair).toBe(0);
          await bullJob?.remove();
        } finally {
          await prisma.user.delete({ where: { id: user.id } });
        }
      } finally {
        await Promise.allSettled([queue.close(), redis.quit(), prisma.$disconnect()]);
      }
    },
  );
});
