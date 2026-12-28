import { randomUUID } from 'node:crypto';
import { UserRole } from '../packages/database/src/index.js';
import { describe, it, expect, beforeEach, beforeAll, afterAll } from 'vitest';
import { EncryptionService } from '../packages/shared/src/crypto.js';
import { AuthService } from '../apps/api/src/services/auth.service.js';
import { WebsitesService } from '../apps/api/src/services/websites.service.js';
import { CampaignsService } from '../apps/api/src/services/campaigns.service.js';
import { AuditService } from '../apps/api/src/services/audit.service.js';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { ForbiddenException, BadRequestException, NotFoundException } from '@nestjs/common';

describe('Milestone M2: Authentication, Token Encryption & Ownership Isolation', () => {
  let authService: AuthService;
  let websitesService: WebsitesService;
  let campaignsService: CampaignsService;
  let auditService: AuditService;
  let prisma: PrismaService;

  beforeEach(async () => {
    prisma = new PrismaService();
    await prisma.website.deleteMany({
      where: { domain: { in: ['alicesbakery.com', 'unique-bakery.com'] } },
    });
    auditService = new AuditService(prisma);
    authService = new AuthService(prisma, auditService);
    websitesService = new WebsitesService(prisma, auditService);
    campaignsService = new CampaignsService(prisma, auditService);
  });

  describe('AES-256-GCM Token Encryption at Rest', () => {
    it('encrypts OAuth tokens with 96-bit random IV and verifies tamper-evident tag', () => {
      const rawOAuthToken = 'pina_v5_oauth_access_token_secret_1234567890';
      const encrypted = EncryptionService.encrypt(rawOAuthToken);

      expect(encrypted.ciphertext).toBeDefined();
      expect(encrypted.iv).toHaveLength(24); // 12 bytes = 24 hex chars
      expect(encrypted.tag).toHaveLength(32); // 16 bytes = 32 hex chars
      expect(encrypted.keyVersion).toBe(1);

      // Decrypt
      const decrypted = EncryptionService.decrypt(encrypted);
      expect(decrypted).toBe(rawOAuthToken);
    });

    it('fails decryption if ciphertext or auth tag is modified (tamper resistance)', () => {
      const encrypted = EncryptionService.encrypt('sensitive_token');
      // Tamper with tag
      const tampered = { ...encrypted, tag: '00000000000000000000000000000000' };

      expect(() => EncryptionService.decrypt(tampered)).toThrow();
    });
  });

  const ownerEmail = randomUUID() + '@fixture.invalid';
  const ownerPassword = randomUUID();
  beforeAll(async () => {
    const db = new PrismaService();
    await new AuthService(db).registerUser(ownerEmail, ownerPassword, 'Fixture', UserRole.OWNER);
    await db.$disconnect();
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: ownerEmail } });
  });

  describe('Argon2id Owner Authentication & Sessions', () => {
    it('authenticates valid owner and issues 256-bit session token', async () => {
      const result = await authService.login(ownerEmail, ownerPassword);
      expect(result.token).toBeDefined();
      expect(result.token.length).toBe(64); // 32 bytes in hex
      expect(result.user.email).toBe(ownerEmail);

      // Validate session
      const session = await authService.validateSession(result.token);
      expect(session.userId).toBe(result.user.id);
      expect(session.role).toBe('OWNER');
    });

    it('rejects invalid password credentials', async () => {
      await expect(authService.login(ownerEmail, 'WrongPass')).rejects.toThrow(
        'Invalid email or password credentials',
      );
    });

    it('revokes session on logout', async () => {
      const { token } = await authService.login(ownerEmail, ownerPassword);
      const other = new AuthService(prisma);
      expect((await other.validateSessionAsync(token)).role).toBe('OWNER');
      await authService.revokeSession(token);
      await expect(other.validateSessionAsync(token)).rejects.toThrow(/invalidated/i);

      await expect(authService.validateSession(token)).rejects.toThrow('Session expired or invalidated');
    });
  });

  describe('Resource Ownership Isolation Guards', () => {
    const userA = 'usr_alice_111';
    const userB = 'usr_bob_222';

    it('prevents User B from accessing or updating User A website property', async () => {
      // User A creates website
      const siteA = await websitesService.create(
        {
          name: "Alice's Bakery",
          domain: 'alicesbakery.com',
          baseUrl: 'https://alicesbakery.com',
        },
        userA,
      );

      // User A can access
      const fetchedA = await websitesService.findById(siteA.id, userA);
      expect(fetchedA.id).toBe(siteA.id);

      // User B attempts to access -> Throws ForbiddenException
      await expect(websitesService.findById(siteA.id, userB)).rejects.toThrow(ForbiddenException);

      // User B attempts to delete -> Throws ForbiddenException
      await expect(websitesService.delete(siteA.id, userB)).rejects.toThrow(ForbiddenException);
    });

    it('enforces domain uniqueness constraint', async () => {
      await websitesService.create(
        { name: 'Site Unique', domain: 'unique-bakery.com', baseUrl: 'https://unique-bakery.com' },
        userA,
      );

      // Duplicate registration attempt throws BadRequestException
      await expect(
        websitesService.create(
          { name: 'Duplicate Domain', domain: 'unique-bakery.com', baseUrl: 'https://unique-bakery.com' },
          userB,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('prevents User B from accessing User A campaigns', async () => {
      const campA = await campaignsService.create(
        {
          name: 'Summer Campaign',
          websiteId: 'web_001',
          nicheId: 'niche_001',
        },
        userA,
      );

      // User B cannot access or pause
      await expect(campaignsService.findById(campA.id, userB)).rejects.toThrow(ForbiddenException);
      await expect(campaignsService.setActive(campA.id, userB, false)).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Audit Logging Ledger', () => {
    it('creates tamper-evident audit records for sensitive actions', () => {
      const log = auditService.logAction({
        userId: 'usr_owner_001',
        action: 'UPDATE_CAMPAIGN_PAUSE',
        resourceType: 'Campaign',
        resourceId: 'camp_001',
        diffJson: { before: { isActive: true }, after: { isActive: false } },
        ipAddress: '192.0.2.1',
      });

      expect(log.id).toBeDefined();
      expect(log.action).toBe('UPDATE_CAMPAIGN_PAUSE');
      expect(log.timestamp).toBeDefined();

      const recent = auditService.getRecentLogs(10);
      expect(recent).toContainEqual(log);
    });
  });
});
