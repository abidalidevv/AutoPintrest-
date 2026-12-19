import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { Queue } from 'bullmq';
import { PrismaService } from '../common/prisma.service.js';
import { getSharedQueue, getSharedRedis, getRedisConnectionConfig } from '../common/redis.service.js';
import { AuditService } from './audit.service.js';
import { PinPublisherService } from './pin-publisher.service.js';
import { SchedulePinsDto, PublishingQueryDto } from '../dto/publishing.dto.js';
import { PinStatus, JobStatus, ApprovalMode } from '@pinpilot/database';
import { generateExportPack, ExportPinItem, planAutopilotRoundRobin } from '@pinpilot/integrations';

export const PUBLISHING_QUEUE_NAME = 'pin-publishing';
export const PUBLISHING_PAUSED_REDIS_KEY = 'pinpilot:publishing_paused';

export function getRedisConnection() {
  return getRedisConnectionConfig();
}

@Injectable()
export class PublishingService {
  private readonly logger = new Logger(PublishingService.name);
  private isPaused = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly pinPublisherService: PinPublisherService,
  ) {}

  private getPublishingQueue(): Queue {
    return getSharedQueue(PUBLISHING_QUEUE_NAME);
  }

  private async readPauseStateFromRedis(): Promise<boolean> {
    if (process.env.NODE_ENV === 'test') return this.isPaused;
    try {
      const redis = await getSharedRedis();
      if (redis) {
        const val = await redis.get(PUBLISHING_PAUSED_REDIS_KEY);
        if (val !== null) {
          this.isPaused = val === 'true';
        }
      }
    } catch {
      // Fallback to in-memory state if Redis unreachable
    }
    return this.isPaused;
  }

  private async writePauseStateToRedis(paused: boolean): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const redis = await getSharedRedis();
      if (redis) {
        await redis.set(PUBLISHING_PAUSED_REDIS_KEY, paused ? 'true' : 'false');
      }
    } catch {
      // Fallback safely
    }
  }

  async getPauseStatus() {
    const isPausedAll = await this.readPauseStateFromRedis();
    return { isPausedAll };
  }

  /**
   * Schedules one or more selected/approved creatives for Pinterest publishing.
   * STRICT REQUIREMENT: Only creatives in SELECTED or APPROVED status can be scheduled.
   * Unreviewed or raw DRAFT pins must never be scheduled or published directly.
   */
  async schedule(dto: SchedulePinsDto, userId: string) {
    if (!dto.creativeIds || dto.creativeIds.length === 0) {
      throw new BadRequestException('At least one creative ID must be provided for scheduling.');
    }

    // 1. Validate target Pinterest account ownership and active status
    const account = await this.prisma.pinterestAccount.findUnique({
      where: { id: dto.accountId },
      include: { boards: true },
    });

    if (!account || account.userId !== userId) {
      throw new ForbiddenException('Access denied: Target Pinterest account does not belong to your user.');
    }

    if (!account.isActive) {
      throw new BadRequestException('Target Pinterest account is currently inactive. Re-connection required.');
    }

    // 2. Validate target board belongs to account
    const board = account.boards.find((b) => b.id === dto.boardId);
    if (!board) {
      throw new BadRequestException(`Selected Pinterest board '${dto.boardId}' does not belong to account '${account.username}'.`);
    }

    // 3. Fetch all requested creatives and verify tenant ownership
    const creatives = await this.prisma.pinCreative.findMany({
      where: {
        id: { in: dto.creativeIds },
        campaign: { userId },
      },
      include: {
        campaign: true,
      },
    });

    if (creatives.length !== dto.creativeIds.length) {
      throw new ForbiddenException('Access denied: One or more selected creatives do not belong to your account.');
    }

    // 4. STRICT SELECTION PREREQUISITE:
    // Only creatives in SELECTED or APPROVED status can be scheduled for publishing.
    const unapproved = creatives.filter(
      (c) => c.status !== PinStatus.SELECTED && c.status !== PinStatus.APPROVED && c.status !== PinStatus.SCHEDULED,
    );

    if (unapproved.length > 0) {
      const invalidIds = unapproved.map((c) => c.id).join(', ');
      throw new BadRequestException(
        `Only creatives in SELECTED or APPROVED status can be scheduled for publishing. ` +
          `Found ${unapproved.length} creative(s) in non-approved status (e.g. DRAFT/NEEDS_REVIEW): [${invalidIds}]. ` +
          `Please review and approve creatives before scheduling.`,
      );
    }

    // 5. Calculate scheduling timeline
    const baseTime = dto.publishNow
      ? new Date()
      : dto.scheduledFor
      ? new Date(dto.scheduledFor)
      : new Date(Date.now() + 5 * 60 * 1000); // 5 mins from now default

    const intervalMinutes = dto.intervalMinutes ?? 60; // 60 min spacing default
    const scheduledPins: any[] = [];
    const queue = this.getPublishingQueue();

    // Batch lookup already-published pins by idempotency keys in a single query
    const idempotencyKeys = creatives.map((c) => `pinpilot:${dto.accountId}:${board.id}:${c.id}`);
    const existingPins = await this.prisma.pin.findMany({
      where: { idempotencyKey: { in: idempotencyKeys } },
      select: { idempotencyKey: true, status: true },
    });
    const publishedKeySet = new Set(
      existingPins.filter((p) => p.status === PinStatus.PUBLISHED).map((p) => p.idempotencyKey),
    );

    const bulkJobsToAdd: Array<{ name: string; data: any; opts: any; jobRecordId: string; pinObj: any }> = [];
    const creativeIdsToMarkScheduled: string[] = [];

    for (let i = 0; i < creatives.length; i++) {
      const creative = creatives[i]!;
      const runAt = new Date(baseTime.getTime() + i * intervalMinutes * 60 * 1000);
      const idempotencyKey = `pinpilot:${dto.accountId}:${board.id}:${creative.id}`;

      if (publishedKeySet.has(idempotencyKey)) {
        this.logger.warn(`Creative ${creative.id} already published to board ${board.name}. Skipping duplicate creation.`);
        continue;
      }

      // Create or update Pin + ScheduledJob atomically in a single transaction
      const { pin, job } = await this.prisma.$transaction(async (tx) => {
        const upsertedPin = await tx.pin.upsert({
          where: { idempotencyKey },
          create: {
            creativeId: creative.id,
            accountId: dto.accountId,
            boardId: board.id,
            status: dto.publishNow ? PinStatus.PROCESSING : PinStatus.SCHEDULED,
            idempotencyKey,
            scheduledFor: runAt,
          },
          update: {
            status: dto.publishNow ? PinStatus.PROCESSING : PinStatus.SCHEDULED,
            scheduledFor: runAt,
            lastError: null,
          },
        });

        const upsertedJob = await tx.scheduledJob.upsert({
          where: { pinId: upsertedPin.id },
          create: {
            pinId: upsertedPin.id,
            runAt,
            status: JobStatus.PENDING,
          },
          update: {
            runAt,
            status: JobStatus.PENDING,
          },
        });

        return { pin: upsertedPin, job: upsertedJob };
      });

      creativeIdsToMarkScheduled.push(creative.id);

      if (dto.publishNow) {
        const result = await this.pinPublisherService.publishPin(pin.id, userId);
        scheduledPins.push({ ...pin, publishResult: result });
      } else {
        const delayMs = Math.max(0, runAt.getTime() - Date.now());
        bulkJobsToAdd.push({
          name: 'publish-pin',
          data: {
            pinId: pin.id,
            userId,
            accountId: dto.accountId,
            boardId: board.id,
            creativeId: creative.id,
          },
          opts: {
            delay: delayMs,
            jobId: `publish_${pin.id}`,
            removeOnComplete: 500,
            removeOnFail: 500,
          },
          jobRecordId: job.id,
          pinObj: pin,
        });
      }
    }

    if (creativeIdsToMarkScheduled.length > 0) {
      await this.prisma.pinCreative.updateMany({
        where: { id: { in: creativeIdsToMarkScheduled } },
        data: { status: PinStatus.SCHEDULED },
      });
    }

    if (bulkJobsToAdd.length > 0) {
      const addedJobs = await queue.addBulk(
        bulkJobsToAdd.map((j) => ({ name: j.name, data: j.data, opts: j.opts })),
      );
      await Promise.all(
        bulkJobsToAdd.map((entry, idx) =>
          this.prisma.scheduledJob.update({
            where: { id: entry.jobRecordId },
            data: { queueJobId: addedJobs[idx]?.id || entry.opts.jobId },
          }),
        ),
      );
      for (const entry of bulkJobsToAdd) {
        scheduledPins.push(entry.pinObj);
      }
    }

    // 6. Record Audit Log
    await this.auditService.logAction({
      userId,
      action: dto.publishNow ? 'PINS_PUBLISHED_NOW' : 'PINS_SCHEDULED',
      resourceType: 'PIN',
      diffJson: {
        count: scheduledPins.length,
        accountId: dto.accountId,
        boardId: board.id,
        boardName: board.name,
        intervalMinutes,
      },
    });

    return {
      success: true,
      message: dto.publishNow
        ? `Successfully dispatched ${scheduledPins.length} pin(s) to Pinterest.`
        : `Successfully scheduled ${scheduledPins.length} pin(s) for Pinterest publishing.`,
      count: scheduledPins.length,
      pins: scheduledPins,
    };
  }

  /**
   * Retrieves active publishing queue for the authenticated tenant.
   */
  async getQueue(userId: string, query?: PublishingQueryDto) {
    const page = query?.page ?? 1;
    const limit = query?.limit ?? 50;
    const skip = (page - 1) * limit;

    const whereClause: any = {
      account: { userId },
    };

    if (query?.status) {
      whereClause.status = query.status as PinStatus;
    }
    if (query?.accountId) {
      whereClause.accountId = query.accountId;
    }

    const [pins, total] = await Promise.all([
      this.prisma.pin.findMany({
        where: whereClause,
        include: {
          creative: {
            select: {
              id: true,
              title: true,
              description: true,
              imageUrl: true,
              destinationUrl: true,
              status: true,
              qualityScore: true,
            },
          },
          account: {
            select: {
              id: true,
              username: true,
              displayName: true,
              avatarUrl: true,
              accessTier: true,
            },
          },
          board: {
            select: {
              id: true,
              name: true,
              externalBoardId: true,
            },
          },
          scheduledJob: {
            select: {
              id: true,
              status: true,
              runAt: true,
              attempts: true,
            },
          },
        },
        orderBy: { scheduledFor: 'asc' },
        skip,
        take: limit,
      }),
      this.prisma.pin.count({ where: whereClause }),
    ]);

    const isPausedAll = await this.readPauseStateFromRedis();
    return {
      isPausedAll,
      data: pins.map((p) => ({
        id: p.id,
        status: p.status,
        scheduledFor: p.scheduledFor.toISOString(),
        publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
        pinterestPinId: p.externalPinId,
        pinterestPinUrl: p.externalPinUrl,
        idempotencyKey: p.idempotencyKey,
        lastError: p.lastError,
        creative: p.creative,
        account: p.account,
        board: p.board,
        job: p.scheduledJob,
      })),
      total,
      page,
      limit,
    };
  }

  /**
   * Retrieves scheduled calendar slots.
   */
  async getCalendar(userId: string) {
    const pins = await this.prisma.pin.findMany({
      where: {
        account: { userId },
      },
      include: {
        creative: { select: { id: true, title: true, imageUrl: true } },
        board: { select: { id: true, name: true } },
      },
      orderBy: { scheduledFor: 'asc' },
    });

    const isPausedAll = await this.readPauseStateFromRedis();
    return {
      isPausedAll,
      scheduledSlots: pins.map((p) => ({
        id: p.id,
        scheduledFor: p.scheduledFor.toISOString(),
        title: p.creative?.title || 'Pin Creative',
        boardName: p.board.name,
        status: p.status,
        externalPinId: p.externalPinId,
        externalPinUrl: p.externalPinUrl,
      })),
    };
  }

  /**
   * Cancels a scheduled pin and returns the creative to APPROVED state.
   */
  async cancel(pinId: string, userId: string) {
    const pin = await this.prisma.pin.findUnique({
      where: { id: pinId },
      include: { account: true, scheduledJob: true },
    });

    if (!pin || pin.account.userId !== userId) {
      throw new ForbiddenException('Access denied: Pin does not belong to your account.');
    }

    if (pin.status === PinStatus.PUBLISHED) {
      throw new BadRequestException('Cannot cancel a pin that has already been published to Pinterest.');
    }

    // Remove from BullMQ queue if queueJobId exists (keep shared singleton queue open)
    if (pin.scheduledJob?.queueJobId) {
      const queue = this.getPublishingQueue();
      try {
        const job = await queue.getJob(pin.scheduledJob.queueJobId);
        if (job) await job.remove();
      } catch (err: any) {
        this.logger.warn(`Could not remove BullMQ job ${pin.scheduledJob.queueJobId}: ${err.message}`);
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.pin.update({
        where: { id: pinId },
        data: { status: PinStatus.CANCELLED },
      });

      if (pin.scheduledJob) {
        await tx.scheduledJob.update({
          where: { id: pin.scheduledJob.id },
          data: { status: JobStatus.CANCELLED },
        });
      }

      // Revert creative back to APPROVED so it can be re-scheduled
      await tx.pinCreative.update({
        where: { id: pin.creativeId },
        data: { status: PinStatus.APPROVED },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'PIN_SCHEDULE_CANCELLED',
          resourceType: 'PIN',
          resourceId: pinId,
          diffJson: { creativeId: pin.creativeId },
        },
      });
    });

    return {
      success: true,
      message: `Pin ${pinId} schedule cancelled successfully. Creative reverted to APPROVED status.`,
    };
  }

  /**
   * Immediately publishes a scheduled pin.
   */
  async publishNow(pinId: string, userId: string) {
    const isPausedAll = await this.readPauseStateFromRedis();
    if (isPausedAll) {
      throw new BadRequestException('Global publishing is currently paused. Resume publishing before dispatching.');
    }
    return this.pinPublisherService.publishPin(pinId, userId);
  }

  pauseAll(userId: string) {
    this.isPaused = true;
    void this.writePauseStateToRedis(true);
    this.auditService.logAction({
      userId,
      action: 'PUBLISHING_PAUSE_ALL',
      resourceType: 'PIN',
    });
    return { success: true, isPausedAll: true, message: 'All scheduled publishing dispatches suspended.' };
  }

  resumeAll(userId: string) {
    this.isPaused = false;
    void this.writePauseStateToRedis(false);
    this.auditService.logAction({
      userId,
      action: 'PUBLISHING_RESUME_ALL',
      resourceType: 'PIN',
    });
    return { success: true, isPausedAll: false, message: 'Publishing schedule resumed.' };
  }

  /**
   * Generates a downloadable ZIP/CSV Export Pack of scheduled and published pins.
   */
  async exportPack(userId: string, pinIds?: string[]) {
    const whereClause: any = {
      account: { userId },
    };

    if (pinIds && pinIds.length > 0) {
      whereClause.id = { in: pinIds };
    }

    const pins = await this.prisma.pin.findMany({
      where: whereClause,
      include: {
        creative: true,
        board: true,
      },
      orderBy: { scheduledFor: 'asc' },
    });

    const exportItems: ExportPinItem[] = pins.map((p) => ({
      title: p.creative.title,
      description: p.creative.description,
      destinationUrl: p.creative.destinationUrl,
      boardName: p.board.name,
      imageUrl: p.creative.imageUrl,
      altText: p.creative.altText,
      scheduledFor: p.scheduledFor.toISOString(),
    }));

    const pack = generateExportPack(exportItems);

    await this.auditService.logAction({
      userId,
      action: 'EXPORT_PACK_GENERATED',
      resourceType: 'PIN',
      diffJson: { totalItems: pack.totalItems },
    });

    return {
      success: true,
      message: `Export pack with ${pack.totalItems} pins generated.`,
      totalItems: pack.totalItems,
      csvContent: pack.csvContent,
      jsonManifest: pack.jsonManifest,
    };
  }

  /**
   * Randomized Multi-Domain Round-Robin 24h Delayed Autopilot Scheduler.
   * Gathers unscheduled APPROVED creatives in FULL_WORKFLOW campaigns, interleaves domains,
   * and distributes dispatches across connected Pinterest accounts within safe daily caps.
   */
  async runAutopilotDispatch(userId?: string) {
    if (await this.readPauseStateFromRedis()) {
      return {
        success: true,
        scheduledCount: 0,
        skippedDueToCap: 0,
        skippedDueTo24hCooldown: 0,
        message: 'Publishing is currently paused globally.',
      };
    }

    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const accounts = await this.prisma.pinterestAccount.findMany({
      where: {
        isActive: true,
        ...(userId ? { userId } : {}),
      },
      include: {
        boards: { where: { isSyncActive: true }, orderBy: { createdAt: 'asc' } },
        pins: {
          where: { createdAt: { gte: since24h }, status: { not: PinStatus.CANCELLED } },
          include: { creative: { select: { destinationUrl: true } } },
        },
      },
    });

    const usableAccounts = accounts.filter((a) => a.boards.length > 0);
    if (usableAccounts.length === 0) {
      return {
        success: true,
        scheduledCount: 0,
        skippedDueToCap: 0,
        skippedDueTo24hCooldown: 0,
        message: 'No active Pinterest account with synced boards available for Autopilot.',
      };
    }

    const approvedCreatives = await this.prisma.pinCreative.findMany({
      where: {
        status: PinStatus.APPROVED,
        campaign: {
          isActive: true,
          approvalMode: ApprovalMode.FULL_WORKFLOW,
          ...(userId ? { userId } : {}),
        },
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
      take: 250,
    });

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

    if (plan.assignments.length === 0) {
      return {
        success: true,
        scheduledCount: 0,
        skippedDueToCap: plan.skippedDueToCap,
        skippedDueTo24hCooldown: plan.skippedDueTo24hCooldown,
        message: 'No eligible Autopilot pins ready to schedule (check daily safe caps, 24h URL cooldown, or approved inventory).',
      };
    }

    const queue = this.getPublishingQueue();
    const bulkJobs: Array<{ name: string; data: any; opts: any; jobRecordId: string }> = [];
    const creativeIds: string[] = [];

    for (const item of plan.assignments) {
      const idempotencyKey = `pinpilot:${item.accountId}:${item.boardId}:${item.creativeId}`;
      const { pin, job } = await this.prisma.$transaction(async (tx) => {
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
          update: {
            status: PinStatus.SCHEDULED,
            scheduledFor: item.scheduledFor,
            lastError: null,
          },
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
        opts: {
          delay: item.delayMs,
          jobId: `publish_${pin.id}`,
          removeOnComplete: 500,
          removeOnFail: 500,
        },
        jobRecordId: job.id,
      });
    }

    if (creativeIds.length > 0) {
      await this.prisma.pinCreative.updateMany({
        where: { id: { in: creativeIds } },
        data: { status: PinStatus.SCHEDULED },
      });
    }

    if (bulkJobs.length > 0) {
      const added = await queue.addBulk(bulkJobs.map((j) => ({ name: j.name, data: j.data, opts: j.opts })));
      await Promise.all(
        bulkJobs.map((entry, idx) =>
          this.prisma.scheduledJob.update({
            where: { id: entry.jobRecordId },
            data: { queueJobId: added[idx]?.id || entry.opts.jobId },
          }),
        ),
      );
    }

    return {
      success: true,
      scheduledCount: bulkJobs.length,
      skippedDueToCap: plan.skippedDueToCap,
      skippedDueTo24hCooldown: plan.skippedDueTo24hCooldown,
      message: `Autopilot scheduled ${bulkJobs.length} pin(s) across domains in randomized round-robin order.`,
    };
  }
}
