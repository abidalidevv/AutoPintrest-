import { drainArticleEvents } from '@pinpilot/database';
import { randomUUID } from 'node:crypto';
import { Queue } from 'bullmq';
import { prisma, PrismaClient, lockOwner } from '@pinpilot/database';
import { getRedisConnectionOptions } from '@pinpilot/config';

type Queues = { publishing: Pick<Queue, 'getJob' | 'add'>; generation: Pick<Queue, 'getJob' | 'add'> };

async function ensureJob(queue: Queues['publishing'], name: string, jobId: string, data: object, delay = 0) {
  const found = await queue.getJob(jobId);
  if (found) {
    const state = await found.getState?.();
    if (state !== 'completed' && state !== 'failed') return 0;
    await found.remove();
  }
  await queue.add(name, data, { jobId, delay, removeOnComplete: 500, removeOnFail: 500 });
  return 1;
}

export async function recoverExpired(db: PrismaClient, now: Date, userId?: string) {
  let count = 0;
  const jobs = await db.scheduledJob.findMany({
    where: { ...(userId ? { pin: { account: { userId } } } : {}), status: 'LOCKED', leaseUntil: { lte: now } },
    take: 100,
    orderBy: { leaseUntil: 'asc' },
    include: { pin: { select: { account: { select: { userId: true } } } } },
  });
  for (const job of jobs) {
    count += await db.$transaction(async (tx) => {
      await lockOwner(tx, job.pin.account.userId);
      const uncertain = !!job.sendStartedAt;
      const changed = await tx.scheduledJob.updateMany({
        where: {
          id: job.id,
          lockedBy: job.lockedBy,
          status: 'LOCKED',
          leaseUntil: { lte: now },
          sendStartedAt: job.sendStartedAt,
          pin: { status: 'PROCESSING', externalPinId: null },
        },
        data: {
          status: uncertain ? 'FAILED' : 'PENDING',
          leaseUntil: null,
          lockedAt: null,
          lockedBy: null,
          queueCheckAt: now,
          ...(!uncertain && job.queueJobId ? { queueJobId: 'publish_' + randomUUID() } : {}),
        },
      });
      if (!changed.count) return 0;
      await tx.pin.update({
        where: { id: job.pinId, status: 'PROCESSING' },
        data: uncertain
          ? { status: 'NEEDS_ATTENTION', lastError: 'Delivery unconfirmed. Check Pinterest for a receipt.' }
          : {
              status: 'SCHEDULED',
              capacityAt: job.runAt,
              lastError: job.queueJobId ? null : 'Interrupted before send. Use Publish Now to retry.',
            },
      });
      return 1;
    });
  }
  const batches = await db.generationBatch.findMany({
    where: { userId, status: 'PROCESSING', leaseUntil: { lte: now } },
    orderBy: { leaseUntil: 'asc' },
    take: 100,
  });
  for (const batch of batches) {
    const changed = await db.generationBatch.updateMany({
      where: { id: batch.id, status: 'PROCESSING', leaseOwner: batch.leaseOwner, leaseUntil: { lte: now } },
      data: {
        leaseUntil: null,
        leaseOwner: null,
        ...(batch.jobPayload
          ? {
              status: 'QUEUED',
              queueCheckAt: now,
              queueJobId: 'generate_' + randomUUID(),
            }
          : { status: 'FAILED', errorDetails: 'Missing original generation request. Review partial output.' }),
      },
    });
    count += changed.count;
  }
  return count;
}

export async function repairQueues(db: PrismaClient, queues: Queues, now: Date, userId?: string) {
  const due = { OR: [{ queueCheckAt: null }, { queueCheckAt: { lte: now } }] };
  const orderBy = [{ queueCheckAt: { sort: 'asc' as const, nulls: 'first' as const } }, { id: 'asc' as const }];
  const jobs = await db.scheduledJob.findMany({
    where: {
      ...due,
      status: 'PENDING',
      queueJobId: { not: null },
      approvalHash: { not: null },
      sendStartedAt: null,
      pin: { ...(userId ? { account: { userId } } : {}), status: { in: ['SCHEDULED', 'RETRY_WAIT', 'RATE_LIMITED'] }, externalPinId: null },
    },
    include: { pin: { include: { account: { select: { userId: true } } } } },
    orderBy,
    take: 100,
  });
  let count = 0;
  const next = new Date(+now + 120000);
  for (const job of jobs) {
    const changed = await db.scheduledJob.updateMany({
      where: { id: job.id, status: 'PENDING', queueJobId: job.queueJobId, queueCheckAt: job.queueCheckAt },
      data: { queueCheckAt: next },
    });
    if (!changed.count) continue;
    const { accountId, boardId, creativeId, account } = job.pin;
    count += await ensureJob(
      queues.publishing,
      'publish-pin',
      job.queueJobId!,
      { pinId: job.pinId, userId: account.userId, accountId, boardId, creativeId },
      Math.max(0, +job.runAt - Date.now()),
    );
  }
  const batches = await db.generationBatch.findMany({
    where: { ...due, userId, status: 'QUEUED', queueJobId: { not: null } },
    orderBy,
    take: 100,
    select: { id: true, queueJobId: true, queueCheckAt: true, jobPayload: true },
  });
  for (const batch of batches) {
    if (!batch.jobPayload || typeof batch.jobPayload !== 'object') continue;
    const changed = await db.generationBatch.updateMany({
      where: { id: batch.id, status: 'QUEUED', queueJobId: batch.queueJobId, queueCheckAt: batch.queueCheckAt },
      data: { queueCheckAt: next },
    });
    if (changed.count)
      count += await ensureJob(queues.generation, 'generate-batch', batch.queueJobId!, batch.jobPayload);
  }
  const dueRegens = await db.pinCreative.findMany({
    where: {
      status: 'REGENERATE_REQUIRED',
      ...(userId ? { campaign: { userId } } : {}),
    },
    orderBy: { updatedAt: 'asc' },
    take: 25,
    select: { id: true },
  });
  for (const item of dueRegens) {
    count += await ensureJob(queues.generation, 'regenerate-creative', `regen_${item.id}`, { creativeId: item.id });
  }
  return count;
}

let sharedReconcileQueues: { publishing: Queue; generation: Queue } | null = null;

export async function closeReconcilerQueues(): Promise<void> {
  if (!sharedReconcileQueues) return;
  const current = sharedReconcileQueues;
  sharedReconcileQueues = null;
  await Promise.allSettled([current.publishing.close(), current.generation.close()]);
}

export async function reconcileOrphanedJobs(): Promise<number> {
  if (process.env.NODE_ENV === 'test') return 0;
  let count = 0;
  const now = new Date();
  try {
    count = await recoverExpired(prisma, now);
    count += await drainArticleEvents(prisma);
    if (!sharedReconcileQueues) {
      const connection = {
        ...getRedisConnectionOptions(),
        maxRetriesPerRequest: 1,
        connectTimeout: 2000,
        commandTimeout: 3000,
        retryStrategy: (times: number) => Math.min(times * 500, 3000),
      };
      sharedReconcileQueues = {
        publishing: new Queue('pin-publishing', { connection }),
        generation: new Queue('pin-generation', { connection }),
      };
    }
    await Promise.all([
      sharedReconcileQueues.publishing.waitUntilReady(),
      sharedReconcileQueues.generation.waitUntilReady(),
    ]);
    count += await repairQueues(prisma, sharedReconcileQueues, now);
  } catch {
    await closeReconcilerQueues();
    console.warn('[Worker] Recovery incomplete. Will retry on the next sweep.');
  }
  return count;
}
