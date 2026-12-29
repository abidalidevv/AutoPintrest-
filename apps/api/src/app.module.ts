import { Module } from '@nestjs/common';
import { HealthController } from './controllers/health.controller.js';
import { AuthController } from './controllers/auth.controller.js';
import { WebsitesController } from './controllers/websites.controller.js';
import { ArticlesController } from './controllers/articles.controller.js';
import { NichesController } from './controllers/niches.controller.js';
import { CampaignsController } from './controllers/campaigns.controller.js';
import { CreativesController } from './controllers/creatives.controller.js';
import { PinterestController } from './controllers/pinterest.controller.js';
import { PublishingController } from './controllers/publishing.controller.js';
import { AutomationController } from './controllers/automation.controller.js';
import { AnalyticsController } from './controllers/analytics.controller.js';
import { GoogleAuthController } from './controllers/google-auth.controller.js';
import { SettingsController } from './controllers/settings.controller.js';
import { FeedsController } from './controllers/feeds.controller.js';

import { AuthService } from './services/auth.service.js';
import { AuditService } from './services/audit.service.js';
import { WebsitesService } from './services/websites.service.js';
import { WordPressConnectorService } from './services/wordpress-connector.service.js';
import { NichesService } from './services/niches.service.js';
import { CampaignsService } from './services/campaigns.service.js';
import { ArticlesService } from './services/articles.service.js';
import { CreativesService } from './services/creatives.service.js';
import { PinterestService } from './services/pinterest.service.js';
import { PinPublisherService } from './services/pin-publisher.service.js';
import { PublishingService } from './services/publishing.service.js';
import { AnalyticsService } from './services/analytics.service.js';
import { GoogleAuthService } from './services/google-auth.service.js';
import { GoogleAnalyticsService } from './services/google-analytics.service.js';
import { AdSenseService } from './services/adsense.service.js';
import { SettingsService } from './services/settings.service.js';
import { AuthGuard } from './guards/auth.guard.js';
import { PrismaService } from './common/prisma.service.js';
import { RedisService } from './common/redis.service.js';

@Module({
  imports: [],
  controllers: [
    HealthController,
    AuthController,
    WebsitesController,
    ArticlesController,
    NichesController,
    CampaignsController,
    CreativesController,
    PinterestController,
    PublishingController,
    AutomationController,
    AnalyticsController,
    GoogleAuthController,
    SettingsController,
    FeedsController,
  ],
  providers: [
    PrismaService,
    RedisService,
    AuthService,
    AuditService,
    WebsitesService,
    WordPressConnectorService,
    NichesService,
    CampaignsService,
    ArticlesService,
    CreativesService,
    PinterestService,
    PinPublisherService,
    PublishingService,
    AnalyticsService,
    GoogleAuthService,
    GoogleAnalyticsService,
    AdSenseService,
    SettingsService,
    AuthGuard,
  ],
  exports: [
    PrismaService,
    RedisService,
    AuthService,
    AuditService,
    WebsitesService,
    WordPressConnectorService,
    NichesService,
    CampaignsService,
    ArticlesService,
    CreativesService,
    PinterestService,
    PinPublisherService,
    PublishingService,
    AnalyticsService,
    GoogleAuthService,
    GoogleAnalyticsService,
    AdSenseService,
    SettingsService,
    AuthGuard,
  ],
})
export class AppModule {}
