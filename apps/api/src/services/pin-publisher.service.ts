import { assertRenderDigest, publicImageUrl, verifyPublicImage } from '@pinpilot/pin-render';
import { resolvePinReadRoot } from '@pinpilot/config';
import { claimReservation, markSending, finishDelivery } from '@pinpilot/database';
import { slotProblem } from '@pinpilot/integrations';
import { allowsLiveDelivery } from '@pinpilot/config';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { canDispatch, deliveryPolicy } from '@pinpilot/shared';
import { getSharedRedis } from '../common/redis.service.js';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from './audit.service.js';
import { PinterestService } from './pinterest.service.js';
import { PinterestClient, PinterestApiError, globalCircuitBreaker } from '@pinpilot/integrations';
import { buildTrackedUrl } from '@pinpilot/analytics';
import { PinStatus, JobStatus, AccessTier, approvalHash, completeSimulation, releaseUnsent, requireReconnect, stillAuthorized } from '@pinpilot/database';

export interface PublishPinOptions {
  dryRun?: boolean;
  workerId?: string;
}

export interface PublishPinResult {
  success: boolean;
  pinId: string;
  externalPinId?: string;
  externalPinUrl?: string;
  status: PinStatus;
  accessTier: AccessTier;
  durationMs: number;
  error?: string;
  retryAfterMs?: number;
}

@Injectable()
export class PinPublisherService {
  private readonly logger = new Logger(PinPublisherService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly pinterestService: PinterestService,
  ) {}

  /**
   * Validates and resolves an image URL for Pinterest publishing.
   * Pinterest servers require a public HTTPS image URL.
   * Localhost or private IP addresses cannot be fetched by Pinterest.
   */
  resolvePublicImageUrl(
    rawUrl: string,
    opts?: { isSandboxOrDryRun?: boolean },
  ): { url: string; isPublic: boolean; warning?: string } {
    if (opts?.isSandboxOrDryRun) return { url: rawUrl, isPublic: false };
    try { return { url: publicImageUrl(rawUrl), isPublic: true }; }
    catch { throw new BadRequestException('Set up a public HTTPS image before publishing.'); }
  }

  async checkedImage(source: string) {
    try { return await verifyPublicImage(source, resolvePinReadRoot(source)); }
    catch { throw new BadRequestException('Could not verify the public 1000 x 1500 PNG. Check image hosting.'); }
  }

  private async policy() {
    if (process.env.NODE_ENV === 'test') return { paused: false, dry: true };
    return deliveryPolicy(await getSharedRedis().catch(() => null));
  }

