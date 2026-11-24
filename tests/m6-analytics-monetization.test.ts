import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { AuthService } from '../apps/api/src/services/auth.service.js';
import { AuditService } from '../apps/api/src/services/audit.service.js';
import { CampaignsService } from '../apps/api/src/services/campaigns.service.js';
import { GoogleAuthService } from '../apps/api/src/services/google-auth.service.js';
import { GoogleAnalyticsService } from '../apps/api/src/services/google-analytics.service.js';
import { AdSenseService } from '../apps/api/src/services/adsense.service.js';
import { PinterestService } from '../apps/api/src/services/pinterest.service.js';
import { AnalyticsService } from '../apps/api/src/services/analytics.service.js';
import { GoogleAuthController } from '../apps/api/src/controllers/google-auth.controller.js';
import { AnalyticsController } from '../apps/api/src/controllers/analytics.controller.js';
import { AnalyticsProcessor } from '../apps/worker/src/analytics-processor.js';
import { UserRole, PinStatus, AccessTier } from '../packages/database/src/index.js';
import { ForbiddenException, BadRequestException, NotFoundException } from '@nestjs/common';
import { EncryptionService } from '../packages/shared/src/crypto.js';
import {
  GA4Client,
  AdSenseClient,
  PinterestAnalyticsClient,
  AttributionLedger,
} from '../packages/analytics/src/index.js';

