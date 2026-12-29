import { lockOwner, refreshCreative } from './reservations.js';
import { createHash } from 'node:crypto';
import type { PrismaClient, PinCreative, Board, PinterestAccount } from '@prisma/client';

// Only the website's own host (with or without www) may use this mapping.
export function matchesWebsite(destination: string, base: string): boolean {
  try {
    const url = new URL(destination);
    const site = new URL(base);
    const normalized = (v: URL) => v.hostname.replace(/^www\./, '').replace(/\.$/, '');
    return ['https:', 'http:'].includes(url.protocol) && ['https:', 'http:'].includes(site.protocol) &&
      !url.username && !url.password && url.port === site.port && normalized(url) === normalized(site);
  } catch {
    return false;
  }
}

// Bind the reviewed content and destination to this exact reservation. Never
// regenerate this digest while claiming a job or reading old reservations.
export function approvalHash(input: {
  creative: Pick<PinCreative, 'id' | 'campaignId' | 'articleId' | 'title' | 'description' | 'altText' | 'destinationUrl' | 'imageUrl' | 'templateId'> & { campaign: { websiteId: string; nicheId: string; website: { baseUrl: string } } };
  account: Pick<PinterestAccount, 'id' | 'userId' | 'pinterestUserId'>;
  board: Pick<Board, 'id' | 'accountId' | 'externalBoardId'>;
  scheduledFor: Date;
}) {
  const { creative: c, account: a, board: b, scheduledFor } = input;
  return createHash('sha256').update(JSON.stringify([
    'v2', c.campaign.websiteId, c.campaign.website.baseUrl, c.campaign.nicheId, a.userId, a.id, a.pinterestUserId, b.accountId, b.id, b.externalBoardId,
    c.id, c.campaignId, c.articleId, c.title, c.description, c.altText, c.destinationUrl,
    c.imageUrl, c.templateId, scheduledFor.toISOString(),
  ])).digest('hex');
}

// Recheck the claimed job, version and authorization after token refresh or other slow work.
export async function stillAuthorized(db: PrismaClient, pin: {
  id: string; accountId: string; boardId: string; creativeId: string;
  creative: { updatedAt: Date; destinationUrl: string; articleId: string | null; campaign: { websiteId: string; nicheId: string; website: { baseUrl: string } } };
  board: { externalBoardId: string };
  account: { pinterestUserId: string };
  scheduledFor: Date;
  scheduledJob: { approvalHash: string | null; simulationId?: string | null } | null;
}, userId: string, lockedBy: string) {
  if (!pin.scheduledJob?.approvalHash ||
      !matchesWebsite(pin.creative.destinationUrl, pin.creative.campaign.website.baseUrl)) return false;
  const simulationId = pin.scheduledJob.simulationId;
  return !!await db.pin.findFirst({
    where: {
      id: pin.id, status: 'PROCESSING', externalPinId: null,
      accountId: pin.accountId, boardId: pin.boardId, creativeId: pin.creativeId,
      scheduledFor: pin.scheduledFor,
      account: { ...(simulationId ? { simulated: true } : {}), isActive: true, userId, pinterestUserId: pin.account.pinterestUserId,
        token: simulationId ? { is:{OR:[{expiresAt:null},{expiresAt:{gt:new Date()}}]} } : { isNot: null },
        lastBoardSyncAt: { not: null }, boardSyncFailedAt: null, accessTier: simulationId ? 'TRIAL_SANDBOX' : { not: 'RECONNECT_REQUIRED' },
        OR: [{ simulated: true }, { simulated: false, grantedScopes: { has: 'pins:write' } }] },
      board: { ...(simulationId ? {privacy:'PUBLIC'} : {}), accountId: pin.accountId, externalBoardId: pin.board.externalBoardId, isSyncActive: true },
      creative: {
        updatedAt: pin.creative.updatedAt, status: { in: ['SCHEDULED', 'APPROVED', 'SELECTED'] },
        article: pin.creative.articleId ? { websiteId: pin.creative.campaign.websiteId, isDeleted:false, removedAt:null, ...(simulationId?{healthStatus:'HEALTHY'}:{}) } : null,
        campaign: { ...(simulationId ? {simulationId, simulationBoardId:pin.boardId, approvalMode:'FULL_WORKFLOW' as const, autoGenerateOnIngest:true} : {}),
          isActive: true, userId, website: { userId, isActive:true, baseUrl: pin.creative.campaign.website.baseUrl }, niche: { userId },
          websiteId: pin.creative.campaign.websiteId, nicheId: pin.creative.campaign.nicheId,
          boardMappings: { some: { boardId: pin.boardId,
            websiteId: pin.creative.campaign.websiteId, nicheId: pin.creative.campaign.nicheId } },
        },
      },
      scheduledJob: { simulationId:simulationId ?? null, status: 'LOCKED', lockedBy, leaseUntil: { gt: new Date() }, approvalHash: pin.scheduledJob.approvalHash },
    },
    select: { id: true },
  });
}

