import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { randomUUID, createHash } from 'node:crypto';
import {
  lockOwner,
  refreshCreative,
  type PrismaClient,
  type Prisma,
  type Campaign,
  type Board,
} from '@pinpilot/database';
import type { SandboxRouteDto } from '../dto/publishing.dto.js';

function scope(c: Campaign, b: Board, remoteAccount: string) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        'sandbox-v1',
        c.userId,
        c.websiteId,
        c.nicheId,
        c.id,
        c.policyRevision,
        b.accountId,
        remoteAccount,
        b.id,
        b.externalBoardId,
        b.name,
      ]),
    )
    .digest('hex');
}

async function confirmedBoard(tx: Prisma.TransactionClient, userId: string, boardId: string, accountId?: string) {
  const board = await tx.board.findFirst({
    where: {
      id: boardId,
      accountId,
      isSyncActive: true,
      privacy: 'PUBLIC',
      account: {
        userId,
        isActive: true,
        simulated: true,
        accessTier: 'TRIAL_SANDBOX',
        lastBoardSyncAt: { not: null },
        boardSyncFailedAt: null,
        token: { is: { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } },
      },
    },
    include: { account: { select: { pinterestUserId: true } } },
  });
  if (!board) throw new ForbiddenException('Choose a connected local sandbox account and an active public board.');
  return board;
}

export async function configureSandbox(db: PrismaClient, userId: string, dto: SandboxRouteDto) {
  return db.$transaction(
    async (tx) => {
      await lockOwner(tx, userId);
      const c = await tx.campaign.findFirst({
        where: {
          id: dto.campaignId,
          userId,
          websiteId: dto.websiteId,
          user: { isActive: true, role: 'OWNER' },
          website: { userId },
          niche: { userId },
        },
      });
      if (!c) throw new ForbiddenException('The workspace owner must confirm this website and campaign.');
      let board = null;
      if (dto.enabled) {
        if (
          !dto.accountId ||
          !dto.boardId ||
          !c.isActive ||
          c.approvalMode !== 'FULL_WORKFLOW' ||
          !c.autoGenerateOnIngest ||
          !(await tx.website.count({ where: { id: c.websiteId, userId, isActive: true } }))
        )
          throw new BadRequestException(
            'Enable Auto drafts on an active Mode C campaign, then select a sandbox account and board.',
          );
        board = await confirmedBoard(tx, userId, dto.boardId, dto.accountId);
        if (c.simulationId && c.simulationScope === scope(c, board, board.account.pinterestUserId))
          return { enabled: true, boardId: board.id };
        const key = { campaignId: c.id, boardId: board.id };
        const mapping = { websiteId: c.websiteId, nicheId: c.nicheId };
        await tx.boardMapping.upsert({
          where: { campaignId_boardId: key },
          create: { ...key, ...mapping },
          update: mapping,
        });
      }
      if (c.simulationId) {
        const pending = await tx.scheduledJob.findMany({
          where: {
            simulationId: c.simulationId,
            status: { in: ['PENDING', 'LOCKED'] },
            sendStartedAt: null,
            pin: { externalPinId: null, creative: { campaignId: c.id } },
          },
          select: { id: true, pinId: true, pin: { select: { creativeId: true } } },
        });
        for (const job of pending) {
          await tx.scheduledJob.update({
            where: { id: job.id, simulationId: c.simulationId, sendStartedAt: null },
            data: { status: 'CANCELLED', lockedAt: null, lockedBy: null, leaseUntil: null },
          });
          await tx.pin.update({
            where: { id: job.pinId, AND: { externalPinId: null } },
            data: { status: 'CANCELLED', lastError: 'Sandbox route stopped.' },
          });
          await refreshCreative(tx, job.pin.creativeId, 'SELECTED');
          await tx.pinCreative.updateMany({
            where: { id: job.pin.creativeId, status: 'SELECTED' },
            data: { status: 'NEEDS_REVIEW' },
          });
        }
      }
      const id = board ? randomUUID() : null;
      await tx.campaign.update({
        where: { id: c.id },
        data: {
          simulationId: id,
          simulationBoardId: board?.id ?? null,
          simulationScope: board ? scope(c, board, board.account.pinterestUserId) : null,
          simulationSince: board ? new Date() : null,
          simulationCheckedAt: null,
          simulationResult: board ? 'WAITING_FOR_NEW_DRAFT' : 'STOPPED',
        },
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: board ? 'SANDBOX_ROUTE_ENABLED' : 'SANDBOX_ROUTE_STOPPED',
          resourceType: 'CAMPAIGN',
          resourceId: c.id,
          diffJson: {
            channel: 'SANDBOX',
            websiteId: c.websiteId,
            boardId: board?.id ?? null,
            accountId: board?.accountId ?? null,
            simulationId: id,
          },
        },
      });
      return { enabled: !!board, boardId: board?.id ?? null };
    },
    { timeout: 30000 },
  );
}

// Internal only. This runs under the scheduling transaction's owner lock.
// A simulation never changes DRAFT to a reusable live approval.
export async function eligibleSandboxDraft(
  tx: Prisma.TransactionClient,
  userId: string,
  id: string,
  boardId: string,
  simulationId: string,
) {
  const b = await confirmedBoard(tx, userId, boardId);
  const draft = await tx.pinCreative.findFirst({
    where: {
      id,
      status: 'DRAFT',
      pins: { none: {} },
      externalDelivery: null,
      article: { healthStatus: 'HEALTHY', removedAt: null, isDeleted: false },
      batch: { status: 'COMPLETED', userId },
      campaign: {
        simulationId,
        userId,
        simulationBoardId: boardId,
        autoGenerateOnIngest: true,
        approvalMode: 'FULL_WORKFLOW',
        isActive: true,
        user: { role: 'OWNER', isActive: true },
        website: { userId, isActive: true },
        niche: { userId },
      },
      qualityCheck: { hardFails: { isEmpty: true } },
    },
    include: { campaign: true, qualityCheck: true, mediaAssets: true, article: true },
  });
  if (!draft || !draft.article || !draft.batchId || !draft.qualityCheck) return false;
  const c = draft.campaign;
  if (
    !c.simulationSince ||
    draft.createdAt < c.simulationSince ||
    draft.article.websiteId !== c.websiteId ||
    c.simulationScope !== scope(c, b, b.account.pinterestUserId) ||
    draft.qualityCheck.totalScore < c.qualityThreshold ||
    draft.qualityCheck.checkedAt < draft.updatedAt ||
    !draft.mediaAssets.some(
      (a) => a.publicUrl === draft.imageUrl && a.rightsForSimulation && a.width === 1000 && a.height === 1500,
    ) ||
    !(await tx.articleVersionEvent.count({
      where: {
        userId,
        campaignId: c.id,
        websiteId: c.websiteId,
        articleId: draft.article.id,
        eventType: { in: ['CREATED', 'UPDATED'] },
        createdAt: { gte: c.simulationSince },
        policyRevision: c.policyRevision,
        generationBatchId: draft.batchId,
        status: 'COMPLETED',
        articleVersion: { contentHash: draft.article.contentHash },
      },
    }))
  )
    return false;
  return true;
}
