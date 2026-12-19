import { PrismaClient, UserRole, PlatformType, ApprovalMode } from '@prisma/client';
import * as argon2 from 'argon2';
import fs from 'node:fs';
import path from 'node:path';

// Load root .env if invoked inside packages/database
const candidateEnv = path.resolve(process.cwd(), '../../.env');
if (fs.existsSync(candidateEnv)) {
  const lines = fs.readFileSync(candidateEnv, 'utf-8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx > 0) {
      const k = trimmed.slice(0, eqIdx).trim();
      const v = trimmed.slice(eqIdx + 1).trim();
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

const prisma = new PrismaClient();

export async function main() {
  console.log('🌱 Starting database seed for PinPilot AI...');

  // 1. Initial Admin / Account Owner User
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@pinpilot.ai';
  const existingAdmin = await prisma.user.findUnique({
    where: { email: adminEmail },
  });

  let adminUser;
  if (existingAdmin) {
    adminUser = existingAdmin.fullName === 'PinPilot System Administrator'
      ? await prisma.user.update({ where: { id: existingAdmin.id }, data: { fullName: 'Abid Ali' } })
      : existingAdmin;
    console.log(`ℹ️  Admin user (${adminEmail}) already exists. Preserving existing record & credentials.`);
  } else {
    const rawPassword = process.env.INITIAL_ADMIN_PASSWORD || 'PinPilotAdmin2026!';
    const passwordHash = await argon2.hash(rawPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    adminUser = await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash,
        fullName: 'Abid Ali',
        role: UserRole.OWNER,
        isActive: true,
      },
    });
    console.log(`✅ Created initial admin user: ${adminEmail} (Role: OWNER, Argon2id encrypted)`);
  }

  // 1b. Also ensure default operator account owner@pinpilot.local exists (OwnerSecret2026!)
  const ownerEmail = 'owner@pinpilot.local';
  const existingOwner = await prisma.user.findUnique({ where: { email: ownerEmail } });
  let ownerUser;
  if (existingOwner) {
    ownerUser = existingOwner.fullName === 'Alex Vance (Site Owner)'
      ? await prisma.user.update({ where: { id: existingOwner.id }, data: { fullName: 'Abid Ali' } })
      : existingOwner;
  } else {
    const ownerHash = await argon2.hash('OwnerSecret2026!', {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });
    ownerUser = await prisma.user.upsert({
      where: { id: 'usr_demo_owner_001' },
      create: {
        id: 'usr_demo_owner_001',
        email: ownerEmail,
        passwordHash: ownerHash,
        fullName: 'Abid Ali',
        role: UserRole.OWNER,
        isActive: true,
      },
      update: {
        email: ownerEmail,
        passwordHash: ownerHash,
        fullName: 'Abid Ali',
        isActive: true,
      },
    });
    console.log(`✅ Seeded owner user: ${ownerEmail} (Role: OWNER)`);
  }

  // Seed starter workspace data for owner@pinpilot.local if empty (so login dashboard isn't blank)
  const ownerWebsites = await prisma.website.count({ where: { userId: ownerUser.id } });
  if (ownerWebsites === 0) {
    const starterSite = await prisma.website.upsert({
      where: { domain: 'pinpilot-starter.example' },
      create: {
        userId: ownerUser.id,
        name: 'Starter Lifestyle Journal',
        domain: 'pinpilot-starter.example',
        baseUrl: 'https://pinpilot-starter.example',
        platform: PlatformType.WORDPRESS,
        wpRestUrl: 'https://pinpilot-starter.example/wp-json/wp/v2/posts',
        rssUrl: 'https://pinpilot-starter.example/feed',
        defaultLanguage: 'en',
        targetCountry: 'US',
        timezone: 'UTC',
        importFrequencyMin: 60,
        isActive: true,
      },
      update: {},
    });

    const starterNiche = await prisma.niche.create({
      data: {
        userId: ownerUser.id,
        name: 'Modern Home & Cozy Decor',
        description: 'Warm minimalist interiors, small space organization, and seasonal styling ideas.',
        audienceProfile: 'Homeowners, renters, and DIY decor enthusiasts ages 24-45.',
        targetCountry: 'US',
        language: 'en',
        brandVoice: 'Practical, warm, inspiring, clear step-by-step advice',
        visualStyle: 'Natural sunlight, high contrast serif headlines, earthy neutral palette',
        keywordSeeds: ['cozy living room', 'small space decor', 'minimalist home', 'apartment styling'],
        contentExclusions: ['clickbait', 'watermarked stock'],
      },
    });

    await prisma.article.upsert({
      where: {
        websiteId_canonicalUrl: {
          websiteId: starterSite.id,
          canonicalUrl: 'https://pinpilot-starter.example/cozy-living-room-ideas',
        },
      },
      create: {
        websiteId: starterSite.id,
        canonicalUrl: 'https://pinpilot-starter.example/cozy-living-room-ideas',
        title: '10 Cozy Minimalist Living Room Ideas on a Realistic Budget',
        excerpt: 'Discover simple lighting, rug layering, and natural wood accents that transform an ordinary living room.',
        content:
          'Start With Warm Ambient Lighting: Use 2700K floor lamps and dimmable table sconces to create cozy depth. ' +
          'Layer Neutral Rugs for Depth: Anchor seating areas with woven jute underlands topped by soft wool weaves. ' +
          'Add Natural Wood and Indoor Plants: Incorporate oak shelving, linen pillows, and low-maintenance snake plants.',
        categories: ['Home Decor', 'Minimalism'],
        tags: ['living room', 'cozy decor', 'minimalist home'],
        contentHash: 'starter-hash-cozy-living-room-001',
        wordCount: 1450,
        healthStatus: 'HEALTHY',
        publishDate: new Date(),
      },
      update: {},
    });

    const starterCampaign = await prisma.campaign.create({
      data: {
        userId: ownerUser.id,
        websiteId: starterSite.id,
        nicheId: starterNiche.id,
        name: 'Evergreen Home Decor Traffic',
        approvalMode: ApprovalMode.MANUAL_REVIEW,
        qualityThreshold: 80,
        dailyPinCap: 5,
        creativeCount: 5,
        utmTemplate: 'utm_source=pinterest&utm_medium=social&utm_campaign={campaign_name}&utm_content={pin_id}',
        isActive: true,
      },
    });

    await prisma.automationRule.create({
      data: {
        campaignId: starterCampaign.id,
        name: 'Auto-Flag High-Quality Drafts for Quick Review',
        triggerEvent: 'QUALITY_GATE_PROMOTION',
        conditionsJson: { minQualityScore: 85, dryRunOnly: true },
        actionsJson: { targetStatus: 'REVIEWED' },
        isEnabled: false,
      },
    });
    console.log(`✅ Seeded starter website, niche, article, campaign, and rule for ${ownerEmail}`);
  }

  // 2. Default Initial Website
  const defaultDomain = 'demo.pinpilot.ai';
  const existingWebsite = await prisma.website.findUnique({
    where: { domain: defaultDomain },
  });

  let website;
  if (existingWebsite) {
    console.log(`ℹ️  Website (${defaultDomain}) already exists. Ensuring platform is set.`);
    website = await prisma.website.update({
      where: { id: existingWebsite.id },
      data: { platform: PlatformType.WORDPRESS },
    });
  } else {
    website = await prisma.website.create({
      data: {
        userId: adminUser.id,
        name: 'PinPilot Lifestyle & Home Demo',
        domain: defaultDomain,
        baseUrl: 'https://demo.pinpilot.ai',
        platform: PlatformType.WORDPRESS,
        wpRestUrl: 'https://demo.pinpilot.ai/wp-json/wp/v2/posts',
        rssUrl: 'https://demo.pinpilot.ai/feed',
        defaultLanguage: 'en',
        targetCountry: 'US',
        timezone: 'UTC',
        importFrequencyMin: 60,
        isActive: true,
      },
    });
    console.log(`✅ Created default website: ${website.name} (${defaultDomain})`);
  }

  // 3. Default Niche
  const defaultNicheName = 'Home Aesthetics & Minimalist Living';
  const existingNiche = await prisma.niche.findFirst({
    where: { userId: adminUser.id, name: defaultNicheName },
  });

  let niche;
  if (existingNiche) {
    console.log(`ℹ️  Niche (${defaultNicheName}) already exists. Preserving.`);
    niche = existingNiche;
  } else {
    niche = await prisma.niche.create({
      data: {
        userId: adminUser.id,
        name: defaultNicheName,
        description: 'Modern organic interior decor, DIY home aesthetic, and minimalist architecture inspiration.',
        targetCountry: 'US',
        language: 'en',
        brandVoice: 'Warm, inspirational, aesthetic, educational',
        visualStyle: 'Warm neutral tones, high contrast typography, clean borders',
        keywordSeeds: [
          'home aesthetic',
          'minimalist living room',
          'cozy home decor',
          'diy room makeover',
          'warm interior design',
        ],
        contentExclusions: ['spam', 'low quality stock images', 'unverified claims'],
      },
    });
    console.log(`✅ Created default niche: ${niche.name}`);
  }

  // 4. Default Campaign
  const defaultCampaignName = 'Spring/Summer Interior Inspiration';
  const existingCampaign = await prisma.campaign.findFirst({
    where: { userId: adminUser.id, websiteId: website.id, nicheId: niche.id },
  });

  if (existingCampaign) {
    console.log(`ℹ️  Campaign (${defaultCampaignName}) already exists. Preserving.`);
  } else {
    const campaign = await prisma.campaign.create({
      data: {
        userId: adminUser.id,
        websiteId: website.id,
        nicheId: niche.id,
        name: defaultCampaignName,
        approvalMode: ApprovalMode.MANUAL_REVIEW,
        qualityThreshold: 80,
        dailyPinCap: 5,
        creativeCount: 5,
        utmTemplate: 'utm_source=pinterest&utm_medium=social&utm_campaign={campaign_name}&utm_content={pin_id}',
        isActive: true,
      },
    });
    console.log(`✅ Created default campaign: ${campaign.name}`);
  }

  // 5. Initial Audit Log
  await prisma.auditLog.create({
    data: {
      userId: adminUser.id,
      action: 'SYSTEM_DATABASE_SEEDED',
      resourceType: 'SYSTEM',
      resourceId: adminUser.id,
      diffJson: {
        adminEmail,
        websiteDomain: defaultDomain,
        timestamp: new Date().toISOString(),
      },
    },
  });
  console.log(`✅ Logged database seed event in audit_logs`);

  console.log('✨ Database seed completed successfully.');
}

main()
  .catch((e) => {
    console.error('❌ Database seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
