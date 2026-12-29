import { assertRenderDigest, verifyPublicImage } from '@pinpilot/pin-render';
import { resolvePinReadRoot } from '@pinpilot/config';
import { claimReservation, markSending, finishDelivery } from '@pinpilot/database';
import { slotProblem } from '@pinpilot/integrations';
import { allowsLiveDelivery } from '@pinpilot/config';
import { Worker, Job, DelayedError } from 'bullmq';
import { prisma, pinterestToken, PinStatus, JobStatus, AccessTier, approvalHash, completeSimulation, releaseUnsent, requireReconnect, stillAuthorized } from '@pinpilot/database';
import { canDispatch, deliveryPolicy } from '@pinpilot/shared';
import { resolvePinterestToken, PinterestClient, PinterestApiError, globalCircuitBreaker, type CircuitStatus } from '@pinpilot/integrations';
import { buildTrackedUrl } from '@pinpilot/analytics';
import { getRedisConnection, getSharedWorkerRedis } from './generation-processor.js';

export const PUBLISHING_QUEUE_NAME = 'pin-publishing';

export interface PublishingJobData {
  pinId: string;
  userId: string;
  accountId: string;
  boardId: string;
  creativeId: string;
}

export class PublishingProcessor {
  private worker?: Worker;

  start(): Worker {
    console.log(`[PublishingWorker] Starting BullMQ consumer on queue: '${PUBLISHING_QUEUE_NAME}'...`);

    if (process.env.NODE_ENV !== 'test') {
      void getSharedWorkerRedis().then((redis) => {
        if (!redis) return;
        globalCircuitBreaker.attachSyncAdapter({
          publish: async (key: string, status: CircuitStatus) => {
            await redis.set(`pinpilot:circuit:${key}`, JSON.stringify(status), 'EX', 900);
          },
          read: async (key: string) => {
            const raw = await redis.get(`pinpilot:circuit:${key}`);
            return raw ? (JSON.parse(raw) as CircuitStatus) : null;
          },
          remove: async (key: string) => {
            await redis.del(`pinpilot:circuit:${key}`);
          },
        });
      }).catch(() => {});
    }

    this.worker = new Worker<PublishingJobData>(
      PUBLISHING_QUEUE_NAME,
      async (job: Job<PublishingJobData>, token?: string) => {
        return await this.processPublishJob(job, token);
      },
      {
        connection: getRedisConnection(),
        concurrency: 5, // Concurrent dispatches across scheduled pins
      },
    );

    this.worker.on('completed', (job) => {
      console.log(`[PublishingWorker] Job ${job.id} completed: Pin ${job.data.pinId} processed. Check the stored delivery status.`);
    });

    this.worker.on('failed', (job, err) => {
      console.error(`[PublishingWorker] Job ${job?.id} failed: Pin ${job?.data?.pinId}. Error: ${err.message}`);
    });

    return this.worker;
  }

  async stop(): Promise<void> {
    if (this.worker) {
      console.log('[PublishingWorker] Stopping BullMQ publishing worker...');
      await this.worker.close();
      this.worker = undefined;
    }
  }

  private async policy() {
    if (process.env.NODE_ENV === 'test') return { paused: false, dry: true };
    return deliveryPolicy(await getSharedWorkerRedis().catch(() => null));
  }

  private async defer(job: Job<PublishingJobData>, token?: string): Promise<never> {
    await job.moveToDelayed(Date.now() + 60_000, token);
    throw new DelayedError();
  }

