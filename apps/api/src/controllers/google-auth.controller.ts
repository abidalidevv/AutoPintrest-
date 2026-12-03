import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiCookieAuth } from '@nestjs/swagger';
import { AuthGuard } from '../guards/auth.guard.js';
import { CurrentUser, type AuthenticatedUser } from '../common/current-user.decorator.js';
import { GoogleAuthService } from '../services/google-auth.service.js';
import { GoogleAnalyticsService } from '../services/google-analytics.service.js';
import { AdSenseService } from '../services/adsense.service.js';
import {
  GoogleCallbackDto,
  AssociateWebsiteGa4Dto,
  AssociateWebsiteAdSenseDto,
} from '../dto/google-auth.dto.js';

@ApiTags('Google Integration (GA4 & AdSense)')
@Controller('integrations/google')
@ApiCookieAuth()
@ApiBearerAuth()
export class GoogleAuthController {
  constructor(
    private readonly googleAuthService: GoogleAuthService,
    private readonly googleAnalyticsService: GoogleAnalyticsService,
    private readonly adsenseService: AdSenseService,
  ) {}

  @Get('connect')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'Generate Google OAuth 2.0 authorization URL for GA4 & AdSense read-only access' })
  connect(@CurrentUser() user: AuthenticatedUser) {
    const { authorizationUrl, state, redirectUri, isConfigured, sandboxCallbackUrl } = this.googleAuthService.generateOAuthUrl(
      user.id,
    );
    return {
      authorizationUrl,
      state,
      redirectUri,
      isConfigured,
      sandboxCallbackUrl,
      note: isConfigured
        ? 'Authorize read-only access to Google Analytics (GA4) and Google AdSense.'
        : 'GOOGLE_CLIENT_ID/SECRET are not set in .env; use sandboxCallbackUrl for local simulation or configure keys first.',
    };
  }

  @Get('callback')
  @ApiOperation({ summary: 'Forward Google OAuth browser GET redirect to analytics frontend handler' })
  forwardOAuthRedirect(
    @Res() res: Response,
    @Query('code') code?: string,
    @Query('state') state?: string,
    @Query('error') error?: string,
  ) {
    const appUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
    const params = new URLSearchParams();
    if (code) params.set('googleCode', code);
    if (state) params.set('googleState', state);
    if (error) params.set('googleError', error);
    return res.redirect(`${appUrl}/analytics${params.toString() ? `?${params.toString()}` : ''}`);
  }

  @Post('callback')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'Exchange Google OAuth authorization code for encrypted tokens' })
  async handleCallback(
    @Body() body: GoogleCallbackDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.googleAuthService.handleOAuthCallback(body.code, body.state, user.id);
  }

  @Get('accounts')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'List all connected Google accounts for tenant' })
  async listAccounts(@CurrentUser() user: AuthenticatedUser) {
    const accounts = await this.googleAuthService.listAccounts(user.id);
    return {
      success: true,
      data: accounts,
      total: accounts.length,
    };
  }

  @Get('accounts/:id/ga4-properties')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'List available GA4 properties under this Google account' })
  async listGa4Properties(
    @Param('id') accountId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const properties = await this.googleAnalyticsService.listProperties(accountId, user.id);
    return {
      success: true,
      data: properties,
      total: properties.length,
    };
  }

  @Get('accounts/:id/adsense-accounts')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'List available AdSense accounts under this Google account' })
  async listAdSenseAccounts(
    @Param('id') accountId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const accounts = await this.adsenseService.listAccounts(accountId, user.id);
    return {
      success: true,
      data: accounts,
      total: accounts.length,
    };
  }

  @Get('accounts/:id/adsense-sites')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'List verified sites under an AdSense account' })
  async listAdSenseSites(
    @Param('id') accountId: string,
    @Query('adsenseAccountId') adsenseAccountId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const sites = await this.adsenseService.listSites(adsenseAccountId || 'accounts/pub-987654321', accountId, user.id);
    return {
      success: true,
      data: sites,
      total: sites.length,
    };
  }

  @Post(['accounts/:id/associate-ga4', 'associate-website/ga4'])
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'Associate GA4 property with website profile' })
  async associateWebsiteGa4(
    @Body() body: AssociateWebsiteGa4Dto,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') accountId?: string,
  ) {
    return this.googleAnalyticsService.associateWebsite(
      body.websiteId,
      body.ga4PropertyId,
      body.ga4PropertyName,
      accountId,
      user.id,
    );
  }

  @Post(['accounts/:id/associate-adsense', 'associate-website/adsense'])
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'Associate AdSense account with website profile' })
  async associateWebsiteAdSense(
    @Body() body: AssociateWebsiteAdSenseDto,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') accountId?: string,
  ) {
    return this.adsenseService.associateWebsite(
      body.websiteId,
      body.adsenseAccountId,
      body.adsenseAccountName,
      accountId,
      user.id,
    );
  }

  @Delete('accounts/:id')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'Disconnect Google account, revoke OAuth token, and purge credentials' })
  async disconnect(
    @Param('id') accountId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.googleAuthService.disconnect(accountId, user.id);
  }
}
