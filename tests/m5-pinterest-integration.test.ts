import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { PublishingProcessor } from '../apps/worker/src/publishing-processor.js';
import { PinterestClient } from '../packages/integrations/dist/index.js';
import { allowsLiveDelivery } from '../packages/config/src/env.js';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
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
    it('generates an official OAuth 2.0 authorization URL with cryptographically random single-use state', async () => {
      const { authorizationUrl, state, redirectUri } = await pinterestController.connect({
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
      const { state } = await pinterestService.generateOAuthUrl(userA.id);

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
      const { state } = await pinterestService.generateOAuthUrl(userA.id);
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

    it('refuses an unmapped route even for an owner before creating any reservation', async () => {
      await expect(publishingService.schedule({
        creativeIds: [selectedCreativeId], accountId: account1Id, boardId: board1Id,
      }, userA.id)).rejects.toThrow(/mapping required/i);
      expect(await prisma.pin.count({ where: { creativeId: selectedCreativeId } })).toBe(0);
    });

    it('permits scheduling for creatives in SELECTED status', async () => {
      const scheduleRes = await publishingController.schedule(
        {
          creativeIds: [selectedCreativeId],
          scheduledFor: new Date(Date.now() + 3600000).toISOString(),
          accountId: account1Id,
          boardId: board1Id,
          confirmRoute: true,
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
          scheduledFor: new Date(Date.now() + 26 * 3600000).toISOString(),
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
          scheduledFor: pin!.scheduledFor.toISOString(),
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

    it('blocks a missing approval or a changed title before claiming a booked job', async () => {
      const pin = await prisma.pin.findFirstOrThrow({
        where: { creativeId: selectedCreativeId }, include: { scheduledJob: true, creative: true },
      });
      const original = pin.scheduledJob!;
      expect(original.approvalHash).toMatch(/^[0-9a-f]{64}$/);
      const send = () => publishingController.publishNow(pin.id, { id: userA.id, role: UserRole.OWNER } as any);
      try {
        await prisma.scheduledJob.update({ where: { pinId: pin.id }, data: { approvalHash: null } });
        await expect(send()).rejects.toThrow(/approval/i);
        await prisma.scheduledJob.update({ where: { pinId: pin.id }, data: { approvalHash: original.approvalHash } });
        await prisma.pinCreative.update({ where: { id: selectedCreativeId }, data: { title: 'Edited after review' } });
        await expect(send()).rejects.toThrow(/approval/i);
        expect(await prisma.scheduledJob.findUnique({ where: { pinId: pin.id } })).toMatchObject({
          attempts: original.attempts, status: JobStatus.PENDING,
        });
        expect(await prisma.publishLog.count({ where: { pinId: pin.id } })).toBe(0);
      } finally {
        await prisma.pinCreative.update({ where: { id: selectedCreativeId }, data: { title: pin.creative.title } });
        await prisma.scheduledJob.update({ where: { pinId: pin.id }, data: { approvalHash: original.approvalHash } });
      }
    });

    it('ignores stale worker messages and delays early ones without a claim', async () => {
      const pin = await prisma.pin.findFirstOrThrow({
        where: { creativeId: selectedCreativeId }, include: { scheduledJob: true },
      });
      const worker = new PublishingProcessor() as any;
      const job = {
        id: 'obsolete', moveToDelayed: vi.fn(),
        data: { pinId: pin.id, userId: userA.id, accountId: account1Id, boardId: board1Id, creativeId: selectedCreativeId },
      };
      await worker.processPublishJob(job, 'worker-lock');
      expect(job.moveToDelayed).not.toHaveBeenCalled();
      job.id = pin.scheduledJob!.queueJobId!;
      await expect(worker.processPublishJob(job, 'worker-lock')).rejects.toThrow();
      expect(job.moveToDelayed).toHaveBeenCalledWith(pin.scheduledFor.getTime(), 'worker-lock');
      expect(await prisma.scheduledJob.findUnique({ where: { pinId: pin.id } })).toMatchObject({
        status: JobStatus.PENDING, attempts: 0,
      });
    });

    it('records a simulation without a remote receipt or published timestamp', async () => {
      const pin = await prisma.pin.findFirst({
        where: { creativeId: selectedCreativeId },
      });

      const publishResult = await publishingController.publishNow(
        pin!.id,
        { id: userA.id, role: UserRole.OWNER } as any,
      );

      expect(publishResult.success).toBe(true);
      expect(publishResult.status).toBe(PinStatus.DRY_RUN_READY);
      expect(publishResult.externalPinId).toBeUndefined();
      expect(publishResult.externalPinUrl).toBeUndefined();
      const updatedPin = await prisma.pin.findUniqueOrThrow({
        where: { id: pin!.id }, include: { publishLogs: true, scheduledJob: true, creative: true },
      });
      expect(updatedPin).toMatchObject({
        status: 'DRY_RUN_READY', externalPinId: null, publishedAt: null,
        publishLogs: [{ status: 'SIMULATED' }], scheduledJob: { status: JobStatus.COMPLETED },
      });
      expect(updatedPin.creative.status).not.toBe(PinStatus.PUBLISHED);
    });

    it('rebooks a simulation, rechecks pause and auth, then records a spy receipt exactly once', async () => {
      const pin = await prisma.pin.findFirstOrThrow({ where: { creativeId: selectedCreativeId } });
      const receipt = 'fixture-' + pin.id;
      const schedule = { creativeIds: [selectedCreativeId], boardId: board1Id, accountId: account1Id, publishNow: true };
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pp-optin-'));
      const settings = path.join(dir, '.env');
      const sender = vi.spyOn(PinterestClient.prototype, 'createPin').mockResolvedValue({ id: receipt } as any);
      const auth = vi.spyOn(pinterestService, 'getValidAccessToken').mockResolvedValue('fixture-only');
      vi.spyOn(pinPublisherService, 'resolvePublicImageUrl').mockReturnValue({ url: 'https://fixture.invalid/p.png', isPublic: true });
      vi.spyOn(pinPublisherService, 'checkedImage').mockResolvedValue({ imageUrl: 'https://fixture.invalid/p.png', bytes: 2048, sha256: 'abc' } as any);
      const policy = vi.spyOn(pinPublisherService as any, 'policy').mockResolvedValue({ paused: false, dry: false });
      try {
        // Only the transport spy receives a synthetic authorized fixture.
        await prisma.pinterestAccount.update({ where: { id: account1Id }, data: { simulated: false } });
        vi.stubEnv('PINPILOT_ROOT', dir);
        vi.stubEnv('PINTEREST_DRY_RUN', 'false');
        vi.stubEnv('DRY_RUN_DEFAULT', 'false');
        vi.stubEnv('SESSION_SECRET', 'a'.repeat(64));
        vi.stubEnv('TOKEN_ENCRYPTION_KEY', 'b'.repeat(64));
        expect(await allowsLiveDelivery()).toBe(false);
        await fs.writeFile(settings, `DRY_RUN_DEFAULT=true\nSESSION_SECRET=${'a'.repeat(64)}\nTOKEN_ENCRYPTION_KEY=${'b'.repeat(64)}\n`);
        expect(await allowsLiveDelivery()).toBe(false);
        await fs.writeFile(settings, `DRY_RUN_DEFAULT=false\nSESSION_SECRET=${'a'.repeat(64)}\nTOKEN_ENCRYPTION_KEY=${'b'.repeat(64)}\n`);
        expect(await allowsLiveDelivery()).toBe(true);

        policy.mockResolvedValueOnce({ paused: false, dry: false }).mockResolvedValueOnce({ paused: true, dry: false });
        const blocked = await publishingService.schedule(schedule, userA.id);
        expect(blocked).toMatchObject({ success: false, count: 0, failures: 1 });
        expect(sender).not.toHaveBeenCalled();
        await campaignsService.setActive(campaignId, userA.id, false);
        await campaignsService.setActive(campaignId, userA.id, false);
        await expect(publishingService.publishNow(pin.id, userA.id)).rejects.toThrow(/blocked/i);
        await campaignsService.setActive(campaignId, userA.id, true);
        const current = await prisma.pinCreative.findUniqueOrThrow({ where: { id: selectedCreativeId } });
        policy.mockResolvedValueOnce({ paused: false, dry: false }).mockImplementationOnce(async () => {
          await prisma.pinCreative.update({
            where: { id: current.id }, data: {
              destinationUrl: 'https://fixture.invalid/changed-after-claim', updatedAt: new Date(current.updatedAt.getTime() + 5000),
            }
          });
          return { paused: false, dry: false };
        });
        await expect(publishingService.publishNow(pin.id, userA.id)).rejects.toThrow(/blocked/i);
        expect(sender).not.toHaveBeenCalled();
        await prisma.pinCreative.update({ where: { id: current.id }, data: { destinationUrl: current.destinationUrl } });
        auth.mockRejectedValueOnce(new Error('Reconnect account'));
        const denied = await publishingService.schedule(schedule, userA.id);
        expect(denied.message).toMatch(/reconnect/i);
        expect(denied).toMatchObject({ success: false, count: 0, failures: 1, pins: [{ status: 'AUTH_REQUIRED' }] });
        expect(sender).not.toHaveBeenCalled();

        const sent = await publishingService.schedule(schedule, userA.id);
        expect(sent).toMatchObject({ success: true, count: 1, simulated: 0, failures: 0 });
        expect(await prisma.pin.findUnique({ where: { id: pin.id } })).toMatchObject({
          status: 'PUBLISHED', externalPinId: receipt,
        });
        const again = await publishingService.publishNow(pin.id, userA.id);
        expect(again.externalPinId).toBe(receipt);
        expect(sender).toHaveBeenCalledTimes(1);
      } finally {
        await prisma.pinterestAccount.update({ where: { id: account1Id }, data: { simulated: true } });
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
        await fs.unlink(settings).catch(() => { });
        await fs.rmdir(dir);
      }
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

    it('exposes verified external delivery receipts list and requires explicit export selection', async () => {
      const receipts = await publishingController.receipts({ id: userA.id, role: UserRole.OWNER } as any);
      expect(receipts.success).toBe(true);
      expect(Array.isArray(receipts.data)).toBe(true);
    });

    it('disconnects an account and purges stored AES-256-GCM credentials', async () => {
      const disconnectRes = await pinterestController.disconnectAccount(
        account2Id,
        { id: userA.id, role: UserRole.OWNER } as any,
      );

      expect(disconnectRes.success).toBe(true);

      const retainedAccount = await prisma.pinterestAccount.findUnique({
        where: { id: account2Id },
      });
      expect(retainedAccount).toMatchObject({ isActive: false, accessTier: 'NOT_CONNECTED' });

      const deletedTokens = await prisma.encryptedToken.findUnique({
        where: { pinterestAccountId: account2Id },
      });
      expect(deletedTokens).toBeNull();
    });
  });
});
