import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as argon2 from 'argon2';
import { PrismaClient, UserRole, PlatformType, ApprovalMode, PinStatus } from '../packages/database/src/index.js';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';

process.env.DATABASE_URL =
  process.env.DATABASE_URL ||
  'postgresql://pinpilot:pinpilot_secret_password@localhost:5432/pinpilot?schema=public';

describe('Milestone M1: PostgreSQL Database Persistence & Integrity', () => {
  let prisma: PrismaClient;
  let prismaService: PrismaService;

  beforeAll(async () => {
    prisma = new PrismaClient();
    prismaService = new PrismaService();
    await prisma.$connect();
    await prismaService.onModuleInit();
  });

  afterAll(async () => {
    await prismaService.onModuleDestroy();
    await prisma.$disconnect();
  });

  describe('Database Connectivity & Health Check', () => {
    it('successfully connects to PostgreSQL and verifies raw query execution', async () => {
      const result = await prisma.$queryRaw<Array<{ result: number }>>`SELECT 1 as result`;
      expect(result).toBeDefined();
      expect(result[0].result).toBe(1);
    });

    it('PrismaService health check reports connected state and low latency', async () => {
      const health = await prismaService.isHealthy();
      expect(health.ok).toBe(true);
      expect(health.latencyMs).toBeGreaterThan(0);
      expect(health.error).toBeUndefined();
    });
  });

  describe('Seed Verification', () => {
    it('confirms the seeded admin user exists with Argon2id password hash', async () => {
      const admin = await prisma.user.findUnique({
        where: { email: 'admin@pinpilot.ai' },
      });
      expect(admin).toBeDefined();
      expect(admin?.role).toBe(UserRole.OWNER);
      expect(admin?.passwordHash).toMatch(/^\$argon2id\$/);

      const passwordValid = await argon2.verify(admin!.passwordHash, process.env.INITIAL_ADMIN_PASSWORD!);
      expect(passwordValid).toBe(true);
    });

    it('confirms the seeded website, niche, and campaign exist in the database', async () => {
      const website = await prisma.website.findUnique({
        where: { domain: 'demo.pinpilot.ai' },
      });
      expect(website).toBeDefined();
      expect(website?.platform).toBe(PlatformType.WORDPRESS);

      const niche = await prisma.niche.findFirst({
        where: { name: 'Home Aesthetics & Minimalist Living' },
      });
      expect(niche).toBeDefined();
      expect(niche?.language).toBe('en');

      const campaign = await prisma.campaign.findFirst({
        where: { name: 'Spring/Summer Interior Inspiration' },
      });
      expect(campaign).toBeDefined();
      expect(campaign?.approvalMode).toBe(ApprovalMode.MANUAL_REVIEW);
    });
  });

  describe('Data Insertion, Retrieval & Relational Integrity', () => {
    const testEmail = `test-persist-${Date.now()}@pinpilot.test`;
    const testDomain = `test-site-${Date.now()}.com`;
    let createdUserId: string;
    let createdWebsiteId: string;
    let createdArticleId: string;

    it('inserts a new user with secure password hash and retrieves it', async () => {
      const hash = await argon2.hash('TestPass2026!', { type: argon2.argon2id });
      const user = await prisma.user.create({
        data: {
          email: testEmail,
          passwordHash: hash,
          fullName: 'Persistence Test User',
          role: UserRole.ADMIN,
        },
      });

      expect(user.id).toBeDefined();
      expect(user.email).toBe(testEmail);
      createdUserId = user.id;

      const fetched = await prisma.user.findUnique({ where: { id: user.id } });
      expect(fetched?.fullName).toBe('Persistence Test User');
    });

    it('creates relational records (Website -> Article -> PinCreative) and verifies cascading reads', async () => {
      const website = await prisma.website.create({
        data: {
          userId: createdUserId,
          name: 'Relational Test Site',
          domain: testDomain,
          baseUrl: `https://${testDomain}`,
          platform: PlatformType.WORDPRESS,
        },
      });
      createdWebsiteId = website.id;

      const article = await prisma.article.create({
        data: {
          websiteId: website.id,
          canonicalUrl: `https://${testDomain}/article-1`,
          title: 'Top 10 Modern Design Tips',
          content: 'Full article body text with interior design suggestions.',
          contentHash: 'hash_abc123',
        },
      });
      createdArticleId = article.id;

      const niche = await prisma.niche.create({
        data: {
          userId: createdUserId,
          name: 'Interior Architecture',
          targetCountry: 'US',
        },
      });

      const campaign = await prisma.campaign.create({
        data: {
          userId: createdUserId,
          websiteId: website.id,
          nicheId: niche.id,
          name: 'Relational Test Campaign',
        },
      });

      const creative = await prisma.pinCreative.create({
        data: {
          articleId: article.id,
          campaignId: campaign.id,
          title: '10 Minimalist Home Hacks',
          description: 'Discover how to transform your home in 10 simple steps.',
          destinationUrl: `https://${testDomain}/article-1?utm_source=pinterest`,
          templateId: 'standard-editorial',
          imageUrl: 'https://images.unsplash.com/photo-minimalist-1',
          status: PinStatus.DRAFT,
        },
      });

      expect(creative.id).toBeDefined();

      const deepQuery = await prisma.pinCreative.findUnique({
        where: { id: creative.id },
        include: {
          article: {
            include: {
              website: {
                include: { user: true },
              },
            },
          },
          campaign: true,
        },
      });

      expect(deepQuery?.article.website.user.email).toBe(testEmail);
      expect(deepQuery?.campaign.name).toBe('Relational Test Campaign');
    });

    it('enforces unique constraints on user email', async () => {
      await expect(
        prisma.user.create({
          data: {
            email: testEmail,
            passwordHash: 'dummy',
            fullName: 'Duplicate User',
          },
        }),
      ).rejects.toThrow();
    });

    it('enforces unique constraints on website domain', async () => {
      await expect(
        prisma.website.create({
          data: {
            userId: createdUserId,
            name: 'Duplicate Domain Site',
            domain: testDomain,
            baseUrl: `https://${testDomain}`,
          },
        }),
      ).rejects.toThrow();
    });

    it('executes atomic transactions and properly rolls back on errors', async () => {
      const txAction = `TRANSACTION_STEP_1_${Date.now()}`;

      await expect(
        prisma.$transaction(async (tx) => {
          await tx.auditLog.create({
            data: {
              userId: createdUserId,
              action: txAction,
              resourceType: 'TEST',
            },
          });

          throw new Error('INTENTIONAL_TRANSACTION_ROLLBACK');
        }),
      ).rejects.toThrow('INTENTIONAL_TRANSACTION_ROLLBACK');

      const rolledBackRow = await prisma.auditLog.findFirst({
        where: { userId: createdUserId, action: txAction },
      });
      expect(rolledBackRow).toBeNull();
    });

    it('cleans up test user and cascades deletion to child websites and articles', async () => {
      await prisma.user.delete({ where: { id: createdUserId } });

      const websiteAfterDelete = await prisma.website.findUnique({
        where: { id: createdWebsiteId },
      });
      const articleAfterDelete = await prisma.article.findUnique({
        where: { id: createdArticleId },
      });

      expect(websiteAfterDelete).toBeNull();
      expect(articleAfterDelete).toBeNull();
    });
  });
});
