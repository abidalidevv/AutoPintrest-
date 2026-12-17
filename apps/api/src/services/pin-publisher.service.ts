import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import crypto from 'node:crypto';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from './audit.service.js';
import { PinterestService } from './pinterest.service.js';
import { PinterestClient, PinterestApiError, globalCircuitBreaker } from '@pinpilot/integrations';
import { buildTrackedUrl } from '@pinpilot/analytics';
import { PinStatus, JobStatus, AccessTier } from '@pinpilot/database';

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
    const publicAssetBaseUrl = process.env.PUBLIC_ASSET_BASE_URL;

    // Handle relative paths (e.g. /uploads/creatives/...)
    let targetUrl = rawUrl;
    if (rawUrl.startsWith('/') || !rawUrl.startsWith('http')) {
      const base = publicAssetBaseUrl || process.env.API_URL || 'http://127.0.0.1:4000';
      targetUrl = `${base.replace(/\/+$/, '')}/${rawUrl.replace(/^\/+/, '')}`;
    }

    try {
      const parsed = new URL(targetUrl);
      const host = parsed.hostname.toLowerCase();

      const isPrivateOrLocal =
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host.startsWith('192.168.') ||
        host.startsWith('10.') ||
        (host.startsWith('172.') && parseInt(host.split('.')[1] || '0', 10) >= 16 && parseInt(host.split('.')[1] || '0', 10) <= 31) ||
        host.endsWith('.local') ||
        host.endsWith('.internal');

      if (isPrivateOrLocal) {
        if (publicAssetBaseUrl && !publicAssetBaseUrl.includes('localhost') && !publicAssetBaseUrl.includes('127.0.0.1')) {
          // Rebase onto configured public asset base URL
          const publicBaseParsed = new URL(publicAssetBaseUrl);
          parsed.protocol = publicBaseParsed.protocol;
          parsed.host = publicBaseParsed.host;
          return { url: parsed.toString(), isPublic: true };
        }

        // In test mode, dry run, or sandbox mock account, provide a valid fallback sample public image
        if (opts?.isSandboxOrDryRun || process.env.NODE_ENV === 'test' || process.env.PINTEREST_DRY_RUN === 'true') {
          return {
            url: 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1',
            isPublic: true,
            warning: `Local image host '${host}' replaced with public test asset for test/sandbox execution.`,
          };
        }

        // In production without public CDN, flag that Pinterest servers cannot fetch localhost
        if (process.env.NODE_ENV === 'production') {
          throw new BadRequestException(
            `Cannot publish to Pinterest: Creative image URL '${targetUrl}' resolves to a local or private network address ('${host}'). ` +
              `Pinterest servers cannot access private addresses. Please configure 'PUBLIC_ASSET_BASE_URL' with a public HTTPS CDN endpoint.`,
          );
        }

        return {
          url: targetUrl,
          isPublic: false,
          warning: `Image URL '${targetUrl}' is on a local address. Pinterest API may reject this if not in sandbox/mock mode.`,
        };
      }

      return { url: targetUrl, isPublic: true };
    } catch (err: any) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException(`Invalid creative image URL '${targetUrl}': ${err.message}`);
    }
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
            campaign: true,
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
    if (pin.status === PinStatus.PUBLISHED && pin.externalPinId) {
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

    // 3. Circuit breaker check for account
    const circuitCheck = globalCircuitBreaker.canExecute(pin.accountId);
    if (!circuitCheck.allowed) {
      const waitMs = circuitCheck.retryAfterMs || 60000;
      await this.prisma.pin.update({
        where: { id: pinId },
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
      accessToken = await this.pinterestService.getValidAccessToken(pin.accountId);
    } catch (err: any) {
      this.logger.error(`Failed to get valid Pinterest access token for account ${pin.accountId}: ${err.message}`);

      await this.prisma.pin.update({
        where: { id: pinId },
        data: {
          status: PinStatus.AUTH_REQUIRED,
          lastError: `Pinterest OAuth authorization required: ${err.message}`,
        },
      });

      if (pin.scheduledJob) {
        await this.prisma.scheduledJob.update({
          where: { id: pin.scheduledJob.id },
          data: { status: JobStatus.FAILED },
        });
      }

      throw new BadRequestException(`Pinterest authentication failed: ${err.message}`);
    }

    const isDryRun = options.dryRun || process.env.PINTEREST_DRY_RUN === 'true' || accessToken.startsWith('mock_');

    // 5. Resolve public image URL
    const imageResolution = this.resolvePublicImageUrl(pin.creative.imageUrl, {
      isSandboxOrDryRun: isDryRun,
    });
    if (imageResolution.warning) {
      this.logger.warn(`Pin ${pinId} Image Warning: ${imageResolution.warning}`);
    }

    // 6. Mark Pin and Job as PROCESSING
    await this.prisma.$transaction(async (tx) => {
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
            lockedBy: options.workerId || 'api-publisher',
            attempts: { increment: 1 },
          },
        });
      }
    });

    // 7. Check Access Tier
    const isTrialSandbox = pin.account.accessTier === AccessTier.TRIAL_SANDBOX;
    if (isTrialSandbox) {
      this.logger.log(`Account '${pin.account.username}' is in TRIAL_SANDBOX tier. Pin will be visible in sandbox mode.`);
    }

    // 8. Perform API dispatch to Pinterest v5
    let externalPinId: string;
    let externalPinUrl: string;

    try {
      if (isDryRun) {
        // Safe mock / dry-run dispatch
        externalPinId = `mock_ptr_${crypto.randomBytes(8).toString('hex')}`;
        externalPinUrl = `https://www.pinterest.com/pin/${externalPinId}/`;
        globalCircuitBreaker.recordSuccess(pin.accountId);
      } else {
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
            url: imageResolution.url,
          },
        });

        externalPinId = pinResponse.id;
        externalPinUrl = `https://www.pinterest.com/pin/${pinResponse.id}/`;
        globalCircuitBreaker.recordSuccess(pin.accountId);
      }
    } catch (err: any) {
      const durationMs = Date.now() - startTime;
      const isRateLimit = err instanceof PinterestApiError && err.statusCode === 429;
      const isAuthError = err instanceof PinterestApiError && err.statusCode === 401;

      globalCircuitBreaker.recordFailure(err?.statusCode || 500, err.message, pin.accountId);

      const targetStatus = isRateLimit
        ? PinStatus.RATE_LIMITED
        : isAuthError
        ? PinStatus.AUTH_REQUIRED
        : PinStatus.FAILED;

      await this.prisma.$transaction(async (tx) => {
        await tx.pin.update({
          where: { id: pinId },
          data: {
            status: targetStatus,
            lastError: err.message,
          },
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
            responseBody: { error: err.message, statusCode: err?.statusCode },
          },
        });
      });

      this.logger.error(`Failed to publish pin ${pinId}: ${err.message}`);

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

    // 9. Update Database Records on Success
    await this.prisma.$transaction(async (tx) => {
      // Update Pin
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

      // Update PinCreative
      await tx.pinCreative.update({
        where: { id: pin.creativeId },
        data: {
          status: PinStatus.PUBLISHED,
        },
      });

      // Update ScheduledJob if present
      if (pin.scheduledJob) {
        await tx.scheduledJob.update({
          where: { id: pin.scheduledJob.id },
          data: {
            status: JobStatus.COMPLETED,
          },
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

      // Update PinterestAccount lastPublishAt
      await tx.pinterestAccount.update({
        where: { id: pin.accountId },
        data: {
          lastPublishAt: new Date(),
        },
      });

      // Record PublishLog
      await tx.publishLog.create({
        data: {
          pinId,
          externalPinId,
          status: 'SUCCESS',
          durationMs,
          responseBody: {
            externalPinId,
            externalPinUrl,
            accessTier: pin.account.accessTier,
            publishedAt: new Date().toISOString(),
          },
        },
      });

      // Audit Log
      await tx.auditLog.create({
        data: {
          userId,
          action: 'PIN_PUBLISHED',
          resourceType: 'PIN',
          resourceId: pinId,
          diffJson: {
            externalPinId,
            externalPinUrl,
            boardId: pin.boardId,
            boardExternalId: pin.board.externalBoardId,
            creativeId: pin.creativeId,
            accessTier: pin.account.accessTier,
          },
        },
      });
    });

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
