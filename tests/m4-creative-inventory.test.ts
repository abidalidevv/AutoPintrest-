import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { AuthService } from '../apps/api/src/services/auth.service.js';
import { CampaignsService } from '../apps/api/src/services/campaigns.service.js';
import { CreativesService } from '../apps/api/src/services/creatives.service.js';
import { AuditService } from '../apps/api/src/services/audit.service.js';
import { CreativesController } from '../apps/api/src/controllers/creatives.controller.js';
import { CampaignsController } from '../apps/api/src/controllers/campaigns.controller.js';
import { UserRole, PinStatus, ApprovalMode } from '../packages/database/src/index.js';
import { ForbiddenException, BadRequestException, NotFoundException } from '@nestjs/common';

describe('Milestone M4: Creative Inventory, Review Desk & Bulk Management', () => {
  let prisma: PrismaService;
  let auditService: AuditService;
  let authService: AuthService;
  let campaignsService: CampaignsService;
  let creativesService: CreativesService;
  let creativesController: CreativesController;
  let campaignsController: CampaignsController;

  const tenantAEmail = `m4-tenant-a-${Date.now()}@pinpilot.test`;
  const tenantBEmail = `m4-tenant-b-${Date.now()}@pinpilot.test`;
  let userA: { id: string; email: string };
  let userB: { id: string; email: string };

  let campaignA1Id: string;
  let campaignA2Id: string;
  let nicheA1Id: string;
  let nicheA2Id: string;

  const createdCreativeIds: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.onModuleInit();

    auditService = new AuditService(prisma);
    authService = new AuthService(prisma, auditService);
    campaignsService = new CampaignsService(prisma, auditService);
    creativesService = new CreativesService(prisma, auditService);

    creativesController = new CreativesController(creativesService);
    campaignsController = new CampaignsController(campaignsService);

    // Register Tenants
    const regA = await authService.registerUser(tenantAEmail, 'PasswordA123!', 'Inventory Operator A', UserRole.OWNER);
    userA = { id: regA.id, email: regA.email };

    const regB = await authService.registerUser(tenantBEmail, 'PasswordB123!', 'Inventory Operator B', UserRole.OWNER);
    userB = { id: regB.id, email: regB.email };

    // Create Niches for Tenant A
    const n1 = await prisma.niche.create({
      data: { userId: userA.id, name: 'Home Decor', targetCountry: 'US' },
    });
    nicheA1Id = n1.id;

    const n2 = await prisma.niche.create({
      data: { userId: userA.id, name: 'Baking & Desserts', targetCountry: 'US' },
    });
    nicheA2Id = n2.id;

    // Create Campaigns for Tenant A
    const c1 = await campaignsController.create(
      {
        name: 'Rustic Modern Living Room',
        destinationUrl: 'https://homedecorstyle.test/rustic-living',
        nicheId: nicheA1Id,
        topicBrief: 'Rustic modern living room decor ideas and color palettes',
        dailyPinCap: 15,
        approvalMode: ApprovalMode.MANUAL_REVIEW,
      },
      { id: userA.id, role: UserRole.OWNER } as any
    );
    campaignA1Id = c1.id;

    const c2 = await campaignsController.create(
      {
        name: 'Artisan Sourdough Breads',
        destinationUrl: 'https://bakingdaily.test/artisan-sourdough',
        nicheId: nicheA2Id,
        topicBrief: 'Sourdough starter and crumb structure baking guides',
        dailyPinCap: 10,
        approvalMode: ApprovalMode.MANUAL_REVIEW,
      },
      { id: userA.id, role: UserRole.OWNER } as any
    );
    campaignA2Id = c2.id;

    // Seed 15 diverse PinCreative records for Tenant A across both campaigns
    for (let i = 1; i <= 15; i++) {
      const isDecor = i <= 9;
      const campaignId = isDecor ? campaignA1Id : campaignA2Id;
      const qualityScore = 60 + i * 2; // Range 62 to 90
      const title = isDecor
        ? `Rustic Living Room Idea #${i}: Natural Wood Accents`
        : `Sourdough Technique #${i - 9}: High Hydration Crumb`;
      const description = isDecor
        ? `Transform your living room with rustic modern wood textures, neutral tones and warm lighting tips #${i}.`
        : `Master sourdough baking with our foolproof hydration schedule and baking steel tips #${i - 9}.`;
      const destinationUrl = isDecor
        ? `https://homedecorstyle.test/rustic-living/idea-${i}`
        : `https://bakingdaily.test/sourdough/guide-${i - 9}`;

      const created = await prisma.pinCreative.create({
        data: {
          campaignId,
          title,
          description,
          destinationUrl,
          templateId: isDecor ? 'bold-hero' : 'minimal-editorial',
          imageUrl: `/uploads/creatives/seed/creative-${i}.png`,
          status: PinStatus.DRAFT,
          qualityScore,
          qualityCheck: {
            create: {
              totalScore: qualityScore,
              relevanceScore: 14,
              accuracyScore: 14,
              visualScore: 14,
              copyScore: 14,
              keywordScore: 14,
              originalityScore: 14,
              technicalScore: 15,
              hardFails: [],
              reasons: [],
            },
          },
          mediaAssets: {
            create: {
              storageKey: `creatives/seed/creative-${i}.png`,
              publicUrl: `/uploads/creatives/seed/creative-${i}.png`,
              mimeType: 'image/png',
              fileSize: 450000,
              width: 1000,
              height: 1500,
              sha256Hash: `seed-hash-${i}`,
            },
          },
        },
      });

      createdCreativeIds.push(created.id);
    }
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  // ---------------------------------------------------------------------------
  // 1. INVENTORY PAGINATION, SEARCH, FILTERING & SORTING
  // ---------------------------------------------------------------------------
  describe('1. Inventory Pagination, Search, Filtering & Sorting', () => {
    it('paginates creatives with page, limit, total, and totalPages metadata', async () => {
      const res = await creativesController.findAll(
        { page: 1, limit: 5 },
        { id: userA.id, role: UserRole.OWNER } as any
      );

      expect(res.data.length).toBe(5);
      expect(res.total).toBe(15);
      expect(res.page).toBe(1);
      expect(res.limit).toBe(5);
      expect(res.totalPages).toBe(3);

      const page2 = await creativesController.findAll(
        { page: 2, limit: 5 },
        { id: userA.id, role: UserRole.OWNER } as any
      );
      expect(page2.data.length).toBe(5);
      expect(page2.page).toBe(2);
      expect(page2.data[0].id).not.toBe(res.data[0].id);
    });

    it('searches creatives by keyword in title, description, or destinationUrl', async () => {
      const searchRes = await creativesController.findAll(
        { search: 'Sourdough' },
        { id: userA.id, role: UserRole.OWNER } as any
      );

      expect(searchRes.data.length).toBe(6);
      for (const item of searchRes.data) {
        expect(
          item.title.toLowerCase().includes('sourdough') ||
          item.description.toLowerCase().includes('sourdough') ||
          item.destinationUrl.toLowerCase().includes('sourdough')
        ).toBe(true);
      }
    });

    it('filters creatives by campaignId', async () => {
      const campRes = await creativesController.findAll(
        { campaignId: campaignA2Id },
        { id: userA.id, role: UserRole.OWNER } as any
      );

      expect(campRes.data.length).toBe(6);
      for (const item of campRes.data) {
        expect(item.campaignId).toBe(campaignA2Id);
      }
    });

    it('filters creatives by nicheId', async () => {
      const nicheRes = await creativesController.findAll(
        { nicheId: nicheA1Id },
        { id: userA.id, role: UserRole.OWNER } as any
      );

      expect(nicheRes.data.length).toBe(9);
      for (const item of nicheRes.data) {
        expect(item.campaign.nicheId).toBe(nicheA1Id);
      }
    });

    it('sorts creatives by quality score descending and ascending', async () => {
      const descRes = await creativesController.findAll(
        { sortBy: 'quality_desc', limit: 5 },
        { id: userA.id, role: UserRole.OWNER } as any
      );
      expect(descRes.data[0].qualityScore).toBeGreaterThanOrEqual(descRes.data[1].qualityScore!);

      const ascRes = await creativesController.findAll(
        { sortBy: 'quality_asc', limit: 5 },
        { id: userA.id, role: UserRole.OWNER } as any
      );
      expect(ascRes.data[0].qualityScore).toBeLessThanOrEqual(ascRes.data[1].qualityScore!);
    });

    it('sorts creatives by oldest first (createdAt: asc)', async () => {
      const oldestRes = await creativesController.findAll(
        { sortBy: 'oldest', limit: 5 },
        { id: userA.id, role: UserRole.OWNER } as any
      );
      expect(new Date(oldestRes.data[0].createdAt).getTime()).toBeLessThanOrEqual(
        new Date(oldestRes.data[1].createdAt).getTime()
      );
    });
  });

  // ---------------------------------------------------------------------------
  // 2. CREATIVE DETAILS & METADATA EDITING
  // ---------------------------------------------------------------------------
  describe('2. Creative Details & Metadata Editing', () => {
    it('retrieves full creative details including qualityCheck, campaign, and mediaAssets', async () => {
      const targetId = createdCreativeIds[0];
      const details = await creativesController.findOne(targetId, { id: userA.id, role: UserRole.OWNER } as any);

      expect(details.id).toBe(targetId);
      expect(details.campaign).toBeDefined();
      expect(details.qualityCheck).toBeDefined();
      expect(details.qualityCheck?.totalScore).toBeGreaterThan(0);
      expect(details.mediaAssets.length).toBeGreaterThan(0);
      expect(details.mediaAssets[0].width).toBe(1000);
      expect(details.mediaAssets[0].height).toBe(1500);
    });

    it('allows updating title, description, and destinationUrl with PostgreSQL persistence', async () => {
      const targetId = createdCreativeIds[0];
      const updated = await creativesController.update(
        targetId,
        {
          title: 'Updated: 15 Rustic Modern Living Rooms with Warm Lighting',
          description: 'A newly updated curated collection of rustic modern spaces with warm tones.',
          destinationUrl: 'https://homedecorstyle.test/rustic-living/v2-updated',
        },
        { id: userA.id, role: UserRole.OWNER } as any
      );

      expect(updated.id).toBe(targetId);
      expect(updated.title).toBe('Updated: 15 Rustic Modern Living Rooms with Warm Lighting');
      expect(updated.destinationUrl).toBe('https://homedecorstyle.test/rustic-living/v2-updated');

      // Verify in DB
      const dbRecord = await prisma.pinCreative.findUnique({ where: { id: targetId } });
      expect(dbRecord?.title).toBe('Updated: 15 Rustic Modern Living Rooms with Warm Lighting');
      expect(dbRecord?.destinationUrl).toBe('https://homedecorstyle.test/rustic-living/v2-updated');

      // Verify audit log
      const audit = await prisma.auditLog.findFirst({
        where: { resourceId: targetId, action: 'CREATIVE_METADATA_UPDATED' },
      });
      expect(audit).toBeDefined();
    });
  });

  // ---------------------------------------------------------------------------
  // 3. INDIVIDUAL & BULK REVIEW DESK WORKFLOW
  // ---------------------------------------------------------------------------
  describe('3. Review Desk Workflow: Individual & Bulk Transitions', () => {
    it('supports individual review transition (DRAFT -> REVIEWED)', async () => {
      const targetId = createdCreativeIds[1];
      const res = await creativesController.review(targetId, { id: userA.id, role: UserRole.OWNER } as any);

      expect(res.success).toBe(true);
      expect(res.status).toBe(PinStatus.REVIEWED);

      const dbRecord = await prisma.pinCreative.findUnique({ where: { id: targetId } });
      expect(dbRecord?.status).toBe(PinStatus.REVIEWED);
    });

    it('supports individual selection transition (REVIEWED -> SELECTED)', async () => {
      const targetId = createdCreativeIds[1];
      const res = await creativesController.select(targetId, { id: userA.id, role: UserRole.OWNER } as any);

      expect(res.success).toBe(true);
      expect(res.status).toBe(PinStatus.SELECTED);

      const dbRecord = await prisma.pinCreative.findUnique({ where: { id: targetId } });
      expect(dbRecord?.status).toBe(PinStatus.SELECTED);
    });

    it('supports bulk review (DRAFT -> REVIEWED)', async () => {
      const targetIds = [createdCreativeIds[2], createdCreativeIds[3], createdCreativeIds[4]];
      const bulkReviewRes = await creativesController.bulkAction(
        { ids: targetIds, action: 'REVIEW' },
        { id: userA.id, role: UserRole.OWNER } as any
      );

      expect(bulkReviewRes.success).toBe(true);
      expect(bulkReviewRes.updatedCount).toBe(3);

      const records = await prisma.pinCreative.findMany({ where: { id: { in: targetIds } } });
      for (const r of records) {
        expect(r.status).toBe(PinStatus.REVIEWED);
      }
    });

    it('supports bulk selection (REVIEWED -> SELECTED)', async () => {
      const targetIds = [createdCreativeIds[2], createdCreativeIds[3]];
      const bulkSelectRes = await creativesController.bulkSelect(
        { ids: targetIds },
        { id: userA.id, role: UserRole.OWNER } as any
      );

      expect(bulkSelectRes.success).toBe(true);
      expect(bulkSelectRes.selectedCount).toBe(2);

      const records = await prisma.pinCreative.findMany({ where: { id: { in: targetIds } } });
      for (const r of records) {
        expect(r.status).toBe(PinStatus.SELECTED);
      }
    });

    it('supports bulk approval (SELECTED -> APPROVED)', async () => {
      const targetIds = [createdCreativeIds[1], createdCreativeIds[2]];
      const approveRes = await creativesController.bulkAction(
        { ids: targetIds, action: 'APPROVE' },
        { id: userA.id, role: UserRole.OWNER } as any
      );

      expect(approveRes.success).toBe(true);

      const records = await prisma.pinCreative.findMany({ where: { id: { in: targetIds } } });
      for (const r of records) {
        expect(r.status).toBe(PinStatus.APPROVED);
      }
    });

    it('supports bulk rejection with reason', async () => {
      const targetId = createdCreativeIds[5];
      const rejectRes = await creativesController.bulkAction(
        { ids: [targetId], action: 'REJECT', reason: 'Contrast insufficient on background image' },
        { id: userA.id, role: UserRole.OWNER } as any
      );

      expect(rejectRes.success).toBe(true);

      const rejected = await prisma.pinCreative.findUnique({ where: { id: targetId } });
      expect(rejected?.status).toBe(PinStatus.REJECTED);
      expect(rejected?.rejectionReason).toBe('Contrast insufficient on background image');
    });

    it('supports individual archiving and regeneration requests', async () => {
      const archiveTarget = createdCreativeIds[6];
      const regenerateTarget = createdCreativeIds[7];

      const archRes = await creativesController.archive(archiveTarget, { id: userA.id, role: UserRole.OWNER } as any);
      expect(archRes.status).toBe(PinStatus.ARCHIVED);

      const regenRes = await creativesController.regenerate(
        regenerateTarget,
        { id: userA.id, role: UserRole.OWNER } as any
      );
      expect(regenRes.status).toBe(PinStatus.REGENERATE_REQUIRED);
    });
  });

  // ---------------------------------------------------------------------------
  // 4. INVALID STATUS TRANSITIONS & STRICT STATE MACHINE
  // ---------------------------------------------------------------------------
  describe('4. Strict State Machine & Invalid Status Transitions', () => {
    it('rejects illegal status transition: REJECTED creative cannot transition directly to SCHEDULED', async () => {
      const rejectedId = createdCreativeIds[5];
      // Verify it is currently REJECTED
      const current = await prisma.pinCreative.findUnique({ where: { id: rejectedId } });
      expect(current?.status).toBe(PinStatus.REJECTED);

      // Transitioning a rejected creative directly to SCHEDULED or PUBLISHED must throw BadRequestException
      expect(() =>
        creativesService.validateStatusTransition(PinStatus.REJECTED, PinStatus.SCHEDULED)
      ).toThrow(BadRequestException);

      expect(() =>
        creativesService.validateStatusTransition(PinStatus.REJECTED, PinStatus.PUBLISHED)
      ).toThrow(BadRequestException);
    });

    it('rejects illegal status transition: ARCHIVED creative cannot transition directly to APPROVED', async () => {
      const archivedId = createdCreativeIds[6];
      await expect(
        creativesController.approve(archivedId, { id: userA.id, role: UserRole.OWNER } as any)
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ---------------------------------------------------------------------------
  // 5. MULTI-TENANT ISOLATION
  // ---------------------------------------------------------------------------
  describe('5. Multi-Tenant Isolation & Ownership Enforcement', () => {
    it('prevents User B from querying or reading User A creatives', async () => {
      const userBList = await creativesController.findAll({}, { id: userB.id, role: UserRole.OWNER } as any);
      expect(userBList.data.length).toBe(0);
      expect(userBList.total).toBe(0);

      const userACreativeId = createdCreativeIds[0];
      await expect(
        creativesController.findOne(userACreativeId, { id: userB.id, role: UserRole.OWNER } as any)
      ).rejects.toThrow(ForbiddenException);
    });

    it('prevents User B from updating or performing actions on User A creatives', async () => {
      const userACreativeId = createdCreativeIds[0];

      await expect(
        creativesController.update(
          userACreativeId,
          { title: 'Hacked Title' },
          { id: userB.id, role: UserRole.OWNER } as any
        )
      ).rejects.toThrow(ForbiddenException);

      await expect(
        creativesController.bulkAction(
          { ids: [userACreativeId], action: 'APPROVE' },
          { id: userB.id, role: UserRole.OWNER } as any
        )
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
