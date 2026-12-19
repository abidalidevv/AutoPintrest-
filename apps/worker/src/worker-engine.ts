import {
  PinDispatcher,
  globalCircuitBreaker,
  globalIdempotencyStore,
  JobReconciler,
  RecoverableJob,
  planAutopilotRoundRobin,
} from '@pinpilot/integrations';
import { prisma, PinStatus, JobStatus, ApprovalMode } from '@pinpilot/database';
import { Queue } from 'bullmq';
import { DEMO_SCHEDULED_PINS, ScheduledPinDto } from '@pinpilot/shared';
import { getRedisConnection, getSharedWorkerRedis } from './generation-processor.js';
import { PUBLISHING_QUEUE_NAME } from './publishing-processor.js';
import { reconcileOrphanedJobs } from './reconciler.js';

export interface WorkerConfig {
  pollIntervalMs?: number; // Default 10 seconds
  reconcileIntervalMs?: number; // Default 5 minutes
  autopilotIntervalMs?: number; // Default 60 seconds
  dryRunMode?: boolean; // Default true in dev
}

export class WorkerEngine {
  private isRunning = false;
  private pollTimer?: NodeJS.Timeout;
  private reconcileTimer?: NodeJS.Timeout;
  private autopilotTimer?: NodeJS.Timeout;
  private autopilotQueue?: Queue;
  private dispatcher: PinDispatcher;
  private reconciler: JobReconciler;
  private inMemoryQueue: ScheduledPinDto[] =
    process.env.ENABLE_DEMO_WORKER_PINS === 'true' ? [...DEMO_SCHEDULED_PINS] : [];

  constructor(private config: WorkerConfig = {}) {
    this.dispatcher = new PinDispatcher(globalCircuitBreaker, globalIdempotencyStore);
    this.reconciler = new JobReconciler(globalIdempotencyStore);
  }

  async start(): Promise<void> {
    if (this.isRunning) return;
    this.isRunning = true;

    console.log('[Worker Engine] Initializing resilient background queue daemon...');

    // 1. Initial startup reconciliation
    await this.runReconciliation();

    // 2. Start queue polling loop (handles publishing & ingestion jobs)
    const pollInterval = this.config.pollIntervalMs ?? 10000;
    this.pollTimer = setInterval(() => {
      this.processScheduledDispatches().catch((err) => {
        console.error('[Worker Engine] Error in dispatch loop:', err.message);
      });
    }, pollInterval);

    // 3. Start periodic crash recovery check (every 5 min)
    const reconcileInterval = this.config.reconcileIntervalMs ?? 300000;
    this.reconcileTimer = setInterval(() => {
      this.runReconciliation().catch((err) => {
        console.error('[Worker Engine] Error in periodic reconciliation:', err.message);
      });
    }, reconcileInterval);

    // 4. Start periodic Autopilot Round-Robin dispatch sweep (every 60s in live daemon)
    if (process.env.NODE_ENV !== 'test') {
      const autopilotInterval = this.config.autopilotIntervalMs ?? 60000;
      this.autopilotTimer = setInterval(() => {
        this.runAutopilotSweep().catch((err) => {
          console.error('[Worker Engine] Error in Autopilot sweep:', err.message);
        });
      }, autopilotInterval);
    }

    console.log(`[Worker Engine] Daemon running. Polling queue every ${pollInterval / 1000}s, health audit every ${reconcileInterval / 1000}s.`);
  }

