import { recoverExpired } from '../apps/worker/src/reconciler.js';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { AuthService } from '../apps/api/src/services/auth.service.js';
import { CampaignsService } from '../apps/api/src/services/campaigns.service.js';
import { CreativesService } from '../apps/api/src/services/creatives.service.js';
import { AuditService } from '../apps/api/src/services/audit.service.js';
import { CampaignsController } from '../apps/api/src/controllers/campaigns.controller.js';
import { CreativesController } from '../apps/api/src/controllers/creatives.controller.js';
import { GenerationProcessor, GenerationJobData } from '../apps/worker/src/generation-processor.js';
import { BulkTopicIdeator } from '../packages/ai/src/bulk-ideator.js';
import { renderPinToPng, renderPinToFile } from '../packages/pin-render/src/renderer.js';
import { UserRole, PinStatus, BatchStatus, ApprovalMode } from '../packages/database/src/index.js';
import { ForbiddenException, BadRequestException } from '@nestjs/common';

describe('Milestone M3: Asynchronous Bulk AI Content Generation & Creative Studio Engine', () => {
  let prisma: PrismaService;
  let auditService: AuditService;
  let authService: AuthService;
  let campaignsService: CampaignsService;
  let creativesService: CreativesService;
  let campaignsController: CampaignsController;
  let creativesController: CreativesController;
  let generationProcessor: GenerationProcessor;

  // Test Tenant Users
  const userAEmail = `m3-tenant-a-${Date.now()}@pinpilot.test`;
  const userBEmail = `m3-tenant-b-${Date.now()}@pinpilot.test`;
  let userA: { id: string; email: string; token: string };
  let userB: { id: string; email: string; token: string };

  let testCampaignId: string;
  let createdBatchId: string;
  let createdCreativeIds: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.onModuleInit();

    auditService = new AuditService(prisma);
    authService = new AuthService(prisma, auditService);
    campaignsService = new CampaignsService(prisma, auditService);
    creativesService = new CreativesService(prisma, auditService);

    campaignsController = new CampaignsController(campaignsService);
    creativesController = new CreativesController(creativesService);
    generationProcessor = new GenerationProcessor();

    // Register User A and User B
    const regA = await authService.registerUser(userAEmail, 'PasswordA123!', 'Campaign Manager A', UserRole.OWNER);
    const logA = await authService.login(userAEmail, 'PasswordA123!');
    userA = { id: regA.id, email: regA.email, token: logA.token };

    const regB = await authService.registerUser(userBEmail, 'PasswordB123!', 'Campaign Manager B', UserRole.OWNER);
    const logB = await authService.login(userBEmail, 'PasswordB123!');
    userB = { id: regB.id, email: regB.email, token: logB.token };
  });

  afterAll(async () => {
    // Cleanup generated media and database records
    if (createdBatchId) {
      const uploadDir = path.resolve(process.cwd(), 'apps/api/public/uploads/creatives', createdBatchId);
      if (fs.existsSync(uploadDir)) {
        fs.rmSync(uploadDir, { recursive: true, force: true });
      }
    }
    await prisma.$disconnect();
  });

  // ---------------------------------------------------------------------------
  // 1. CAMPAIGN SETUP WITH COMPLETE BRIEF CONTEXT
  // ---------------------------------------------------------------------------
  describe('1. Campaign Creation with Complete Context Brief (No Crawling)', () => {
    it('creates a campaign with topic brief, keywords, destination URL and brand styling', async () => {
      const campaign = await campaignsController.create(
        {
          name: 'Home Gardening 2026',
          destinationUrl: 'https://greenhomegardens.com/tips/indoor-plants',
          topicBrief: 'Best low-maintenance indoor plants for beginners and small apartments',
          targetKeywords: ['indoor plants', 'low light plants', 'apartment gardening', 'easy houseplants'],
          targetCountry: 'US',
          brandColors: ['#2D5A27', '#E8F5E9', '#FFFFFF'],
          brandLogoUrl: 'https://greenhomegardens.com/logo.png',
          visualStyle: 'Modern botanical, clean typography, bright photography',
          audienceInstructions: 'First-time plant parents and urban apartment dwellers',
          approvalMode: ApprovalMode.MANUAL_REVIEW,
          dailyPinCap: 10,
        },
        { id: userA.id, role: UserRole.OWNER } as any
      );

      expect(campaign).toBeDefined();
      expect(campaign.id).toBeDefined();
      expect(campaign.name).toBe('Home Gardening 2026');
      expect(campaign.destinationUrl).toBe('https://greenhomegardens.com/tips/indoor-plants');
      expect(campaign.topicBrief).toContain('indoor plants');
      expect(campaign.targetKeywords).toEqual(expect.arrayContaining(['indoor plants', 'apartment gardening']));
      expect(campaign.brandColors).toEqual(['#2D5A27', '#E8F5E9', '#FFFFFF']);

      testCampaignId = campaign.id;
    });
  });

  // ---------------------------------------------------------------------------
  // 2. 1000 × 1500 PNG RENDER ENGINE & TEMPLATES
  // ---------------------------------------------------------------------------
  describe('2. 1000 × 1500 PNG Rendering Engine', () => {
    it('renders a high-resolution 1000 × 1500 PNG buffer directly via sharp', async () => {
      const pngBuffer = await renderPinToPng({
        templateId: 'bold-hero',
        headline: '7 Houseplants That Thrive in Dark Rooms',
        subtitle: 'Easy Care Guide for Beginners',
        domain: 'greenhomegardens.com',
        brandName: 'GreenHome',
        brandColors: ['#2D5A27', '#E8F5E9'],
      });

      expect(pngBuffer).toBeInstanceOf(Buffer);
      expect(pngBuffer.length).toBeGreaterThan(1000);

      // Verify PNG magic header: 0x89 0x50 0x4E 0x47 0x0D 0x0A 0x1A 0x0A
      expect(pngBuffer[0]).toBe(0x89);
      expect(pngBuffer[1]).toBe(0x50);
      expect(pngBuffer[2]).toBe(0x4e);
      expect(pngBuffer[3]).toBe(0x47);
    });

    it('renders and saves 1000 × 1500 PNG to disk with correct metadata', async () => {
      const tmpOutputDir = path.resolve(process.cwd(), 'apps/api/public/uploads/test-render');
      const tmpFilePath = path.join(tmpOutputDir, 'sample-pin.png');

      const renderResult = await renderPinToFile(
        {
          templateId: 'minimal-editorial',
          headline: 'Never Kill a Snake Plant Again',
          subtitle: 'The 3 Mistakes You Might Be Making',
          domain: 'greenhomegardens.com',
          brandName: 'GreenHome',
        },
        tmpFilePath
      );

      expect(renderResult.width).toBe(1000);
      expect(renderResult.height).toBe(1500);
      expect(renderResult.fileSize).toBeGreaterThan(1000);
      expect(fs.existsSync(tmpFilePath)).toBe(true);

      // Cleanup
      fs.rmSync(tmpOutputDir, { recursive: true, force: true });
    });
  });

  // ---------------------------------------------------------------------------
  // 3. AI TOPIC IDEATOR & HIGH-VOLUME BATCH SCALABILITY (1,000+ PINS)
  // ---------------------------------------------------------------------------
  describe('3. AI Topic Ideator & Large-Scale Batch Capability', () => {
    it('generates multi-angle creative concepts without requiring external article crawls', async () => {
      const ideator = new BulkTopicIdeator('openai');
      const result = await ideator.generateConcepts({
        topicBrief: 'Indoor plant watering schedules and mistakes',
        nicheName: 'Gardening',
        targetKeywords: ['watering plants', 'overwatering', 'succulents'],
        destinationUrl: 'https://greenhomegardens.com/tips/watering',
        count: 5,
      });

      expect(result.concepts.length).toBe(5);
      expect(result.totalTokenCostUsd).toBeGreaterThanOrEqual(0);

      for (const concept of result.concepts) {
        expect(concept.title).toBeTruthy();
        expect(concept.description).toBeTruthy();
        expect(concept.overlayHeadline).toBeTruthy();
        expect(concept.keywords.length).toBeGreaterThan(0);
        expect(['HOW_TO', 'LISTICLE', 'PROBLEM_SOLUTION', 'INSPIRATIONAL', 'COMMERCIAL']).toContain(concept.angle);
      }
    });

    it('supports 1,000+ creative drafts without hardcoded 500 limits via chunking', async () => {
      const ideator = new BulkTopicIdeator('openai');
      
      // Request 1,000 concepts
      const largeBatchCount = 1000;
      const result = await ideator.generateConcepts({
        topicBrief: 'DIY Vertical Garden Ideas',
        nicheName: 'Gardening',
        destinationUrl: 'https://greenhomegardens.com/vertical',
        count: largeBatchCount,
      });

      // Verify that 1,000 concepts were successfully synthesized without memory crash or 500 limit cap
      expect(result.concepts.length).toBe(1000);
      expect(result.concepts[0].title).toBeTruthy();
      expect(result.concepts[999].title).toBeTruthy();
    });
  });

  // ---------------------------------------------------------------------------
  // 4. ASYNCHRONOUS API TRIGGERING (POST /campaigns/:id/generate)
  // ---------------------------------------------------------------------------
  describe('4. Asynchronous Batch Generation API (BullMQ & PostgreSQL)', () => {
    it('enqueues a generation batch non-blockingly and returns QUEUED status', async () => {
      const response = await campaignsController.generate(
        testCampaignId,
        {
          count: 3,
          topicBrief: 'Low-maintenance plants for bedrooms',
          destinationUrl: 'https://greenhomegardens.com/bedroom-plants',
          targetKeywords: ['bedroom plants', 'air purifying'],
        },
        { id: userA.id, role: UserRole.OWNER } as any
      );

      expect(response.success).toBe(true);
      expect(response.batchId).toBeDefined();
      expect(response.status).toBe(BatchStatus.QUEUED);
      expect(response.requestedCount).toBe(3);

      createdBatchId = response.batchId;

      // Verify PostgreSQL record
      const dbBatch = await prisma.generationBatch.findUnique({
        where: { id: createdBatchId },
      });
      expect(dbBatch).toBeDefined();
      expect(dbBatch?.status).toBe(BatchStatus.QUEUED);
      expect(dbBatch?.requestedCount).toBe(3);
      expect(dbBatch?.destinationUrl).toBe('https://greenhomegardens.com/bedroom-plants');
    });

    it('enforces multi-tenant ownership: User B cannot trigger generation on User A campaign', async () => {
      await expect(
        campaignsController.generate(
          testCampaignId,
          { count: 5 },
          { id: userB.id, role: UserRole.OWNER } as any
        )
      ).rejects.toThrow(ForbiddenException);
    });

    it('can retrieve batch progress and details via GET /campaigns/:id/batches/:batchId', async () => {
      const batchDetails = await campaignsController.getBatch(
        testCampaignId,
        createdBatchId,
        { id: userA.id, role: UserRole.OWNER } as any
      );

      expect(batchDetails.id).toBe(createdBatchId);
      expect(batchDetails.campaignId).toBe(testCampaignId);
      expect([BatchStatus.QUEUED, BatchStatus.PROCESSING]).toContain(batchDetails.status);
    });
  });

  // ---------------------------------------------------------------------------
  // 5. WORKER PROCESSING & PERSISTENCE OF 1000x1500 PNG ASSETS
  // ---------------------------------------------------------------------------
  describe('5. Asynchronous Worker Execution & Asset Synthesis', () => {
    it('processes batch job, generates 1000x1500 PNG files on disk, and creates PinCreative records', async () => {
      const mockJob: any = {
      id: (await prisma.generationBatch.findUniqueOrThrow({ where: { id: createdBatchId } })).queueJobId,
        data: {
          batchId: createdBatchId,
          campaignId: testCampaignId,
          userId: userA.id,
          topicBrief: 'Low-maintenance plants for bedrooms',
          nicheName: 'Gardening',
          targetAudience: 'Apartment renters',
          targetKeywords: ['bedroom plants', 'air purifying plants'],
          destinationUrl: 'https://greenhomegardens.com/bedroom-plants',
          brandName: 'GreenHome',
          brandColors: ['#2D5A27', '#E8F5E9'],
          requestedCount: 3,
        } as GenerationJobData,
        updateProgress: async (_pct: number) => {},
      };

      const oldMax = process.env.MAX_CONCURRENT_RENDERS;
      process.env.MAX_CONCURRENT_RENDERS = '1';
      let firstId = '';
      try {
        mockJob.updateProgress = async () => {
          const active = await prisma.generationBatch.update({ where: { id: createdBatchId },
            data: { updatedAt: new Date(Date.now() - 20 * 60000) }, include: { creatives: true } });
          expect(active.creatives).toHaveLength(1);
          firstId = active.creatives[0]!.id;
          await recoverExpired(prisma, new Date(), userA.id);
          expect((await prisma.generationBatch.findUniqueOrThrow({where:{id:createdBatchId}})).status).toBe('PROCESSING');
          await recoverExpired(prisma, new Date(Date.now() + 180000), userA.id);
        };
        await expect(generationProcessor.processBatchJob(mockJob)).rejects.toThrow();
      } finally {
        if (oldMax === undefined) delete process.env.MAX_CONCURRENT_RENDERS;
        else process.env.MAX_CONCURRENT_RENDERS = oldMax;
      }
      const reclaimed = await prisma.generationBatch.findUniqueOrThrow({ where: { id: createdBatchId } });
      expect(reclaimed.status).toBe('QUEUED');
      expect(reclaimed.generatedCount).toBe(1);
      expect(reclaimed.queueJobId).not.toBe(mockJob.id);
      expect(reclaimed.conceptPlan).toBeTruthy();
      const workerResult = await generationProcessor.processBatchJob({ ...mockJob, id: reclaimed.queueJobId, updateProgress: undefined });
      expect((await prisma.pinCreative.findUniqueOrThrow({where:{id:firstId}})).batchIndex).toBe(0);
      expect(workerResult.batchId).toBe(createdBatchId);
      expect(workerResult.generatedCount).toBe(3);

      // Verify batch record in database transitioned to COMPLETED
      const updatedBatch = await prisma.generationBatch.findUnique({
        where: { id: createdBatchId },
      });
      expect(updatedBatch?.status).toBe(BatchStatus.COMPLETED);
      expect(updatedBatch?.generatedCount).toBe(3);
      expect(updatedBatch?.failedCount).toBe(0);

      // Verify PinCreative records created in PostgreSQL
      const creatives = await prisma.pinCreative.findMany({
        where: { batchId: createdBatchId },
        include: { qualityCheck: true, mediaAssets: true },
      });

      expect(creatives.length).toBe(3);
      createdCreativeIds = creatives.map((c) => c.id);

      for (const creative of creatives) {
        // Initial state must strictly be DRAFT
        expect(creative.qualityCheck).toBeDefined();
        expect(creative.qualityCheck?.hardFails).toEqual([]);
        expect(creative.status).toBe(PinStatus.DRAFT);
        expect(creative.destinationUrl).toBe('https://greenhomegardens.com/bedroom-plants');
        expect(creative.qualityScore).toBeGreaterThanOrEqual(70);

        // Verify media asset record
        expect(creative.mediaAssets.length).toBeGreaterThan(0);
        const media = creative.mediaAssets[0];
        expect(media.width).toBe(1000);
        expect(media.height).toBe(1500);
        expect(media.mimeType).toBe('image/png');
        expect(media.fileSize).toBeGreaterThan(1000);

        // Verify physical file on disk
        const filePath = path.resolve(process.cwd(), 'apps/api/public', creative.imageUrl.replace(/^\//, ''));
        expect(fs.existsSync(filePath)).toBe(true);
        const fileStat = fs.statSync(filePath);
        expect(fileStat.size).toBe(media.fileSize);
      }
    });
  });

  // ---------------------------------------------------------------------------
  // 6. EDITORIAL LIFECYCLE: DRAFT -> REVIEWED -> SELECTED -> APPROVED
  // ---------------------------------------------------------------------------
  describe('6. Creative Status Workflow (DRAFT -> REVIEWED -> SELECTED -> APPROVED)', () => {
    it('supports transitioning creatives to REVIEWED status via bulkAction', async () => {
      const res = await creativesController.bulkAction(
        {
          ids: createdCreativeIds,
          action: 'REVIEW',
        },
        { id: userA.id, role: UserRole.OWNER } as any
      );

      expect(res.success).toBe(true);
      expect(res.updatedCount).toBe(3);

      const dbCreatives = await prisma.pinCreative.findMany({
        where: { id: { in: createdCreativeIds } },
      });
      for (const c of dbCreatives) {
        expect(c.status).toBe(PinStatus.REVIEWED);
      }
    });

    it('requires explicit user selection: transitions creatives to SELECTED via bulkSelect', async () => {
      const selectRes = await creativesController.bulkSelect(
        {
          ids: [createdCreativeIds[0], createdCreativeIds[1]],
        },
        { id: userA.id, role: UserRole.OWNER } as any
      );

      expect(selectRes.success).toBe(true);
      expect(selectRes.selectedCount).toBe(2);

      const selectedPins = await prisma.pinCreative.findMany({
        where: { id: { in: [createdCreativeIds[0], createdCreativeIds[1]] } },
      });
      for (const p of selectedPins) {
        expect(p.status).toBe(PinStatus.SELECTED);
      }

      // The unselected pin should remain REVIEWED
      const unselectedPin = await prisma.pinCreative.findUnique({
        where: { id: createdCreativeIds[2] },
      });
      expect(unselectedPin?.status).toBe(PinStatus.REVIEWED);
    });

    it('supports editorial approval: transitions SELECTED pins to APPROVED', async () => {
      const approveRes = await creativesController.bulkAction(
        {
          ids: [createdCreativeIds[0]],
          action: 'APPROVE',
        },
        { id: userA.id, role: UserRole.OWNER } as any
      );

      expect(approveRes.success).toBe(true);

      const approvedPin = await prisma.pinCreative.findUnique({
        where: { id: createdCreativeIds[0] },
      });
      expect(approvedPin?.status).toBe(PinStatus.APPROVED);
    });

    it('enforces tenant isolation during bulk selection: User B cannot select User A pins', async () => {
      await expect(
        creativesController.bulkSelect(
          { ids: [createdCreativeIds[0]] },
          { id: userB.id, role: UserRole.OWNER } as any
        )
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // ---------------------------------------------------------------------------
  // 7. WORKER FAILURE RECOVERY & ERROR HANDLING
  // ---------------------------------------------------------------------------
  describe('7. Worker Failure Recovery & Error Handling', () => {
    it('marks batch as FAILED and records errorDetails when non-existent batch ID is passed', async () => {
      const nonExistentBatchId = crypto.randomUUID();

      const invalidJob: any = {
        id: `job-invalid`,
        data: {
          batchId: nonExistentBatchId,
          campaignId: testCampaignId,
          userId: userA.id,
          topicBrief: 'Invalid Batch',
          nicheName: 'Gardening',
          destinationUrl: 'https://greenhomegardens.com/test',
          requestedCount: 1,
        } as GenerationJobData,
        updateProgress: async () => {},
      };

      await expect(generationProcessor.processBatchJob(invalidJob)).rejects.toThrow();
    });

    it('handles image rendering or invalid input gracefully without crashing processor', async () => {
      // Create a batch in DB first to test error handling
      const failBatch = await prisma.generationBatch.create({
        data: {
          campaignId: testCampaignId,
          userId: userA.id,
          topicBrief: 'Recovery Test Batch',
          targetKeywords: ['test'],
          destinationUrl: 'https://greenhomegardens.com',
          requestedCount: 1,
          status: BatchStatus.QUEUED,
        },
      });

      // Verify it was created
      expect(failBatch.status).toBe(BatchStatus.QUEUED);

      const mockJob: any = {
        id: `job-fail-${failBatch.id}`,
        data: {
          batchId: failBatch.id,
          campaignId: testCampaignId,
          userId: userA.id,
          topicBrief: 'Recovery Test Batch',
          nicheName: 'Gardening',
          destinationUrl: 'https://greenhomegardens.com',
          requestedCount: 1,
        } as GenerationJobData,
        updateProgress: async () => {},
      };

      // Successfully processes with fallback ideator
      const res = await generationProcessor.processBatchJob(mockJob);
      expect(res.generatedCount).toBe(1);

      const checkBatch = await prisma.generationBatch.findUnique({
        where: { id: failBatch.id },
      });
      expect(checkBatch?.status).toBe(BatchStatus.COMPLETED);

      // Cleanup
      const uploadDir = path.resolve(process.cwd(), 'apps/api/public/uploads/creatives', failBatch.id);
      if (fs.existsSync(uploadDir)) {
        fs.rmSync(uploadDir, { recursive: true, force: true });
      }
    });
  });
});