  /**
   * Publishes a single scheduled or selected Pin to Pinterest API v5.
   * Handles authentication, token rotation, rate limits, access tiers, and idempotency.
   */
  async publishPin(
    pinId: string,
    userId: string,
    options: PublishPinOptions = {},
  ): Promise<PublishPinResult> {
    const startTime = Date.now();

    // 1. Fetch complete Pin record with relations
    const pin = await this.prisma.pin.findUnique({
      where: { id: pinId },
      include: {
        account: true,
        board: true,
        creative: {
          include: {
            mediaAssets: { select: { publicUrl: true, sha256Hash: true, fileSize: true } },
            campaign: { include: { website: { select: { baseUrl: true } } } },
          },
        },
        scheduledJob: true,
      },
    });

    if (!pin) {
      throw new NotFoundException(`Pin with ID '${pinId}' not found.`);
    }

    if (pin.account.userId !== userId) {
      throw new ForbiddenException('Access denied: You do not own the Pinterest account for this pin.');
    }

    // 2. Idempotency Check: Prevent duplicate publishing
    if (pin.status === PinStatus.PUBLISHED && pin.externalPinId && !pin.externalPinId.startsWith('mock')) {
      this.logger.log(`Pin ${pinId} is already published (externalPinId: ${pin.externalPinId}). Returning existing record.`);
      return {
        success: true,
        pinId: pin.id,
        externalPinId: pin.externalPinId,
        externalPinUrl: pin.externalPinUrl || `https://pinterest.com/pin/${pin.externalPinId}`,
        status: PinStatus.PUBLISHED,
        accessTier: pin.account.accessTier,
        durationMs: Date.now() - startTime,
      };
    }

    if (!canDispatch(pin, userId) || pin.scheduledJob?.approvalHash !== approvalHash(pin) || pin.scheduledJob?.status !== JobStatus.PENDING) {
      throw new BadRequestException('Publishing blocked. Check account, campaign and job status. Review and rebook missing or changed approvals.');
    }

    const initialPolicy = await this.policy();
    if (initialPolicy.paused) throw new BadRequestException('Publishing paused or controls unavailable.');
    const dry = !!pin.scheduledJob?.simulationId || pin.account.simulated !== false || initialPolicy.dry || options.dryRun || !await allowsLiveDelivery();

    // 3. Circuit breaker check for account
    const circuitCheck = globalCircuitBreaker.canExecute(pin.accountId);
    if (!circuitCheck.allowed) {
      const waitMs = circuitCheck.retryAfterMs || 60000;
      await this.prisma.pin.update({
        where: { id: pinId, status: pin.status, scheduledJob: { status: JobStatus.PENDING, approvalHash: pin.scheduledJob.approvalHash } },
        data: {
          status: PinStatus.RATE_LIMITED,
          lastError: `Circuit breaker active: ${circuitCheck.reason}. Backoff required.`,
        },
      });

      return {
        success: false,
        pinId,
        status: PinStatus.RATE_LIMITED,
        accessTier: pin.account.accessTier,
        durationMs: Date.now() - startTime,
        error: circuitCheck.reason,
        retryAfterMs: waitMs,
      };
    }

    // 4. Obtain decrypted Pinterest access token first so sandbox accounts never fail local-URL guard
    let accessToken: string;
    try {
      accessToken = dry ? '' : await this.pinterestService.getValidAccessToken(pin.accountId);
    } catch {
      await requireReconnect(this.prisma, pin.scheduledJob, false);
      throw new BadRequestException('Reconnect Pinterest before scheduling again.');
    }

    const isDryRun = dry || accessToken.startsWith('mock_');

    const checked = isDryRun ? null : await this.checkedImage(pin.creative.imageUrl);
    if (checked) assertRenderDigest(pin.creative.imageUrl, pin.creative.mediaAssets, checked);
    const imageUrl = checked?.imageUrl ?? '';
    const claim = await claimReservation(this.prisma, userId, pin.scheduledJob, slotProblem, true);
    if (!claim.lockedBy) throw new BadRequestException('Delivery blocked by ' + claim.problem);
    const { lockedBy } = claim;

    // 8. Perform API dispatch to Pinterest v5
    let externalPinId: string;
    let externalPinUrl: string;

    const localOptIn = await allowsLiveDelivery();
    const finalPolicy = await this.policy();
    if (finalPolicy.paused || !await stillAuthorized(this.prisma, pin, userId, lockedBy)) {
      await releaseUnsent(this.prisma, pinId, lockedBy, userId);
      throw new BadRequestException('Delivery blocked. Refresh the queue and check authorization.');
    }
    if (isDryRun || finalPolicy.dry || !localOptIn) {
      const durationMs = Date.now() - startTime;
      await completeSimulation(this.prisma, pinId, durationMs, lockedBy, userId);
      return { success: true, pinId, status: PinStatus.DRY_RUN_READY, accessTier: pin.account.accessTier, durationMs };
    }
    await markSending(this.prisma, pinId, lockedBy);
    try {
      const client = new PinterestClient(accessToken);
      // Append compliant UTM tracking parameters safely
      const trackedLink = buildTrackedUrl(pin.creative.destinationUrl, {
        source: 'pinterest',
        medium: 'organic',
        campaign: pin.creative.campaignId,
        content: pin.creativeId,
      });

      const pinResponse = await client.createPin({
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

      if (typeof pinResponse?.id !== 'string' || !pinResponse.id.trim() || pinResponse.id.startsWith('mock')) {
        throw new Error('Missing Pinterest receipt. Check the account before retrying.');
      }
      externalPinId = pinResponse.id;
      externalPinUrl = `https://www.pinterest.com/pin/${pinResponse.id}/`;
      globalCircuitBreaker.recordSuccess(pin.accountId);
    } catch (err: any) {
      const durationMs = Date.now() - startTime;
      globalCircuitBreaker.recordFailure(err?.statusCode || 500, err.message, pin.accountId);
      const targetStatus = await finishDelivery(this.prisma, userId, pinId, lockedBy, durationMs, {
        httpStatus: err instanceof PinterestApiError ? err.statusCode : undefined,
        retryAfterMs: err instanceof PinterestApiError ? err.retryAfterMs : undefined,
      });


      return {
        success: false,
        pinId,
        status: targetStatus,
        accessTier: pin.account.accessTier,
        durationMs,
        error: err.message,
        retryAfterMs: err instanceof PinterestApiError ? err.retryAfterMs : undefined,
      };
    }

    const durationMs = Date.now() - startTime;

    await finishDelivery(this.prisma, userId, pinId, lockedBy, durationMs, { externalPinId, externalPinUrl, worker: false });

    this.logger.log(
      `Successfully published Pin ${pinId} to Pinterest Board '${pin.board.name}' (External Pin ID: ${externalPinId}) in ${durationMs}ms.`,
    );

    return {
      success: true,
      pinId,
      externalPinId,
      externalPinUrl,
      status: PinStatus.PUBLISHED,
      accessTier: pin.account.accessTier,
      durationMs,
    };
  }
}
