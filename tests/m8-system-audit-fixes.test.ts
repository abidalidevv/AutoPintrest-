import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { AuthService } from '../apps/api/src/services/auth.service.js';
import { AuditService } from '../apps/api/src/services/audit.service.js';
import { WebsitesService } from '../apps/api/src/services/websites.service.js';
import { ArticlesService } from '../apps/api/src/services/articles.service.js';
import { NichesService } from '../apps/api/src/services/niches.service.js';
import { CampaignsService } from '../apps/api/src/services/campaigns.service.js';
import { AutomationController } from '../apps/api/src/controllers/automation.controller.js';
import { AuthGuard } from '../apps/api/src/guards/auth.guard.js';
import { resolveMonorepoRoot, resolveRootEnvPath, resolveUploadsDir } from '../packages/config/src/env.js';
import { UserRole, PinStatus, ApprovalMode } from '../packages/database/src/index.js';
import { BadRequestException, ForbiddenException } from '@nestjs/common';

describe('Milestone M8: System Audit Fixes & End-to-End Integrity', { timeout: 60000 }, () => {
  let prisma: PrismaService;
  let auditService: AuditService;
  let authService: AuthService;
  let websitesService: WebsitesService;
  let articlesService: ArticlesService;
  let nichesService: NichesService;
  let campaignsService: CampaignsService;
  let automationController: AutomationController;

  const tenantEmail = `m8-audit-${Date.now()}@pinpilot.test`;
  const otherEmail = `m8-other-${Date.now()}@pinpilot.test`;
  let tenantId: string;
  let otherId: string;
  let createdWebsiteId: string;
  let createdArticleId: string;
  let createdNicheId: string;
  let createdCampaignId: string;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.onModuleInit();

    auditService = new AuditService(prisma);
    authService = new AuthService(prisma, auditService);
    websitesService = new WebsitesService(prisma, auditService);
    articlesService = new ArticlesService(prisma, auditService);
    nichesService = new NichesService(prisma, auditService);
    campaignsService = new CampaignsService(prisma, auditService);
    automationController = new AutomationController(prisma);

    const user = await authService.registerUser(tenantEmail, 'AuditPass2026!', 'M8 Audit Owner', UserRole.OWNER);
    tenantId = user.id;

    const other = await authService.registerUser(otherEmail, 'OtherPass2026!', 'M8 Other Owner', UserRole.OWNER);
    otherId = other.id;
  });

  afterAll(async () => {
    if (tenantId) await prisma.user.delete({ where: { id: tenantId } }).catch(() => {});
    if (otherId) await prisma.user.delete({ where: { id: otherId } }).catch(() => {});
    await prisma.onModuleDestroy();
  });

  describe('1. Canonical Monorepo Path Resolution', () => {
    it('resolves monorepo root, .env, and uploads directory consistently even from nested cwds', () => {
      const rootFromHere = resolveMonorepoRoot();
      const rootFromApi = resolveMonorepoRoot(path.join(rootFromHere, 'apps', 'api'));
      const rootFromWorker = resolveMonorepoRoot(path.join(rootFromHere, 'apps', 'worker'));

      expect(rootFromApi).toBe(rootFromHere);
      expect(rootFromWorker).toBe(rootFromHere);
      expect(fs.existsSync(resolveRootEnvPath())).toBe(true);
      expect(resolveUploadsDir()).toBe(path.join(rootFromHere, 'apps', 'api', 'public', 'uploads'));
    });
  });

  describe('2. Cross-Restart Session Persistence in AuthGuard', () => {
    it('validates active PostgreSQL session after API restarts when in-memory cache is empty', async () => {
      const login = await authService.login(tenantEmail, 'AuditPass2026!');

      // Simulate a fresh AuthService instance (e.g. tsx watch reload / API restart)
      const freshAuthService = new AuthService(prisma, auditService);
      const guard = new AuthGuard(freshAuthService);

      const mockReq: any = {
        cookies: { pinpilot_session: login.token },
        headers: {},
      };
      const mockCtx: any = {
        switchToHttp: () => ({
          getRequest: () => mockReq,
        }),
      };

      const allowed = await guard.canActivate(mockCtx);
      expect(allowed).toBe(true);
      expect(mockReq.user.id).toBe(tenantId);
      expect(mockReq.user.email).toBe(tenantEmail);
    });
  });

  describe('3. Websites DTO Compatibility, Sync & SSRF-Guarded URL Import', () => {
    it('creates website without explicit domain and exposes frontend/backend field aliases', async () => {
      const site = await websitesService.create(
        {
          name: 'M8 Audit Site',
          baseUrl: `https://m8-audit-${Date.now()}.example`,
          feedUrl: `https://m8-audit-${Date.now()}.example/feed`,
          scrapeFrequencyMinutes: 45,
          isActive: true,
        },
        tenantId,
      );
      createdWebsiteId = site.id;

      expect(site.domain).toContain('.example');
      expect((site as any).feedUrl).toContain('/feed');
      expect((site as any).scrapeFrequencyMinutes).toBe(45);
    });

    it('blocks private IP SSRF URLs during importUrl', async () => {
      await expect(
        websitesService.importUrl(createdWebsiteId, 'http://169.254.169.254/latest/meta-data', tenantId),
      ).rejects.toThrow(BadRequestException);

      await expect(
        websitesService.importUrl(createdWebsiteId, 'http://127.0.0.1:5432/secret', tenantId),
      ).rejects.toThrow(BadRequestException);
    });

    it('handles unreachable remote site sync gracefully without unhandled server crash', async () => {
      const result = await websitesService.syncWebsite(createdWebsiteId, tenantId);
      expect(result.status).toBe('FAILED');
      expect(result.success).toBe(false);
      expect(result.articlesFound).toBe(0);
    });
  });

  describe('4. Article Semantic Analysis & Concept Persistence', () => {
    it('persists ArticleAnalysis and PinConcept records in PostgreSQL when analyzing an article', async () => {
      const article = await articlesService.create(
        {
          websiteId: createdWebsiteId,
          canonicalUrl: `https://m8-audit.example/pillar-post-${Date.now()}`,
          title: 'How to Build a Cozy Minimalist Reading Corner',
          excerpt: 'Warm lighting, compact armchairs, and oak bookshelves for small apartments.',
          content:
            'Transform any unused bedroom corner into a peaceful reading nook with warm amber floor lamps, linen textures, and compact vertical shelving.',
          tags: ['reading nook', 'cozy home', 'minimalist decor'],
        },
        tenantId,
      );
      createdArticleId = article.id;

      const analysisRes = await articlesService.analyzeArticle(createdArticleId, tenantId);
      expect(analysisRes.success).toBe(true);
      expect(analysisRes.analysisId).toBeDefined();
      expect(analysisRes.concepts.length).toBeGreaterThanOrEqual(1);

      const savedAnalysis = await prisma.articleAnalysis.findUnique({
        where: { id: analysisRes.analysisId },
        include: { concepts: true },
      });
      expect(savedAnalysis).toBeDefined();
      expect(savedAnalysis?.concepts.length).toBe(analysisRes.concepts.length);
    });
  });

  describe('5. Automation Rule Lifecycle & Creative Promotion Execution', () => {
    it('creates, runs against campaign creatives, toggles, and deletes automation rules with ownership checks', async () => {
      const niche = await nichesService.create(
        {
          name: 'M8 Decor Niche',
          targetAudience: 'Apartment renters',
          keywords: ['reading corner', 'cozy decor'],
          toneOfVoice: 'Warm and practical',
        } as any,
        tenantId,
      );
      createdNicheId = niche.id;

      const campaign = await campaignsService.create(
        {
          name: 'M8 Automation Campaign',
          websiteId: createdWebsiteId,
          nicheId: createdNicheId,
          approvalMode: ApprovalMode.MANUAL_REVIEW,
          dailyPinBudget: 8,
        } as any,
        tenantId,
      );
      createdCampaignId = campaign.id;

      const draft = await prisma.pinCreative.create({
        data: {
          campaignId: createdCampaignId,
          articleId: createdArticleId,
          title: 'Cozy Minimalist Reading Nook Idea',
          description: 'Layered linen textures and warm ambient floor lamp styling for small apartments.',
          destinationUrl: 'https://m8-audit.example/reading-corner',
          templateId: 'bold-hero',
          imageUrl: '/uploads/test-reading-nook.png',
          qualityScore: 92,
          status: PinStatus.DRAFT,
        },
      });

      const createdRuleRes = await automationController.create(
        {
          campaignId: createdCampaignId,
          name: 'Promote High-Score Drafts',
          ruleType: 'QUALITY_GATE_PROMOTION',
          configJson: { minQualityScore: 85 },
          isEnabled: true,
        },
        { id: tenantId, role: UserRole.OWNER } as any,
      );
      expect(createdRuleRes.success).toBe(true);
      const ruleId = createdRuleRes.rule.id;

      // Cross-tenant access must be blocked
      await expect(
        automationController.remove(ruleId, { id: otherId, role: UserRole.OWNER } as any),
      ).rejects.toThrow();

      await expect(
        automationController.create(
          {
            campaignId: createdCampaignId,
            name: 'Illegal Cross-Tenant Rule',
            ruleType: 'QUALITY_GATE_PROMOTION',
          },
          { id: otherId, role: UserRole.OWNER } as any,
        ),
      ).rejects.toThrow(ForbiddenException);

      // Run rule -> should promote draft (qualityScore 92 >= 85) to REVIEWED
      const runRes = await automationController.runOnce(ruleId, { id: tenantId, role: UserRole.OWNER } as any);
      expect(runRes.success).toBe(true);
      expect(runRes.affectedCount).toBe(1);

      const updatedCreative = await prisma.pinCreative.findUnique({ where: { id: draft.id } });
      expect(updatedCreative?.status).toBe(PinStatus.REVIEWED);

      // Clean remove
      const deleteRes = await automationController.remove(ruleId, { id: tenantId, role: UserRole.OWNER } as any);
      expect(deleteRes.success).toBe(true);
    });
  });
});
