import { ExternalDeliveryService } from './external-delivery.service.js';
import { lockOwner, loadUses, refreshCreative } from '@pinpilot/database';
import { slotProblem } from '@pinpilot/integrations';
import { isISO8601 } from 'class-validator';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ServiceUnavailableException,
  Logger,
} from '@nestjs/common';
import { Queue } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { deliveryPolicy, PAUSE_KEY } from '@pinpilot/shared';
import { PrismaService } from '../common/prisma.service.js';
import { awaitHandoff, getSharedQueue, getSharedRedis, getRedisConnectionConfig } from '../common/redis.service.js';
import { AuditService } from './audit.service.js';
import { PinPublisherService } from './pin-publisher.service.js';
import { SchedulePinsDto, PublishingQueryDto } from '../dto/publishing.dto.js';
import { matchesWebsite, approvalHash, PinStatus, JobStatus, ApprovalMode } from '@pinpilot/database';
import { planAutopilotRoundRobin } from '@pinpilot/integrations';

export const PUBLISHING_QUEUE_NAME = 'pin-publishing';
export const PUBLISHING_PAUSED_REDIS_KEY = PAUSE_KEY;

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
  ) { this.external = new ExternalDeliveryService(prisma, () => this.readPauseStateFromRedis()); }

  readonly external: ExternalDeliveryService;

  private getPublishingQueue(): Queue {
    return getSharedQueue(PUBLISHING_QUEUE_NAME);
  }

  private async readPauseStateFromRedis() {
    return (await this.getPauseStatus()).isPausedAll;
  }

  private async writePauseStateToRedis(paused: boolean) {
    if (process.env.NODE_ENV !== 'test') {
      const redis = await getSharedRedis().catch(() => null);
      if (!redis) throw new ServiceUnavailableException('Publishing controls offline. Change not confirmed.');
      if (!paused && (await deliveryPolicy(redis)).degraded) {
        throw new ServiceUnavailableException('Save settings and pause once before resuming.');
      }
      const ack = await redis.set(PAUSE_KEY, String(paused)).catch(() => null);
      if (ack !== 'OK') throw new ServiceUnavailableException('Pause change not confirmed.');
    }
    this.isPaused = paused;
  }

  async getPauseStatus() {
    if (process.env.NODE_ENV === 'test') return { isPausedAll: this.isPaused, degraded: false };
    const state = await deliveryPolicy(await getSharedRedis().catch(() => null));
    return { isPausedAll: state.paused, degraded: state.degraded };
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

    if (dto.publishNow && await this.readPauseStateFromRedis()) {
      throw new BadRequestException('Global publishing is currently paused.');
    }
    if (new Set(dto.creativeIds).size !== dto.creativeIds.length) {
      throw new BadRequestException('Duplicate creative IDs are not allowed.');
    }
    if (dto.scheduledFor !== undefined && (dto.publishNow || !isISO8601(dto.scheduledFor, { strict: true, strictSeparator: true }) ||
        !/(Z|[+-]\d{2}:\d{2})$/.test(dto.scheduledFor) || !(Date.parse(dto.scheduledFor) > Date.now()))) {
      throw new BadRequestException('Choose a future date with an offset or use Publish Now separately.');
    }
    if (dto.publishNow && (dto.scheduledFor !== undefined || dto.creativeIds.length !== 1 || dto.preview)) {
      throw new BadRequestException('Publish Now requires a single creative and no timestamp.');
    }
    const intervalMinutes = dto.intervalMinutes ?? 60;
    if (!Number.isInteger(intervalMinutes) || intervalMinutes < 30 || intervalMinutes > 10080) {
      throw new BadRequestException('Choose a spacing of 30 to 10080 minutes.');
    }
    const { board, bookings } = await this.prisma.$transaction(async tx => {
      await lockOwner(tx, userId);
      // 1. Validate target Pinterest account ownership and active status
      const account = await tx.pinterestAccount.findUnique({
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
      if (!board || !board.isSyncActive) {
        throw new BadRequestException(`Selected Pinterest board '${dto.boardId}' does not belong to account '${account.username}'.`);
      }

      // 3. Fetch all requested creatives and verify tenant ownership
      const creatives = await tx.pinCreative.findMany({
        where: {
          id: { in: dto.creativeIds },
          campaign: { userId }, externalDelivery: null,
        },
        include: {
          article: { select: { websiteId: true, canonicalUrl: true } },
          campaign: { include: { website: { select: { baseUrl: true } } } },
        },
      });

      if (creatives.length !== dto.creativeIds.length) {
        throw new ForbiddenException('Access denied: One or more selected creatives do not belong to your account.');
      }

      const requestOrder = new Map(dto.creativeIds.map((id, index) => [id, index]));
      creatives.sort((a, b) => requestOrder.get(a.id)! - requestOrder.get(b.id)!);
      if (creatives.some(c => !c.campaign.isActive)) throw new BadRequestException('Campaign is paused.');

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

      if (creatives.some(c => !matchesWebsite(c.destinationUrl, c.campaign.website.baseUrl) ||
        (c.article && c.article.websiteId !== c.campaign.websiteId))) {
        throw new BadRequestException('Destination or article does not belong to the mapped website. Review the creative.');
      }
      if (!account.lastBoardSyncAt || account.boardSyncFailedAt || account.simulated == null ||
          account.accessTier === 'RECONNECT_REQUIRED') {
        throw new BadRequestException('Reconnect Pinterest and complete a full board sync first.');
      }
      if (!account.simulated && !account.grantedScopes.includes('pins:write')) {
        throw new BadRequestException('Use OAuth to verify the pins:write permission before scheduling.');
      }
      const campaigns = [...new Map(creatives.map(c => [c.campaignId, c.campaign])).values()];
      const routes = await tx.boardMapping.findMany({
        where: { boardId: board.id, campaignId: { in: campaigns.map(c => c.id) } },
      });
      const missing = campaigns.filter(c => !routes.some(r =>
        r.campaignId === c.id && r.websiteId === c.websiteId && r.nicheId === c.nicheId));
      if (missing.length) {
        if (dto.confirmRoute !== true || campaigns.length !== 1) {
          throw new BadRequestException('Board mapping required. Select one campaign and confirm its website, brand, account and board.');
        }
          const c = missing[0]!;
          const current = await tx.campaign.findFirst({ where: {
            id: c.id, userId, isActive: true, websiteId: c.websiteId, nicheId: c.nicheId,
            user: { role: 'OWNER', isActive: true }, website: { userId }, niche: { userId },
          } });
          if (!current) throw new ForbiddenException('The workspace owner must confirm this route.');
          const key = { campaignId: c.id, boardId: board.id };
          const scope = { websiteId: c.websiteId, nicheId: c.nicheId };
          if (!dto.preview) {
            await tx.boardMapping.upsert({
              where: { campaignId_boardId: key }, create: { ...key, ...scope }, update: scope,
            });
            await tx.auditLog.create({ data: {
              userId, action: 'BOARD_ROUTE_CONFIRMED', resourceType: 'CAMPAIGN', resourceId: c.id,
              diffJson: { ...scope, accountId: account.id, boardId: board.id },
            } });
          }
        }
      if (!dto.publishNow && (!dto.scheduledFor || Date.parse(dto.scheduledFor) <= Date.now())) {
        throw new BadRequestException('Choose a future timestamp with a timezone offset or use Publish Now separately.');
      }
      const baseTime = dto.publishNow ? new Date() : new Date(dto.scheduledFor!);
      const at = (i: number) => new Date(+baseTime + i * intervalMinutes * 60000);
      const uses = await loadUses(tx, userId, baseTime, at(creatives.length - 1));
      const keys = creatives.map(c => 'pinpilot:' + account.id + ':' + board.id + ':' + c.id);
      const previous = await tx.pin.findMany({
        where: { idempotencyKey: { in: keys } }, include: { scheduledJob: true },
      });
      const byKey = new Map(previous.map(p => [p.idempotencyKey, p]));
      const bookings = [];
      for (const [i, creative] of creatives.entries()) {
        const runAt = at(i);
        const idempotencyKey = keys[i]!;
        const old = byKey.get(idempotencyKey);
        const approved = approvalHash({ creative, account, board, scheduledFor: runAt });
        if (old && !['CANCELLED','DRY_RUN_READY','FAILED','AUTH_REQUIRED'].includes(old.status)) {
          if (old.status === 'SCHEDULED' && old.scheduledJob?.status === 'PENDING' &&
              (old.scheduledJob.approvalHash === approved || dto.publishNow)) {
            bookings.push({ pin: old, queueJobId: null });
            continue;
          }
          throw new BadRequestException('Delivery already reserved, published or awaiting reconciliation. Check the queue.');
        }
        const slot = { accountId: account.id, campaignId: creative.campaignId, at: runAt,
          websiteId: creative.campaign.websiteId, articleId: creative.articleId,
          canonicalUrl: creative.article?.canonicalUrl, destinationUrl: creative.destinationUrl };
        const reason = slotProblem(slot, uses, { ...creative.campaign, createdAt: account.createdAt,
          cooldownUntil: account.cooldownUntil });
        if (reason) throw new BadRequestException('Slot ' + (i + 1) + ' blocked by ' + reason + '. Choose a later time.');
        uses.push(slot);
        const reservation = { creativeId: creative.id, accountId: account.id, boardId: board.id,
          scheduledFor: runAt, capacityAt: runAt, status: PinStatus.SCHEDULED, idempotencyKey };
        if (dto.preview) {
          bookings.push({ pin: { ...reservation, id: old?.id ?? '' }, queueJobId: null });
          continue;
        }
        await tx.pinCreative.update({ where: { id: creative.id, updatedAt: creative.updatedAt, status: creative.status },
          data: { status: PinStatus.SCHEDULED } });
        const pin = await tx.pin.upsert({
          where: { idempotencyKey, AND: { externalPinId: null }, status: { in: ['CANCELLED','DRY_RUN_READY','FAILED','AUTH_REQUIRED'] } },
          create: reservation, update: { ...reservation, lastError: null },
        });
        const queueJobId = dto.publishNow ? null : 'publish_' + randomUUID();
        const intent = { runAt, queueJobId, approvalHash: approved, lockedAt: null, lockedBy: null,
          status: JobStatus.PENDING, leaseUntil: null, sendStartedAt: null, retryCount: 0, queueCheckAt: new Date() };
        await tx.scheduledJob.upsert({ where: { pinId: pin.id }, create: { pinId: pin.id, ...intent }, update: intent });
        bookings.push({ pin, queueJobId });
      }
      return { board, bookings };
    }, { timeout: 30000 });

    const scheduledPins: any[] = bookings.map(b => b.pin);
    if (dto.preview) return { success: true, message: 'Preview only', count: bookings.length,
      pins: scheduledPins, simulated: 0, failures: 0, queuePending: false };
    let queuePending = false;
    if (dto.publishNow) {
      const pin = bookings[0]!.pin;
      const result = await this.pinPublisherService.publishPin(pin.id, userId).catch(async (error: unknown) => {
        // Never retry a possibly accepted remote request just because the HTTP handler failed.
        const current = await this.prisma.pin.findUniqueOrThrow({
          where: { id: pin.id }, select: { status: true },
        });
        return { success: false, pinId: pin.id, status: current.status,
          error: error instanceof BadRequestException ? error.message : 'No delivery confirmation. Check the queue.' };
      });
      scheduledPins[0] = { ...pin, status: result.status, publishResult: result };
    } else {
      const jobs = bookings.flatMap(({ pin, queueJobId }) => queueJobId ? [{
        name: 'publish-pin', data: { pinId: pin.id, userId, accountId: pin.accountId,
          boardId: board.id, creativeId: pin.creativeId },
        opts: { jobId: queueJobId, delay: Math.max(0, +pin.scheduledFor - Date.now()), removeOnComplete: 500, removeOnFail: 500 },
      }] : []);
      try {
        if (jobs.length) await awaitHandoff(this.getPublishingQueue().addBulk(jobs));
      } catch {
        queuePending = true;
        this.logger.warn('Schedule saved. Worker will reconcile the pending queue handoff.');
      }
    }
    const delivered = scheduledPins.filter(p => p.publishResult?.success && p.status === PinStatus.PUBLISHED).length;
    const simulated = scheduledPins.filter(p => p.status === PinStatus.DRY_RUN_READY).length;
    const failures = dto.publishNow ? scheduledPins.length - delivered - simulated : 0;
    const count = dto.publishNow ? delivered : scheduledPins.length;
    // 6. Record Audit Log
    await this.auditService.logAction({
      userId,
      action: dto.publishNow ? 'PINS_DISPATCH_ATTEMPTED' : 'PINS_SCHEDULED',
      resourceType: 'PIN',
      diffJson: {
        count, simulated, failures,
        accountId: dto.accountId,
        boardId: board.id,
        boardName: board.name,
        intervalMinutes,
      },
    });

    return {
      success: failures === 0,
      message: dto.publishNow
        ? 'Published ' + delivered + ', simulated ' + simulated + ', failed ' + failures + '.' +
          (scheduledPins.some(p => p.status === PinStatus.AUTH_REQUIRED) ? ' Reconnect Pinterest before retrying.' : '')
        : 'Scheduled ' + count + ' pin(s).' + (queuePending ? ' Queue handoff pending.' : ''),
      count, simulated, failures, queuePending,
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
              approvalHash: true,
            },
          },
        },
        orderBy: { scheduledFor: 'asc' },
        skip,
        take: limit,
      }),
      this.prisma.pin.count({ where: whereClause }),
    ]);

    return {
      ...await this.getPauseStatus(),
      data: pins.map((p) => ({
        id: p.id,
        status: p.status,
        scheduledFor: p.scheduledFor.toISOString(),
        publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
        pinterestPinId: p.status === 'PUBLISHED' ? p.externalPinId : null,
        pinterestPinUrl: p.status === 'PUBLISHED' ? p.externalPinUrl : null,
        idempotencyKey: p.idempotencyKey,
        lastError: p.status === 'SCHEDULED' && !p.scheduledJob?.approvalHash
          ? 'Missing approval. Cancel, review and schedule again.' : p.lastError,
        creative: p.creative,
        account: p.account,
        board: p.board,
        job: p.scheduledJob && {
          id: p.scheduledJob.id, status: p.scheduledJob.status, runAt: p.scheduledJob.runAt,
          attempts: p.scheduledJob.attempts,
        },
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
      take: 500,
    });

    return {
      ...await this.getPauseStatus(),
      scheduledSlots: pins.map((p) => ({
        id: p.id,
        scheduledFor: p.scheduledFor.toISOString(),
        title: p.creative?.title || 'Pin Creative',
        boardName: p.board.name,
        status: p.status,
        externalPinId: p.status === 'PUBLISHED' ? p.externalPinId : null,
        externalPinUrl: p.status === 'PUBLISHED' ? p.externalPinUrl : null,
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

    await this.prisma.$transaction(async (tx) => {
      await lockOwner(tx, userId);
      const changed = await tx.pin.updateMany({
        where: { id: pinId, account: { userId }, status: { in: ['SCHEDULED','RETRY_WAIT','RATE_LIMITED','AUTH_REQUIRED','FAILED'] },
          updatedAt: pin.updatedAt, externalPinId: null },
        data: { status: PinStatus.CANCELLED },
      });
      if (!changed.count) throw new BadRequestException('Booking changed or already sending. Refresh the queue.');
      if (pin.scheduledJob) {
        await tx.scheduledJob.update({
          where: { id: pin.scheduledJob.id },
          data: { status: JobStatus.CANCELLED },
        });
      }
      await refreshCreative(tx, pin.creativeId, 'APPROVED');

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
    // Remove from BullMQ queue if queueJobId exists (keep shared singleton queue open)
    if (pin.scheduledJob?.queueJobId) {
      const queue = this.getPublishingQueue();
      try {
        const job = await awaitHandoff(queue.getJob(pin.scheduledJob.queueJobId));
        if (job) await awaitHandoff(job.remove());
      } catch (err: any) {
        this.logger.warn(`Could not remove BullMQ job ${pin.scheduledJob.queueJobId}: ${err.message}`);
      }
    }
    return {
      success: true,
      message: `Pin ${pinId} schedule cancelled. Check other bookings before editing this creative.`,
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

  async pauseAll(userId: string) {
    await this.writePauseStateToRedis(true);
    this.auditService.logAction({
      userId,
      action: 'PUBLISHING_PAUSE_ALL',
      resourceType: 'PIN',
    });
    return { success: true, isPausedAll: true, message: 'All scheduled publishing dispatches suspended.' };
  }

  async resumeAll(userId: string) {
    await this.writePauseStateToRedis(false);
    this.auditService.logAction({
      userId,
      action: 'PUBLISHING_RESUME_ALL',
      resourceType: 'PIN',
    });
    return { success: true, isPausedAll: false, message: 'Publishing schedule resumed.' };
  }

  /** Read-only preview. A separate scheduling action must select the account, board and creative. */
  async runAutopilotDispatch(userId: string) {
    if (!userId) throw new ForbiddenException('Authentication required.');
    if (await this.readPauseStateFromRedis()) {
      return {
        success: true,
        scheduledCount: 0,
        skippedDueToCap: 0,
        skippedDueTo24hCooldown: 0,
        message: 'Publishing is paused.',
      };
    }
    const now = new Date();
    const accounts = await this.prisma.pinterestAccount.findMany({
      where: { userId }, orderBy: { id: 'asc' },
      select: { id: true, userId: true, isActive: true, createdAt: true, cooldownUntil: true,
        lastBoardSyncAt: true, boardSyncFailedAt: true, accessTier: true, simulated: true, grantedScopes: true,
        boards: { select: { id: true, isSyncActive: true }, orderBy: { id: 'asc' } } },
    });
    const candidates: Parameters<typeof planAutopilotRoundRobin>[0] = [];
    let lastId = '';
    for (;;) {
      const page = await this.prisma.pinCreative.findMany({
        where: { id: { gt: lastId }, status: PinStatus.APPROVED, externalDelivery: null, pins: { none: {} },
          campaign: { userId, isActive: true, approvalMode: ApprovalMode.FULL_WORKFLOW } },
        orderBy: { id: 'asc' }, take: 250,
        select: { id: true, campaignId: true, destinationUrl: true, articleId: true,
          article: { select: { canonicalUrl: true, websiteId: true } },
          campaign: { select: { websiteId: true, website: { select: { baseUrl: true } },
            dailyPinCap: true, pinIntervalHours: true, timeZone: true, nicheId: true,
            boardMappings: { select: { boardId: true, websiteId: true, nicheId: true },
              orderBy: [{ isDefault: 'desc' }, { boardId: 'asc' }] } } } },
      });
      for (const c of page) {
        const camp = c.campaign;
        candidates.push({ id: c.id, campaignId: c.campaignId, userId, websiteId: camp.websiteId,
          destinationUrl: c.destinationUrl, articleId: c.articleId, canonicalUrl: c.article?.canonicalUrl,
          invalidDestination: !matchesWebsite(c.destinationUrl, camp.website.baseUrl) ||
            (!!c.article && c.article.websiteId !== camp.websiteId),
          boardIds: camp.boardMappings.filter(m => m.websiteId === camp.websiteId && m.nicheId === camp.nicheId).map(m => m.boardId),
          dailyCap: camp.dailyPinCap, pinIntervalHours: camp.pinIntervalHours, timeZone: camp.timeZone });
      }
      if (page.length < 250) break;
      lastId = page[page.length - 1]!.id;
    }
    const history = await loadUses(this.prisma, userId, now, new Date(+now + 86400000));
    const plan = planAutopilotRoundRobin(candidates, accounts.map(a => ({
      accountId: a.id, userId, defaultBoardId: a.boards[0]?.id ?? '', createdAt: a.createdAt,
      disabled: !a.isActive || !a.lastBoardSyncAt || !!a.boardSyncFailedAt ||
        a.accessTier === 'RECONNECT_REQUIRED' || (!a.simulated && !a.grantedScopes.includes('pins:write')),
      boardIds: a.boards.filter(b => b.isSyncActive).map(b => b.id),
      inactiveBoardIds: a.boards.filter(b => !b.isSyncActive).map(b => b.id),
      cooldownUntil: a.cooldownUntil, pinsScheduledLast24h: 0, recentDestinationUrls24h: [],
    })), now, { history });
    const { assignments, ...summary } = plan;
    return { success: true, scheduledCount: 0, proposals: assignments, ...summary,
      message: assignments.length + ' suggested slots. Nothing scheduled. Select Pins and confirm a board in Creatives.' };
  }
}
