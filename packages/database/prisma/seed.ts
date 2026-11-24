import { PrismaClient, UserRole, PlatformType, ApprovalMode } from '@prisma/client';
import * as argon2 from 'argon2';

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
    console.log(`ℹ️  Admin user (${adminEmail}) already exists. Preserving existing record & credentials.`);
    adminUser = existingAdmin;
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
        fullName: 'PinPilot System Administrator',
        role: UserRole.OWNER,
        isActive: true,
      },
    });
    console.log(`✅ Created initial admin user: ${adminEmail} (Role: OWNER, Argon2id encrypted)`);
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
