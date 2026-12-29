import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'crypto';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { AuthService } from '../apps/api/src/services/auth.service.js';
import { WebsitesService } from '../apps/api/src/services/websites.service.js';
import { NichesService } from '../apps/api/src/services/niches.service.js';
import { CampaignsService } from '../apps/api/src/services/campaigns.service.js';
import { ArticlesService } from '../apps/api/src/services/articles.service.js';
import { CreativesService } from '../apps/api/src/services/creatives.service.js';
import { AuditService } from '../apps/api/src/services/audit.service.js';
import { AuthController } from '../apps/api/src/controllers/auth.controller.js';
import { WebsitesController } from '../apps/api/src/controllers/websites.controller.js';
import { NichesController } from '../apps/api/src/controllers/niches.controller.js';
import { CampaignsController } from '../apps/api/src/controllers/campaigns.controller.js';
import { CreativesController } from '../apps/api/src/controllers/creatives.controller.js';
import { AuthGuard } from '../apps/api/src/guards/auth.guard.js';
import { ForbiddenException, UnauthorizedException, BadRequestException, NotFoundException } from '@nestjs/common';
import { UserRole, PlatformType, ApprovalMode, PinStatus } from '../packages/database/src/index.js';

describe('Milestone M2: Backend API Integration & Real Authentication (PostgreSQL)', () => {
  let prisma: PrismaService;
  let auditService: AuditService;
  let authService: AuthService;
  let websitesService: WebsitesService;
  let nichesService: NichesService;
  let campaignsService: CampaignsService;
  let articlesService: ArticlesService;
  let creativesService: CreativesService;

  let authController: AuthController;
  let websitesController: WebsitesController;
  let nichesController: NichesController;
  let campaignsController: CampaignsController;
  let creativesController: CreativesController;
  let authGuard: AuthGuard;

  // Test Tenants
  const tenantAEmail = `tenant-a-${Date.now()}@test.pinpilot.ai`;
  const tenantBEmail = `tenant-b-${Date.now()}@test.pinpilot.ai`;
  let tenantA: { id: string; email: string; token: string };
  let tenantB: { id: string; email: string; token: string };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.onModuleInit();

    auditService = new AuditService(prisma);
    authService = new AuthService(prisma, auditService);
    websitesService = new WebsitesService(prisma, auditService);
    nichesService = new NichesService(prisma, auditService);
    campaignsService = new CampaignsService(prisma, auditService);
    articlesService = new ArticlesService(prisma, auditService);
    creativesService = new CreativesService(prisma, auditService);

    authController = new AuthController(authService);
    websitesController = new WebsitesController(websitesService);
    nichesController = new NichesController(nichesService);
    campaignsController = new CampaignsController(campaignsService);
    creativesController = new CreativesController(creativesService);
    authGuard = new AuthGuard(authService);

    // Register Tenant A and Tenant B
    const userA = await authService.registerUser(tenantAEmail, 'PasswordA2026!', 'Tenant A Admin', UserRole.OWNER);
    const loginA = await authService.login(tenantAEmail, 'PasswordA2026!');
    tenantA = { id: userA.id, email: userA.email, token: loginA.token };

    const userB = await authService.registerUser(tenantBEmail, 'PasswordB2026!', 'Tenant B Admin', UserRole.OWNER);
    const loginB = await authService.login(tenantBEmail, 'PasswordB2026!');
    tenantB = { id: userB.id, email: userB.email, token: loginB.token };
  });

  afterAll(async () => {
    // Cleanup created test tenants and cascading data
    if (tenantA?.id) await prisma.user.delete({ where: { id: tenantA.id } }).catch(() => {});
    if (tenantB?.id) await prisma.user.delete({ where: { id: tenantB.id } }).catch(() => {});
    await prisma.onModuleDestroy();
  });

  describe('1. Real Database Authentication & Session Lifecycle', () => {
    it('authenticates valid credentials, sets token, and persists session in PostgreSQL', async () => {
      const loginRes = await authService.login(tenantA.email, 'PasswordA2026!');
      expect(loginRes.token).toBeDefined();
      expect(loginRes.token).toHaveLength(64); // 32 bytes hex = 64 chars
      expect(loginRes.user.email).toBe(tenantA.email);

      // Verify session exists in PostgreSQL sessions table by tokenHash
      const tokenHash = crypto.createHash('sha256').update(loginRes.token).digest('hex');
      const dbSession = await prisma.session.findUnique({
        where: { tokenHash },
        include: { user: true },
      });

      expect(dbSession).toBeDefined();
      expect(dbSession?.userId).toBe(tenantA.id);
      expect(dbSession?.expiresAt.getTime()).toBeGreaterThan(Date.now());
    });

    it('rejects incorrect password credentials with UnauthorizedException', async () => {
      await expect(authService.login(tenantA.email, 'WrongPassword999!')).rejects.toThrow(UnauthorizedException);
    });

    it('rejects unknown email addresses with UnauthorizedException', async () => {
      await expect(authService.login('nonexistent-ghost@pinpilot.ai', 'Password2026!')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejects disabled/inactive user accounts', async () => {
      const disabledEmail = `disabled-${Date.now()}@test.pinpilot.ai`;
      const disabledUser = await authService.registerUser(disabledEmail, 'Password2026!', 'Disabled User');
      await prisma.user.update({
        where: { id: disabledUser.id },
        data: { isActive: false },
      });

      await expect(authService.login(disabledEmail, 'Password2026!')).rejects.toThrow(/disabled/i);

      // Clean up disabled user
      await prisma.user.delete({ where: { id: disabledUser.id } });
    });

    it('validates session on protected route via AuthGuard and attaches user', async () => {
      const mockReq: any = {
        cookies: { pinpilot_session: tenantA.token },
        headers: {},
      };
      const mockContext: any = {
        switchToHttp: () => ({ getRequest: () => mockReq }),
      };

      const canActivate = await authGuard.canActivate(mockContext);
      expect(canActivate).toBe(true);
      expect(mockReq.user).toBeDefined();
      expect(mockReq.user.id).toBe(tenantA.id);
      expect(mockReq.user.email).toBe(tenantA.email);
    });

    it('rejects requests without session cookie or bearer token in AuthGuard', async () => {
      const mockReq: any = { cookies: {}, headers: {} };
      const mockContext: any = {
        switchToHttp: () => ({ getRequest: () => mockReq }),
      };

      await expect(authGuard.canActivate(mockContext)).rejects.toThrow(UnauthorizedException);
    });

    it('revokes session on logout from memory and PostgreSQL database', async () => {
      const tempLogin = await authService.login(tenantA.email, 'PasswordA2026!');
      const rawToken = tempLogin.token;

      // Revoke session
      const revocation = authService.revokeSession(rawToken, tenantA.id);

      // Verify synchronous in-memory rejection
      await expect(authService.validateSession(rawToken)).rejects.toThrow(UnauthorizedException);

      // Verify async database rejection
      await expect(authService.validateSessionAsync(rawToken)).rejects.toThrow(UnauthorizedException);

      // The guard rejects immediately, but persistence is asynchronous.
      await revocation;
      // Verify removed from PostgreSQL sessions table
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const dbRecord = await prisma.session.findUnique({ where: { tokenHash } });
      expect(dbRecord).toBeNull();
    });

    it('rejects expired sessions and cleans up the expired record', async () => {
      const expiredToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(expiredToken).digest('hex');

      // Insert artificially expired session in PostgreSQL (expired 1 hour ago)
      await prisma.session.create({
        data: {
          userId: tenantA.id,
          tokenHash,
          expiresAt: new Date(Date.now() - 3600000),
        },
      });

      await expect(authService.validateSessionAsync(expiredToken)).rejects.toThrow(/expired/i);

      // Verify record was deleted on expired access attempt
      const remaining = await prisma.session.findUnique({ where: { tokenHash } });
      expect(remaining).toBeNull();
    });
  });

  describe('2. Websites Module CRUD & Strict Tenant Isolation', () => {
    let websiteAId: string;
    const testDomainA = `site-a-${Date.now()}.com`;

    it('creates a website for Tenant A and persists to PostgreSQL', async () => {
      const created = await websitesController.create(
        {
          name: 'Tenant A Kitchen Blog',
          domain: testDomainA,
          baseUrl: `https://${testDomainA}`,
          platform: PlatformType.WORDPRESS,
        },
        { id: tenantA.id, email: tenantA.email, role: UserRole.OWNER },
      );

      expect(created.id).toBeDefined();
      expect(created.domain).toBe(testDomainA);
      websiteAId = created.id;

      // Confirm in PostgreSQL
      const dbSite = await prisma.website.findUnique({ where: { id: created.id } });
      expect(dbSite?.userId).toBe(tenantA.id);
    });

    it('lists only Tenant A websites for Tenant A (tenant isolation)', async () => {
      const resultA = await websitesController.findAll({
        id: tenantA.id,
        email: tenantA.email,
        role: UserRole.OWNER,
      });
      const resultB = await websitesController.findAll({
        id: tenantB.id,
        email: tenantB.email,
        role: UserRole.OWNER,
      });

      expect(resultA.data.some((w) => w.id === websiteAId)).toBe(true);
      expect(resultB.data.some((w) => w.id === websiteAId)).toBe(false);
    });

    it('prevents Tenant B from reading Tenant A website (ForbiddenException)', async () => {
      await expect(
        websitesController.findOne(websiteAId, {
          id: tenantB.id,
          email: tenantB.email,
          role: UserRole.OWNER,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('prevents Tenant B from modifying or deleting Tenant A website', async () => {
      await expect(
        websitesController.update(
          websiteAId,
          { name: 'Hacked Site Name' },
          { id: tenantB.id, email: tenantB.email, role: UserRole.OWNER },
        ),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        websitesController.remove(websiteAId, {
          id: tenantB.id,
          email: tenantB.email,
          role: UserRole.OWNER,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects duplicate domain registration across tenants (BadRequestException)', async () => {
      await expect(
        websitesController.create(
          {
            name: 'Tenant B Duplicate Attempt',
            domain: testDomainA,
            baseUrl: `https://${testDomainA}`,
          },
          { id: tenantB.id, email: tenantB.email, role: UserRole.OWNER },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('allows Tenant A to update their website', async () => {
      const updated = await websitesController.update(
        websiteAId,
        { name: 'Tenant A Updated Kitchen' },
        { id: tenantA.id, email: tenantA.email, role: UserRole.OWNER },
      );

      expect(updated.name).toBe('Tenant A Updated Kitchen');
    });
  });

  describe('3. Niches & Campaigns Relational Integrity & Isolation', () => {
    let nicheAId: string;
    let campaignAId: string;
    let websiteAId: string;

    beforeAll(async () => {
      const site = await websitesService.create(
        {
          name: 'Relational Site',
          domain: `relational-${Date.now()}.com`,
          baseUrl: 'https://relational.test',
        },
        tenantA.id,
      );
      websiteAId = site.id;
    });

    it('creates a niche for Tenant A and enforces tenant scoping', async () => {
      const niche = await nichesController.create(
        {
          name: 'Artisan Sourdough',
          description: 'Breadmaking and fermentation guide',
          targetCountry: 'US',
          keywordSeeds: ['sourdough', 'fermentation', 'starter'],
        },
        { id: tenantA.id, email: tenantA.email, role: UserRole.OWNER },
      );

      expect(niche.id).toBeDefined();
      nicheAId = niche.id;

      // Tenant B cannot access Tenant A niche
      await expect(
        nichesController.findOne(nicheAId, {
          id: tenantB.id,
          email: tenantB.email,
          role: UserRole.OWNER,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('creates a campaign linking Tenant A website and niche', async () => {
      const campaign = await campaignsController.create(
        {
          websiteId: websiteAId,
          nicheId: nicheAId,
          name: 'Sourdough Pin Blitz',
          approvalMode: ApprovalMode.MANUAL_REVIEW,
          qualityThreshold: 85,
        },
        { id: tenantA.id, email: tenantA.email, role: UserRole.OWNER },
      );

      expect(campaign.id).toBeDefined();
      expect(campaign.websiteName).toBe('Relational Site');
      expect(campaign.nicheName).toBe('Artisan Sourdough');
      campaignAId = campaign.id;
    });

    it('prevents Tenant B from creating a campaign referencing Tenant A website or niche', async () => {
      // Create Tenant B niche
      const nicheB = await nichesService.create({ name: 'Tenant B Niche' }, tenantB.id);

      // Tenant B tries to hijack Tenant A's website
      await expect(
        campaignsController.create(
          {
            websiteId: websiteAId, // Belongs to Tenant A!
            nicheId: nicheB.id,
            name: 'Hijack Attempt',
          },
          { id: tenantB.id, email: tenantB.email, role: UserRole.OWNER },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows Tenant A to pause and resume their campaign schedule', async () => {
      const paused = await campaignsController.pause(campaignAId, {
        id: tenantA.id,
        email: tenantA.email,
        role: UserRole.OWNER,
      });
      expect(paused.campaign.isActive).toBe(false);

      const resumed = await campaignsController.resume(campaignAId, {
        id: tenantA.id,
        email: tenantA.email,
        role: UserRole.OWNER,
      });
      expect(resumed.campaign.isActive).toBe(true);
    });

    it('prevents Tenant B from pausing or modifying Tenant A campaign', async () => {
      await expect(
        campaignsController.pause(campaignAId, {
          id: tenantB.id,
          email: tenantB.email,
          role: UserRole.OWNER,
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('4. Articles & Creatives Review Queue Lifecycle', () => {
    let articleAId: string;
    let creativeAId: string;
    let campaignAId: string;

    beforeAll(async () => {
      const site = await websitesService.create(
        {
          name: 'Content Site',
          domain: `content-${Date.now()}.com`,
          baseUrl: 'https://content.test',
        },
        tenantA.id,
      );

      const niche = await nichesService.create({ name: 'Content Niche' }, tenantA.id);

      const camp = await campaignsService.create(
        {
          websiteId: site.id,
          nicheId: niche.id,
          name: 'Content Campaign',
        },
        tenantA.id,
      );
      campaignAId = camp.id;

      const art = await articlesService.create(
        {
          websiteId: site.id,
          canonicalUrl: 'https://content.test/baking-guide',
          title: 'Ultimate Sourdough Guide',
          content: 'This is the full comprehensive guide to baking sourdough bread.',
        },
        tenantA.id,
      );
      articleAId = art.id;
    });

    it('creates a creative for Tenant A in DRAFT status', async () => {
      const creative = await creativesService.create(
        {
          articleId: articleAId,
          campaignId: campaignAId,
          title: '5 Sourdough Secrets',
          description: 'Learn how to bake artisan bread with open crumb.',
          destinationUrl: 'https://content.test/baking-guide?utm_source=pinterest',
          templateId: 'standard-editorial',
          imageUrl: 'https://images.unsplash.com/photo-bread-1',
          status: PinStatus.DRAFT,
        },
        tenantA.id,
      );

      expect(creative.id).toBeDefined();
      expect(creative.status).toBe(PinStatus.DRAFT);
      creativeAId = creative.id;
    });

    it('prevents Tenant B from approving or modifying Tenant A creative', async () => {
      await expect(
        creativesController.approve(creativeAId, {
          id: tenantB.id,
          email: tenantB.email,
          role: UserRole.OWNER,
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        creativesController.reject(
          creativeAId,
          { reason: 'Unauthorized rejection' },
          { id: tenantB.id, email: tenantB.email, role: UserRole.OWNER },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows Tenant A to approve creative and updates status to APPROVED in PostgreSQL', async () => {
      const result = await creativesController.approve(creativeAId, {
        id: tenantA.id,
        email: tenantA.email,
        role: UserRole.OWNER,
      });

      expect(result.success).toBe(true);
      expect(result.creative.status).toBe(PinStatus.APPROVED);

      // Verify in PostgreSQL
      const dbCreative = await prisma.pinCreative.findUnique({ where: { id: creativeAId } });
      expect(dbCreative?.status).toBe(PinStatus.APPROVED);
    });

    it('allows Tenant A to reject creative with reason', async () => {
      const result = await creativesController.reject(
        creativeAId,
        { reason: 'Low image contrast on text banner' },
        { id: tenantA.id, email: tenantA.email, role: UserRole.OWNER },
      );

      expect(result.success).toBe(true);
      expect(result.creative.status).toBe(PinStatus.REJECTED);
      expect(result.creative.rejectionReason).toBe('Low image contrast on text banner');
    });

    it('executes bulk action within a database transaction', async () => {
      const result = await creativesController.bulkAction(
        { action: 'APPROVE', ids: [creativeAId] },
        { id: tenantA.id, email: tenantA.email, role: UserRole.OWNER },
      );

      expect(result.success).toBe(true);
      expect(result.updatedCount).toBe(1);

      const dbCreative = await prisma.pinCreative.findUnique({ where: { id: creativeAId } });
      expect(dbCreative?.status).toBe(PinStatus.APPROVED);
    });
  });
});
