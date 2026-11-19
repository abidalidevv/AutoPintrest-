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

import { AuthService } from './services/auth.service.js';
import { AuditService } from './services/audit.service.js';
import { WebsitesService } from './services/websites.service.js';
import { NichesService } from './services/niches.service.js';
import { CampaignsService } from './services/campaigns.service.js';
import { AuthGuard } from './guards/auth.guard.js';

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
  ],
  providers: [
    AuthService,
    AuditService,
    WebsitesService,
    NichesService,
    CampaignsService,
    AuthGuard,
  ],
  exports: [
    AuthService,
    AuditService,
    WebsitesService,
    NichesService,
    CampaignsService,
    AuthGuard,
  ],
})
export class AppModule {}
