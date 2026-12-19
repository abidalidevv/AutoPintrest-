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
  BadRequestException,
  Inject,
  Optional,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiCookieAuth } from '@nestjs/swagger';
import { AuthGuard } from '../guards/auth.guard.js';
import { CurrentUser, type AuthenticatedUser } from '../common/current-user.decorator.js';
import { PinterestService } from '../services/pinterest.service.js';
import {
  PinterestCallbackDto,
  PinterestCredentialsDto,
  PinterestTokenConnectDto,
} from '../dto/publishing.dto.js';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from '../services/audit.service.js';

@ApiTags('Pinterest Integration')
@Controller('integrations/pinterest')
@ApiCookieAuth()
@ApiBearerAuth()
export class PinterestController {
  private readonly service: PinterestService;

  constructor(
    @Optional() @Inject(PinterestService) private readonly pinterestService?: any,
    @Optional() @Inject(AuditService) private readonly auditService?: AuditService,
  ) {
    if (pinterestService && typeof pinterestService === 'object' && 'listAccounts' in pinterestService) {
      this.service = pinterestService;
    } else if (pinterestService) {
      const prisma = pinterestService as PrismaService;
      const audit = auditService || new AuditService(prisma);
      this.service = new PinterestService(prisma, audit);
    } else {
      const prisma = new PrismaService();
      const audit = auditService || new AuditService(prisma);
      this.service = new PinterestService(prisma, audit);
    }
  }

  @Get('status')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'Get Pinterest integration health and tier status for authenticated user' })
  async getStatus(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getStatus(user.id);
  }

  @Get('connect')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'Generate OAuth 2.0 authorization URL with cryptographically secure state' })
  connect(@CurrentUser() user: AuthenticatedUser) {
    const { authorizationUrl, state, redirectUri, isConfigured, sandboxCallbackUrl } = this.service.generateOAuthUrl(
      user?.id || 'anonymous',
    );
    return {
      authorizationUrl,
      state,
      redirectUri,
      isConfigured,
      sandboxCallbackUrl,
      note: isConfigured
        ? 'Complete authorization at Pinterest, which redirects with an authorization code.'
        : 'PINTEREST_APP_ID/SECRET are not set in .env; use sandboxCallbackUrl for local end-to-end testing or add official keys first.',
    };
  }

  @Get('callback')
  @ApiOperation({ summary: 'Forward Pinterest OAuth browser GET redirect to web frontend handler' })
  forwardOAuthRedirect(
    @Res() res: Response,
    @Query('code') code?: string,
    @Query('state') state?: string,
    @Query('error') error?: string,
  ) {
    const appUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
    const params = new URLSearchParams();
    if (code) params.set('code', code);
    if (state) params.set('state', state);
    if (error) params.set('error', error);
    return res.redirect(`${appUrl}/pinterest${params.toString() ? `?${params.toString()}` : ''}`);
  }

  @Post('callback')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'Exchange Pinterest OAuth authorization code for encrypted tokens' })
  async handleCallback(
    @Body() body: PinterestCallbackDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.handleOAuthCallback(body.code, body.state, user.id);
  }

  @Post('credentials')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'Save Pinterest Developer App ID and App Secret cleanly into .env' })
  async saveCredentials(
    @Body() body: PinterestCredentialsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.setAppCredentials(body.appId, body.appSecret, user.id);
  }

  @Post('connect-token')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'Connect Pinterest account using a direct Access Token or Authorization Code' })
  async connectWithToken(
    @Body() body: PinterestTokenConnectDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.connectDirectToken(user.id, body);
  }

  @Get('accounts')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'List all authorized Pinterest accounts for tenant' })
  async listAccounts(@CurrentUser() user: AuthenticatedUser) {
    const accounts = await this.service.listAccounts(user.id);
    return {
      success: true,
      data: accounts,
      total: accounts.length,
    };
  }

  @Post('accounts/:id/sync-boards')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'Sync external Pinterest boards for a specific account' })
  async syncBoardsForAccount(
    @Param('id') accountId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const boards = await this.service.syncBoards(accountId, user.id);
    return {
      success: true,
      boardsSynced: boards.length,
      boards,
    };
  }

  @Post('sync-boards')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'Sync external Pinterest boards for the primary account' })
  async syncBoards(@CurrentUser() user: AuthenticatedUser) {
    const accounts = await this.service.listAccounts(user.id);
    if (accounts.length === 0) {
      throw new BadRequestException('No active Pinterest account connected for your user.');
    }
    const boards = await this.service.syncBoards(accounts[0]!.id, user.id);
    return {
      success: true,
      boardsSynced: boards.length,
      boards,
    };
  }

  @Delete('accounts/:id')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'Disconnect an authorized Pinterest account and wipe stored credentials' })
  async disconnectAccount(
    @Param('id') accountId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.disconnect(accountId, user.id);
  }

  @Post('accounts/:id/disconnect')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'Disconnect an authorized Pinterest account (POST alias)' })
  async disconnectAccountPost(
    @Param('id') accountId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.disconnect(accountId, user.id);
  }
}
