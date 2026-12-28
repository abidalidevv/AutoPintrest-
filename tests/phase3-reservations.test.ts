import { slotProblem, linkIdentity, planAutopilotRoundRobin } from '../packages/integrations/src/index.js';
import { claimReservation, markSending, finishDelivery } from '../packages/database/src/index.js';
import { recoverExpired, repairQueues } from '../apps/worker/src/reconciler.js';
import { CreateCampaignDto } from '../apps/api/src/dto/campaign.dto.js';
import { createRequire } from 'node:module';
const { plainToInstance } = createRequire(new URL('../apps/api/package.json', import.meta.url))(
  'class-transformer',
);
import { ApprovalMode } from '../packages/database/src/index.js';
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { AuditService } from '../apps/api/src/services/audit.service.js';
import { AuthService } from '../apps/api/src/services/auth.service.js';
import { CampaignsService } from '../apps/api/src/services/campaigns.service.js';
import { PinterestService } from '../apps/api/src/services/pinterest.service.js';
import { PinPublisherService } from '../apps/api/src/services/pin-publisher.service.js';
import { PublishingService } from '../apps/api/src/services/publishing.service.js';
import { UserRole, PinStatus } from '../packages/database/src/index.js';
const DAY = 86400000;
const hour = 3600000;
const at = new Date('2026-11-01T05:30:00Z');
const rules = { createdAt: at, timeZone: 'America/New_York', dailyPinCap: 20 };
const slot = {
  accountId: 'a',
  campaignId: 'c',
  websiteId: 'w',
  at,
  destinationUrl: 'https://example.org/Tree?type=A',
};

describe('Time and editorial limits', () => {
  it('compares canonical paths in both directions and keeps meaningful queries and case', () => {
    expect(linkIdentity('http://www.example.org/Tree/?utm_source=test&type=A#part')).toBe(
      linkIdentity(slot.destinationUrl),
    );
    expect(linkIdentity('https://example.org/tree?type=a')).not.toBe(linkIdentity(slot.destinationUrl));
    for (const sign of [-1, 1]) {
      const other = {
        ...slot,
        accountId: 'b',
        canonicalUrl: slot.destinationUrl,
        destinationUrl: 'https://example.org/different',
      };
      expect(slotProblem(slot, [{ ...other, at: new Date(+at + sign * (DAY - 60000)) }], rules)).toBe('LINK_24H');
      expect(slotProblem(slot, [{ ...other, at: new Date(+at + sign * DAY) }], rules)).toBeNull();
    }
  });
  it('uses local midnight even on a 25-hour day and checks future spacing', () => {
    const other = { ...slot, destinationUrl: 'https://example.org/new', accountId: 'b' };
    expect(
      slotProblem(slot, [{ ...other, at: new Date('2026-11-02T04:59Z') }], { ...rules, dailyPinCap: 1 }),
    ).toBe('CAMPAIGN_CAP');
    expect(
      slotProblem(slot, [{ ...other, at: new Date('2026-11-02T05:00Z') }], { ...rules, dailyPinCap: 1 }),
    ).toBeNull();
    expect(slotProblem(slot, [{ ...other, at: new Date(+at + 60000) }], { ...rules, pinIntervalHours: 2 })).toBe(
      'CAMPAIGN_INTERVAL',
    );
  });
  it('enforces rolling warm-up at each account age boundary', () => {
    for (const [age, limit] of [
      [3, 5],
      [4, 10],
      [7, 10],
      [8, 15],
      [14, 15],
      [15, 25],
    ] as const) {
      const history = Array.from({ length: limit }, (_, i) => ({
        ...slot,
        campaignId: 'd',
        destinationUrl: 'https://example.org/post-' + i,
        at: new Date(+at - ((i + 1) * hour) / 2),
      }));
      const policy = { ...rules, createdAt: new Date(+at - age * DAY) };
      expect(slotProblem(slot, history, policy)).toBe('ACCOUNT_WARMUP');
      expect(slotProblem(slot, history.slice(1), policy)).toBeNull();
    }
  });
});