export async function completeSimulation(db: PrismaClient, pinId: string, durationMs: number, lockedBy: string, userId: string) {
  await db.$transaction(async tx => {
    await lockOwner(tx, userId);
    const pin = await tx.pin.update({
      where: { id: pinId, status: 'PROCESSING', AND: { externalPinId: null }, account: { isActive: true } },
      data: { status: 'DRY_RUN_READY', lastError: null },
    });
    await refreshCreative(tx, pin.creativeId, 'SELECTED');
    const job = await tx.scheduledJob.update({
      where: { pinId, status: 'LOCKED', lockedBy, leaseUntil: { gt: new Date() } },
      data: { status: 'COMPLETED', lockedBy: null, lockedAt: null, leaseUntil: null },
    });
    if (job.simulationId) {
      await tx.pinCreative.updateMany({ where: { id: pin.creativeId, status: 'SELECTED' }, data: { status: 'NEEDS_REVIEW' } });
    }
    await tx.jobAttempt.create({ data: {
      jobId: job.id, attemptNo: job.attempts, status: 'SIMULATED', completedAt: new Date(),
    } });
    await tx.publishLog.create({ data: { pinId, durationMs, status: 'SIMULATED' } });
  });
}

// A revoked or cancelled job must never be reactivated by a stale worker.
export async function releaseUnsent(db: PrismaClient, pinId: string, lockedBy: string, userId: string) {
  await db.$transaction(async tx => {
    await lockOwner(tx, userId);
    const job = await tx.scheduledJob.findFirst({ where: { pinId, status: 'LOCKED', lockedBy, sendStartedAt: null } });
    if (!job) return;
    await tx.pin.update({ where: { id: pinId, status: 'PROCESSING' },
      data: { status: 'SCHEDULED', capacityAt: job.runAt } });
    await tx.scheduledJob.update({
      where: { pinId, status: 'LOCKED', lockedBy },
      data: { status: 'PENDING', attempts: { decrement: 1 }, lockedAt: null, lockedBy: null, leaseUntil: null },
    });
  });
}

// Simulated and unconfirmed deliveries must never contribute live metrics.
export const reportedPin = {
  status: 'PUBLISHED' as const,
  externalPinId: { not: null },
  NOT: [{ externalPinId: '' }, { externalPinId: { startsWith: 'mock' } }],
};

// A slow OAuth failure must never overwrite a cancellation or a newer booking.
export async function requireReconnect(db: PrismaClient, job: {
  id: string; pinId: string; queueJobId: string | null; approvalHash: string | null;
}, claimed: false | string) {
  const { id, pinId, queueJobId, approvalHash } = job;
  const status = claimed ? 'LOCKED' as const : 'PENDING' as const;
  await db.$transaction(async tx => {
    const changed = await tx.pin.updateMany({
      where: { id: pinId, status: claimed ? 'PROCESSING' : { in: ['SCHEDULED', 'RETRY_WAIT', 'RATE_LIMITED'] },
        scheduledJob: { id, queueJobId, approvalHash, status, lockedBy: claimed || null } },
      data: { status: 'AUTH_REQUIRED', lastError: 'Reconnect Pinterest before scheduling again.' },
    });
    if (changed.count) await tx.scheduledJob.update({
      where: { id, queueJobId, approvalHash, status, lockedBy: claimed || null },
      data: { status: 'FAILED', lockedBy: null, lockedAt: null, leaseUntil: null },
    });
  });
}