  private async processPublishJob(job: Job<PublishingJobData>, token?: string) {
    const { pinId, userId, accountId } = job.data;
    const startTime = Date.now();
    const initialPolicy = await this.policy();
    if (initialPolicy.paused) return this.defer(job, token);
    const policyDry = initialPolicy.dry || !await allowsLiveDelivery();

    const pin = await prisma.pin.findUnique({
      where: { id: pinId },
      include: {
        account: {
          include: { token: true },
        },
        board: true,
        creative: { include: { mediaAssets: { select: { publicUrl: true, sha256Hash: true, fileSize: true } }, campaign: { include: { website: { select: { baseUrl: true } } } } } },
        scheduledJob: true,
      },
    });

    if (!pin) {
      console.warn(`[PublishingWorker] Pin ${pinId} not found in database. Skipping.`);
      return;
    }

    const dry = !!pin.scheduledJob?.simulationId || policyDry || pin.account.simulated !== false;
    if (pin.status === PinStatus.PUBLISHED) {
      console.log(`[PublishingWorker] Pin ${pinId} already published. Skipping.`);
      return;
    }

    if (pin.account.isActive && !pin.creative.campaign.isActive && pin.status === PinStatus.SCHEDULED) {
      return this.defer(job, token);
    }
    if (!canDispatch(pin, userId) || pin.scheduledJob?.approvalHash !== approvalHash(pin) || pin.accountId !== accountId || pin.boardId !== job.data.boardId ||
        pin.creativeId !== job.data.creativeId || pin.scheduledJob?.status !== JobStatus.PENDING ||
        (!pin.scheduledJob.queueJobId || pin.scheduledJob.queueJobId !== job.id)) {
      console.warn('[PublishingWorker] Ignoring inactive, cancelled or obsolete delivery.');
      return;
    }

    // Queue delay alone is insufficient after recovery or a clock change.
    if (!pin.scheduledJob.retryCount && pin.scheduledJob.runAt.getTime() !== pin.scheduledFor.getTime()) {
      console.warn('[PublishingWorker] Reservation time differs from the reviewed slot.');
      return;
    }
    if (pin.scheduledJob.runAt.getTime() > Date.now()) {
      await job.moveToDelayed(pin.scheduledJob.runAt.getTime(), token);
      throw new DelayedError();
    }

    // Circuit breaker check (sync cross-process Redis state first)
    await globalCircuitBreaker.syncFromStore(accountId);
    const circuit = globalCircuitBreaker.canExecute(accountId);
    if (!circuit.allowed) {
      console.warn(`[PublishingWorker] Circuit breaker open for account ${accountId}: ${circuit.reason}`);
      await prisma.pin.update({
        where: { id: pinId, status: pin.status, scheduledJob: { status: JobStatus.PENDING, approvalHash: pin.scheduledJob.approvalHash } },
        data: {
          status: PinStatus.RATE_LIMITED,
          lastError: `Circuit breaker active: ${circuit.reason}`,
        },
      });
      return this.defer(job, token);
    }

    let imageUrl = '';
    if (!dry) {
      try {
        const verified = await verifyPublicImage(pin.creative.imageUrl, resolvePinReadRoot(pin.creative.imageUrl));
        assertRenderDigest(pin.creative.imageUrl, pin.creative.mediaAssets, verified);
        imageUrl = verified.imageUrl;
      }
      catch {
        console.warn('[PublishingWorker] Public image verification failed. Recheck hosting before release.');
        return this.defer(job, token);
      }
    }
    const claim = await claimReservation(prisma, userId, pin.scheduledJob, slotProblem, false);
    if (!claim.lockedBy) return this.defer(job, token);
    const { lockedBy } = claim;

    // A simulation needs a linked account but must never refresh remote credentials.
    const tokenRecord = pin.account.token;
    let accessToken = '';
    try {
      if (!tokenRecord) throw new Error('Missing token');
      if (!dry) accessToken = await pinterestToken(prisma, accountId, resolvePinterestToken);
    } catch {
      await requireReconnect(prisma, pin.scheduledJob, lockedBy);
      throw new Error('Reconnect Pinterest before scheduling again.');
    }


    // Call Pinterest API v5
    let externalPinId: string;
    let externalPinUrl: string;

    const localOptIn = await allowsLiveDelivery();
    const finalPolicy = await this.policy();
    if (finalPolicy.paused || !await stillAuthorized(prisma, pin, userId, lockedBy)) {
      await releaseUnsent(prisma, pinId, lockedBy, userId);
      return this.defer(job, token);
    }
    if (dry || accessToken.startsWith('mock_') || finalPolicy.dry || !localOptIn) {
      const durationMs = Date.now() - startTime;
      await completeSimulation(prisma, pinId, durationMs, lockedBy, userId);
      return { success: true, pinId, status: PinStatus.DRY_RUN_READY, accessTier: pin.account.accessTier, durationMs };
    }
    await markSending(prisma, pinId, lockedBy);
    try {
      const client = new PinterestClient(accessToken);
      const trackedLink = buildTrackedUrl(pin.creative.destinationUrl, {
        source: 'pinterest',
        medium: 'organic',
        campaign: pin.creative.campaignId,
        content: pin.creativeId,
      });

      const pinRes = await client.createPin({
        board_id: pin.board.externalBoardId,
        title: pin.creative.title.slice(0, 100),
        description: pin.creative.description.slice(0, 500),
        link: trackedLink,
        alt_text: pin.creative.altText || undefined,
        media_source: {
          source_type: 'image_url',
          url: imageUrl,
        },
      });
      if (typeof pinRes?.id !== 'string' || !pinRes.id.trim() || pinRes.id.startsWith('mock')) {
        throw new Error('Missing Pinterest receipt. Check the account before retrying.');
      }
      externalPinId = pinRes.id;
      externalPinUrl = `https://www.pinterest.com/pin/${pinRes.id}/`;
      globalCircuitBreaker.recordSuccess(accountId);
    } catch (err: any) {
      const durationMs = Date.now() - startTime;
      globalCircuitBreaker.recordFailure(err?.statusCode || 500, err.message, pin.accountId);
      const targetStatus = await finishDelivery(prisma, userId, pinId, lockedBy, durationMs, {
        httpStatus: err instanceof PinterestApiError ? err.statusCode : undefined,
        retryAfterMs: err instanceof PinterestApiError ? err.retryAfterMs : undefined,
      });
      return { success: false, pinId, status: targetStatus };
    }

    const durationMs = Date.now() - startTime;

    await finishDelivery(prisma, userId, pinId, lockedBy, durationMs, { externalPinId, externalPinUrl, worker: true });

    console.log(`[PublishingWorker] Pin ${pinId} published in ${durationMs}ms (Pinterest ID: ${externalPinId}).`);
  }
}
