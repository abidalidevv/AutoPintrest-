import { describe, it, expect, beforeAll, afterAll } from 'vitest';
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
import { ArticlesController } from '../apps/api/src/controllers/articles.controller.js';
import { CreativesController } from '../apps/api/src/controllers/creatives.controller.js';
import { PinterestController } from '../apps/api/src/controllers/pinterest.controller.js';
import { PublishingController } from '../apps/api/src/controllers/publishing.controller.js';
import { AnalyticsController } from '../apps/api/src/controllers/analytics.controller.js';
import { AutomationController } from '../apps/api/src/controllers/automation.controller.js';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { UserRole, PinStatus, ApprovalMode } from '../packages/database/src/index.js';
import { apiClient, ApiError, http } from '../apps/web/src/lib/api-client.js';

describe('Milestone M3: Frontend Full-Stack Integration & Client Contract Verification', () => {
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
  let articlesController: ArticlesController;
  let creativesController: CreativesController;
  let pinterestController: PinterestController;
  let publishingController: PublishingController;
  let analyticsController: AnalyticsController;
  let automationController: AutomationController;

  const testOwnerEmail = `m3-owner-${Date.now()}@test.pinpilot.ai`;
  const otherOwnerEmail = `m3-other-${Date.now()}@test.pinpilot.ai`;
  let testOwner: { id: string; email: string; token: string };
  let otherOwner: { id: string; email: string; token: string };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.onModuleInit();

    auditService = new AuditService(prisma);
    authService = new AuthService(prisma, auditService);
    websitesService = new WebsitesService(prisma, auditService);
    nichesService = new NichesService(prisma, auditService);
    campaignsService = new CampaignsService(prisma, auditService);
    articlesService = new ArticlesService(prisma);
    creativesService = new CreativesService(prisma, auditService);

    authController = new AuthController(authService);
    websitesController = new WebsitesController(websitesService);
    nichesController = new NichesController(nichesService);
    campaignsController = new CampaignsController(campaignsService);
    articlesController = new ArticlesController(articlesService);
    creativesController = new CreativesController(creativesService);
    pinterestController = new PinterestController(prisma);
    publishingController = new PublishingController(prisma);
    analyticsController = new AnalyticsController(prisma);
    automationController = new AutomationController(prisma);

    // Seed test users
    const userA = await authService.registerUser(
      testOwnerEmail,
      'PasswordA2026!',
      'M3 Test Owner',
      UserRole.OWNER,
    );
    const loginA = await authService.login(testOwnerEmail, 'PasswordA2026!');
    testOwner = { id: userA.id, email: userA.email, token: loginA.token };

    const userB = await authService.registerUser(
      otherOwnerEmail,
      'PasswordB2026!',
      'M3 Other Owner',
      UserRole.OWNER,
    );
    const loginB = await authService.login(otherOwnerEmail, 'PasswordB2026!');
    otherOwner = { id: userB.id, email: userB.email, token: loginB.token };
  });

  afterAll(async () => {
    // Cleanup test records
    await prisma.pinCreative.deleteMany({
      where: { campaign: { userId: { in: [testOwner.id, otherOwner.id] } } },
    });
    await prisma.campaign.deleteMany({
      where: { userId: { in: [testOwner.id, otherOwner.id] } },
    });
    await prisma.niche.deleteMany({
      where: { userId: { in: [testOwner.id, otherOwner.id] } },
    });
    await prisma.article.deleteMany({
      where: { website: { userId: { in: [testOwner.id, otherOwner.id] } } },
    });
    await prisma.website.deleteMany({
      where: { userId: { in: [testOwner.id, otherOwner.id] } },
    });
    await prisma.session.deleteMany({
      where: { userId: { in: [testOwner.id, otherOwner.id] } },
    });
    await prisma.auditLog.deleteMany({
      where: { userId: { in: [testOwner.id, otherOwner.id] } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [testOwner.id, otherOwner.id] } },
    });

    await prisma.onModuleDestroy();
  });

  describe('1. Centralized Typed API Client & Contract Verification', () => {
    it('defines ApiError with statusCode and message formatting', () => {
      const err = new ApiError('Not Found Error', 404, { detail: 'Entity missing' });
      expect(err).toBeInstanceOf(Error);
      expect(err.name).toBe('ApiError');
      expect(err.statusCode).toBe(404);
      expect(err.details).toEqual({ detail: 'Entity missing' });
    });

    it('exports all standard HTTP helpers (get, post, patch, put, delete)', () => {
      expect(typeof http.get).toBe('function');
      expect(typeof http.post).toBe('function');
      expect(typeof http.patch).toBe('function');
      expect(typeof http.put).toBe('function');
      expect(typeof http.delete).toBe('function');
    });
  });

  describe('2. Security Verification & Cookie-Based Authentication Flow', () => {
    it('AuthController.login sets HttpOnly cookie and does NOT expose raw token in response body', async () => {
      let cookieSet = '';
      let cookieOpts: any = null;

      const mockRes: any = {
        cookie: (name: string, val: string, opts: any) => {
          cookieSet = `${name}=${val}`;
          cookieOpts = opts;
        },
      };
      const mockReq: any = {
        headers: { 'user-agent': 'Vitest-Agent' },
        socket: { remoteAddress: '127.0.0.1' },
      };

      const result = await authController.login(
        { email: testOwnerEmail, password: 'PasswordA2026!' },
        mockReq,
        mockRes,
      );

      expect(result.success).toBe(true);
      expect(result.user).toBeDefined();
      expect(result.user.email).toBe(testOwnerEmail);
      // Raw token must NOT be returned in JSON body for browser security
      expect((result as any).token).toBeUndefined();

      // Cookie must be set with httpOnly and sameSite lax
      expect(cookieSet).toContain('pinpilot_session=');
      expect(cookieOpts.httpOnly).toBe(true);
      expect(cookieOpts.sameSite).toBe('lax');
    });

    it('AuthController.logout clears the session cookie and invalidates session token', async () => {
      let clearedCookie = '';
      const mockRes: any = {
        clearCookie: (name: string) => {
          clearedCookie = name;
        },
      };
      const mockReq: any = {
        cookies: { pinpilot_session: testOwner.token },
        headers: {},
      };

      const result = await authController.logout(
        mockReq,
        mockRes,
        { id: testOwner.id, email: testOwner.email, role: UserRole.OWNER },
      );

      expect(result.success).toBe(true);
      expect(clearedCookie).toBe('pinpilot_session');

      // Subsequent session check must fail with UnauthorizedException
      await expect(authService.validateSession(testOwner.token)).rejects.toThrow(UnauthorizedException);
    });

    it('AuthController.register is restricted to OWNER role only', async () => {
      await expect(
        authController.register(
          { email: 'new-editor@test.com', password: 'Pass!', fullName: 'New Editor' },
          { id: 'editor-1', email: 'editor@test.com', role: UserRole.EDITOR },
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('3. Real Database CRUD Operations Across Dashboard Modules', () => {
    let createdWebsiteId: string;
    let createdNicheId: string;
    let createdCampaignId: string;
    let createdCreativeId: string;

    it('Websites Module: creates and lists websites with tenant ownership', async () => {
      const site = await websitesController.create(
        {
          name: 'M3 Artisans',
          domain: 'm3-artisans.com',
          baseUrl: 'https://m3-artisans.com',
          importFrequencyMin: 30,
        },
        { id: testOwner.id, email: testOwner.email, role: UserRole.OWNER },
      );

      expect(site.id).toBeDefined();
      expect(site.name).toBe('M3 Artisans');
      expect(site.userId).toBe(testOwner.id);
      createdWebsiteId = site.id;

      // Verify list returns database records
      const list = await websitesController.findAll({
        id: testOwner.id,
        email: testOwner.email,
        role: UserRole.OWNER,
      });
      expect(list.data.some((w) => w.id === createdWebsiteId)).toBe(true);

      // Verify tenant isolation (Other owner sees 0 of testOwner's sites)
      const otherList = await websitesController.findAll({
        id: otherOwner.id,
        email: otherOwner.email,
        role: UserRole.OWNER,
      });
      expect(otherList.data.some((w) => w.id === createdWebsiteId)).toBe(false);
    });

    it('Niches Module: creates and lists brand niches with keyword seeds', async () => {
      const niche = await nichesController.create(
        {
          name: 'Rustic Bread & Sourdough',
          description: 'Artisan wild fermentation recipes',
          targetAudience: 'Home bakers 25-50',
          keywords: ['sourdough', 'artisan bread', 'scoring'],
          toneOfVoice: 'Warm, educational, instructional',
          suggestedBoardName: 'Artisan Sourdough Recipes',
        },
        { id: testOwner.id, email: testOwner.email, role: UserRole.OWNER },
      );

      expect(niche.id).toBeDefined();
      expect(niche.name).toBe('Rustic Bread & Sourdough');
      expect(niche.keywordSeeds).toContain('sourdough');
      createdNicheId = niche.id;

      const list = await nichesController.findAll({
        id: testOwner.id,
        email: testOwner.email,
        role: UserRole.OWNER,
      });
      expect(list.data.some((n) => n.id === createdNicheId)).toBe(true);
    });

    it('Campaigns Module: creates campaign linking website and niche with approval mode', async () => {
      const campaign = await campaignsController.create(
        {
          name: 'Sourdough Daily Evergreen',
          websiteId: createdWebsiteId,
          nicheId: createdNicheId,
          dailyPinBudget: 6,
          approvalMode: ApprovalMode.MANUAL_REVIEW,
          pinIntervalHours: 4,
        },
        { id: testOwner.id, email: testOwner.email, role: UserRole.OWNER },
      );

      expect(campaign.id).toBeDefined();
      expect(campaign.name).toBe('Sourdough Daily Evergreen');
      expect(campaign.dailyPinBudget).toBe(6);
      expect(campaign.isActive).toBe(true);
      createdCampaignId = campaign.id;

      // Toggle pause/resume
      const paused = await campaignsController.pause(createdCampaignId, {
        id: testOwner.id,
        email: testOwner.email,
        role: UserRole.OWNER,
      });
      expect(paused.isActive).toBe(false);

      const resumed = await campaignsController.resume(createdCampaignId, {
        id: testOwner.id,
        email: testOwner.email,
        role: UserRole.OWNER,
      });
      expect(resumed.isActive).toBe(true);
    });

    let createdArticleId: string;
    it('Articles Module: lists ingested articles and triggers semantic analysis', async () => {
      // Ingest test article directly via Prisma
      const article = await prisma.article.create({
        data: {
          website: { connect: { id: createdWebsiteId } },
          canonicalUrl: 'https://m3-artisans.com/sourdough-guide',
          title: 'Ultimate 2026 Sourdough Guide',
          content: 'Full article body content and instructions.',
          excerpt: 'Step-by-step masterclass on wild yeast starters and scoring.',
          categories: ['Baking', 'Recipes'],
          tags: ['sourdough', 'bread'],
          wordCount: 1850,
          contentHash: 'hash1234567890',
          healthStatus: 'HEALTHY',
        },
      });
      createdArticleId = article.id;

      const list = await articlesController.findAll(
        { id: testOwner.id, email: testOwner.email, role: UserRole.OWNER },
        createdWebsiteId,
      );
      expect(list.data.some((a) => a.id === article.id)).toBe(true);

      const analyzeRes = await articlesController.analyze(article.id, {
        id: testOwner.id,
        email: testOwner.email,
        role: UserRole.OWNER,
      });
      expect(analyzeRes.success).toBe(true);
      expect(analyzeRes.articleId).toBe(article.id);
    });

    it('Creatives & Review Module: manages creative lifecycle (approve/reject/bulk)', async () => {
      // Create creative in NEEDS_REVIEW
      const creative = await prisma.pinCreative.create({
        data: {
          campaign: { connect: { id: createdCampaignId } },
          article: { connect: { id: createdArticleId } },
          title: '5 Sourdough Mistakes You Must Avoid',
          description: 'Learn why your starter is sluggish and how to achieve an open crumb.',
          destinationUrl: 'https://m3-artisans.com/sourdough-guide',
          imageUrl: 'https://m3-artisans.com/assets/pin-01.png',
          templateId: 'tpl_bold_headline',
          status: PinStatus.NEEDS_REVIEW,
          qualityScore: 92,
        },
      });
      createdCreativeId = creative.id;

      // Find pending creatives
      const pendingList = await creativesController.findAll(
        { id: testOwner.id, email: testOwner.email, role: UserRole.OWNER },
        PinStatus.NEEDS_REVIEW,
      );
      expect(pendingList.data.some((c) => c.id === createdCreativeId)).toBe(true);

      // Approve creative
      const approved = await creativesController.approve(createdCreativeId, {
        id: testOwner.id,
        email: testOwner.email,
        role: UserRole.OWNER,
      });
      expect(approved.status).toBe(PinStatus.APPROVED);

      // Reject creative
      const rejected = await creativesController.reject(
        createdCreativeId,
        { reason: 'Image aspect ratio sub-optimal' },
        { id: testOwner.id, email: testOwner.email, role: UserRole.OWNER },
      );
      expect(rejected.status).toBe(PinStatus.REJECTED);
      expect(rejected.rejectionReason).toBe('Image aspect ratio sub-optimal');

      // Bulk action
      const bulkRes = await creativesController.bulkAction(
        { ids: [createdCreativeId], action: 'APPROVE' },
        { id: testOwner.id, email: testOwner.email, role: UserRole.OWNER },
      );
      expect(bulkRes.success).toBe(true);
      expect(bulkRes.modifiedCount).toBe(1);
    });

    it('Publishing Module: returns queue and calendar slots backed by real DB records', async () => {
      const queue = await publishingController.getQueue({
        id: testOwner.id,
        email: testOwner.email,
        role: UserRole.OWNER,
      });
      expect(queue).toHaveProperty('isPausedAll');
      expect(Array.isArray(queue.data)).toBe(true);

      const calendar = await publishingController.getCalendar({
        id: testOwner.id,
        email: testOwner.email,
        role: UserRole.OWNER,
      });
      expect(Array.isArray(calendar.scheduledSlots)).toBe(true);

      const receipts = await publishingController.receipts({
        id: testOwner.id,
        email: testOwner.email,
        role: UserRole.OWNER,
      });
      expect(receipts.success).toBe(true);
      expect(Array.isArray(receipts.data)).toBe(true);
    });

    it('Analytics Module: computes overview aggregates and timeseries without mock data', async () => {
      const overview = await analyticsController.getOverview({
        id: testOwner.id,
        email: testOwner.email,
        role: UserRole.OWNER,
      });
      expect(overview).toHaveProperty('totalImpressions');
      expect(overview).toHaveProperty('totalSessions');
      expect(overview).toHaveProperty('totalAdSenseRevenue');
      expect(overview).toHaveProperty('netProfit');

      const timeseries = await analyticsController.getTimeSeries({
        id: testOwner.id,
        email: testOwner.email,
        role: UserRole.OWNER,
      });
      expect(Array.isArray(timeseries)).toBe(true);
      expect(timeseries).toEqual([]);
      await prisma.websiteAnalyticsDaily.create({
        data: { websiteId: createdWebsiteId, date: new Date('2026-10-01'), sessions: 40, source: 'pinterest' },
      });
      const actual = await analyticsController.getTimeSeries(
        { websiteId: createdWebsiteId, startDate: '2026-10-01', endDate: '2026-10-01' },
        { id: testOwner.id, email: testOwner.email, role: UserRole.OWNER },
      );
      expect(actual).toEqual([expect.objectContaining({ date: '2026-10-01', ga4Sessions: 40, pinterestClicks: 0 })]);
    });

    it('Pinterest Integration: returns NOT_CONNECTED when no account linked in DB', async () => {
      const status = await pinterestController.getStatus({
        id: testOwner.id,
        email: testOwner.email,
        role: UserRole.OWNER,
      });
      expect(status.connected).toBe(false);
      expect(status.accessTier).toBe('NOT_CONNECTED');
    });
  });
});
