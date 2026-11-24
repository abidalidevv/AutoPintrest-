import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { AuthService } from '../apps/api/src/services/auth.service.js';
import { CampaignsService } from '../apps/api/src/services/campaigns.service.js';
import { CreativesService } from '../apps/api/src/services/creatives.service.js';
import { PinterestService } from '../apps/api/src/services/pinterest.service.js';
import { PinPublisherService } from '../apps/api/src/services/pin-publisher.service.js';
import { PublishingService } from '../apps/api/src/services/publishing.service.js';
import { AuditService } from '../apps/api/src/services/audit.service.js';
import { PinterestController } from '../apps/api/src/controllers/pinterest.controller.js';
import { PublishingController } from '../apps/api/src/controllers/publishing.controller.js';
import { UserRole, PinStatus, AccessTier, JobStatus } from '../packages/database/src/index.js';
import { ForbiddenException, BadRequestException, NotFoundException } from '@nestjs/common';
import { EncryptionService } from '../packages/shared/src/crypto.js';

describe('Milestone M5: Real Pinterest OAuth, Multi-Account & Board Management, Compliant Scheduling & Official API Publishing', () => {
  let prisma: PrismaService;
  let auditService: AuditService;
  let authService: AuthService;
  let campaignsService: CampaignsService;
  let creativesService: CreativesService;
  let pinterestService: PinterestService;
  let pinPublisherService: PinPublisherService;
  let publishingService: PublishingService;

  let pinterestController: PinterestController;
  let publishingController: PublishingController;

  const tenantAEmail = `m5-tenant-a-${Date.now()}@pinpilot.test`;
  const tenantBEmail = `m5-tenant-b-${Date.now()}@pinpilot.test`;
  let userA: { id: string; email: string };
  let userB: { id: string; email: string };

  let campaignId: string;
  let draftCreativeId: string;
  let selectedCreativeId: string;
  let approvedCreativeId: string;

  let account1Id: string;
  let account2Id: string;
  let board1Id: string;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.onModuleInit();

    auditService = new AuditService(prisma);
    authService = new AuthService(prisma, auditService);
    campaignsService = new CampaignsService(prisma, auditService);
    creativesService = new CreativesService(prisma, auditService);
    pinterestService = new PinterestService(prisma, auditService);
    pinPublisherService = new PinPublisherService(prisma, auditService, pinterestService);
    publishingService = new PublishingService(prisma, auditService, pinPublisherService);

    pinterestController = new PinterestController(pinterestService);
    publishingController = new PublishingController(publishingService);

    // 1. Register test tenants
    const regA = await authService.registerUser(tenantAEmail, 'PasswordA123!', 'M5 Operator A', UserRole.OWNER);
    userA = { id: regA.id, email: regA.email };

    const regB = await authService.registerUser(tenantBEmail, 'PasswordB123!', 'M5 Operator B', UserRole.OWNER);
    userB = { id: regB.id, email: regB.email };

    // 2. Create campaign for Tenant A
    const camp = await campaignsService.create(
      {
        name: 'Home Organization Hacks',
        destinationUrl: 'https://homeorganize.test/hacks',
        topicBrief: 'Pantry and closet organization ideas',
      },
      userA.id,
    );
    campaignId = camp.id;

    // 3. Create test creatives with explicit statuses
    const draft = await prisma.pinCreative.create({
      data: {
        campaignId,
        title: 'Draft Pin: Pantry Bins',
        description: 'Pantry bins description draft',
        destinationUrl: 'https://homeorganize.test/pantry-bins',
        templateId: 'bold-hero',
        imageUrl: 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1',
        status: PinStatus.DRAFT,
      },
    });
    draftCreativeId = draft.id;

    const selected = await prisma.pinCreative.create({
      data: {
        campaignId,
        title: 'Selected Pin: Closet Storage',
        description: 'Closet storage shelves and organization',
        destinationUrl: 'https://homeorganize.test/closet-storage',
        templateId: 'minimal-frame',
        imageUrl: 'https://images.unsplash.com/photo-1513694203232-719a280e022f',
        status: PinStatus.SELECTED,
      },
    });
    selectedCreativeId = selected.id;

    const approved = await prisma.pinCreative.create({
      data: {
        campaignId,
        title: 'Approved Pin: Kitchen Drawer Dividers',
        description: 'Kitchen drawer divider organization system',
        destinationUrl: 'https://homeorganize.test/kitchen-drawers',
        templateId: 'bold-hero',
        imageUrl: 'https://images.unsplash.com/photo-1556911220-e15b29be8c8f',
        status: PinStatus.APPROVED,
      },
    });
    approvedCreativeId = approved.id;
  });

  afterAll(async () => {
    // Cleanup created test records
    await prisma.publishLog.deleteMany({
      where: { pin: { account: { userId: { in: [userA.id, userB.id] } } } },
    });
    await prisma.pin.deleteMany({
      where: { account: { userId: { in: [userA.id, userB.id] } } },
    });
    await prisma.board.deleteMany({
      where: { account: { userId: { in: [userA.id, userB.id] } } },
    });
    await prisma.encryptedToken.deleteMany({
      where: { account: { userId: { in: [userA.id, userB.id] } } },
    });
    await prisma.pinterestAccount.deleteMany({
      where: { userId: { in: [userA.id, userB.id] } },
    });
    await prisma.pinCreative.deleteMany({
      where: { campaignId },
    });
    await prisma.campaign.deleteMany({
      where: { userId: { in: [userA.id, userB.id] } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [userA.id, userB.id] } },
    });
    await prisma.onModuleDestroy();
  });

  // ---------------------------------------------------------------------------
  // 1. PINTEREST OAUTH 2.0 & STATE VALIDATION
  // ---------------------------------------------------------------------------
  describe('1. Pinterest OAuth 2.0 Authorization Code Flow', () => {
    it('generates an official OAuth 2.0 authorization URL with cryptographically random single-use state', () => {
      const { authorizationUrl, state, redirectUri } = pinterestController.connect({
        id: userA.id,
        role: UserRole.OWNER,
      } as any);

      expect(authorizationUrl).toContain('https://www.pinterest.com/oauth/');
      expect(authorizationUrl).toContain('response_type=code');
      expect(authorizationUrl).toContain('scope=boards%3Aread%2Cpins%3Aread%2Cpins%3Awrite%2Cuser_accounts%3Aread');
      expect(authorizationUrl).toContain(`state=${state}`);
      expect(state).toHaveLength(48); // 24 bytes hex = 48 chars
      expect(redirectUri).toBeTruthy();
    });

    it('rejects callback with invalid or forged state token (CSRF defense)', async () => {
      await expect(
        pinterestController.handleCallback(
          { code: 'test_code_123', state: 'forged_or_tampered_state' },
          { id: userA.id, role: UserRole.OWNER } as any,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('exchanges valid code for access and refresh tokens, and enforces single-use state', async () => {
      // 1. Generate legitimate state
      const { state } = pinterestService.generateOAuthUrl(userA.id);

      // 2. First callback exchange succeeds
      const result = await pinterestController.handleCallback(
        { code: 'ptr_auth_code_alpha', state },
        { id: userA.id, role: UserRole.OWNER } as any,
      );

      expect(result.success).toBe(true);
      expect(result.account).toBeDefined();
      expect(result.account.id).toBeTruthy();
      account1Id = result.account.id;

      // 3. Re-using the same state immediately throws (single-use consumption)
      await expect(
        pinterestController.handleCallback(
          { code: 'ptr_auth_code_alpha', state },
          { id: userA.id, role: UserRole.OWNER } as any,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('encrypts access and refresh tokens at rest with AES-256-GCM in PostgreSQL', async () => {
      const storedToken = await prisma.encryptedToken.findUnique({
        where: { pinterestAccountId: account1Id },
      });

      expect(storedToken).toBeDefined();
      expect(storedToken!.encryptedAccessToken).toBeTruthy();
      expect(storedToken!.iv).toHaveLength(24); // 12 bytes IV hex = 24 chars standard for AES-GCM
      expect(storedToken!.tag).toHaveLength(32); // 16 bytes Auth Tag hex = 32 chars
      expect(storedToken!.keyVersion).toBe(1);

      // Ensure plain access token is never saved unencrypted
      expect(storedToken!.encryptedAccessToken).not.toContain('mock_ptr_access');

      // Verify AES-256-GCM decryption reproduces original token
      const decrypted = EncryptionService.decrypt({
        ciphertext: storedToken!.encryptedAccessToken,
        iv: storedToken!.iv,
        tag: storedToken!.tag,
        keyVersion: storedToken!.keyVersion,
      });

      expect(decrypted).toContain('mock_ptr_access');
    });

    it('automatically rotates and refreshes expired tokens', async () => {
      const oldToken = await pinterestService.getValidAccessToken(account1Id);
      const refreshedToken = await pinterestService.refreshAccessToken(account1Id);

      expect(refreshedToken).toBeTruthy();
      expect(refreshedToken).not.toBe(oldToken);

      // Verify rotated token was saved to database
      const updatedRecord = await prisma.encryptedToken.findUnique({
        where: { pinterestAccountId: account1Id },
      });
      const decryptedRotated = EncryptionService.decrypt({
        ciphertext: updatedRecord!.encryptedAccessToken,
        iv: updatedRecord!.iv,
        tag: updatedRecord!.tag,
        keyVersion: updatedRecord!.keyVersion,
      });
      expect(decryptedRotated).toBe(refreshedToken);
    });
  });

  // ---------------------------------------------------------------------------
  // 2. MULTI-ACCOUNT & BOARD MANAGEMENT
  // ---------------------------------------------------------------------------
  describe('2. Multi-Account & Board Management', () => {
    it('supports connecting multiple authorized Pinterest accounts for the same tenant', async () => {
      const { state } = pinterestService.generateOAuthUrl(userA.id);
      const res2 = await pinterestController.handleCallback(
        { code: 'ptr_auth_code_beta', state },
        { id: userA.id, role: UserRole.OWNER } as any,
      );

      account2Id = res2.account.id;
      expect(account2Id).not.toBe(account1Id);

      const accountsList = await pinterestController.listAccounts({
        id: userA.id,
        role: UserRole.OWNER,
      } as any);

      expect(accountsList.total).toBe(2);
      expect(accountsList.data.map((a) => a.id)).toContain(account1Id);
      expect(accountsList.data.map((a) => a.id)).toContain(account2Id);
    });

    it('syncs external Pinterest boards and persists them in PostgreSQL', async () => {
      const syncRes = await pinterestController.syncBoardsForAccount(
        account1Id,
        { id: userA.id, role: UserRole.OWNER } as any,
      );

      expect(syncRes.success).toBe(true);
      expect(syncRes.boardsSynced).toBeGreaterThan(0);

      const dbBoards = await prisma.board.findMany({
        where: { accountId: account1Id },
      });
      expect(dbBoards.length).toBe(syncRes.boardsSynced);
      board1Id = dbBoards[0]!.id;

      expect(dbBoards[0]!.externalBoardId).toBeTruthy();
      expect(dbBoards[0]!.name).toBeTruthy();
    });

    it('enforces multi-tenant account isolation: Tenant B cannot list or sync Tenant A accounts', async () => {
      const tenantBAccounts = await pinterestController.listAccounts({
        id: userB.id,
        role: UserRole.OWNER,
      } as any);
      expect(tenantBAccounts.total).toBe(0);

      await expect(
        pinterestController.syncBoardsForAccount(account1Id, {
          id: userB.id,
          role: UserRole.OWNER,
        } as any),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // ---------------------------------------------------------------------------
  // 3. STRICT SELECTION PREREQUISITE
  // ---------------------------------------------------------------------------
  describe('3. Strict Selection Prerequisite for Scheduling', () => {
    it('strictly REJECTS unreviewed or raw DRAFT creatives from being scheduled', async () => {
      await expect(
        publishingController.schedule(
          {
            creativeIds: [draftCreativeId],
            accountId: account1Id,
            boardId: board1Id,
          },
          { id: userA.id, role: UserRole.OWNER } as any,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('permits scheduling for creatives in SELECTED status', async () => {
      const scheduleRes = await publishingController.schedule(
        {
          creativeIds: [selectedCreativeId],
          accountId: account1Id,
          boardId: board1Id,
          intervalMinutes: 45,
        },
        { id: userA.id, role: UserRole.OWNER } as any,
      );

      expect(scheduleRes.success).toBe(true);
      expect(scheduleRes.count).toBe(1);

      // Verify creative status transitioned to SCHEDULED
      const creative = await prisma.pinCreative.findUnique({
        where: { id: selectedCreativeId },
      });
      expect(creative!.status).toBe(PinStatus.SCHEDULED);

      // Verify Pin and ScheduledJob records
      const pin = await prisma.pin.findFirst({
        where: { creativeId: selectedCreativeId },
        include: { scheduledJob: true },
      });
      expect(pin).toBeDefined();
      expect(pin!.status).toBe(PinStatus.SCHEDULED);
      expect(pin!.scheduledJob).toBeDefined();
      expect(pin!.scheduledJob!.status).toBe(JobStatus.PENDING);
    });

    it('permits scheduling for creatives in APPROVED status', async () => {
      const scheduleRes = await publishingController.schedule(
        {
          creativeIds: [approvedCreativeId],
          accountId: account1Id,
          boardId: board1Id,
          intervalMinutes: 60,
        },
        { id: userA.id, role: UserRole.OWNER } as any,
      );

      expect(scheduleRes.success).toBe(true);
      expect(scheduleRes.count).toBe(1);

      const creative = await prisma.pinCreative.findUnique({
        where: { id: approvedCreativeId },
      });
      expect(creative!.status).toBe(PinStatus.SCHEDULED);
    });
  });

  // ---------------------------------------------------------------------------
  // 4. PUBLISHING ENGINE, IDEMPOTENCY & DISPATCH
  // ---------------------------------------------------------------------------
  describe('4. Publishing Engine, Idempotency & Public Image Validation', () => {
    it('generates standard deterministic idempotency key and prevents duplicate creation', async () => {
      const pin = await prisma.pin.findFirst({
        where: { creativeId: selectedCreativeId },
      });

      expect(pin!.idempotencyKey).toBe(`pinpilot:${account1Id}:${board1Id}:${selectedCreativeId}`);

      // Attempting to schedule the same creative on the same board again updates/preserves the same record
      const reScheduleRes = await publishingController.schedule(
        {
          creativeIds: [selectedCreativeId],
          accountId: account1Id,
          boardId: board1Id,
        },
        { id: userA.id, role: UserRole.OWNER } as any,
      );
      expect(reScheduleRes.success).toBe(true);

      const count = await prisma.pin.count({
        where: { idempotencyKey: pin!.idempotencyKey },
      });
      expect(count).toBe(1); // No duplicate duplicate record
    });

    it('validates public image URLs and rejects localhost in production mode', () => {
      // In production mode, localhost should be rejected
      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      delete process.env.PUBLIC_ASSET_BASE_URL;

      expect(() =>
        pinPublisherService.resolvePublicImageUrl('http://localhost:4000/uploads/creative-1.png'),
      ).toThrow(BadRequestException);

      process.env.NODE_ENV = prevEnv;
    });

    it('dispatches pin publish successfully and records external IDs, PublishLog and AuditLog', async () => {
      const pin = await prisma.pin.findFirst({
        where: { creativeId: selectedCreativeId },
      });

      const publishResult = await publishingController.publishNow(
        pin!.id,
        { id: userA.id, role: UserRole.OWNER } as any,
      );

      expect(publishResult.success).toBe(true);
      expect(publishResult.status).toBe(PinStatus.PUBLISHED);
      expect(publishResult.externalPinId).toBeTruthy();
      expect(publishResult.externalPinUrl).toContain('pinterest.com/pin/');

      // Verify PostgreSQL Pin state
      const updatedPin = await prisma.pin.findUnique({
        where: { id: pin!.id },
        include: { publishLogs: true, scheduledJob: true },
      });
      expect(updatedPin!.status).toBe(PinStatus.PUBLISHED);
      expect(updatedPin!.externalPinId).toBe(publishResult.externalPinId);
      expect(updatedPin!.publishedAt).toBeInstanceOf(Date);
      expect(updatedPin!.publishLogs.length).toBeGreaterThan(0);
      expect(updatedPin!.publishLogs[0]!.status).toBe('SUCCESS');
      expect(updatedPin!.scheduledJob!.status).toBe(JobStatus.COMPLETED);

      // Verify PinCreative status updated to PUBLISHED
      const updatedCreative = await prisma.pinCreative.findUnique({
        where: { id: selectedCreativeId },
      });
      expect(updatedCreative!.status).toBe(PinStatus.PUBLISHED);
    });

    it('idempotency: calling publishNow again returns existing published pin without re-dispatching', async () => {
      const pin = await prisma.pin.findFirst({
        where: { creativeId: selectedCreativeId },
      });

      const secondResult = await publishingController.publishNow(
        pin!.id,
        { id: userA.id, role: UserRole.OWNER } as any,
      );

      expect(secondResult.success).toBe(true);
      expect(secondResult.externalPinId).toBe(pin!.externalPinId);
    });
  });

  // ---------------------------------------------------------------------------
  // 5. QUEUE MANAGEMENT, CANCELLATION & EXPORT PACK
  // ---------------------------------------------------------------------------
  describe('5. Queue Management, Cancellation & Bulk Export', () => {
    it('retrieves active queue and calendar slot previews', async () => {
      const queue = await publishingController.getQueue(
        {},
        { id: userA.id, role: UserRole.OWNER } as any,
      );
      expect(queue.total).toBeGreaterThanOrEqual(2);
      expect(queue.data[0]!.creative).toBeDefined();
      expect(queue.data[0]!.board).toBeDefined();

      const calendar = await publishingController.getCalendar({
        id: userA.id,
        role: UserRole.OWNER,
      } as any);
      expect(calendar.scheduledSlots.length).toBeGreaterThanOrEqual(2);
    });

    it('cancels scheduled pin and reverts creative status to APPROVED', async () => {
      const pinToCancel = await prisma.pin.findFirst({
        where: { creativeId: approvedCreativeId },
      });

      const cancelRes = await publishingController.cancel(
        pinToCancel!.id,
        { id: userA.id, role: UserRole.OWNER } as any,
      );

      expect(cancelRes.success).toBe(true);

      const cancelledPin = await prisma.pin.findUnique({
        where: { id: pinToCancel!.id },
      });
      expect(cancelledPin!.status).toBe(PinStatus.CANCELLED);

      // Creative should be reverted to APPROVED
      const revertedCreative = await prisma.pinCreative.findUnique({
        where: { id: approvedCreativeId },
      });
      expect(revertedCreative!.status).toBe(PinStatus.APPROVED);
    });

    it('rejects cancellation of already PUBLISHED pin', async () => {
      const publishedPin = await prisma.pin.findFirst({
        where: { creativeId: selectedCreativeId },
      });

      await expect(
        publishingController.cancel(
          publishedPin!.id,
          { id: userA.id, role: UserRole.OWNER } as any,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('generates standard ZIP & CSV export pack of scheduled and published pins', async () => {
      const pack = await publishingController.exportPack(
        {},
        { id: userA.id, role: UserRole.OWNER } as any,
      );

      expect(pack.success).toBe(true);
      expect(pack.totalItems).toBeGreaterThanOrEqual(1);
      expect(pack.csvContent).toContain('Title,Media URL,Destination URL,Board Name,Description,Alt Text,Publish Time');
      expect(pack.jsonManifest).toContain('PinPilot AI Export Pack');
    });

    it('disconnects an account and purges stored AES-256-GCM credentials', async () => {
      const disconnectRes = await pinterestController.disconnectAccount(
        account2Id,
        { id: userA.id, role: UserRole.OWNER } as any,
      );

      expect(disconnectRes.success).toBe(true);

      const deletedAccount = await prisma.pinterestAccount.findUnique({
        where: { id: account2Id },
      });
      expect(deletedAccount).toBeNull();

      const deletedTokens = await prisma.encryptedToken.findUnique({
        where: { pinterestAccountId: account2Id },
      });
      expect(deletedTokens).toBeNull();
    });
  });
});