  async stop(): Promise<void> {
    this.isRunning = false;
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.reconcileTimer) clearInterval(this.reconcileTimer);
    if (this.autopilotTimer) clearInterval(this.autopilotTimer);
    if (this.autopilotQueue) {
      await this.autopilotQueue.close().catch(() => {});
      this.autopilotQueue = undefined;
    }
    console.log('[Worker Engine] Daemon stopped cleanly.');
  }

  async runAutopilotSweep(): Promise<number> {
    const redis = await getSharedWorkerRedis().catch(() => null);
    if (redis) {
      const paused = await redis.get('pinpilot:publishing_paused').catch(() => null);
      if (paused === 'true') return 0;
    }

    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const accounts = await prisma.pinterestAccount.findMany({
      where: { isActive: true },
      include: {
        boards: { where: { isSyncActive: true }, orderBy: { createdAt: 'asc' } },
        pins: {
          where: { createdAt: { gte: since24h }, status: { not: PinStatus.CANCELLED } },
          include: { creative: { select: { destinationUrl: true } } },
        },
      },
    });
    const usableAccounts = accounts.filter((a) => a.boards.length > 0);
    if (usableAccounts.length === 0) return 0;

    const approvedCreatives = await prisma.pinCreative.findMany({
      where: {
        status: PinStatus.APPROVED,
        campaign: { isActive: true, approvalMode: ApprovalMode.FULL_WORKFLOW },
        pins: { none: {} },
      },
      include: {
        campaign: {
          select: {
            id: true,
            userId: true,
            websiteId: true,
            dailyPinCap: true,
            boardMappings: { select: { boardId: true }, orderBy: { isDefault: 'desc' }, take: 1 },
          },
        },
      },
      take: 150,
    });
    if (approvedCreatives.length === 0) return 0;

    const plan = planAutopilotRoundRobin(
      approvedCreatives.map((c) => ({
        id: c.id,
        campaignId: c.campaignId,
        userId: c.campaign.userId,
        websiteId: c.campaign.websiteId,
        destinationUrl: c.destinationUrl,
        boardId: c.campaign.boardMappings[0]?.boardId || null,
        dailyCap: c.campaign.dailyPinCap,
      })),
      usableAccounts.map((a) => ({
        accountId: a.id,
        userId: a.userId,
        defaultBoardId: a.boards[0]!.id,
        boardIds: a.boards.map((b) => b.id),
        pinsScheduledLast24h: a.pins.length,
        dailySafeCap: 15,
        recentDestinationUrls24h: a.pins.map((p) => p.creative.destinationUrl).filter(Boolean),
      })),
    );
    if (plan.assignments.length === 0) return 0;

    if (!this.autopilotQueue) {
      this.autopilotQueue = new Queue(PUBLISHING_QUEUE_NAME, { connection: getRedisConnection() });
    }

    const bulkJobs: Array<{ name: string; data: any; opts: any; jobRecordId: string }> = [];
    const creativeIds: string[] = [];

    for (const item of plan.assignments) {
      const idempotencyKey = `pinpilot:${item.accountId}:${item.boardId}:${item.creativeId}`;
      const { pin, job } = await prisma.$transaction(async (tx) => {
        const upsertedPin = await tx.pin.upsert({
          where: { idempotencyKey },
          create: {
            creativeId: item.creativeId,
            accountId: item.accountId,
            boardId: item.boardId,
            status: PinStatus.SCHEDULED,
            idempotencyKey,
            scheduledFor: item.scheduledFor,
          },
          update: { status: PinStatus.SCHEDULED, scheduledFor: item.scheduledFor, lastError: null },
        });
        const upsertedJob = await tx.scheduledJob.upsert({
          where: { pinId: upsertedPin.id },
          create: { pinId: upsertedPin.id, runAt: item.scheduledFor, status: JobStatus.PENDING },
          update: { runAt: item.scheduledFor, status: JobStatus.PENDING },
        });
        return { pin: upsertedPin, job: upsertedJob };
      });
      creativeIds.push(item.creativeId);
      bulkJobs.push({
        name: 'publish-pin',
        data: {
          pinId: pin.id,
          userId: item.userId,
          accountId: item.accountId,
          boardId: item.boardId,
          creativeId: item.creativeId,
        },
        opts: { delay: item.delayMs, jobId: `publish_${pin.id}`, removeOnComplete: 500, removeOnFail: 500 },
        jobRecordId: job.id,
      });
    }

    if (creativeIds.length > 0) {
      await prisma.pinCreative.updateMany({ where: { id: { in: creativeIds } }, data: { status: PinStatus.SCHEDULED } });
    }
    if (bulkJobs.length > 0) {
      const added = await this.autopilotQueue.addBulk(bulkJobs.map((j) => ({ name: j.name, data: j.data, opts: j.opts })));
      await Promise.all(
        bulkJobs.map((entry, idx) =>
          prisma.scheduledJob.update({
            where: { id: entry.jobRecordId },
            data: { queueJobId: added[idx]?.id || entry.opts.jobId },
          }),
        ),
      );
      console.log(`[Worker Autopilot] Round-robin scheduled ${bulkJobs.length} pin(s) across domains.`);
    }

    return bulkJobs.length;
  }

  async runReconciliation(): Promise<number> {
    const dbRecovered = await reconcileOrphanedJobs();
    const now = new Date();
    const sampleJobs: RecoverableJob[] = [];
    const report = this.reconciler.reconcile(sampleJobs, now);
    if (report.scanned > 0) {
      console.log(`[Worker Reconciler] ${report.scanned} stuck jobs inspected: ${report.recoveredToPublished} published, ${report.requeued} requeued, ${report.markedFailed} failed.`);
    }
    return dbRecovered + report.recoveredToPublished + report.requeued;
  }

  async processScheduledDispatches(): Promise<number> {
    const now = new Date();
    let processedCount = 0;

    for (const pin of this.inMemoryQueue) {
      if (pin.status !== 'SCHEDULED') continue;

      const scheduledTime = new Date(pin.scheduledFor);
      if (scheduledTime <= now) {
        pin.status = 'PUBLISHING' as any;

        const result = await this.dispatcher.dispatch({
          creativeId: pin.creativeId,
          accountId: pin.accountId,
          boardId: pin.boardId,
          title: pin.creative?.title || 'Pin Title',
          description: pin.creative?.description || 'Pin Description',
          link: pin.creative?.destinationUrl || 'https://example.com',
          imageUrl: pin.creative?.imageUrl || 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1',
          altText: pin.creative?.altText ?? undefined,
          dryRun: this.config.dryRunMode ?? true,
        });

        if (result.success) {
          pin.status = 'PUBLISHED' as any;
          pin.publishedAt = new Date().toISOString();
          pin.externalPinId = result.pinId;
          processedCount++;
          console.log(`[Worker Engine] Published pin [${pin.id}] -> Result: ${result.status} (ID: ${result.pinId})`);
        } else {
          pin.status = 'FAILED' as any;
          pin.lastError = result.error || 'Unknown dispatch error';
          console.error(`[Worker Engine] Publish failed for [${pin.id}]: ${result.error}`);
        }
      }
    }

    return processedCount;
  }

  getStatus() {
    return {
      isRunning: this.isRunning,
      queueLength: this.inMemoryQueue.length,
      pendingCount: this.inMemoryQueue.filter((p) => p.status === 'SCHEDULED').length,
      publishedCount: this.inMemoryQueue.filter((p) => p.status === 'PUBLISHED').length,
    };
  }
}
