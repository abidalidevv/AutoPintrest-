import { randomUUID } from 'node:crypto';
import type { PrismaClient, Prisma, PinStatus, ScheduledJob } from '@prisma/client';

type Tx = Prisma.TransactionClient;
const held: PinStatus[] = ['SCHEDULED', 'PROCESSING', 'NEEDS_ATTENTION', 'RETRY_WAIT', 'RATE_LIMITED'];

// All account and campaign reservations for an owner share a single lock.
// The next statement sees the prior commit under PostgreSQL READ COMMITTED.
export async function lockOwner(tx: Tx, userId: string) {
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
}

export async function loadUses(tx: Tx, userId: string, from: Date, to: Date, exclude?: string, includeSimulations = false) {
  const range = { gte: new Date(+from - 7 * 86400000), lte: new Date(+to + 7 * 86400000) };
  const rows = await tx.pin.findMany({
    where: {
      ...(exclude ? { id: { not: exclude } } : {}),
      account: { userId },
      AND: [{OR: [
        {status: { in: [...held, 'PUBLISHED'] }},
        ...(includeSimulations ? [{status:'DRY_RUN_READY' as const,scheduledJob:{simulationId:{not:null}}}] : []),
      ]}],
      OR: [{ capacityAt: range }, { publishedAt: range }, { capacityAt: null, scheduledFor: range }],
    },
    select: {
      accountId: true,
      capacityAt: true,
      scheduledFor: true,
      publishedAt: true,
      creative: {
        select: {
          campaignId: true,
          articleId: true,
          destinationUrl: true,
          campaign: { select: { websiteId: true } },
          article: { select: { canonicalUrl: true } },
        },
      },
    },
  });
  const external = await tx.externalDelivery.findMany({
    where: { userId, releaseAt: range },
    select: { websiteId: true, releaseAt: true, destinationUrl: true,
      creative: { select: { campaignId: true, articleId: true, article: { select: { canonicalUrl: true } } } } },
  });
  return [...external.map(d => ({
    accountId: 'external-' + d.websiteId, websiteId: d.websiteId, campaignId: d.creative.campaignId,
    articleId: d.creative.articleId, canonicalUrl: d.creative.article?.canonicalUrl,
    at: d.releaseAt, destinationUrl: d.destinationUrl,
  })), ...rows.map(({ accountId, capacityAt, scheduledFor, publishedAt, creative: c }) => ({
    accountId,
    at: publishedAt ?? capacityAt ?? scheduledFor,
    websiteId: c.campaign.websiteId,
    campaignId: c.campaignId,
    articleId: c.articleId,
    canonicalUrl: c.article?.canonicalUrl,
    destinationUrl: c.destinationUrl,
  }))];
}

export async function refreshCreative(tx: Tx, id: string, fallback: 'SELECTED' | 'APPROVED') {
  const rows = await tx.pin.findMany({ where: { creativeId: id }, select: { status: true } });
  const status = rows.some((p) => held.includes(p.status))
    ? 'SCHEDULED'
    : rows.some((p) => p.status === 'PUBLISHED')
      ? 'PUBLISHED'
      : fallback;
  await tx.pinCreative.updateMany({ where: { id, status: 'SCHEDULED' }, data: { status } });
}

type Use = Awaited<ReturnType<typeof loadUses>>[number];
export async function claimReservation(
  db: PrismaClient,
  userId: string,
  job: ScheduledJob,
  check: (
    slot: Use,
    history: Use[],
    rules: {
      createdAt: Date;
      dailyPinCap: number;
      timeZone: string;
      cooldownUntil: Date | null;
      pinIntervalHours: number | null;
    },
  ) => string | null,
  immediate = false,
) {
  return db.$transaction(async (tx) => {
    await lockOwner(tx, userId);
    const now = new Date();
    const pin = await tx.pin.findFirst({
      where: {
        id: job.pinId,
        creative: { externalDelivery: null },
        externalPinId: null,
        account: { userId, isActive: true },
        status: { in: ['SCHEDULED', 'RATE_LIMITED', 'RETRY_WAIT'] },
        scheduledJob: {
          id: job.id,
          status: 'PENDING',
          approvalHash: job.approvalHash,
          queueJobId: job.queueJobId,
          sendStartedAt: null,
          runAt: immediate && !job.retryCount ? job.runAt : { lte: now },
        },
      },
      include: {
        account: true,
        creative: { include: { campaign: true, article: { select: { canonicalUrl: true } } } },
      },
    });
    if (!pin || !job.approvalHash) return { problem: 'BOOKING_CHANGED' } as const;
    const c = pin.creative;
    const problem = check(
      {
        accountId: pin.accountId,
        campaignId: c.campaignId,
        articleId: c.articleId,
        websiteId: c.campaign.websiteId,
        at: now,
        destinationUrl: c.destinationUrl,
        canonicalUrl: c.article?.canonicalUrl,
      },
      await loadUses(tx, userId, now, now, pin.id, !!job.simulationId),
      { ...c.campaign, createdAt: pin.account.createdAt, cooldownUntil: pin.account.cooldownUntil },
    );
    if (problem) return { problem } as const;
    const lockedBy = randomUUID();
    await tx.pin.update({
      where: { id: pin.id, status: pin.status },
      data: { status: 'PROCESSING', capacityAt: now },
    });
    await tx.scheduledJob.update({
      where: { id: job.id, status: 'PENDING', queueJobId: job.queueJobId },
      data: {
        status: 'LOCKED',
        attempts: { increment: 1 },
        lockedBy,
        lockedAt: now,
        leaseUntil: new Date(+now + 120000),
      },
    });
    return { lockedBy } as const;
  });
}

