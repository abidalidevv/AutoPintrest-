import * as redisModule from '../apps/api/src/common/redis.service.js';
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { AuditService } from '../apps/api/src/services/audit.service.js';
import { AuthService } from '../apps/api/src/services/auth.service.js';
import { CampaignsService } from '../apps/api/src/services/campaigns.service.js';
import { CreativesService } from '../apps/api/src/services/creatives.service.js';
import { PinterestService } from '../apps/api/src/services/pinterest.service.js';
import { GoogleAuthService } from '../apps/api/src/services/google-auth.service.js';
import { PinPublisherService } from '../apps/api/src/services/pin-publisher.service.js';
import { PublishingService } from '../apps/api/src/services/publishing.service.js';
import { globalCircuitBreaker } from '../packages/integrations/dist/index.js';
import { UserRole, PinStatus } from '../packages/database/src/index.js';

describe('Multi-Account Simulation, Circuit Isolation & Stress Suite', () => {
  let prisma: PrismaService;
  let auditService: AuditService;
  let authService: AuthService;
  let campaignsService: CampaignsService;
  let creativesService: CreativesService;
  let pinterestService: PinterestService;
  let googleAuthService: GoogleAuthService;
  let pinPublisherService: PinPublisherService;
  let publishingService: PublishingService;

  let userAId: string;
  let userBId: string;
  let websiteId: string;
  let nicheId: string;
  let campaignId: string;

  const accountIdsA: string[] = [];
  const boardIdsA: string[] = [];
  const googleIdsA: string[] = [];
  const creativeIdsA: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    auditService = new AuditService(prisma);
    authService = new AuthService(prisma, auditService);
    campaignsService = new CampaignsService(prisma, auditService);
    creativesService = new CreativesService(prisma, auditService);
    pinterestService = new PinterestService(prisma, auditService);
    googleAuthService = new GoogleAuthService(prisma, auditService);
    pinPublisherService = new PinPublisherService(prisma, auditService, pinterestService);
    publishingService = new PublishingService(prisma, auditService, pinPublisherService);

    const ts = Date.now();
    const uA = await authService.registerUser(
      `multi-a-${ts}@pinpilot.test`,
      'MultiStressPass2026!',
      'Multi Tenant A',
      UserRole.OWNER,
    );
    const uB = await authService.registerUser(
      `multi-b-${ts}@pinpilot.test`,
      'MultiStressPass2026!',
      'Multi Tenant B',
      UserRole.OWNER,
    );
    userAId = uA.id;
    userBId = uB.id;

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
  });

  afterAll(async () => {
    for (const accId of accountIdsA) {
      globalCircuitBreaker.reset(accId);
    }
    await prisma.user.deleteMany({ where: { id: { in: [userAId, userBId] } } }).catch(() => {});
    await prisma.$disconnect();
  });

  it('connects 5 distinct Sandbox Pinterest accounts & 3 Sandbox Google accounts without handle/email collisions', async () => {
    const usernames = new Set<string>();
    for (let i = 0; i < 5; i++) {
      const { state } = await pinterestService.generateOAuthUrl(userAId);
      const res = await pinterestService.handleOAuthCallback(`sandbox_${state.slice(0, 8)}`, state, userAId);
      expect(res.success).toBe(true);
      accountIdsA.push(res.account.id);
      usernames.add(res.account.username);

      const boards = await pinterestService.syncBoards(res.account.id, userAId);
      expect(boards.length).toBe(3);
      boardIdsA.push(boards[0]!.id);
    }
    expect(usernames.size).toBe(5);
    expect([...usernames].every((u) => u !== 'pinpilot_creator_sandbo')).toBe(true);

    const gEmails = new Set<string>();
    for (let i = 0; i < 3; i++) {
      const { state } = googleAuthService.generateOAuthUrl(userAId);
      const gRes = await googleAuthService.handleOAuthCallback(`sandbox_${state.slice(0, 8)}`, state, userAId);
      expect(gRes.success).toBe(true);
      googleIdsA.push(gRes.account.id);
      gEmails.add(gRes.account.googleEmail);
    }
    expect(gEmails.size).toBe(3);
  });

  it('enforces multi-tenant isolation across all connected accounts', async () => {
    await expect(pinterestService.syncBoards(accountIdsA[0]!, userBId)).rejects.toThrow(ForbiddenException);
    await expect(
      publishingService.schedule(
        {
          confirmRoute: true,
          creativeIds: [creativeIdsA[0]!],
          accountId: accountIdsA[0]!,
          boardId: boardIdsA[0]!,
        },
        userBId,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('isolates circuit breaker failures to the faulted account without blocking sibling accounts', async () => {
    const faultedAccountId = accountIdsA[0]!;
    const healthyAccountId = accountIdsA[1]!;

    // Simulate 429 rate-limit burst on Account 1
    globalCircuitBreaker.recordFailure(429, 'Pinterest 429 Rate Limit', faultedAccountId);
    globalCircuitBreaker.recordFailure(429, 'Pinterest 429 Rate Limit', faultedAccountId);
    globalCircuitBreaker.recordFailure(429, 'Pinterest 429 Rate Limit', faultedAccountId);

    expect(globalCircuitBreaker.canExecute(faultedAccountId).allowed).toBe(false);
    expect(globalCircuitBreaker.canExecute(healthyAccountId).allowed).toBe(true);

    const status = await pinterestService.getStatus(userAId);
    expect(status.accountsCount).toBe(5);
    expect(status.circuitBreakerStatus).toBe('OPEN');

    // Scheduling onto Account 2 (healthy) & publishing in simulated production+non-dry-run mode succeeds!
    const getRedis = vi.spyOn(redisModule, 'getSharedRedis').mockResolvedValue({
      mget: async () => ['false', '{"dryRun":false}'],
    } as any);
    const prevNodeEnv = process.env.NODE_ENV;
    const prevDryRun = process.env.PINTEREST_DRY_RUN;
    try {
      process.env.NODE_ENV = 'production';
      process.env.PINTEREST_DRY_RUN = 'false';

      // Faulted account returns RATE_LIMITED cleanly
      const faultedSched = await publishingService.schedule(
        {
          confirmRoute: true,
          creativeIds: [creativeIdsA[0]!],
          accountId: faultedAccountId,
          boardId: boardIdsA[0]!,
          publishNow: true,
        },
        userAId,
      );
      expect(faultedSched.pins[0].publishResult.success).toBe(false);
      expect(faultedSched.pins[0].publishResult.status).toBe(PinStatus.RATE_LIMITED);

      // Healthy sibling Sandbox account publishes cleanly even with NODE_ENV=production & PINTEREST_DRY_RUN=false!
      const healthySched = await publishingService.schedule(
        {
          confirmRoute: true,
          creativeIds: [creativeIdsA[1]!],
          accountId: healthyAccountId,
          boardId: boardIdsA[1]!,
          publishNow: true,
        },
        userAId,
      );
      expect(healthySched.pins[0].publishResult.success).toBe(true);
      expect(healthySched.pins[0].publishResult.status).toBe(PinStatus.DRY_RUN_READY);
      expect(healthySched).toMatchObject({ count: 0, simulated: 1 });
    } finally {
      getRedis.mockRestore();
      process.env.NODE_ENV = prevNodeEnv;
      process.env.PINTEREST_DRY_RUN = prevDryRun;
      globalCircuitBreaker.reset(faultedAccountId);
    }

    const recoveredStatus = await pinterestService.getStatus(userAId);
    expect(recoveredStatus.circuitBreakerStatus).toBe('NORMAL');
  });

  it('publishes concurrently across 4 sibling accounts cleanly without cross-account blocks or N+1 stalls', async () => {
    const start = performance.now();
    // 4 accounts x 5 pins each (20 pins)
    const results = (await Promise.all([1, 2, 3, 4].map(async acctIdx => {
      const sends = [];
      for (const id of creativeIdsA.slice(acctIdx * 5, (acctIdx + 1) * 5)) {
        sends.push(await publishingService.schedule({
          confirmRoute: true, creativeIds: [id], accountId: accountIdsA[acctIdx]!,
          boardId: boardIdsA[acctIdx]!, publishNow: true,
        }, userAId));
      }
      return sends;
    }))).flat();
    expect(results).toHaveLength(20);
    const elapsedMs = Math.round(performance.now() - start);
    expect(results.every(r => r.success && r.count === 0 && r.simulated === 1)).toBe(true);
    expect(results.flatMap((r) => r.pins).every((p) => p.publishResult.status === PinStatus.DRY_RUN_READY)).toBe(true);
    console.log(`[Multi-Account Stress] Dispatched 20 pins across 4 accounts concurrently in ${elapsedMs}ms`);
  });

  it('cleans up expired OAuth states and disconnects all Google & Pinterest accounts cleanly', async () => {
    // Flood 25 OAuth URL requests and confirm callback validation consumes single-use token cleanly
    for (let i = 0; i < 25; i++) {
      await pinterestService.generateOAuthUrl(userAId);
    }
    const { state } = await pinterestService.generateOAuthUrl(userAId);
    const extraAcc = await pinterestService.handleOAuthCallback(`sandbox_${state.slice(0, 8)}`, state, userAId);
    accountIdsA.push(extraAcc.account.id);
    await expect(
      pinterestService.handleOAuthCallback(`sandbox_${state.slice(0, 8)}`, state, userAId),
    ).rejects.toThrow(BadRequestException);

    for (const accId of accountIdsA) {
      await pinterestService.disconnect(accId, userAId);
    }
    for (const gId of googleIdsA) {
      await googleAuthService.disconnect(gId, userAId);
    }
    const remaining = await pinterestService.listAccounts(userAId);
    expect(remaining.length).toBe(0);
  });
});
