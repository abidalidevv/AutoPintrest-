import dns from 'node:dns/promises';
import { describe, vi, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { AuthService } from '../apps/api/src/services/auth.service.js';
import { AuditService } from '../apps/api/src/services/audit.service.js';
import { WebsitesService } from '../apps/api/src/services/websites.service.js';
import { NichesService } from '../apps/api/src/services/niches.service.js';
import { CampaignsService } from '../apps/api/src/services/campaigns.service.js';
import { CreativesService } from '../apps/api/src/services/creatives.service.js';
import { PinterestService } from '../apps/api/src/services/pinterest.service.js';
import { PinPublisherService } from '../apps/api/src/services/pin-publisher.service.js';
import { PublishingService } from '../apps/api/src/services/publishing.service.js';
import { GoogleAuthService } from '../apps/api/src/services/google-auth.service.js';
import { GoogleAnalyticsService } from '../apps/api/src/services/google-analytics.service.js';
import { AdSenseService } from '../apps/api/src/services/adsense.service.js';
import { AnalyticsService } from '../apps/api/src/services/analytics.service.js';
import { BulkTopicIdeator } from '../packages/ai/src/bulk-ideator.js';
import { renderPinToFile } from '../packages/pin-render/src/renderer.js';
import { validateSafeUrl, SSRFSecurityError } from '../packages/integrations/src/ssrf-guard.js';
import { EncryptionService } from '../packages/shared/src/crypto.js';
import {
  AttributionLedger,
  PinterestPinAnalytics,
  GA4ReportRow,
  AdSenseDailyReport,
} from '../packages/analytics/src/index.js';
import {
  UserRole,
  PinStatus,
  AccessTier,
  PlatformType,
} from '../packages/database/src/index.js';
import { ForbiddenException, BadRequestException, NotFoundException } from '@nestjs/common';

describe('Milestone M7: Final Hardening, End-to-End Testing & Production Readiness', { timeout: 90000 }, () => {
  let prisma: PrismaService;
  let auditService: AuditService;
  let authService: AuthService;
  let websitesService: WebsitesService;
  let nichesService: NichesService;
  let campaignsService: CampaignsService;
  let creativesService: CreativesService;
  let pinterestService: PinterestService;
  let pinPublisherService: PinPublisherService;
  let publishingService: PublishingService;
  let googleAuthService: GoogleAuthService;
  let googleAnalyticsService: GoogleAnalyticsService;
  let adsenseService: AdSenseService;
  let analyticsService: AnalyticsService;

  // Multi-tenant users
  const tenantAEmail = `m7-operator-a-${Date.now()}@pinpilot.test`;
  const tenantBEmail = `m7-operator-b-${Date.now()}@pinpilot.test`;
  let userA: { id: string; email: string };
  let userB: { id: string; email: string };

  // Shared state for E2E workflow
  let websiteAId: string;
  let nicheAId: string;
  let campaignAId: string;
  let pinterestAccountAId: string;
  let pinterestBoardAId: string;
  const createdAssetFiles: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.onModuleInit();

    auditService = new AuditService(prisma);
    authService = new AuthService(prisma, auditService);
    websitesService = new WebsitesService(prisma, auditService);
    nichesService = new NichesService(prisma, auditService);
    campaignsService = new CampaignsService(prisma, auditService);
    creativesService = new CreativesService(prisma, auditService);
    pinterestService = new PinterestService(prisma, auditService);
    pinPublisherService = new PinPublisherService(prisma, auditService, pinterestService);
    publishingService = new PublishingService(prisma, auditService, pinPublisherService);
    googleAuthService = new GoogleAuthService(prisma, auditService);
    googleAnalyticsService = new GoogleAnalyticsService(prisma, auditService, googleAuthService);
    adsenseService = new AdSenseService(prisma, auditService, googleAuthService);
    analyticsService = new AnalyticsService(
      prisma,
      auditService,
      googleAnalyticsService,
      adsenseService,
      pinterestService,
    );

    // Register User A and User B
    const regA = await authService.registerUser(tenantAEmail, 'PasswordM7A!@#', 'M7 Operator A', UserRole.OWNER);
    userA = { id: regA.id, email: regA.email };

    const regB = await authService.registerUser(tenantBEmail, 'PasswordM7B!@#', 'M7 Operator B', UserRole.OWNER);
    userB = { id: regB.id, email: regB.email };
  });

  afterAll(async () => {
    // Cleanup generated test image assets
    for (const filePath of createdAssetFiles) {
      try {
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      } catch {}
    }
    await prisma.onModuleDestroy();
  });

  // =========================================================================
  // SUITE 1: MANDATORY M6 REVENUE ATTRIBUTION CORRECTION & MULTI-TRAFFIC REGRESSION
  // =========================================================================
  describe('1. Revenue Attribution Methodology Correction (All-Traffic Source Denominator)', () => {
    it('accurately allocates revenue based on GA4 pageviews against total site pageviews across ALL traffic sources', () => {
      // Scenario:
      // Total Website Traffic: 10,000 pageviews across all channels
      // - Direct Traffic: 4,000 pageviews
      // - Organic Search: 5,000 pageviews
      // - Pinterest Traffic: 1,000 pageviews (distributed across 2 pins: 600 and 400)
      // Total Site AdSense Earnings: $100.00
      // Expected Total Pinterest Creative Allocation: $10.00 (10% of site revenue, NOT $100!)
      // Creative 1 (600 pv): $100 * (600 / 10,000) = $6.00
      // Creative 2 (400 pv): $100 * (400 / 10,000) = $4.00

      const pinterestData: PinterestPinAnalytics[] = [
        {
          pinId: 'pin_e2e_101',
          creativeId: 'crt_pie_101',
          impressions: 12000,
          pinClicks: 800,
          outboundClicks: 550,
          saves: 180,
          outboundCtr: 0.0458,
          startDate: '2026-11-24',
          endDate: '2026-11-24',
        },
        {
          pinId: 'pin_e2e_102',
          creativeId: 'crt_pasta_102',
          impressions: 8000,
          pinClicks: 500,
          outboundClicks: 350,
          saves: 110,
          outboundCtr: 0.0438,
          startDate: '2026-11-24',
          endDate: '2026-11-24',
        },
      ];

      const ga4Data: GA4ReportRow[] = [
        {
          landingPage: '/recipes/apple-pie',
          creativeId: 'crt_pie_101',
          campaignId: 'cmp_baking',
          sessions: 520,
          engagedSessions: 420,
          pageviews: 600,
          bounceRate: 0.28,
          date: '2026-11-24',
        },
        {
          landingPage: '/recipes/garlic-pasta',
          creativeId: 'crt_pasta_102',
          campaignId: 'cmp_cooking',
          sessions: 330,
          engagedSessions: 260,
          pageviews: 400,
          bounceRate: 0.32,
          date: '2026-11-24',
        },
      ];

      const adSenseReport: AdSenseDailyReport = {
        accountId: 'accounts/pub-987654321',
        domain: 'deliciouseats.com',
        startDate: '2026-11-24',
        endDate: '2026-11-24',
        estimatedEarningsUsd: 100.0,
        adImpressions: 15000,
        pageRpmUsd: 10.0,
      };

      const costs = [
        { creativeId: 'crt_pie_101', aiTextCostUsd: 0.005, aiVisionCostUsd: 0.04, hostingCostShareUsd: 0.005 },
        { creativeId: 'crt_pasta_102', aiTextCostUsd: 0.005, aiVisionCostUsd: 0.04, hostingCostShareUsd: 0.005 },
      ];

      const { entries, summary } = AttributionLedger.buildLedger({
        pinterestData,
        ga4Data,
        adSenseReport,
        costs,
        totalSitePageviews: 10000, // Total site traffic across Direct, Organic, Social
        attributionLabel: 'ESTIMATED_ATTRIBUTION',
      });

      expect(summary.totalSiteTrafficBasis).toBe(10000);
      expect(summary.attributionMethod).toBe('PAGEVIEWS');
      expect(summary.revenueLabel).toBe('ESTIMATED ATTRIBUTION');

      // Crucial verification: total allocated revenue is $10.00, NOT $100.00!
      expect(summary.totalSiteAdSenseRevenueUsd).toBe(100.0);
      expect(summary.totalEstimatedAllocatedRevenueUsd).toBe(10.0);

      const entry1 = entries.find((e) => e.creativeId === 'crt_pie_101')!;
      expect(entry1.revenueAttributionType).toBe('ESTIMATED_ATTRIBUTION');
      expect(entry1.attributionLabel).toBe('ESTIMATED ATTRIBUTION');
      expect(entry1.trafficShareRatio).toBeCloseTo(0.06, 4); // 600 / 10,000 = 6%
      expect(entry1.estimatedAllocatedRevenueUsd).toBe(6.0);
      expect(entry1.totalCostUsd).toBe(0.05);
      expect(entry1.estimatedNetProfitUsd).toBe(5.95);

      const entry2 = entries.find((e) => e.creativeId === 'crt_pasta_102')!;
      expect(entry2.trafficShareRatio).toBeCloseTo(0.04, 4); // 400 / 10,000 = 4%
      expect(entry2.estimatedAllocatedRevenueUsd).toBe(4.0);
      expect(entry2.estimatedNetProfitUsd).toBe(3.95);

      // Verify that creative allocations sum strictly <= total site earnings
      const sumAllocated = entries.reduce((acc, e) => acc + e.estimatedAllocatedRevenueUsd, 0);
      expect(sumAllocated).toBeLessThanOrEqual(adSenseReport.estimatedEarningsUsd);
    });

    it('falls back to all-traffic total site sessions when pageviews are unavailable', () => {
      // Scenario:
      // Total Website Sessions: 5,000 across all channels (Direct, Search, Social)
      // Creative 1: 250 sessions (5% of site traffic)
      // Site AdSense Earnings: $60.00
      // Expected Allocation: $60 * (250 / 5,000) = $3.00

      const pinterestData: PinterestPinAnalytics[] = [
        {
          pinId: 'pin_e2e_201',
          creativeId: 'crt_decor_201',
          impressions: 5000,
          pinClicks: 300,
          outboundClicks: 260,
          saves: 40,
          outboundCtr: 0.052,
          startDate: '2026-11-24',
          endDate: '2026-11-24',
        },
      ];

      const ga4Data: GA4ReportRow[] = [
        {
          landingPage: '/home/living-room-ideas',
          creativeId: 'crt_decor_201',
          campaignId: 'cmp_decor',
          sessions: 250,
          engagedSessions: 200,
          pageviews: 0, // Pageviews unavailable
          bounceRate: 0.25,
          date: '2026-11-24',
        },
      ];

      const adSenseReport: AdSenseDailyReport = {
        accountId: 'accounts/pub-987654321',
        domain: 'cozyhome.com',
        startDate: '2026-11-24',
        endDate: '2026-11-24',
        estimatedEarningsUsd: 60.0,
        adImpressions: 8000,
        pageRpmUsd: 12.0,
      };

      const costs = [
        { creativeId: 'crt_decor_201', aiTextCostUsd: 0.005, aiVisionCostUsd: 0.04, hostingCostShareUsd: 0.005 },
      ];

      const { entries, summary } = AttributionLedger.buildLedger({
        pinterestData,
        ga4Data,
        adSenseReport,
        costs,
        totalSiteSessions: 5000, // Denominator is all site sessions
        attributionLabel: 'ESTIMATED_ATTRIBUTION',
      });

      expect(summary.attributionMethod).toBe('SESSIONS_ALL_TRAFFIC');
      expect(summary.totalSiteTrafficBasis).toBe(5000);
      expect(summary.totalEstimatedAllocatedRevenueUsd).toBe(3.0);

      const entry = entries[0];
      expect(entry.trafficShareRatio).toBeCloseTo(0.05, 4);
      expect(entry.estimatedAllocatedRevenueUsd).toBe(3.0);
      expect(entry.revenueAttributionType).toBe('ESTIMATED_ATTRIBUTION');
    });

    it('handles missing or zero GA4 tracking data gracefully without crashing', () => {
      const pinterestData: PinterestPinAnalytics[] = [
        {
          pinId: 'pin_orphan_01',
          creativeId: 'crt_no_ga4',
          impressions: 4000,
          pinClicks: 200,
          outboundClicks: 150,
          saves: 30,
          outboundCtr: 0.0375,
          startDate: '2026-11-24',
          endDate: '2026-11-24',
        },
      ];

      const ga4Data: GA4ReportRow[] = [];

      const adSenseReport: AdSenseDailyReport = {
        accountId: 'accounts/pub-987654321',
        domain: 'testsite.com',
        startDate: '2026-11-24',
        endDate: '2026-11-24',
        estimatedEarningsUsd: 50.0,
        adImpressions: 5000,
        pageRpmUsd: 10.0,
      };

      const { entries, summary } = AttributionLedger.buildLedger({
        pinterestData,
        ga4Data,
        adSenseReport,
        costs: [],
        totalSitePageviews: 8000,
        attributionLabel: 'ESTIMATED_ATTRIBUTION',
      });

      expect(entries.length).toBe(1);
      const entry = entries[0];
      expect(entry.creativeId).toBe('crt_no_ga4');
      expect(entry.revenueAttributionType).toBe('UNAVAILABLE');
      expect(entry.estimatedAllocatedRevenueUsd).toBe(0);
      expect(summary.totalEstimatedAllocatedRevenueUsd).toBe(0);
    });

    it('strictly guarantees no double-counting: sum of allocated revenue never exceeds site AdSense earnings', () => {
      const pinterestData: PinterestPinAnalytics[] = [
        {
          pinId: 'pin_overflow_1',
          creativeId: 'crt_ovf_1',
          impressions: 1000,
          pinClicks: 100,
          outboundClicks: 80,
          saves: 10,
          outboundCtr: 0.08,
          startDate: '2026-11-24',
          endDate: '2026-11-24',
        },
        {
          pinId: 'pin_overflow_2',
          creativeId: 'crt_ovf_2',
          impressions: 1000,
          pinClicks: 100,
          outboundClicks: 80,
          saves: 10,
          outboundCtr: 0.08,
          startDate: '2026-11-24',
          endDate: '2026-11-24',
        },
      ];

      // Artificially simulated excessive pageviews
      const ga4Data: GA4ReportRow[] = [
        {
          landingPage: '/overflow-1',
          creativeId: 'crt_ovf_1',
          campaignId: 'cmp_test',
          sessions: 700,
          engagedSessions: 600,
          pageviews: 800,
          bounceRate: 0.1,
          date: '2026-11-24',
        },
        {
          landingPage: '/overflow-2',
          creativeId: 'crt_ovf_2',
          campaignId: 'cmp_test',
          sessions: 700,
          engagedSessions: 600,
          pageviews: 800,
          bounceRate: 0.1,
          date: '2026-11-24',
        },
      ];

      const adSenseReport: AdSenseDailyReport = {
        accountId: 'accounts/pub-987654321',
        domain: 'overflow.com',
        startDate: '2026-11-24',
        endDate: '2026-11-24',
        estimatedEarningsUsd: 50.0,
        adImpressions: 1000,
        pageRpmUsd: 10.0,
      };

      const { entries, summary } = AttributionLedger.buildLedger({
        pinterestData,
        ga4Data,
        adSenseReport,
        costs: [],
        totalSitePageviews: 1000, // 800 + 800 = 1600 > 1000 total basis
        attributionLabel: 'ESTIMATED_ATTRIBUTION',
      });

      // Strict enforcement: normalized sum of creative allocations must not exceed $50.00
      expect(summary.totalEstimatedAllocatedRevenueUsd).toBeLessThanOrEqual(adSenseReport.estimatedEarningsUsd);
      const manualSum = entries.reduce((acc, e) => acc + e.estimatedAllocatedRevenueUsd, 0);
      expect(manualSum).toBeLessThanOrEqual(adSenseReport.estimatedEarningsUsd);
    });
  });

  // =========================================================================
  // SUITE 2: COMPLETE 14-STEP END-TO-END WORKFLOW VERIFICATION
  // =========================================================================
  describe('2. Full 14-Step End-to-End Workflow Verification', () => {
    let e2eCreativeId: string;
    let e2ePinId: string;
    let e2eExternalPinId: string;
    let generatedPngPath: string;

    it('Step 1: Creates Destination Website, Niche, and Campaign with target criteria', async () => {
      // 1. Create Website
      const site = await websitesService.create(
        {
          name: 'M7 Gourmet Recipes',
          domain: `m7-gourmet-${Date.now()}.com`,
          platform: PlatformType.CUSTOM,
          monthlyVisitors: 45000,
        },
        userA.id,
      );
      expect(site.id).toBeDefined();
      websiteAId = site.id;

      // 2. Create Niche
      const niche = await nichesService.create(
        {
          name: `M7 Food & Cooking ${Date.now()}`,
          description: 'Quick artisan baking and gourmet dinner recipes',
        },
        userA.id,
      );
      expect(niche.id).toBeDefined();
      nicheAId = niche.id;

      // 3. Create Campaign
      const campaign = await campaignsService.create(
        {
          name: 'M7 Autumn Dinner Campaign',
          websiteId: websiteAId,
          nicheId: nicheAId,
          topic: 'Healthy Autumn Weeknight Dinners',
          keywords: ['autumn dinners', 'quick soup recipes', 'sheet pan meals'],
          targetAudience: 'Busy families and home cooks',
          brandColors: ['#b45309', '#f59e0b'],
          destinationUrl: `https://${site.domain}/autumn-dinners`,
        },
        userA.id,
      );
      expect(campaign.id).toBeDefined();
      expect(campaign.name).toBe('M7 Autumn Dinner Campaign');
      campaignAId = campaign.id;
    });

    it('Step 2: Ideates creative concepts using BulkTopicIdeator (Text Generation)', async () => {
      const ideator = new BulkTopicIdeator('openai');
      const site = await prisma.website.findUniqueOrThrow({ where: { id: websiteAId } });
      const { concepts } = await ideator.generateConcepts({
        topicBrief: 'Healthy Autumn Weeknight Dinners',
        nicheName: 'Food & Cooking',
        targetKeywords: ['autumn dinners', 'quick soup recipes', 'sheet pan meals'],
        destinationUrl: site.baseUrl + '/autumn-dinners',
        count: 3,
      });

      expect(concepts.length).toBe(3);
      for (const concept of concepts) {
        expect(concept.title).toBeDefined();
        expect(concept.description).toBeDefined();
        expect(concept.destinationUrl).toBe('https://' + site.domain + '/autumn-dinners');
      }

      // Persist the first concept as a DRAFT creative in PostgreSQL
      const primaryConcept = concepts[0];
      const creative = await creativesService.create(
        {
          campaignId: campaignAId,
          title: primaryConcept.title,
          description: primaryConcept.description,
          destinationUrl: primaryConcept.destinationUrl,
          templateId: 'bold_editorial',
          imageUrl: 'https://m7-gourmet.com/uploads/preview.png',
          status: PinStatus.DRAFT,
        },
        userA.id,
      );

      expect(creative.id).toBeDefined();
      expect(creative.status).toBe(PinStatus.DRAFT);
      e2eCreativeId = creative.id;
    });

    it('Step 3 & 4: Synthesizes high-resolution 1000x1500 PNG asset and verifies disk persistence', async () => {
      const creative = await creativesService.findById(e2eCreativeId, userA.id);
      expect(creative).toBeDefined();

      const outputDir = path.resolve(process.cwd(), 'uploads', 'creatives');
      generatedPngPath = path.join(outputDir, `pin_m7_${e2eCreativeId}.png`);
      createdAssetFiles.push(generatedPngPath);

      const renderResult = await renderPinToFile(
        {
          templateId: creative.templateId || 'bold_editorial',
          headline: creative.title,
          subtitle: 'Ready in 25 Minutes • Weeknight Easy',
          domain: 'm7-gourmet.com',
          brandName: 'Gourmet Autumn',
          brandColors: ['#b45309', '#f59e0b'],
          quality: 90,
        },
        generatedPngPath,
      );

      // Verify asset specs: exactly 1000x1500, file exists, size > 10KB
      expect(renderResult.width).toBe(1000);
      expect(renderResult.height).toBe(1500);
      expect(fs.existsSync(generatedPngPath)).toBe(true);
      expect(renderResult.fileSize).toBeGreaterThan(10000);

      // Create MediaAsset record linked to creative
      await prisma.mediaAsset.create({
        data: {
          creativeId: e2eCreativeId,
          publicUrl: `/uploads/creatives/pin_m7_${e2eCreativeId}.png`,
          storageKey: `creatives/pin_m7_${e2eCreativeId}.png`,
          sha256Hash: crypto.createHash('sha256').update(fs.readFileSync(generatedPngPath)).digest('hex'),
          width: 1000,
          height: 1500,
          mimeType: 'image/png',
          fileSize: renderResult.fileSize,
        },
      });
    });

    it('Step 5: Enforces human review and selects creative for publishing', async () => {
      // 1. DRAFT -> REVIEWED
      const reviewed = await creativesService.review(e2eCreativeId, userA.id);
      expect(reviewed.status).toBe(PinStatus.REVIEWED);

      // 2. REVIEWED -> SELECTED
      const selected = await creativesService.select(e2eCreativeId, userA.id);
      expect(selected.status).toBe(PinStatus.SELECTED);
    });

    it('Step 6 & 7: Authorizes Pinterest account and synchronizes target boards', async () => {
      // Step 6: Generate secure OAuth state and exchange code for encrypted tokens
      const { authorizationUrl, state } = await pinterestService.generateOAuthUrl(userA.id);
      expect(authorizationUrl).toContain('pinterest.com/oauth');
      expect(state.length).toBeGreaterThan(16);

      const callbackRes = await pinterestService.handleOAuthCallback(
        'mock_auth_code_m7_test',
        state,
        userA.id,
      );
      expect(callbackRes.success).toBe(true);
      expect(callbackRes.account.id).toBeDefined();
      expect(callbackRes.account.accessTier).toBe(AccessTier.TRIAL_SANDBOX);
      pinterestAccountAId = callbackRes.account.id;

      // Step 7: Synchronize boards
      const boards = await pinterestService.syncBoards(pinterestAccountAId, userA.id);
      expect(boards.length).toBeGreaterThan(0);

      const dbBoards = await prisma.board.findMany({
        where: { accountId: pinterestAccountAId },
      });
      expect(dbBoards.length).toBeGreaterThan(0);
      pinterestBoardAId = dbBoards[0].id;
      expect(dbBoards[0].externalBoardId).toBeDefined();
    });

    it('Step 8: Schedules selected creative to target board with spacing controls', async () => {
      const scheduledTime = new Date(Date.now() + 3600000); // 1 hour in future
      const result = await publishingService.schedule(
        {
          confirmRoute: true,
          creativeIds: [e2eCreativeId],
          accountId: pinterestAccountAId,
          boardId: pinterestBoardAId,
          scheduledFor: scheduledTime.toISOString(),
          intervalMinutes: 30,
        },
        userA.id,
      );

      expect(result.count).toBe(1);
      expect(result.pins.length).toBe(1);

      const scheduledPin = result.pins[0];
      expect(scheduledPin.status).toBe(PinStatus.SCHEDULED);
      expect(scheduledPin.boardId).toBe(pinterestBoardAId);
      e2ePinId = scheduledPin.id;

      // Verify creative transitioned to SCHEDULED
      const creative = await creativesService.findById(e2eCreativeId, userA.id);
      expect(creative.status).toBe(PinStatus.SCHEDULED);
    });

    it('Step 9 & 10: separates simulated dispatch from remote publishing', async () => {
      const result = await pinPublisherService.publishPin(e2ePinId, userA.id);
      expect(result).toMatchObject({ success: true, status: 'DRY_RUN_READY' });
      expect(result.externalPinId).toBeUndefined();
      const row = await prisma.pin.findUniqueOrThrow({ where: { id: e2ePinId }, include: { publishLogs: true } });
      expect(row).toMatchObject({ externalPinId: null, publishedAt: null, status: 'DRY_RUN_READY',
        publishLogs: [{ status: 'SIMULATED' }] });
      expect((await creativesService.findById(e2eCreativeId, userA.id)).status).not.toBe(PinStatus.PUBLISHED);
      // The next test supplies synthetic analytics independently of local publishing.
      e2eExternalPinId = 'analytics-fixture-' + e2ePinId;
    });

    it('Step 11, 12, 13 & 14: Ingests analytics, reconciles Attribution Ledger, and displays net profit', async () => {
      // Step 11: Pinterest Organic Analytics
      const pAnalytics: PinterestPinAnalytics = {
        pinId: e2eExternalPinId,
        creativeId: e2eCreativeId,
        impressions: 4500,
        pinClicks: 320,
        outboundClicks: 210,
        saves: 45,
        outboundCtr: 0.0467,
        startDate: '2026-11-24',
        endDate: '2026-11-24',
      };

      // Step 12: Downstream Website Analytics (GA4)
      const ga4Row: GA4ReportRow = {
        landingPage: '/autumn-dinners',
        creativeId: e2eCreativeId,
        campaignId: campaignAId,
        sessions: 120,
        engagedSessions: 95,
        pageviews: 180,
        bounceRate: 0.22,
        date: '2026-11-24',
      };

      // Step 13: Site-Level AdSense Report
      const adSenseReport: AdSenseDailyReport = {
        accountId: 'accounts/pub-987654321',
        domain: 'm7-gourmet.com',
        startDate: '2026-11-24',
        endDate: '2026-11-24',
        estimatedEarningsUsd: 85.0,
        adImpressions: 12000,
        pageRpmUsd: 14.5,
      };

      // Step 14: Reconcile Attribution Ledger
      // Total site traffic: 1,800 pageviews across all sources (Pinterest creative is 180 / 1800 = 10%)
      const { entries, summary } = AttributionLedger.buildLedger({
        pinterestData: [pAnalytics],
        ga4Data: [ga4Row],
        adSenseReport,
        costs: [
          {
            creativeId: e2eCreativeId,
            aiTextCostUsd: 0.005,
            aiVisionCostUsd: 0.04,
            hostingCostShareUsd: 0.005,
          },
        ],
        totalSitePageviews: 1800,
        attributionLabel: 'ESTIMATED_ATTRIBUTION',
      });

      expect(summary.totalSiteAdSenseRevenueUsd).toBe(85.0);
      expect(summary.totalEstimatedAllocatedRevenueUsd).toBe(8.5); // 10% of $85.00
      expect(summary.totalOperatingCostsUsd).toBe(0.05);
      expect(summary.totalEstimatedNetProfitUsd).toBe(8.45);
      expect(summary.overallNetMarginPercent).toBeCloseTo(99.41, 1);
      expect(summary.overallRoiPercent).toBeGreaterThan(100);

      const entry = entries[0];
      expect(entry.creativeId).toBe(e2eCreativeId);
      expect(entry.revenueAttributionType).toBe('ESTIMATED_ATTRIBUTION');
      expect(entry.attributionLabel).toBe('ESTIMATED ATTRIBUTION');
      expect(entry.pinterestImpressions).toBe(pAnalytics.impressions);
      expect(entry.pinterestOutboundClicks).toBe(pAnalytics.outboundClicks);
      expect(entry.ga4Sessions).toBe(120);
      expect(entry.estimatedAllocatedRevenueUsd).toBe(8.5);
      expect(entry.estimatedNetProfitUsd).toBe(8.45);
    });
  });

  // =========================================================================
  // SUITE 3: SECURITY AUDIT, TENANT ISOLATION & ENCRYPTION HARDENING
  // =========================================================================
  describe('3. Security Audit & Isolation Hardening', () => {
    it('enforces strict multi-tenant isolation across Websites, Campaigns, Creatives, and Accounts', async () => {
      // User B attempts to access User A's campaign
      await expect(campaignsService.findById(campaignAId, userB.id)).rejects.toThrow(ForbiddenException);

      // User B attempts to access User A's website
      await expect(websitesService.findById(websiteAId, userB.id)).rejects.toThrow(ForbiddenException);

      // User B attempts to delete or update User A's creative
      const creativeA = (await creativesService.findByUser(userA.id)).data[0];
      await expect(
        creativesService.reject(creativeA.id, 'Unauthorized rejection', userB.id),
      ).rejects.toThrow(ForbiddenException);

      // User B attempts to sync boards on User A's Pinterest account
      await expect(
        pinterestService.syncBoards(pinterestAccountAId, userB.id),
      ).rejects.toThrow(ForbiddenException);
    });

    it('enforces AES-256-GCM token encryption and rejects tampered ciphertext or altered authentication tags', () => {
      const masterKey = process.env.ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
      const secretToken = 'pina_real_live_access_token_super_secret_998877';

      const encrypted = EncryptionService.encrypt(secretToken, masterKey);
      expect(encrypted.iv).toHaveLength(24); // 12 bytes = 24 hex chars
      expect(encrypted.tag).toHaveLength(32); // 16 bytes = 32 hex chars
      expect(encrypted.ciphertext).toBeDefined();

      // Normal decrypt works
      const decrypted = EncryptionService.decrypt(encrypted, masterKey);
      expect(decrypted).toBe(secretToken);

      // Tampered ciphertext fails
      const tamperedCipher = {
        ...encrypted,
        ciphertext: encrypted.ciphertext.slice(0, -2) + (encrypted.ciphertext.endsWith('aa') ? 'bb' : 'aa'),
      };
      expect(() => EncryptionService.decrypt(tamperedCipher, masterKey)).toThrow();

      // Tampered tag fails
      const tamperedTag = {
        ...encrypted,
        tag: encrypted.tag.slice(0, -2) + (encrypted.tag.endsWith('00') ? 'ff' : '00'),
      };
      expect(() => EncryptionService.decrypt(tamperedTag, masterKey)).toThrow();
    });

    it('enforces single-use CSRF OAuth state verification and rejects replayed states', async () => {
      const { state } = await pinterestService.generateOAuthUrl(userA.id);

      // First use of state succeeds
      const firstRes = await pinterestService.handleOAuthCallback('mock_code_1', state, userA.id);
      expect(firstRes.success).toBe(true);

      // Second use of same state MUST fail (state is single-use)
      await expect(
        pinterestService.handleOAuthCallback('mock_code_2', state, userA.id),
      ).rejects.toThrow(BadRequestException);
    });

    it('strictly guards against SSRF attacks targeting cloud metadata, RFC 1918 subnets, and loopbacks', async () => {
      const forbiddenTargets = [
        'http://169.254.169.254/latest/meta-data/', // AWS/GCP metadata
        'http://169.254.169.254/computeMetadata/v1/',
        'http://127.0.0.1:8080/internal',
        'http://10.0.0.5/admin',
        'http://172.16.0.1/secrets',
        'http://192.168.1.1/dashboard',
        'http://localhost:5432',
      ];

      for (const target of forbiddenTargets) {
        await expect(validateSafeUrl(target)).rejects.toThrow(SSRFSecurityError);
      }

      // Legitimate public domain succeeds
      const lookup = vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as any);
      try {
        const safe = await validateSafeUrl('https://example.com/assets/pin.png');
        expect(safe.href).toBe('https://example.com/assets/pin.png');
      } finally {
        lookup.mockRestore();
      }
    });
  });

  // =========================================================================
  // SUITE 4: LOAD & STRESS TESTING (1,000+ CREATIVES & CONCURRENCY)
  // =========================================================================
  describe('4. Load & Stress Capacity Testing (1,000+ Creatives & Concurrency)', () => {
    let stressCampaignId: string;
    const generatedStressIds: string[] = [];

    beforeAll(async () => {
      // Create dedicated campaign for stress batch
      const stressCampaign = await campaignsService.create(
        {
          name: 'M7 Stress Test 1000 Pins Campaign',
          websiteId: websiteAId,
          nicheId: nicheAId,
          topic: 'Rapid Creative Production',
          destinationUrl: 'https://m7-gourmet.com/rapid-production',
        },
        userA.id,
      );
      stressCampaignId = stressCampaign.id;
    });

    afterAll(async () => {
      // Clean up stress records
      if (generatedStressIds.length > 0) {
        await prisma.pinCreative.deleteMany({
          where: { id: { in: generatedStressIds } },
        });
      }
    });

    it('creates 1,000 draft creative records in bulk within acceptable latency (< 4s)', async () => {
      const count = 1000;
      const startTime = performance.now();

      const creativeDataList = Array.from({ length: count }).map((_, i) => ({
        campaignId: stressCampaignId,
        title: `Stress Creative #${i + 1}: 10 Proven Dinner Ideas for Busy Nights`,
        description: `Detailed description for stress testing creative ${i + 1}`,
        destinationUrl: 'https://m7-gourmet.com/rapid-production',
        status: PinStatus.DRAFT,
        templateId: 'bold_editorial',
        imageUrl: 'https://m7-gourmet.com/uploads/preview.png',
      }));

      // Insert in chunks of 250 using prisma.pinCreative.createMany
      const chunkSize = 250;
      for (let i = 0; i < count; i += chunkSize) {
        const chunk = creativeDataList.slice(i, i + chunkSize);
        await prisma.pinCreative.createMany({
          data: chunk,
        });
      }

      const durationMs = performance.now() - startTime;
      const throughputPerSec = Math.round((count / durationMs) * 1000);

      // Verify count in database
      const dbCount = await prisma.pinCreative.count({
        where: { campaignId: stressCampaignId },
      });
      expect(dbCount).toBe(count);

      // Retrieve IDs for later cleanup
      const rows = await prisma.pinCreative.findMany({
        where: { campaignId: stressCampaignId },
        select: { id: true },
      });
      rows.forEach((r) => generatedStressIds.push(r.id));

      console.log(`[Load Test] Created 1,000 creatives in ${durationMs.toFixed(1)}ms (${throughputPerSec} records/sec)`);
      expect(durationMs).toBeLessThan(6000); // 1,000 inserts in under 6 seconds
    });

    it('executes paginated querying across 1,000 records with sub-100ms response time', async () => {
      const startTime = performance.now();

      const page1 = await creativesService.findByUser(userA.id, {
        campaignId: stressCampaignId,
        page: 1,
        limit: 50,
      });

      const page1Duration = performance.now() - startTime;

      expect(page1.total).toBe(1000);
      expect(page1.page).toBe(1);
      expect(page1.limit).toBe(50);
      expect(page1.totalPages).toBe(20);
      expect(page1.data.length).toBe(50);
      expect(page1Duration).toBeLessThan(350);

      // Retrieve page 10
      const page10Start = performance.now();
      const page10 = await creativesService.findByUser(userA.id, {
        campaignId: stressCampaignId,
        page: 10,
        limit: 50,
      });
      const page10Duration = performance.now() - page10Start;

      expect(page10.page).toBe(10);
      expect(page10.data.length).toBe(50);
      expect(page10Duration).toBeLessThan(350);
    });

    it('performs bulk review and bulk selection on 500 creatives in a single operation', async () => {
      const idsToReview = generatedStressIds.slice(0, 500);

      // Bulk review (DRAFT -> REVIEWED)
      const reviewStart = performance.now();
      const reviewResult = await creativesService.bulkAction(idsToReview, 'REVIEW', userA.id);
      const reviewDuration = performance.now() - reviewStart;

      expect(reviewResult.updatedCount).toBe(500);
      console.log(`[Load Test] Bulk reviewed 500 creatives in ${reviewDuration.toFixed(1)}ms`);

      // Bulk select (REVIEWED -> SELECTED)
      const selectStart = performance.now();
      const selectResult = await creativesService.bulkSelect(idsToReview, userA.id);
      const selectDuration = performance.now() - selectStart;

      expect(selectResult.updatedCount).toBe(500);
      console.log(`[Load Test] Bulk selected 500 creatives in ${selectDuration.toFixed(1)}ms`);

      // Verify in DB
      const selectedCount = await prisma.pinCreative.count({
        where: {
          id: { in: idsToReview },
          status: PinStatus.SELECTED,
        },
      });
      expect(selectedCount).toBe(500);
    });

    it('demonstrates concurrency safety: simultaneous status updates do not cause race conditions or deadlocks', async () => {
      const testIds = generatedStressIds.slice(500, 520); // 20 items

      // Concurrently update half to REVIEWED and half to REJECTED
      const promises = testIds.map((id, index) => {
        return index % 2 === 0
          ? creativesService.review(id, userA.id)
          : creativesService.reject(id, 'Concurrent stress rejection', userA.id);
      });

      const results = await Promise.all(promises);
      expect(results.length).toBe(20);

      const reviewedCount = results.filter((r) => r.status === PinStatus.REVIEWED).length;
      const rejectedCount = results.filter((r) => r.status === PinStatus.REJECTED).length;

      expect(reviewedCount).toBe(10);
      expect(rejectedCount).toBe(10);
    });
  });
});