describe('Milestone M6: Pinterest Analytics, GA4, AdSense & Profit Dashboard', () => {
  let prisma: PrismaService;
  let auditService: AuditService;
  let authService: AuthService;
  let googleAuthService: GoogleAuthService;
  let googleAnalyticsService: GoogleAnalyticsService;
  let adsenseService: AdSenseService;
  let pinterestService: PinterestService;
  let analyticsService: AnalyticsService;

  let googleAuthController: GoogleAuthController;
  let analyticsController: AnalyticsController;

  const tenantAEmail = `m6-tenant-a-${Date.now()}@pinpilot.test`;
  const tenantBEmail = `m6-tenant-b-${Date.now()}@pinpilot.test`;
  let userA: { id: string; email: string };
  let userB: { id: string; email: string };

  let websiteAId: string;
  let googleAccountAId: string;
  let pinterestAccountAId: string;
  let campaignAId: string;
  let creativeA1Id: string;
  let creativeA2Id: string;
  let pinA1Id: string;
  let pinA2Id: string;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.onModuleInit();

    auditService = new AuditService(prisma);
    authService = new AuthService(prisma, auditService);
    googleAuthService = new GoogleAuthService(prisma, auditService);
    googleAnalyticsService = new GoogleAnalyticsService(prisma, auditService, googleAuthService);
    adsenseService = new AdSenseService(prisma, auditService, googleAuthService);
    pinterestService = new PinterestService(prisma, auditService);
    analyticsService = new AnalyticsService(
      prisma,
      auditService,
      googleAnalyticsService,
      adsenseService,
      pinterestService,
    );

    googleAuthController = new GoogleAuthController(
      googleAuthService,
      googleAnalyticsService,
      adsenseService,
    );
    analyticsController = new AnalyticsController(analyticsService);

    // 1. Create two test tenants
    const regA = await authService.registerUser(tenantAEmail, 'PasswordA123!', 'M6 Operator A', UserRole.OWNER);
    userA = { id: regA.id, email: regA.email };

    const regB = await authService.registerUser(tenantBEmail, 'PasswordB123!', 'M6 Operator B', UserRole.OWNER);
    userB = { id: regB.id, email: regB.email };

    // 2. Create Website for Tenant A
    const websiteA = await prisma.website.create({
      data: {
        name: 'M6 Gourmet Recipes',
        domain: `m6recipes-${Date.now()}.test`,
        baseUrl: `https://m6recipes-${Date.now()}.test`,
        userId: userA.id,
      },
    });
    websiteAId = websiteA.id;

    // 3. Create Campaign and Creatives for Tenant A
    const campaignsService = new CampaignsService(prisma, auditService);
    const campaignA = await campaignsService.create(
      {
        name: 'Holiday Appetizers 2026',
        websiteId: websiteAId,
        destinationUrl: `https://${websiteA.domain}/recipes/crispy-potatoes`,
      },
      userA.id,
    );
    campaignAId = campaignA.id;

    const creative1 = await prisma.pinCreative.create({
      data: {
        campaignId: campaignAId,
        title: 'Crispy Garlic Herb Potatoes',
        description: 'Easy holiday side dish recipe crispy roasted potatoes with garlic and rosemary.',
        destinationUrl: `https://${websiteA.domain}/recipes/crispy-potatoes?utm_source=pinterest&utm_medium=organic&utm_campaign=${campaignAId}&utm_content=creative_potatoes`,
        templateId: 'minimal-frame',
        imageUrl: 'https://images.unsplash.com/photo-1518977676601-b53f82aba655',
        status: 'PUBLISHED',
      },
    });
    creativeA1Id = creative1.id;

    const creative2 = await prisma.pinCreative.create({
      data: {
        campaignId: campaignAId,
        title: 'Warm Spiced Apple Cider',
        description: 'Slow cooker homemade spiced apple cider perfect for entertaining guests.',
        destinationUrl: `https://${websiteA.domain}/recipes/apple-cider?utm_source=pinterest&utm_medium=organic&utm_campaign=${campaignAId}&utm_content=creative_cider`,
        templateId: 'bold-hero',
        imageUrl: 'https://images.unsplash.com/photo-1542838132-92c53300491e',
        status: 'PUBLISHED',
      },
    });
    creativeA2Id = creative2.id;

    // 4. Create Pinterest Account, Board and Published Pins for Tenant A
    const ptrAccount = await prisma.pinterestAccount.create({
      data: {
        userId: userA.id,
        pinterestUserId: `ptr_m6_user_${Date.now()}`,
        username: `m6_food_channel_${Date.now()}`,
        displayName: 'M6 Food Channel',
        accessTier: AccessTier.STANDARD,
      },
    });
    pinterestAccountAId = ptrAccount.id;

    const encToken = EncryptionService.encrypt('mock_ptr_access_token_12345');
    await prisma.encryptedToken.create({
      data: {
        pinterestAccountId: pinterestAccountAId,
        encryptedAccessToken: encToken.ciphertext,
        encryptedRefreshToken: `mock_ptr_refresh_token_12345:${encToken.iv}:${encToken.tag}`,
        iv: encToken.iv,
        tag: encToken.tag,
        keyVersion: 1,
        expiresAt: new Date(Date.now() + 3600 * 1000),
      },
    });

    const boardA = await prisma.board.create({
      data: {
        accountId: pinterestAccountAId,
        externalBoardId: `board_m6_${Date.now()}`,
        name: 'Appetizers & Drinks',
      },
    });

    const pin1 = await prisma.pin.create({
      data: {
        accountId: pinterestAccountAId,
        boardId: boardA.id,
        creativeId: creativeA1Id,
        externalPinId: `external_pin_1001_${Date.now()}`,
        externalPinUrl: `https://www.pinterest.com/pin/1001${Date.now()}`,
        idempotencyKey: `idemp_${Date.now()}_1`,
        scheduledFor: new Date(Date.now() - 3 * 86400000),
        status: PinStatus.PUBLISHED,
        publishedAt: new Date(Date.now() - 3 * 86400000),
      },
    });
    pinA1Id = pin1.id;

    const pin2 = await prisma.pin.create({
      data: {
        accountId: pinterestAccountAId,
        boardId: boardA.id,
        creativeId: creativeA2Id,
        externalPinId: `external_pin_1002_${Date.now()}`,
        externalPinUrl: `https://www.pinterest.com/pin/1002${Date.now()}`,
        idempotencyKey: `idemp_${Date.now()}_2`,
        scheduledFor: new Date(Date.now() - 2 * 86400000),
        status: PinStatus.PUBLISHED,
        publishedAt: new Date(Date.now() - 2 * 86400000),
      },
    });
    pinA2Id = pin2.id;
  });

  afterAll(async () => {
    // Cleanup created test records
    await prisma.pinAttributionDaily.deleteMany({ where: { pinId: { in: [pinA1Id, pinA2Id] } } }).catch(() => {});
    await prisma.pinterestAnalyticsDaily.deleteMany({ where: { pinId: { in: [pinA1Id, pinA2Id] } } }).catch(() => {});
    await prisma.pin.deleteMany({ where: { accountId: pinterestAccountAId } }).catch(() => {});
    await prisma.board.deleteMany({ where: { accountId: pinterestAccountAId } }).catch(() => {});
    await prisma.pinterestAccount.deleteMany({ where: { id: pinterestAccountAId } }).catch(() => {});
    await prisma.pinCreative.deleteMany({ where: { campaignId: campaignAId } }).catch(() => {});
    await prisma.campaign.deleteMany({ where: { id: campaignAId } }).catch(() => {});
    await prisma.website.deleteMany({ where: { id: websiteAId } }).catch(() => {});
    await prisma.user.deleteMany({ where: { id: { in: [userA.id, userB.id] } } }).catch(() => {});
    await prisma.$disconnect();
  });

  // =========================================================================
  // SUITE 1: GOOGLE OAUTH 2.0 & ENCRYPTED TOKEN STORAGE
  // =========================================================================
  describe('1. Google OAuth 2.0 Flow & Token Security', () => {
    it('generates an authorization URL with state, redirectUri, and read-only scopes', () => {
      const authData = googleAuthController.connect(userA as any);

      expect(authData.authorizationUrl).toContain('https://accounts.google.com/o/oauth2/v2/auth');
      expect(authData.authorizationUrl).toContain('analytics.readonly');
      expect(authData.authorizationUrl).toContain('adsense.readonly');
      expect(authData.state).toBeDefined();
      expect(authData.state.length).toBeGreaterThanOrEqual(16);
      expect(authData.redirectUri).toBeDefined();
    });

    it('rejects code exchange with invalid or unissued state tokens', async () => {
      await expect(
        googleAuthController.handleCallback(
          { code: 'mock_auth_code_123', state: 'invalid-unissued-state-token' },
          userA as any,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('exchanges code for tokens, encrypts credentials at rest (AES-256-GCM), and persists GoogleAccount', async () => {
      const { state } = googleAuthService.generateOAuthUrl(userA.id);

      const result = await googleAuthController.handleCallback(
        { code: 'mock_google_auth_code_valid', state },
        userA as any,
      );

      expect(result.success).toBe(true);
      expect(result.account).toBeDefined();
      expect(result.account.email).toContain('@gmail.com');
      googleAccountAId = result.account.id;

      // Verify database record has AES-256-GCM encryption
      const encryptedToken = await prisma.encryptedGoogleToken.findUnique({
        where: { googleAccountId: googleAccountAId },
      });

      expect(encryptedToken).toBeDefined();
      expect(encryptedToken!.encryptedAccessToken).toBeDefined();
      expect(encryptedToken!.iv).toHaveLength(24); // 12-byte IV = 24 hex characters
      expect(encryptedToken!.tag).toHaveLength(32); // 16-byte Auth Tag = 32 hex characters

      // Verify decrypted token matches
      const decrypted = await googleAuthService.getValidAccessToken(googleAccountAId);
      expect(decrypted).toBeDefined();
      expect(decrypted.length).toBeGreaterThan(10);
    });

    it('enforces tenant isolation: Tenant B cannot list or access Tenant A Google account', async () => {
      const listA = await googleAuthController.listAccounts(userA as any);
      expect(listA.data.some((a) => a.id === googleAccountAId)).toBe(true);

      const listB = await googleAuthController.listAccounts(userB as any);
      expect(listB.data.some((a) => a.id === googleAccountAId)).toBe(false);

      // Tenant B attempting to query properties under Tenant A's account
      await expect(
        googleAuthController.listGa4Properties(googleAccountAId, userB as any),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // =========================================================================
  // SUITE 2: GA4 & ADSENSE PROPERTY DISCOVERY AND WEBSITE ASSOCIATION
  // =========================================================================
  describe('2. GA4 & AdSense Configuration and Association', () => {
    it('lists available GA4 properties under the connected Google account', async () => {
      const res = await googleAuthController.listGa4Properties(googleAccountAId, userA as any);
      expect(res.success).toBe(true);
      expect(res.data.length).toBeGreaterThan(0);
      expect(res.data[0].propertyId).toContain('properties/');
    });

    it('lists available AdSense accounts and sites under the connected Google account', async () => {
      const res = await googleAuthController.listAdSenseAccounts(googleAccountAId, userA as any);
      expect(res.success).toBe(true);
      expect(res.data.length).toBeGreaterThan(0);
      expect(res.data[0].accountId).toContain('accounts/');
    });

    it('associates GA4 property with Tenant A website', async () => {
      const ga4Prop = 'properties/456789123';
      const res = await googleAuthController.associateWebsiteGa4(
        { websiteId: websiteAId, ga4PropertyId: ga4Prop },
        userA as any,
        googleAccountAId,
      );

      expect(res.success).toBe(true);

      const updated = await prisma.website.findUnique({ where: { id: websiteAId } });
      expect(updated?.ga4PropertyId).toBe(ga4Prop);
    });

    it('associates AdSense account with Tenant A website', async () => {
      const adsenseAcc = 'accounts/pub-987654321';
      const res = await googleAuthController.associateWebsiteAdSense(
        { websiteId: websiteAId, adsenseAccountId: adsenseAcc },
        userA as any,
        googleAccountAId,
      );

      expect(res.success).toBe(true);

      const updated = await prisma.website.findUnique({ where: { id: websiteAId } });
      expect(updated?.adsenseAccountId).toBe(adsenseAcc);
    });

    it('rejects association when target website belongs to a different tenant', async () => {
      await expect(
        googleAuthController.associateWebsiteGa4(
          { websiteId: websiteAId, ga4PropertyId: 'properties/111' },
          userB as any,
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // =========================================================================
  // SUITE 3: PINTEREST ORGANIC ANALYTICS & RECONCILIATION
  // =========================================================================
  describe('3. Pinterest Organic Analytics & Database Persistence', () => {
    it('fetches pin analytics using external pin IDs and records to database', async () => {
      const syncRes = await pinterestService.syncPinAnalytics(
        pinA1Id,
        '2026-11-01',
        '2026-11-24',
        userA.id,
      );

      expect(syncRes).toBeDefined();
      expect(syncRes.impressions).toBeGreaterThan(0);
      expect(syncRes.outboundClicks).toBeGreaterThan(0);

      // Verify persisted row in PinterestAnalyticsDaily
      const saved = await prisma.pinterestAnalyticsDaily.findFirst({
        where: { pinId: pinA1Id },
      });
      expect(saved).toBeDefined();
      expect(saved?.impressions).toBe(syncRes.impressions);
      expect(saved?.outboundClicks).toBe(syncRes.outboundClicks);
    });

    it('prevents Tenant B from querying or syncing Tenant A pin analytics', async () => {
      await expect(
        pinterestService.syncPinAnalytics(pinA1Id, '2026-11-01', '2026-11-24', userB.id),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // =========================================================================
  // SUITE 4: REVENUE ATTRIBUTION LEDGER & AUDIT INTEGRITY (CRITICAL)
  // =========================================================================
  describe('4. Attribution Ledger & Revenue Rules (Zero Double-Counting)', () => {
    it('reconciles Pinterest clicks, GA4 sessions, and AdSense revenue into balanced ledger', async () => {
      const ledger = await analyticsService.getAttributionLedger(userA.id, {
        startDate: '2026-11-01',
        endDate: '2026-11-24',
        websiteId: websiteAId,
      });

      expect(ledger.entries.length).toBeGreaterThan(0);
      expect(ledger.summary).toBeDefined();

      // Metric Segregation: Outbound clicks and GA4 sessions must not be forced identical
      const firstEntry = ledger.entries[0];
      expect(firstEntry.pinterestOutboundClicks).toBeDefined();
      expect(firstEntry.ga4Sessions).toBeDefined();

      // Mandatory ESTIMATED ALLOCATION label
      expect(firstEntry.revenueAttributionType).toBe('ESTIMATED_ALLOCATION');
      expect(ledger.summary.revenueLabel).toBe('ESTIMATED ALLOCATION');

      // Zero double-counting check: Sum of all creative revenues must equal total site revenue
      const sumAllocated = ledger.entries.reduce(
        (sum, e) => sum + e.estimatedAllocatedRevenueUsd,
        0,
      );
      expect(Math.abs(sumAllocated - ledger.summary.totalSiteAdSenseRevenueUsd)).toBeLessThanOrEqual(0.05);

      // Net profit calculation: allocatedRevenue - totalCost
      for (const entry of ledger.entries) {
        const expectedProfit = Number((entry.estimatedAllocatedRevenueUsd - entry.totalCostUsd).toFixed(2));
        expect(entry.estimatedNetProfitUsd).toBeCloseTo(expectedProfit, 1);
      }
    });

    it('persists reconciled daily entries to PinAttributionDaily in PostgreSQL', async () => {
      const savedAttributions = await prisma.pinAttributionDaily.findMany({
        where: { pinId: { in: [pinA1Id, pinA2Id] } },
      });

      expect(savedAttributions.length).toBeGreaterThan(0);
      const firstAttr = savedAttributions[0];
      expect(firstAttr.revenueAttributionType).toBe('ESTIMATED_ALLOCATION');
      expect(firstAttr.ga4Sessions).toBeGreaterThan(0);
      expect(Number(firstAttr.estimatedAllocatedRevenueUsd)).toBeGreaterThan(0);
    });
  });

  // =========================================================================
  // SUITE 5: ANALYTICS CONTROLLER ENDPOINTS
  // =========================================================================
  describe('5. Analytics Controller Endpoints', () => {
    it('GET /analytics/overview returns aggregated metrics across all channels', async () => {
      await analyticsController.syncAnalytics(
        { startDate: '2026-11-01', endDate: '2026-11-24' },
        userA as any,
      );

      const overview = await analyticsController.getOverview(
        { websiteId: websiteAId } as any,
        userA as any,
      );

      expect(overview).toBeDefined();
      expect(overview.totalImpressions).toBeGreaterThan(0);
      expect(overview.totalOutboundClicks).toBeGreaterThan(0);
      expect(overview.totalSessions).toBeGreaterThan(0);
      expect(overview.totalAdSenseRevenue).toBeGreaterThan(0);
      expect(overview.netProfit).toBeDefined();
    });

    it('GET /analytics/timeseries returns daily points formatted for Recharts', async () => {
      const timeseries = await analyticsController.getTimeSeries(
        { websiteId: websiteAId } as any,
        userA as any,
      );

      expect(Array.isArray(timeseries)).toBe(true);
      expect(timeseries.length).toBeGreaterThan(0);
      const pt = timeseries[0];
      expect(pt.date).toBeDefined();
      expect(pt.pinterestClicks).toBeDefined();
      expect(pt.ga4Sessions).toBeDefined();
      expect(pt.adSenseRevenue).toBeDefined();
    });

    it('GET /analytics/top-pins returns ranked pins with outbound clicks and estimated revenue', async () => {
      const topPins = await analyticsController.getTopPins(5, userA as any);

      expect(Array.isArray(topPins)).toBe(true);
      expect(topPins.length).toBeGreaterThan(0);
      const top = topPins[0];
      expect(top.pinId).toBeDefined();
      expect(top.title).toBeDefined();
      expect(top.outboundClicks).toBeGreaterThan(0);
      expect(top.estimatedAttributedRevenueUsd).toBeGreaterThan(0);
      expect(top.revenueLabel).toBe('ESTIMATED ALLOCATION');
    });

    it('GET /analytics/top-campaigns returns rollup performance per campaign', async () => {
      const topCampaigns = await analyticsController.getTopCampaigns(userA as any);

      expect(Array.isArray(topCampaigns)).toBe(true);
      expect(topCampaigns.length).toBeGreaterThan(0);
      const camp = topCampaigns[0];
      expect(camp.campaignId).toBe(campaignAId);
      expect(camp.name).toBe('Holiday Appetizers 2026');
      expect(camp.revenueLabel).toBe('ESTIMATED ALLOCATION');
    });

    it('POST /analytics/sync triggers multi-channel synchronization and audit logging', async () => {
      const syncResult = await analyticsController.syncAnalytics(
        { startDate: '2026-11-01', endDate: '2026-11-24' },
        userA as any,
      );

      expect(syncResult.success).toBe(true);
      expect(syncResult.syncedAt).toBeDefined();

      // Check audit log
      const auditLog = await prisma.auditLog.findFirst({
        where: { userId: userA.id, action: 'ANALYTICS_SYNCHRONIZED' },
        orderBy: { createdAt: 'desc' },
      });
      expect(auditLog).toBeDefined();
    });
  });

  // =========================================================================
  // SUITE 6: BACKGROUND WORKER SYNC QUEUE PROCESSING
  // =========================================================================
  describe('6. Background Worker Analytics Processor', () => {
    it('processes analytics-sync job and updates metrics and ledger', async () => {
      const processor = new AnalyticsProcessor();

      const mockJob = {
        id: 'test-sync-job-001',
        data: {
          userId: userA.id,
          websiteId: websiteAId,
          startDate: '2026-11-15',
          endDate: '2026-11-24',
          scope: 'all' as const,
        },
      } as any;

      const result = await processor.processSyncJob(mockJob);

      expect(result.success).toBe(true);
      expect(result.totalPinsSynced).toBeGreaterThanOrEqual(1);
      expect(result.completedAt).toBeDefined();
    });
  });
});