export async function markSending(db: PrismaClient, pinId: string, lockedBy: string) {
  await db.scheduledJob.update({
    where: {
      simulationId: null,
      pinId,
      lockedBy,
      status: 'LOCKED',
      leaseUntil: { gt: new Date() },
      sendStartedAt: null,
      pin: {
        status: 'PROCESSING',
        account: { isActive: true, OR: [{ cooldownUntil: null }, { cooldownUntil: { lte: new Date() } }] },
      },
    },
    data: { sendStartedAt: new Date() },
  });
}

type Receipt = { externalPinId: string; externalPinUrl: string; worker: boolean };
type Failure = { httpStatus?: number; retryAfterMs?: number };
export async function finishDelivery(
  db: PrismaClient,
  userId: string,
  pinId: string,
  lockedBy: string,
  durationMs: number,
  result: Receipt | Failure,
) {
  return db.$transaction(async (tx) => {
    await lockOwner(tx, userId);
    const now = new Date();
    const job = await tx.scheduledJob.findFirstOrThrow({
      where: { pinId, status: 'LOCKED', lockedBy, pin: { account: { userId }, status: 'PROCESSING' } },
      include: { pin: true },
    });
    const { accountId, creativeId, boardId } = job.pin;
    const ok = 'externalPinId' in result;
    const code = ok ? 201 : result.httpStatus;
    const retry = !ok && code === 429 && job.retryCount + 1 < job.maxAttempts && !!job.queueJobId;
    const delay = ok ? 0 : Math.max(60000 * 2 ** job.retryCount, result.retryAfterMs || 0);
    const next = new Date(+now + delay);
    const status: PinStatus = ok
      ? 'PUBLISHED'
      : retry
        ? 'RETRY_WAIT'
        : code === 401 || code === 403
          ? 'AUTH_REQUIRED'
          : code && code >= 400 && code < 500 && code !== 408
            ? 'FAILED'
            : 'NEEDS_ATTENTION';
    const message = ok
      ? null
      : status === 'NEEDS_ATTENTION'
        ? 'Delivery unconfirmed. Check Pinterest before any retry.'
        : status === 'AUTH_REQUIRED'
          ? 'Reconnect Pinterest before scheduling again.'
          : 'Pinterest returned HTTP ' + code;
    if (code === 429)
      await tx.pinterestAccount.updateMany({
        where: { id: accountId, OR: [{ cooldownUntil: null }, { cooldownUntil: { lt: next } }] },
        data: { cooldownUntil: next },
      });
    await tx.pin.update({
      where: { id: pinId, status: 'PROCESSING' },
      data: {
        status,
        lastError: message,
        capacityAt: retry ? next : now,
        ...(ok
          ? { externalPinId: result.externalPinId, externalPinUrl: result.externalPinUrl, publishedAt: now }
          : {}),
      },
    });
    await tx.scheduledJob.update({
      where: { id: job.id, status: 'LOCKED', lockedBy },
      data: {
        lockedBy: null,
        lockedAt: null,
        leaseUntil: null,
        status: ok ? 'COMPLETED' : retry ? 'PENDING' : 'FAILED',
        ...(retry
          ? {
              sendStartedAt: null,
              runAt: next,
              queueJobId: 'publish_' + randomUUID(),
              retryCount: { increment: 1 },
              queueCheckAt: now,
            }
          : {}),
      },
    });
    const outcome = ok ? 'SUCCESS' : 'FAILED';
    await tx.jobAttempt.create({
      data: {
        jobId: job.id,
        attemptNo: job.attempts,
        status: outcome,
        httpStatus: code,
        errorMessage: message,
        completedAt: now,
      },
    });
    await tx.publishLog.create({
      data: { pinId, durationMs, status: outcome, externalPinId: ok ? result.externalPinId : null },
    });
    if (ok) {
      await tx.pinterestAccount.update({ where: { id: accountId }, data: { lastPublishAt: now } });
      await tx.auditLog.create({
        data: {
          userId,
          resourceType: 'PIN',
          resourceId: pinId,
          action: result.worker ? 'PIN_PUBLISHED_WORKER' : 'PIN_PUBLISHED',
          diffJson: { ...result, boardId, creativeId, accountId },
        },
      });
    }
    await refreshCreative(tx, creativeId, 'APPROVED');
    return status;
  });
}
