import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { AuditService } from '../apps/api/src/services/audit.service.js';
import { PinterestService } from '../apps/api/src/services/pinterest.service.js';
import { PinPublisherService } from '../apps/api/src/services/pin-publisher.service.js';

it('disconnect removes access, preserves history and never revives old jobs on reconnect', async () => {
  const db = new PrismaService();
  const audit = new AuditService(db);
  const pinterest = new PinterestService(db, audit);
  const publisher = new PinPublisherService(db, audit, pinterest);
  const userId = randomUUID();
  const other = randomUUID();
  const mock = { accessToken: 'mock_' + userId };
  try {
    for (const id of [userId, other]) {
      await db.user.create({ data: { id, email: id + '@test.invalid', fullName: 'Fixture', passwordHash: 'disabled' } });
    }
    const { account } = await pinterest.connectDirectToken(userId, mock);
    const accountId = account.id;
    const { id: boardId } = await db.board.findFirstOrThrow({ where: { accountId } });
    const domain = userId + '.invalid';
    const site = await db.website.create({ data: { userId, name: 'Fixture', domain, baseUrl: 'https://' + domain } });
    const niche = await db.niche.create({ data: { userId, name: 'Fixture' } });
    const campaign = await db.campaign.create({ data: { userId, name: 'Test', websiteId: site.id, nicheId: niche.id } });
    const c = await db.pinCreative.create({ data: { campaignId: campaign.id, title: 'A', description: 'B',
      imageUrl: 'image.png', destinationUrl: site.baseUrl, templateId: 'fixture', status: 'SCHEDULED' } });
    const date = new Date();
    const base = { accountId, boardId, creativeId: c.id, scheduledFor: date };
    const pin = await db.pin.create({ data: { ...base, status: 'PUBLISHED', externalPinId: randomUUID(),
      idempotencyKey: randomUUID(), publishedAt: date } });
    const pinId = pin.id;
    const job = await db.scheduledJob.create({ data: { pinId, runAt: date, status: 'COMPLETED' } });
    await db.jobAttempt.create({ data: { jobId: job.id, attemptNo: 1, status: 'SUCCESS' } });
    await db.publishLog.create({ data: { pinId, durationMs: 4, status: 'SUCCESS' } });
    await db.pinterestAnalyticsDaily.create({ data: { pinId, boardId, date, saves: 3 } });
    await db.pinAttributionDaily.create({ data: { pinId, creativeId: c.id, date, ga4Sessions: 4 } });
    const pending = await db.pin.create({ data: { ...base, idempotencyKey: randomUUID(), scheduledJob: { create: { runAt: date } } } });
    const active = await db.pin.create({ data: { ...base, idempotencyKey: randomUUID(), status: 'PROCESSING' } });
    await expect(pinterest.disconnectPreview(accountId, other)).rejects.toThrow();
    await expect(pinterest.disconnect(accountId, other)).rejects.toThrow();
    expect(await pinterest.disconnectPreview(accountId, userId)).toMatchObject({ pins: 3, pendingJobs: 1 });
    expect(await pinterest.disconnect(accountId, userId)).toMatchObject({ cancelledJobs: 1, cancelledPins: 1, checkReceipts: 1 });
    expect(await pinterest.listAccounts(userId)).toHaveLength(0);
    await expect(publisher.publishPin(pending.id, userId)).rejects.toThrow();
    expect(await db.encryptedToken.count({ where: { pinterestAccountId: accountId } })).toBe(0);
    expect(await pinterest.disconnect(accountId, userId)).toMatchObject({ cancelledPins: 0, cancelledJobs: 0 });
    await expect(pinterest.connectDirectToken(other, mock)).rejects.toThrow();
    expect((await pinterest.connectDirectToken(userId, mock)).account.id).toEqual(accountId);
    await expect(publisher.publishPin(pending.id, userId)).rejects.toThrow();
    await expect(publisher.publishPin(active.id, userId)).rejects.toThrow();
    expect(await db.pin.findUnique({ where: { id: pending.id }, include: { scheduledJob: true } }))
      .toMatchObject({ status: 'CANCELLED', scheduledJob: { status: 'CANCELLED' } });
    expect(await db.pin.findUnique({ where: { id: active.id } })).toMatchObject({ status: 'NEEDS_ATTENTION' });
    expect(await db.pin.findUnique({ where: { id: pinId }, include: { board: true, publishLogs: true,
      analytics: true, attributions: true, scheduledJob: { include: { jobAttempts: true } } } }))
      .toMatchObject({ status: 'PUBLISHED', board: { id: boardId }, publishLogs: [{ status: 'SUCCESS' }],
        analytics: [{ saves: 3 }], attributions: [{ ga4Sessions: 4 }],
        scheduledJob: { status: 'COMPLETED', jobAttempts: [{ status: 'SUCCESS' }] } });
  } finally {
    await db.user.deleteMany({ where: { id: { in: [userId, other] } } });
    await db.$disconnect();
  }
});