describe('Phase 3 database and worker boundaries', () => {
  let prisma: PrismaService;
  let auditService: AuditService;
  let authService: AuthService;
  let campaignsService: CampaignsService;
  let pinterestService: PinterestService;
  let pinPublisherService: PinPublisherService;
  let publishingService: PublishingService;

  let userAId: string;
  let websiteId: string;
  let nicheId: string;
  let campaignId: string;

  const accountIdsA: string[] = [];
  const boardIdsA: string[] = [];
  const creativeIdsA: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    auditService = new AuditService(prisma);
    authService = new AuthService(prisma, auditService);
    campaignsService = new CampaignsService(prisma, auditService);
    pinterestService = new PinterestService(prisma, auditService);
    pinPublisherService = new PinPublisherService(prisma, auditService, pinterestService);
    publishingService = new PublishingService(prisma, auditService, pinPublisherService);

    const ts = Date.now();
    const uA = await authService.registerUser(
      `multi-a-${ts}@pinpilot.test`,
      'MultiStressPass2026!',
      'Multi Tenant A',
      UserRole.OWNER,
    );
    userAId = uA.id;
    const website = await prisma.website.create({
      data: {
        userId: userAId,
        name: 'Multi Account Site A',
        domain: `multi-site-${ts}.example`,
        baseUrl: `https://multi-site-${ts}.example`,
      },
    });
    websiteId = website.id;

    const niche = await prisma.niche.create({
      data: { userId: userAId, name: 'Multi Account Living', targetCountry: 'US' },
    });
    nicheId = niche.id;

    const campaign = await campaignsService.create(
      {
        name: `Multi Stress Campaign ${ts}`,
        websiteId,
        nicheId,
        dailyPinBudget: 15,
      },
      userAId,
    );
    campaignId = campaign.id;

    // Seed 30 approved creatives in bulk
    const rows = Array.from({ length: 30 }, (_, idx) => ({
      campaignId,
      title: `Multi Account Architecture Idea #${idx + 1}`,
      description: `Detailed guide #${idx + 1} for organic growth.`,
      destinationUrl: `https://multi-site-${ts}.example/post-${idx + 1}`,
      templateId: 'minimalist-typography',
      imageUrl: `/uploads/creatives/test-batch/pin-${idx + 1}.png`,
      qualityScore: 95,
      status: PinStatus.APPROVED,
    }));
    await prisma.pinCreative.createMany({ data: rows });
    const created = await prisma.pinCreative.findMany({ where: { campaignId }, select: { id: true } });
    creativeIdsA.push(...created.map((c) => c.id));
    for (let i = 0; i < 2; i++) {
      const { state } = await pinterestService.generateOAuthUrl(userAId);
      const res = await pinterestService.handleOAuthCallback(`sandbox_${state.slice(0, 8)}`, state, userAId);
      expect(res.success).toBe(true);
      accountIdsA.push(res.account.id);
      const boards = await pinterestService.syncBoards(res.account.id, userAId);
      boardIdsA.push(boards[0]!.id);
    }
    await second.$connect();
  });
  const second = new PrismaService();
  afterAll(async () => {
    if (userAId) await prisma.user.deleteMany({ where: { id: userAId } });
    await second.$disconnect();
    await prisma.$disconnect();
  });

  const request = (idx: number, account: number, days: number) => ({
    accountId: accountIdsA[account]!,
    boardId: boardIdsA[account]!,
    creativeIds: [creativeIdsA[idx]!],
    confirmRoute: true,
    scheduledFor: new Date(Date.now() + days * DAY).toISOString(),
  });

  it('keeps an inactive create, budget alias, zone and interval and rejects conflicting inputs', async () => {
    const dto = plainToInstance(CreateCampaignDto, {
      name: 'Inactive',
      websiteId,
      nicheId,
      dailyPinBudget: 2,
      isActive: false,
      pinIntervalHours: 2,
      timeZone: 'Asia/Karachi',
    });
    const saved = await campaignsService.create(dto, userAId);
    expect(await prisma.campaign.findUnique({ where: { id: saved.id } })).toMatchObject({
      dailyPinCap: 2,
      isActive: false,
      timeZone: 'Asia/Karachi',
      pinIntervalHours: 2,
    });
    await expect(campaignsService.create({ ...dto, dailyPinCap: 3 }, userAId)).rejects.toThrow(/Conflicting/);
  });

  it('serializes cap 1 across independent database connections and rolls back a partial batch', async () => {
    await prisma.campaign.update({ where: { id: campaignId }, data: { dailyPinCap: 1 } });
    const sibling = new PublishingService(second, new AuditService(second), pinPublisherService);
    const first = request(0, 0, 5);
    const both = await Promise.allSettled([
      publishingService.schedule(first, userAId),
      sibling.schedule({ ...request(1, 1, 5), scheduledFor: first.scheduledFor }, userAId),
    ]);
    expect(both.filter((b) => b.status === 'fulfilled')).toHaveLength(1);
    expect(String((both.find((b) => b.status === 'rejected') as PromiseRejectedResult).reason)).toContain(
      'CAMPAIGN_CAP',
    );
    const batch = {
      ...request(2, 0, 8),
      creativeIds: creativeIdsA.slice(2, 4),
      scheduledFor: new Date(new Date(Date.now() + 8 * DAY).setUTCHours(10, 0, 0, 0)).toISOString(),
    };
    await expect(publishingService.schedule(batch, userAId)).rejects.toThrow(/CAMPAIGN_CAP/);
    expect(await prisma.pin.count({ where: { creativeId: { in: batch.creativeIds } } })).toBe(0);
    await prisma.campaign.update({ where: { id: campaignId }, data: { dailyPinCap: 2 } });
    const reversed = { ...batch, creativeIds: [...batch.creativeIds].reverse() };
    const preview = await publishingService.schedule({ ...reversed, preview: true }, userAId);
    expect(await prisma.pin.count({ where: { creativeId: { in: batch.creativeIds } } })).toBe(0);
    const saved = await publishingService.schedule(reversed, userAId);
    expect(saved.pins.map((p) => p.creativeId)).toEqual(reversed.creativeIds);
    expect(saved.pins.map((p) => p.scheduledFor)).toEqual(preview.pins.map((p) => p.scheduledFor));
    await prisma.campaign.update({ where: { id: campaignId }, data: { dailyPinCap: 15 } });
  });

  it('repairs a failed handoff, fences competing claims, recovers only an unsent lease and holds a lost receipt', async () => {
    const outage = vi.spyOn(publishingService as any, 'getPublishingQueue').mockReturnValue({
      addBulk: async () => {
        throw new Error('queue down');
      },
    });
    const saved = await publishingService.schedule(request(4, 0, 10), userAId);
    outage.mockRestore();
    expect(saved.queuePending).toBe(true);
    const pinId = saved.pins[0].id;
    const read = () => prisma.scheduledJob.findUniqueOrThrow({ where: { pinId } });
    const job = await read();
    const ids = new Set();
    const queue = {
      getJob: async (id: string) => (ids.has(id) ? {} : null),
      add: async (_: string, data: any, opts: any) => ids.add(opts.jobId),
    } as any;
    for (const shift of [0, 180000])
      await repairQueues(prisma, { publishing: queue, generation: queue }, new Date(Date.now() + shift), userAId);
    expect(ids.has(job.queueJobId)).toBe(true);
    const claims = await Promise.all(
      [prisma, second].map((db) => claimReservation(db, userAId, job, slotProblem, true)),
    );
    expect(claims.filter((c) => c.lockedBy)).toHaveLength(1);
    const stale = claims.find((c) => c.lockedBy)!.lockedBy!;
    await recoverExpired(prisma, new Date(Date.now() + 180000), userAId);
    const renewed = await read();
    expect(renewed.queueJobId).not.toBe(job.queueJobId);
    expect(renewed.status).toBe('PENDING');
    const claim = await claimReservation(prisma, userAId, renewed, slotProblem, true);
    await expect(markSending(prisma, pinId, stale)).rejects.toThrow();
    await markSending(prisma, pinId, claim.lockedBy!);
    await recoverExpired(prisma, new Date(Date.now() + 180000), userAId);
    expect((await read()).status).toBe('FAILED');
    expect((await prisma.pin.findUniqueOrThrow({ where: { id: pinId } })).status).toBe('NEEDS_ATTENTION');
    expect((await claimReservation(second, userAId, renewed, slotProblem, true)).lockedBy).toBeUndefined();
  });

  it('preserves a receipt on a second destination cancellation', async () => {
    const one = await publishingService.schedule(request(6, 1, 20), userAId);
    const two = await publishingService.schedule(request(6, 0, 22), userAId);
    const job = await prisma.scheduledJob.findUniqueOrThrow({ where: { pinId: one.pins[0].id } });
    const claim = await claimReservation(prisma, userAId, job, slotProblem, true);
    await markSending(prisma, job.pinId, claim.lockedBy!);
    await finishDelivery(prisma, userAId, job.pinId, claim.lockedBy!, 1, {
      worker: true,
      externalPinId: 'fixture-' + job.id,
      externalPinUrl: 'https://example.org/receipt',
    });
    await publishingService.cancel(two.pins[0].id, userAId);
    expect((await prisma.pinCreative.findUniqueOrThrow({ where: { id: creativeIdsA[6]! } })).status).toBe(
      'PUBLISHED',
    );
  });

  it('backs off only the affected account and stops after three explicit 429 responses', async () => {
    // Move earlier fixture deliveries out of this synthetic send window.
    await prisma.pin.updateMany({
      where: { creativeId: { in: [creativeIdsA[4]!, creativeIdsA[6]!] } },
      data: { capacityAt: new Date(+at - 10 * DAY), publishedAt: new Date(+at - 10 * DAY) },
    });
    const saved = await publishingService.schedule(request(7, 1, 30), userAId);
    const pinId = saved.pins[0].id;
    for (let i = 0; i < 3; i++) {
      const job = await prisma.scheduledJob.findUniqueOrThrow({ where: { pinId } });
      const claim = await claimReservation(prisma, userAId, job, slotProblem, true);
      expect(claim.lockedBy).toBeTruthy();
      await markSending(prisma, pinId, claim.lockedBy!);
      const start = Date.now();
      const status = await finishDelivery(prisma, userAId, pinId, claim.lockedBy!, 1, {
        httpStatus: 429,
        retryAfterMs: 155000,
      });
      expect(status).toBe(i === 2 ? 'FAILED' : 'RETRY_WAIT');
      const account = await prisma.pinterestAccount.findUniqueOrThrow({ where: { id: accountIdsA[1]! } });
      expect(+account.cooldownUntil!).toBeGreaterThanOrEqual(start + 155000);
      expect(
        (await prisma.pinterestAccount.findUniqueOrThrow({ where: { id: accountIdsA[0]! } })).cooldownUntil,
      ).toBeNull();
      if (i === 2) break;
      const next = await prisma.scheduledJob.findUniqueOrThrow({ where: { pinId } });
      expect(next.queueJobId).not.toBe(job.queueJobId);
      expect((await claimReservation(prisma, userAId, next, slotProblem, true)).lockedBy).toBeUndefined();
      await prisma.pinterestAccount.update({ where: { id: account.id }, data: { cooldownUntil: null } });
      await prisma.scheduledJob.update({ where: { pinId }, data: { runAt: new Date(Date.now() - 1) } });
    }
  });

  it('finds eligible work beyond 300 blocked items and accounts for exclusions without publishing', async () => {
    const make = (name: string) =>
      campaignsService.create({ name, websiteId, nicheId, approvalMode: ApprovalMode.FULL_WORKFLOW }, userAId);
    const blocked = await make('Unmapped');
    const mapped = await make('Eligible');
    const c = await prisma.pinCreative.findUniqueOrThrow({ where: { id: creativeIdsA[0]! } });
    await prisma.boardMapping.create({
      data: { campaignId: mapped.id, websiteId, nicheId, boardId: boardIdsA[0]! },
    });
    await prisma.pinCreative.createMany({
      data: Array.from({ length: 301 }, (_, n) => ({
        campaignId: n === 300 ? mapped.id : blocked.id,
        id: 'page-' + blocked.id + '-' + String(n).padStart(3, '0'),
        title: 'Preview ' + n,
        description: 'Preview',
        status: PinStatus.APPROVED,
        destinationUrl: c.destinationUrl + '-' + n,
        templateId: c.templateId,
        imageUrl: c.imageUrl,
      })),
    });
    const plan = await publishingService.runAutopilotDispatch(userAId);
    expect(plan).toMatchObject({ considered: 301, scheduledCount: 0, skippedByReason: { MISSING_BOARD: 300 } });
    expect(plan.proposals).toHaveLength(1);
    expect(plan.proposals![0]!.creativeId).toMatch(/-300$/);
  });

  it('distinguishes missing accounts, missing boards and disabled routes', () => {
    const inputs = ['missing', 'disabled', 'valid', ''].map((id) => ({
      ...slot,
      id,
      userId: 'u',
      boardIds: id ? [id] : [],
    }));
    const accounts = ['disabled', 'valid'].map((id) => ({
      accountId: id,
      userId: 'u',
      defaultBoardId: id,
      boardIds: [id],
      disabled: id === 'disabled',
      pinsScheduledLast24h: 0,
      recentDestinationUrls24h: [],
    }));
    const plan = planAutopilotRoundRobin(inputs, accounts, at);
    expect(plan.skippedByReason).toEqual({ MISSING_BOARD: 1, DISABLED_ACCOUNT: 1, MISSING_ACCOUNT: 1 });
    expect(plan.assignments.length + Object.values(plan.skippedByReason).reduce((n, m) => n + m, 0)).toBe(
      plan.considered,
    );
  });
});
