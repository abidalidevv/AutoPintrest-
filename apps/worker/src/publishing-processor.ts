import { Worker, Job } from 'bullmq';
import crypto from 'node:crypto';
import { prisma, PinStatus, JobStatus, AccessTier } from '@pinpilot/database';
import { EncryptionService } from '@pinpilot/shared';
import { PinterestClient, PinterestApiError, globalCircuitBreaker, type CircuitStatus } from '@pinpilot/integrations';
import { buildTrackedUrl } from '@pinpilot/analytics';
import { getRedisConnection, getSharedWorkerRedis } from './generation-processor.js';

export const PUBLISHING_QUEUE_NAME = 'pin-publishing';
const PUBLISHING_PAUSED_REDIS_KEY = 'pinpilot:publishing_paused';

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
      async (job: Job<PublishingJobData>) => {
        return await this.processPublishJob(job);
      },
      {
        connection: getRedisConnection(),
        concurrency: 5, // Concurrent dispatches across scheduled pins
      },
    );

    this.worker.on('completed', (job) => {
      console.log(`[PublishingWorker] Job ${job.id} completed: Pin ${job.data.pinId} published successfully.`);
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

  private resolveImageUrl(rawUrl: string): string {
    const r2Public = (process.env.R2_PUBLIC_URL || '').trim();
    const publicAssetBaseUrl =
      r2Public && /^https?:\/\//i.test(r2Public)
        ? r2Public
        : process.env.PUBLIC_ASSET_BASE_URL;
    let targetUrl = rawUrl;
    if (rawUrl.startsWith('/') || !rawUrl.startsWith('http')) {
      const base = publicAssetBaseUrl || process.env.API_URL || 'http://127.0.0.1:4000';
      if (base === r2Public && rawUrl.startsWith('/uploads/')) {
        targetUrl = `${base.replace(/\/+$/, '')}/${rawUrl.replace(/^\/uploads\//, '')}`;
      } else {
        targetUrl = `${base.replace(/\/+$/, '')}/${rawUrl.replace(/^\/+/, '')}`;
      }
    }

    try {
      const parsed = new URL(targetUrl);
      const host = parsed.hostname.toLowerCase();
      const isLocal =
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host.startsWith('192.168.') ||
        host.startsWith('10.');

      if (isLocal) {
        if (publicAssetBaseUrl && !publicAssetBaseUrl.includes('localhost') && !publicAssetBaseUrl.includes('127.0.0.1')) {
          const publicParsed = new URL(publicAssetBaseUrl);
          parsed.protocol = publicParsed.protocol;
          parsed.host = publicParsed.host;
          return parsed.toString();
        }
        if (process.env.NODE_ENV === 'test' || process.env.PINTEREST_DRY_RUN === 'true') {
          return 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1';
        }
      }
      return targetUrl;
    } catch {
      return targetUrl;
    }
  }

  private async isGloballyPaused(): Promise<boolean> {
    if (process.env.NODE_ENV === 'test') return false;
    try {
      const redis = await getSharedWorkerRedis();
      return redis ? (await redis.get(PUBLISHING_PAUSED_REDIS_KEY)) === 'true' : false;
    } catch {
      return false;
    }
  }

  private async processPublishJob(job: Job<PublishingJobData>) {
    const { pinId, userId, accountId } = job.data;
    const startTime = Date.now();

    if (await this.isGloballyPaused()) {
      console.warn(`[PublishingWorker] Global publishing PAUSED — delaying job for Pin ${pinId}.`);
      throw new Error('Global publishing paused by operator');
    }

    const pin = await prisma.pin.findUnique({
      where: { id: pinId },
      include: {
        account: {
          include: { token: true },
        },
        board: true,
        creative: true,
        scheduledJob: true,
      },
    });

    if (!pin) {
      console.warn(`[PublishingWorker] Pin ${pinId} not found in database. Skipping.`);
      return;
    }

    if (pin.status === PinStatus.PUBLISHED) {
      console.log(`[PublishingWorker] Pin ${pinId} already published. Skipping.`);
      return;
    }

    if (pin.status === PinStatus.CANCELLED) {
      console.log(`[PublishingWorker] Pin ${pinId} was cancelled by user. Skipping.`);
      return;
    }

    // Circuit breaker check (sync cross-process Redis state first)
    await globalCircuitBreaker.syncFromStore(accountId);
    const circuit = globalCircuitBreaker.canExecute(accountId);
    if (!circuit.allowed) {
      console.warn(`[PublishingWorker] Circuit breaker open for account ${accountId}: ${circuit.reason}`);
      await prisma.pin.update({
        where: { id: pinId },
        data: {
          status: PinStatus.RATE_LIMITED,
          lastError: `Circuit breaker active: ${circuit.reason}`,
        },
      });
      throw new Error(`Circuit breaker open: ${circuit.reason}`);
    }

    // Mark as PROCESSING
    await prisma.$transaction(async (tx) => {
      await tx.pin.update({
        where: { id: pinId },
        data: { status: PinStatus.PROCESSING },
      });
      if (pin.scheduledJob) {
        await tx.scheduledJob.update({
          where: { id: pin.scheduledJob.id },
          data: {
            status: JobStatus.LOCKED,
            lockedAt: new Date(),
            lockedBy: `worker-${job.id}`,
            attempts: { increment: 1 },
          },
        });
      }
    });

    // Decrypt access token
    const tokenRecord = pin.account.token;
    if (!tokenRecord) {
      const err = new Error('No encrypted token record found for Pinterest account.');
      await prisma.pin.update({
        where: { id: pinId },
        data: { status: PinStatus.AUTH_REQUIRED, lastError: err.message },
      });
      throw err;
    }

    let accessToken = EncryptionService.decrypt({
      ciphertext: tokenRecord.encryptedAccessToken,
      iv: tokenRecord.iv,
      tag: tokenRecord.tag,
      keyVersion: tokenRecord.keyVersion,
    });

    // Check expiry & auto-refresh if needed
    const now = Date.now();
    if (tokenRecord.expiresAt && tokenRecord.expiresAt.getTime() - now < 3600 * 1000 && tokenRecord.encryptedRefreshToken) {
      try {
        const refreshToken = EncryptionService.decrypt({
          ciphertext: tokenRecord.encryptedRefreshToken,
          iv: tokenRecord.iv,
          tag: tokenRecord.tag,
          keyVersion: tokenRecord.keyVersion,
        });
        const appId = process.env.PINTEREST_APP_ID || 'dummy-pinterest-app-id';
        const appSecret = process.env.PINTEREST_APP_SECRET || 'dummy-pinterest-app-secret';

        if (refreshToken.startsWith('mock_')) {
          accessToken = `mock_ptr_access_refreshed_${crypto.randomBytes(8).toString('hex')}`;
        } else {
          const refreshed = await PinterestClient.refreshAccessToken(appId, appSecret, refreshToken);
          accessToken = refreshed.access_token;
        }

        const encryptedNew = EncryptionService.encrypt(accessToken);
        await prisma.encryptedToken.update({
          where: { pinterestAccountId: accountId },
          data: {
            encryptedAccessToken: encryptedNew.ciphertext,
            iv: encryptedNew.iv,
            tag: encryptedNew.tag,
            keyVersion: encryptedNew.keyVersion,
            expiresAt: new Date(Date.now() + 2592000 * 1000),
          },
        });
      } catch (refreshErr: any) {
        console.warn(`[PublishingWorker] Token refresh failed for account ${accountId}: ${refreshErr.message}`);
      }
    }

    // Resolve Image URL
    const imageUrl = this.resolveImageUrl(pin.creative.imageUrl);

    // Call Pinterest API v5
    let externalPinId: string;
    let externalPinUrl: string;

    try {
      const isDryRun = process.env.PINTEREST_DRY_RUN === 'true';

      if (isDryRun || accessToken.startsWith('mock_')) {
        externalPinId = `mock_ptr_pin_${crypto.randomBytes(8).toString('hex')}`;
        externalPinUrl = `https://www.pinterest.com/pin/${externalPinId}/`;
        globalCircuitBreaker.recordSuccess(accountId);
      } else {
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
        externalPinId = pinRes.id;
        externalPinUrl = `https://www.pinterest.com/pin/${pinRes.id}/`;
        globalCircuitBreaker.recordSuccess(accountId);
      }
    } catch (err: any) {
      const durationMs = Date.now() - startTime;
      const isRateLimit = err instanceof PinterestApiError && err.statusCode === 429;
      const isAuthError = err instanceof PinterestApiError && err.statusCode === 401;

      globalCircuitBreaker.recordFailure(err?.statusCode || 500, err.message, accountId);

      const targetStatus = isRateLimit
        ? PinStatus.RATE_LIMITED
        : isAuthError
        ? PinStatus.AUTH_REQUIRED
        : PinStatus.FAILED;

      await prisma.$transaction(async (tx) => {
        await tx.pin.update({
          where: { id: pinId },
          data: { status: targetStatus, lastError: err.message },
        });

        if (pin.scheduledJob) {
          await tx.scheduledJob.update({
            where: { id: pin.scheduledJob.id },
            data: { status: JobStatus.FAILED },
          });

          await tx.jobAttempt.create({
            data: {
              jobId: pin.scheduledJob.id,
              attemptNo: pin.scheduledJob.attempts + 1,
              status: 'FAILED',
              httpStatus: err?.statusCode || 500,
              errorMessage: err.message,
              completedAt: new Date(),
            },
          });
        }

        await tx.publishLog.create({
          data: {
            pinId,
            status: 'FAILED',
            durationMs,
            responseBody: { error: err.message },
          },
        });
      });

      throw err;
    }

    const durationMs = Date.now() - startTime;

    // Update DB on Success
    await prisma.$transaction(async (tx) => {
      await tx.pin.update({
        where: { id: pinId },
        data: {
          status: PinStatus.PUBLISHED,
          externalPinId,
          externalPinUrl,
          publishedAt: new Date(),
          lastError: null,
        },
      });

      await tx.pinCreative.update({
        where: { id: pin.creativeId },
        data: { status: PinStatus.PUBLISHED },
      });

      if (pin.scheduledJob) {
        await tx.scheduledJob.update({
          where: { id: pin.scheduledJob.id },
          data: { status: JobStatus.COMPLETED },
        });

        await tx.jobAttempt.create({
          data: {
            jobId: pin.scheduledJob.id,
            attemptNo: pin.scheduledJob.attempts + 1,
            status: 'SUCCESS',
            httpStatus: 201,
            completedAt: new Date(),
          },
        });
      }

      await tx.pinterestAccount.update({
        where: { id: accountId },
        data: { lastPublishAt: new Date() },
      });

      await tx.publishLog.create({
        data: {
          pinId,
          externalPinId,
          status: 'SUCCESS',
          durationMs,
          responseBody: { externalPinId, externalPinUrl },
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'PIN_PUBLISHED_WORKER',
          resourceType: 'PIN',
          resourceId: pinId,
          diffJson: { externalPinId, externalPinUrl, boardId: pin.boardId },
        },
      });
    });

    console.log(`[PublishingWorker] Pin ${pinId} published in ${durationMs}ms (Pinterest ID: ${externalPinId}).`);
  }
}
