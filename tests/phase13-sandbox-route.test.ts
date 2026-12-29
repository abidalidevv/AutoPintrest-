import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { PublishingService } from '../apps/api/src/services/publishing.service.js';
import { PinPublisherService } from '../apps/api/src/services/pin-publisher.service.js';
import { drainArticleEvents, persistDiscovery, markSending } from '../packages/database/src/index.js';
import { linkIdentity } from '../packages/integrations/src/index.js';
import { GenerationProcessor } from '../apps/worker/src/generation-processor.js';
import { PublishingProcessor } from '../apps/worker/src/publishing-processor.js';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

describe('Mode C owner sandbox simulation', () => {
  const db = new PrismaService(),
    userId = randomUUID(),
    campaignId = randomUUID(),
    websiteId = randomUUID(),
    nicheId = randomUUID();
  const accountId = randomUUID(),
    boardId = randomUUID(),
    domain = websiteId + '.example',
    owner = randomUUID();
  const audit = { logAction: vi.fn() } as any;
  const publisher = new PinPublisherService(db, audit, {} as any);
  const service = new PublishingService(db, audit, publisher);
  const route = { websiteId, campaignId, accountId, boardId, enabled: true };
  let uploads: string;
  beforeAll(async () => {
    uploads = await mkdtemp(path.join(os.tmpdir(), 'pp-sandbox-'));
    vi.stubEnv('UPLOADS_DIR', uploads);
    vi.stubEnv('DEFAULT_IMAGE_SOURCE', 'svg');
    vi.stubEnv('MONTHLY_AI_BUDGET_USD', '0');
    await db.user.create({
      data: {
        id: userId,
        email: userId + '@fixture.invalid',
        passwordHash: 'fixture',
        role: 'OWNER',
        fullName: 'Fixture',
      },
    });
    await db.website.create({
      data: {
        id: websiteId,
        userId,
        domain,
        baseUrl: 'https://' + domain,
        platform: 'WORDPRESS',
        name: 'Garden Crafted',
        syncLeaseOwner: owner,
        syncLeaseUntil: new Date(Date.now() + 300000),
      },
    });
    await db.niche.create({ data: { id: nicheId, userId, name: 'Gardening' } });
    await db.campaign.create({
      data: {
        id: campaignId,
        websiteId,
        nicheId,
        userId,
        name: 'Gardening',
        approvalMode: 'FULL_WORKFLOW',
        qualityThreshold: 70,
        autoGenerateOnIngest: true,
        ingestTargetCount: 1,
      },
    });
    await db.pinterestAccount.create({
      data: {
        id: accountId,
        userId,
        pinterestUserId: randomUUID(),
        simulated: true,
        lastBoardSyncAt: new Date(),
        accessTier: 'TRIAL_SANDBOX',
        token: { create: { iv: 'fixture', tag: 'fixture', encryptedAccessToken: 'fixture' } },
        boards: { create: { id: boardId, externalBoardId: randomUUID(), name: 'Herbs' } },
      },
    });
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await db.user.deleteMany({ where: { id: userId } });
    await db.$disconnect();
    if (uploads) await rm(uploads, { recursive: true, force: true });
  });
  async function generate(slug: string, subject = slug) {
    const site = await db.website.findUniqueOrThrow({ where: { id: websiteId } });
    const title = 'How to grow ' + subject + ' in a kitchen garden';
    await persistDiscovery(
      db,
      site,
      owner,
      1,
      {
        items: [
          {
            title,
            canonicalUrl: site.baseUrl + '/' + slug,
            source: 'wp',
            excerpt: title,
            content: (title + ' with rich compost and regular watering. ').repeat(20),
          },
        ],
        wpComplete: false,
        partialCursor: null,
        sitemapOffset: 0,
      },
      linkIdentity,
    );
    expect(await drainArticleEvents(db, userId)).toBe(1);
    const b = await db.generationBatch.findFirstOrThrow({ where: { userId, status: 'QUEUED' } });
    await new GenerationProcessor().processBatchJob({ id: b.queueJobId, data: b.jobPayload } as any);
    return db.pinCreative.findFirstOrThrow({
      where: { batchId: b.id },
      include: { qualityCheck: true, mediaAssets: true },
    });
  }
  it('leaves earlier drafts alone and refuses live or unrelated accounts', async () => {
    await generate('basil');
    expect(await service.sweepSandbox(userId)).toBe(0);
    await expect(service.setSandboxRoute({ ...route, websiteId: randomUUID() }, userId)).rejects.toThrow();
    await db.pinterestAccount.update({ where: { id: accountId }, data: { simulated: false } });
    await expect(service.setSandboxRoute(route, userId)).rejects.toThrow();
    await db.pinterestAccount.update({ where: { id: accountId }, data: { simulated: true } });
    await service.setSandboxRoute(route, userId);
    expect(await service.sweepSandbox(userId)).toBe(0);
  });
  it('simulates a new eligible draft once across concurrent schedulers and restart without a network dispatch', async () => {
    await service.setSandboxRoute(route, userId);
    const draft = await generate('rosemary');
    expect(draft.qualityCheck?.hardFails).toEqual([]);
    expect(draft.mediaAssets[0]?.rightsForSimulation).toBe(true);
    await service.pauseAll(userId);
    expect(await service.sweepSandbox(userId)).toBe(0);
    await service.resumeAll(userId);
    const second = new PublishingService(db, audit, publisher);
    const result = await Promise.all([service.sweepSandbox(userId), second.sweepSandbox(userId)]);
    expect(result.sort()).toEqual([0, 1]);
    const pin = await db.pin.findFirstOrThrow({
      where: { creativeId: draft.id },
      include: { scheduledJob: true },
    });
    expect(pin.scheduledJob?.simulationId).toBeTruthy();
    expect(pin.externalPinId).toBeNull();
    expect(await new PublishingService(db, audit, publisher).sweepSandbox(userId)).toBe(0);
    const worker = new PublishingProcessor();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(+pin.scheduledFor + 5000));
    try {
      await (worker as any).processPublishJob({
        id: pin.scheduledJob!.queueJobId,
        data: { pinId: pin.id, accountId, userId, creativeId: draft.id, boardId },
      });
    } finally {
      vi.useRealTimers();
    }
    expect(await db.pin.findUnique({ where: { id: pin.id } })).toMatchObject({
      status: 'DRY_RUN_READY',
      externalPinId: null,
    });
    expect((await db.pinCreative.findUniqueOrThrow({ where: { id: draft.id } })).status).toBe('NEEDS_REVIEW');
    expect(await db.publishLog.count({ where: { pinId: pin.id, status: 'SIMULATED' } })).toBe(1);
  });
  it('cancels pending simulations when stopped and never authorizes real sends', async () => {
    await service.setSandboxRoute(route, userId);
    const duplicate = await generate('another-rosemary', 'rosemary');
    expect(duplicate.qualityCheck?.hardFails.join(' ')).toMatch(/duplicate/i);
    expect(await service.sweepSandbox(userId)).toBe(0);
    const draft = await generate('thyme');
    expect(draft.qualityCheck?.hardFails).toEqual([]);
    expect(draft.qualityCheck?.totalScore).toBeGreaterThanOrEqual(70);
    expect(draft.qualityCheck!.checkedAt.getTime()).toBeGreaterThanOrEqual(draft.updatedAt.getTime());
    expect(await service.sweepSandbox(userId)).toBe(1);
    const pin = await db.pin.findFirstOrThrow({ where: { creativeId: draft.id } });
    const earlier = await db.pin.findFirst({ where: { accountId, status: 'DRY_RUN_READY' } });
    if (earlier) expect(+pin.scheduledFor - +earlier.capacityAt!).toBeGreaterThanOrEqual(1800000);
    await expect(
      service.schedule(
        {
          creativeIds: [draft.id],
          accountId,
          boardId,
          scheduledFor: new Date(Date.now() + 7200000).toISOString(),
        },
        userId,
      ),
    ).rejects.toThrow('Stop the simulation');
    const lock = randomUUID();
    await db.scheduledJob.update({
      where: { pinId: pin.id },
      data: { status: 'LOCKED', lockedBy: lock, leaseUntil: new Date(Date.now() + 90000) },
    });
    await db.pin.update({ where: { id: pin.id }, data: { status: 'PROCESSING' } });
    await expect(markSending(db, pin.id, lock)).rejects.toThrow();
    const { stillAuthorized } = await import('../packages/database/src/dispatch.js');
    const snapshot = await db.pin.findUniqueOrThrow({
      where: { id: pin.id },
      include: {
        account: true,
        board: true,
        scheduledJob: true,
        creative: { include: { campaign: { include: { website: true } } } },
      },
    });
    expect(await stillAuthorized(db, snapshot, userId, lock)).toBe(true);
    await db.board.update({ where: { id: boardId }, data: { isSyncActive: false } });
    expect(await stillAuthorized(db, snapshot, userId, lock)).toBe(false);
    await db.board.update({ where: { id: boardId }, data: { isSyncActive: true } });
    await db.encryptedToken.update({ where: { pinterestAccountId: accountId }, data: { expiresAt: new Date(0) } });
    expect(await stillAuthorized(db, snapshot, userId, lock)).toBe(false);
    await service.setSandboxRoute({ ...route, enabled: false }, userId);
    expect((await db.pin.findUniqueOrThrow({ where: { id: pin.id } })).status).toBe('CANCELLED');
    expect(await db.scheduledJob.count({ where: { pinId: pin.id, status: 'CANCELLED' } })).toBe(1);
  });
});
