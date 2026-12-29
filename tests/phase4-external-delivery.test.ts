import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const sharp = createRequire(new URL('../packages/pin-render/package.json', import.meta.url))('sharp');
import { mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { resolveUploadsDir } from '../packages/config/src/index.js';
import { UserRole, PinStatus, ApprovalMode } from '../packages/database/src/index.js';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { ExternalDeliveryService } from '../apps/api/src/services/external-delivery.service.js';
import { FeedsController } from '../apps/api/src/controllers/feeds.controller.js';

describe('Phase 4: No-API External Delivery (8-Col Bulk CSV & Verified Site RSS)', () => {
  const prisma = new PrismaService();
  let userId = '';
  let otherUserId = '';
  let websiteId = '';
  let otherWebsiteId = '';
  let nicheId = '';
  let campaignId = '';
  let pausedCampaignId = '';
  let creative1Id = '';
  let creative2Id = '';
  let draftCreativeId = '';
  let otherSiteCreativeId = '';
  let validPngBuffer: Buffer;
  const createdUploadDir = path.join(resolveUploadsDir(), 'creatives', 'phase4-test');

  beforeAll(async () => {
    await prisma.$connect();

    validPngBuffer = await sharp({
      create: { width: 1000, height: 1500, channels: 3, background: { r: 52, g: 85, b: 83 } },
    })
      .png()
      .toBuffer();

    await mkdir(createdUploadDir, { recursive: true });
    await writeFile(path.join(createdUploadDir, 'pin1.png'), validPngBuffer);
    await writeFile(path.join(createdUploadDir, 'pin2.png'), validPngBuffer);

    process.env.R2_PUBLIC_URL = 'https://cdn.gardencrafted.example';
    process.env.API_URL = 'https://feeds.gardencrafted.example';

    const suffix = randomUUID().slice(0, 8);
    const u1 = await prisma.user.create({
      data: {
        email: `p4-owner-${suffix}@pinpilot.test`,
        passwordHash: 'test-hash',
        fullName: 'Phase4 Owner',
        role: UserRole.OWNER,
      },
    });
    const u2 = await prisma.user.create({
      data: {
        email: `p4-other-${suffix}@pinpilot.test`,
        passwordHash: 'test-hash',
        fullName: 'Other User',
        role: UserRole.OWNER,
      },
    });
    userId = u1.id;
    otherUserId = u2.id;

    const w1 = await prisma.website.create({
      data: {
        userId,
        name: 'Garden Crafted',
        domain: `gardencrafted-${suffix}.example`,
        baseUrl: `https://gardencrafted-${suffix}.example`,
      },
    });
    const w2 = await prisma.website.create({
      data: {
        userId,
        name: 'Other Blog',
        domain: `otherblog-${suffix}.example`,
        baseUrl: `https://otherblog-${suffix}.example`,
      },
    });
    websiteId = w1.id;
    otherWebsiteId = w2.id;

    const niche = await prisma.niche.create({
      data: { userId, name: `Gardening ${suffix}` },
    });
    nicheId = niche.id;

    const camp = await prisma.campaign.create({
      data: {
        userId,
        websiteId,
        nicheId,
        name: 'Evergreen Herbs',
        approvalMode: ApprovalMode.MANUAL_REVIEW,
        dailyPinCap: 5,
        timeZone: 'UTC',
        isActive: true,
      },
    });
    const pausedCamp = await prisma.campaign.create({
      data: {
        userId,
        websiteId: otherWebsiteId,
        nicheId,
        name: 'Other Site Camp',
        approvalMode: ApprovalMode.MANUAL_REVIEW,
        dailyPinCap: 5,
        timeZone: 'UTC',
        isActive: true,
      },
    });
    campaignId = camp.id;
    pausedCampaignId = pausedCamp.id;

    const c1 = await prisma.pinCreative.create({
      data: {
        campaignId,
        title: 'Grow Basil on Windowsill',
        description: 'Step-by-step sunlight and watering guide.',
        destinationUrl: `https://gardencrafted-${suffix}.example/basil-guide`,
        templateId: 'headline-hero',
        imageUrl: '/uploads/creatives/phase4-test/pin1.png',
        status: PinStatus.APPROVED,
      },
    });
    const c2 = await prisma.pinCreative.create({
      data: {
        campaignId,
        title: 'Prune Tomato Suckers',
        description: 'Harvest twice as many garden tomatoes cleanly.',
        destinationUrl: `https://gardencrafted-${suffix}.example/tomato-pruning`,
        templateId: 'checklist',
        imageUrl: '/uploads/creatives/phase4-test/pin2.png',
        status: PinStatus.SELECTED,
      },
    });
    const cDraft = await prisma.pinCreative.create({
      data: {
        campaignId,
        title: 'Unreviewed Draft Pin',
        description: 'Should never be exported.',
        destinationUrl: `https://gardencrafted-${suffix}.example/draft-post`,
        templateId: 'headline-hero',
        imageUrl: '/uploads/creatives/phase4-test/pin1.png',
        status: PinStatus.DRAFT,
      },
    });
    const cOther = await prisma.pinCreative.create({
      data: {
        campaignId: pausedCampaignId,
        title: 'Cross-Site Pin',
        description: 'Wrong domain for website 1.',
        destinationUrl: `https://otherblog-${suffix}.example/post-1`,
        templateId: 'headline-hero',
        imageUrl: '/uploads/creatives/phase4-test/pin1.png',
        status: PinStatus.APPROVED,
      },
    });

    creative1Id = c1.id;
    creative2Id = c2.id;
    draftCreativeId = cDraft.id;
    otherSiteCreativeId = cOther.id;
  });

  afterAll(async () => {
    await prisma.externalDelivery.deleteMany({ where: { userId } }).catch(() => {});
    await prisma.siteFeed.deleteMany({ where: { websiteId: { in: [websiteId, otherWebsiteId] } } }).catch(() => {});
    await prisma.user.deleteMany({ where: { id: { in: [userId, otherUserId] } } }).catch(() => {});
    await rm(createdUploadDir, { recursive: true, force: true }).catch(() => {});
    await prisma.$disconnect();
  });

  it('keeps site RSS disabled by default and requires claim + proof before enabling', async () => {
    let proofPasses = false;
    const svc = new ExternalDeliveryService(
      prisma,
      async () => false,
      async () => validPngBuffer,
      async () => proofPasses,
      async () => true, // Simulated public feed route
    );

    const setupRes = await svc.setup(userId, websiteId);
    expect(setupRes.enabled).toBe(false);
    expect(setupRes.feedUrl).toBeNull();
    expect(setupRes.challenge.length).toBeGreaterThanOrEqual(16);

    await expect(
      svc.enable(userId, { websiteId, boardName: 'Garden Ideas', claimed: false }),
    ).rejects.toThrow(/Confirm domain claim/);

    await expect(
      svc.enable(userId, { websiteId, boardName: 'Garden Ideas', claimed: true }),
    ).rejects.toThrow(/Domain ownership proof not found/);

    proofPasses = true;
    const enabled = await svc.enable(userId, { websiteId, boardName: 'Garden Ideas', claimed: true });
    expect(enabled.enabled).toBe(true);
    expect(enabled.feedUrl).toContain('/api/v1/feeds/pinterest/site/');

    // Non-owner forbidden
    await expect(svc.setup(otherUserId, websiteId)).rejects.toThrow();
  });

  it('rejects unapproved drafts, cross-site items, and mismatched previewId', async () => {
    const svc = new ExternalDeliveryService(
      prisma,
      async () => false,
      async () => validPngBuffer,
      async () => true,
      async () => true, // Simulated public feed route
    );
    const futureIso = new Date(Date.now() + 2 * 3600_000).toISOString();

    await expect(
      svc.release(userId, {
        websiteId,
        creativeIds: [draftCreativeId],
        boardName: 'Garden Ideas',
        channel: 'CSV',
        scheduledFor: futureIso,
        intervalMinutes: 60,
      }),
    ).rejects.toThrow(/SELECTED or APPROVED/);

    await expect(
      svc.release(userId, {
        websiteId,
        creativeIds: [otherSiteCreativeId],
        boardName: 'Garden Ideas',
        channel: 'CSV',
        scheduledFor: futureIso,
        intervalMinutes: 60,
      }),
    ).rejects.toThrow(/belongs to another website/);

    await expect(
      svc.release(userId, {
        websiteId,
        creativeIds: [creative1Id],
        boardName: 'Garden Ideas',
        channel: 'CSV',
        scheduledFor: futureIso,
        intervalMinutes: 60,
        previewId: 'stale-preview-id',
      }),
    ).rejects.toThrow(/Preview again before confirming/);
  });

  it('runs 2-step CSV preview -> confirm without API pins and prevents duplicate channel release', async () => {
    const svc = new ExternalDeliveryService(
      prisma,
      async () => false,
      async () => validPngBuffer,
      async () => true,
      async () => true, // Simulated public feed route
    );
    const futureIso = new Date(Date.now() + 3 * 3600_000).toISOString();

    const previewRes = await svc.release(userId, {
      websiteId,
      creativeIds: [creative1Id],
      boardName: 'Garden Ideas',
      channel: 'CSV',
      scheduledFor: futureIso,
      intervalMinutes: 60,
    });
    expect(previewRes.preview).toBe(true);
    expect(previewRes.confirmed).toBe(false);
    expect(previewRes.previewId).toBeTruthy();

    const countBeforeConfirm = await prisma.externalDelivery.count({ where: { userId } });
    expect(countBeforeConfirm).toBe(0);

    const confirmRes = await svc.release(userId, {
      websiteId,
      creativeIds: [creative1Id],
      boardName: 'Garden Ideas',
      channel: 'CSV',
      scheduledFor: futureIso,
      intervalMinutes: 60,
      previewId: previewRes.previewId,
    });
    expect(confirmRes.confirmed).toBe(true);
    expect(confirmRes.totalItems).toBe(1);
    expect(confirmRes.csvContent).toContain('Title,Media URL,Pinterest board,Thumbnail,Description,Link,Publish date,Keywords');
    expect(confirmRes.csvContent).toContain('https://cdn.gardencrafted.example/creatives/phase4-test/pin1.png');

    // No Pinterest API Pin record created
    const pinCount = await prisma.pin.count({ where: { creativeId: creative1Id } });
    expect(pinCount).toBe(0);

    // Same creative cannot be released again via RSS
    await expect(
      svc.release(userId, {
        websiteId,
        creativeIds: [creative1Id],
        boardName: 'Garden Ideas',
        channel: 'RSS',
        scheduledFor: futureIso,
        intervalMinutes: 60,
      }),
    ).rejects.toThrow(/already has an external delivery receipt/);
  });

  it('publishes only due RSS items matching claimed site + board and hides disabled feeds', async () => {
    const svc = new ExternalDeliveryService(
      prisma,
      async () => false,
      async () => validPngBuffer,
      async () => true,
      async () => true, // Simulated public feed route
    );

    const futureIso = new Date(Date.now() + 2 * 3600_000).toISOString();
    const previewRes = await svc.release(userId, {
      websiteId,
      creativeIds: [creative2Id],
      boardName: 'Garden Ideas',
      channel: 'RSS',
      scheduledFor: futureIso,
      intervalMinutes: 60,
    });

    const confirmRes = await svc.release(userId, {
      websiteId,
      creativeIds: [creative2Id],
      boardName: 'Garden Ideas',
      channel: 'RSS',
      scheduledFor: futureIso,
      intervalMinutes: 60,
      previewId: previewRes.previewId,
    });
    expect(confirmRes.confirmed).toBe(true);

    const feedRec = await prisma.siteFeed.findUniqueOrThrow({ where: { websiteId } });
    const feedCtrl = new FeedsController({ external: svc } as any);

    // Release time is 2h in future -> NOT exposed in RSS feed yet!
    const earlyXml = await feedCtrl.feed(feedRec.publicId!);
    expect(earlyXml).not.toContain('Prune Tomato Suckers');

    // Move releaseAt into past -> now exposed with real PNG byte length
    await prisma.externalDelivery.update({
      where: { creativeId: creative2Id },
      data: { releaseAt: new Date(Date.now() - 60_000) },
    });

    const dueXml = await feedCtrl.feed(feedRec.publicId!);
    expect(dueXml).toContain('<title>Prune Tomato Suckers</title>');
    expect(dueXml).toContain(`length="${validPngBuffer.length}"`);
    expect(dueXml).not.toContain('Grow Basil on Windowsill'); // CSV item stays excluded from RSS feed

    await svc.disable(userId, websiteId);
    await expect(feedCtrl.feed(feedRec.publicId!)).rejects.toThrow(/not found or disabled/);
  });
});
