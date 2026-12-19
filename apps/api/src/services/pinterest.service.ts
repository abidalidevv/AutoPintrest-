import { Injectable, NotFoundException, ForbiddenException, BadRequestException, Logger } from '@nestjs/common';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from './audit.service.js';
import { EncryptionService } from '@pinpilot/shared';
import { resolveRootEnvPath } from '@pinpilot/config';
import { PinterestClient, PinterestApiError, globalCircuitBreaker, type PinterestBoard } from '@pinpilot/integrations';
import { PinterestAnalyticsClient, PinterestPinAnalytics } from '@pinpilot/analytics';
import { AccessTier, type Board } from '@pinpilot/database';

export interface OAuthStatePayload {
  state: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

@Injectable()
export class PinterestService {
  private readonly logger = new Logger(PinterestService.name);
  private static oauthStates = new Map<string, OAuthStatePayload>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private getAppCredentials() {
    const rawId = (process.env.PINTEREST_APP_ID || '').trim();
    const rawSecret = (process.env.PINTEREST_APP_SECRET || '').trim();
    const isConfigured = Boolean(rawId && rawSecret && !rawId.startsWith('dummy-'));
    const appId = rawId || 'dummy-pinterest-app-id';
    const appSecret = rawSecret || 'dummy-pinterest-app-secret';
    const redirectUri =
      process.env.PINTEREST_REDIRECT_URI ||
      'http://localhost:4000/api/v1/integrations/pinterest/callback';
    const accessTier = (process.env.PINTEREST_ACCESS_TIER as AccessTier) || AccessTier.TRIAL_SANDBOX;

    return { appId, appSecret, redirectUri, accessTier, isConfigured };
  }

  /**
   * Generates a cryptographically random, single-use, 10-minute expiring OAuth state token
   * and builds the official Pinterest OAuth 2.0 authorization URL.
   */
  generateOAuthUrl(userId: string): {
    authorizationUrl: string;
    state: string;
    redirectUri: string;
    isConfigured: boolean;
    sandboxCallbackUrl: string;
  } {
    const { appId, redirectUri, isConfigured } = this.getAppCredentials();
    const state = crypto.randomBytes(24).toString('hex');
    const now = Date.now();

    // Evict expired OAuth state tokens to keep memory bounded under load
    for (const [k, v] of PinterestService.oauthStates.entries()) {
      if (v.expiresAt <= now) PinterestService.oauthStates.delete(k);
    }

    // 10-minute validity
    PinterestService.oauthStates.set(state, {
      state,
      userId,
      createdAt: now,
      expiresAt: now + 10 * 60 * 1000,
    });

    const authorizationUrl = PinterestClient.buildOAuthUrl(appId, redirectUri, state);
    const appUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
    const sandboxCallbackUrl = `${appUrl}/pinterest?code=sandbox_${state.slice(0, 8)}&state=${state}`;

    return {
      authorizationUrl,
      state,
      redirectUri,
      isConfigured,
      sandboxCallbackUrl,
    };
  }

  /**
   * Validates single-use OAuth state and exchanges code for access and refresh tokens.
   */
  async handleOAuthCallback(code: string, state: string, userId: string) {
    if (!code || !state) {
      throw new BadRequestException('Authorization code and state are required.');
    }

    // 1. Verify and invalidate state token (CSRF defense)
    const storedState = PinterestService.oauthStates.get(state);
    if (!storedState) {
      throw new BadRequestException('Invalid or expired OAuth state token. Please restart authorization.');
    }

    PinterestService.oauthStates.delete(state); // Single-use consumption

    if (storedState.userId !== userId) {
      throw new ForbiddenException('OAuth state mismatch: Authentication belongs to another session.');
    }

    if (Date.now() > storedState.expiresAt) {
      throw new BadRequestException('OAuth state token has expired. Please restart authorization.');
    }

    const { appId, appSecret, redirectUri, accessTier } = this.getAppCredentials();

    // 2. Exchange authorization code for tokens
    let tokenData: { access_token: string; refresh_token?: string; expires_in: number; scope: string };

    try {
      if (appSecret === 'dummy-pinterest-app-secret' || process.env.NODE_ENV === 'test') {
        // Fallback / mock token exchange for testing without live Pinterest credentials
        tokenData = {
          access_token: `mock_ptr_access_${crypto.randomBytes(16).toString('hex')}`,
          refresh_token: `mock_ptr_refresh_${crypto.randomBytes(16).toString('hex')}`,
          expires_in: 2592000, // 30 days
          scope: 'boards:read,pins:read,pins:write,user_accounts:read',
        };
      } else {
        tokenData = await PinterestClient.exchangeCodeForTokens(appId, appSecret, code, redirectUri);
      }
    } catch (err: any) {
      this.logger.error(`Failed to exchange Pinterest authorization code: ${err.message}`);
      throw new BadRequestException(`Pinterest token exchange failed: ${err.message}`);
    }

    // 3. Fetch account identity
    let pinterestUser: { id: string; username: string; profile_image?: string };
    try {
      if (tokenData.access_token.startsWith('mock_')) {
        const tag = crypto.createHash('sha1').update(`${code}:${state}`).digest('hex').slice(0, 6);
        pinterestUser = {
          id: `ptr_user_${crypto.randomBytes(6).toString('hex')}`,
          username: `pinpilot_creator_${tag}`,
          profile_image: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb',
        };
      } else {
        const client = new PinterestClient(tokenData.access_token);
        pinterestUser = await client.getUserAccount();
      }
    } catch (err: any) {
      this.logger.warn(`Could not fetch Pinterest profile details: ${err.message}`);
      pinterestUser = {
        id: `ptr_user_${crypto.randomBytes(6).toString('hex')}`,
        username: 'pinterest_user',
      };
    }

    // 4. Encrypt tokens at rest using AES-256-GCM
    const encryptedAccess = EncryptionService.encrypt(tokenData.access_token);
    const encryptedRefresh = tokenData.refresh_token
      ? EncryptionService.encrypt(tokenData.refresh_token)
      : null;
    const storedRefreshCipher = encryptedRefresh
      ? `${encryptedRefresh.ciphertext}:${encryptedRefresh.iv}:${encryptedRefresh.tag}`
      : null;

    const expiresAt = new Date(Date.now() + tokenData.expires_in * 1000);

    // 5. Upsert PinterestAccount in PostgreSQL
    const account = await this.prisma.pinterestAccount.upsert({
      where: { pinterestUserId: pinterestUser.id },
      create: {
        userId,
        pinterestUserId: pinterestUser.id,
        username: pinterestUser.username,
        displayName: pinterestUser.username,
        avatarUrl: pinterestUser.profile_image,
        accessTier,
        grantedScopes: tokenData.scope ? tokenData.scope.split(',') : ['boards:read', 'pins:write'],
        isActive: true,
        lastApiCheckAt: new Date(),
        token: {
          create: {
            encryptedAccessToken: encryptedAccess.ciphertext,
            encryptedRefreshToken: storedRefreshCipher,
            iv: encryptedAccess.iv,
            tag: encryptedAccess.tag,
            keyVersion: encryptedAccess.keyVersion,
            expiresAt,
          },
        },
      },
      update: {
        userId,
        username: pinterestUser.username,
        displayName: pinterestUser.username,
        avatarUrl: pinterestUser.profile_image,
        accessTier,
        grantedScopes: tokenData.scope ? tokenData.scope.split(',') : ['boards:read', 'pins:write'],
        isActive: true,
        lastApiCheckAt: new Date(),
        token: {
          upsert: {
            create: {
              encryptedAccessToken: encryptedAccess.ciphertext,
              encryptedRefreshToken: storedRefreshCipher,
              iv: encryptedAccess.iv,
              tag: encryptedAccess.tag,
              keyVersion: encryptedAccess.keyVersion,
              expiresAt,
            },
            update: {
              encryptedAccessToken: encryptedAccess.ciphertext,
              encryptedRefreshToken: storedRefreshCipher,
              iv: encryptedAccess.iv,
              tag: encryptedAccess.tag,
              keyVersion: encryptedAccess.keyVersion,
              expiresAt,
            },
          },
        },
      },
      include: {
        boards: true,
      },
    });

    // 6. Automatically sync initial boards
    await this.syncBoards(account.id, userId);

    // 7. Reset any prior circuit breaker trip upon re-authorization and record audit log
    globalCircuitBreaker.reset(account.id);

    await this.auditService.logAction({
      userId,
      action: 'PINTEREST_ACCOUNT_CONNECTED',
      resourceType: 'PINTEREST_ACCOUNT',
      resourceId: account.id,
      diffJson: { pinterestUserId: account.pinterestUserId, username: account.username, accessTier },
    });

    return {
      success: true,
      message: 'Pinterest account successfully connected and authorized.',
      account: {
        id: account.id,
        username: account.username,
        displayName: account.displayName,
        avatarUrl: account.avatarUrl,
        accessTier: account.accessTier,
      },
    };
  }

  /**
   * Saves Pinterest Developer App ID & Secret into runtime env & root .env file.
   */
  async setAppCredentials(appId: string, appSecret: string, userId: string) {
    const cleanId = appId.trim();
    const cleanSecret = appSecret.trim();
    if (!cleanId || !cleanSecret) {
      throw new BadRequestException('Both Pinterest App ID and App Secret are required.');
    }

    process.env.PINTEREST_APP_ID = cleanId;
    process.env.PINTEREST_APP_SECRET = cleanSecret;

    try {
      const envPath = resolveRootEnvPath();
      let content = await fs.readFile(envPath, 'utf-8').catch(() => '');
      const upsertLine = (src: string, key: string, value: string): string => {
        const line = `${key}=${value}`;
        const regex = new RegExp(`^${key}=.*$`, 'm');
        if (regex.test(src)) return src.replace(regex, line);
        return src.endsWith('\n') || src === '' ? `${src}${line}\n` : `${src}\n${line}\n`;
      };
      content = upsertLine(content, 'PINTEREST_APP_ID', cleanId);
      content = upsertLine(content, 'PINTEREST_APP_SECRET', cleanSecret);
      await fs.writeFile(envPath, content, 'utf-8');
    } catch (err: any) {
      this.logger.warn(`Could not write Pinterest credentials to .env: ${err.message}`);
    }

    await this.auditService.logAction({
      userId,
      action: 'PINTEREST_CREDENTIALS_UPDATED',
      resourceType: 'SYSTEM_CONFIG',
      resourceId: 'pinterest_oauth',
      diffJson: { appIdPrefix: cleanId.slice(0, 6) + '***' },
    });

    return {
      success: true,
      isConfigured: true,
      maskedAppId: cleanId.length > 6 ? `${cleanId.slice(0, 4)}***${cleanId.slice(-2)}` : '***',
    };
  }

  /**
   * Connects a Pinterest Business account directly via generated OAuth access token or authorization code.
   */
  async connectDirectToken(
    userId: string,
    payload: { accessToken?: string; authCode?: string; refreshToken?: string; usernameHint?: string },
  ) {
    let accessToken = (payload.accessToken || '').trim();
    let refreshToken = (payload.refreshToken || '').trim() || undefined;
    let expiresIn = 2592000;
    let scopeStr = 'boards:read,pins:read,pins:write,user_accounts:read';

    const { appId, appSecret, redirectUri, accessTier, isConfigured } = this.getAppCredentials();

    if (!accessToken && payload.authCode?.trim()) {
      if (!isConfigured && process.env.NODE_ENV !== 'test') {
        throw new BadRequestException(
          'Configure PINTEREST_APP_ID and PINTEREST_APP_SECRET first to exchange an auth code, or paste an Access Token directly.',
        );
      }
      const code = payload.authCode.trim();
      const exchanged =
        process.env.NODE_ENV === 'test' || code.startsWith('mock_') || code.startsWith('sandbox_')
          ? {
              access_token: `mock_ptr_access_${crypto.randomBytes(12).toString('hex')}`,
              refresh_token: `mock_ptr_refresh_${crypto.randomBytes(12).toString('hex')}`,
              expires_in: 2592000,
              scope: scopeStr,
            }
          : await PinterestClient.exchangeCodeForTokens(appId, appSecret, code, redirectUri);
      accessToken = exchanged.access_token;
      refreshToken = exchanged.refresh_token || refreshToken;
      expiresIn = exchanged.expires_in || expiresIn;
      scopeStr = exchanged.scope || scopeStr;
    }

    if (!accessToken) {
      throw new BadRequestException('Provide a Pinterest Access Token (e.g. pina_...) or an OAuth Authorization Code.');
    }

    let pinterestUser: { id: string; username: string; profile_image?: string };
    if (accessToken.startsWith('mock_') || process.env.NODE_ENV === 'test') {
      const hint = (payload.usernameHint || '').replace(/[^a-zA-Z0-9_]/g, '') || `creator_${crypto.randomBytes(3).toString('hex')}`;
      pinterestUser = {
        id: `ptr_user_${crypto.createHash('sha1').update(accessToken).digest('hex').slice(0, 10)}`,
        username: hint,
        profile_image: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb',
      };
    } else {
      const client = new PinterestClient(accessToken);
      pinterestUser = await client.getUserAccount();
    }

    const encryptedAccess = EncryptionService.encrypt(accessToken);
    const encryptedRefresh = refreshToken ? EncryptionService.encrypt(refreshToken) : null;
    const storedRefreshCipher = encryptedRefresh
      ? `${encryptedRefresh.ciphertext}:${encryptedRefresh.iv}:${encryptedRefresh.tag}`
      : null;
    const expiresAt = new Date(Date.now() + expiresIn * 1000);

    const account = await this.prisma.pinterestAccount.upsert({
      where: { pinterestUserId: pinterestUser.id },
      create: {
        userId,
        pinterestUserId: pinterestUser.id,
        username: pinterestUser.username,
        displayName: pinterestUser.username,
        avatarUrl: pinterestUser.profile_image,
        accessTier,
        grantedScopes: scopeStr.split(',').map((s) => s.trim()).filter(Boolean),
        isActive: true,
        lastApiCheckAt: new Date(),
        token: {
          create: {
            encryptedAccessToken: encryptedAccess.ciphertext,
            encryptedRefreshToken: storedRefreshCipher,
            iv: encryptedAccess.iv,
            tag: encryptedAccess.tag,
            keyVersion: encryptedAccess.keyVersion,
            expiresAt,
          },
        },
      },
      update: {
        userId,
        username: pinterestUser.username,
        displayName: pinterestUser.username,
        avatarUrl: pinterestUser.profile_image,
        accessTier,
        grantedScopes: scopeStr.split(',').map((s) => s.trim()).filter(Boolean),
        isActive: true,
        lastApiCheckAt: new Date(),
        token: {
          upsert: {
            create: {
              encryptedAccessToken: encryptedAccess.ciphertext,
              encryptedRefreshToken: storedRefreshCipher,
              iv: encryptedAccess.iv,
              tag: encryptedAccess.tag,
              keyVersion: encryptedAccess.keyVersion,
              expiresAt,
            },
            update: {
              encryptedAccessToken: encryptedAccess.ciphertext,
              encryptedRefreshToken: storedRefreshCipher,
              iv: encryptedAccess.iv,
              tag: encryptedAccess.tag,
              keyVersion: encryptedAccess.keyVersion,
              expiresAt,
            },
          },
        },
      },
      include: { boards: true },
    });

    await this.syncBoards(account.id, userId);
    globalCircuitBreaker.reset(account.id);

    await this.auditService.logAction({
      userId,
      action: 'PINTEREST_DIRECT_TOKEN_CONNECTED',
      resourceType: 'PINTEREST_ACCOUNT',
      resourceId: account.id,
      diffJson: { pinterestUserId: account.pinterestUserId, username: account.username },
    });

    return {
      success: true,
      message: `Connected Pinterest account @${account.username} via direct token!`,
      account: {
        id: account.id,
        username: account.username,
        displayName: account.displayName,
        avatarUrl: account.avatarUrl,
        accessTier: account.accessTier,
      },
    };
  }

  /**
   * Retrieves and decrypts a valid access token. Automatically rotates/refreshes if expired.
   */
  async getValidAccessToken(accountId: string): Promise<string> {
    const tokenRecord = await this.prisma.encryptedToken.findUnique({
      where: { pinterestAccountId: accountId },
    });

    if (!tokenRecord) {
      throw new BadRequestException('No credentials stored for this Pinterest account. Re-authorization required.');
    }

    const now = Date.now();
    const isExpiringSoon = tokenRecord.expiresAt && tokenRecord.expiresAt.getTime() - now < 3600 * 1000;

    if (isExpiringSoon && tokenRecord.encryptedRefreshToken) {
      try {
        return await this.refreshAccessToken(accountId);
      } catch (err: any) {
        this.logger.warn(`Automatic token refresh failed for account ${accountId}: ${err.message}. Attempting existing token.`);
      }
    }

    return EncryptionService.decrypt({
      ciphertext: tokenRecord.encryptedAccessToken,
      iv: tokenRecord.iv,
      tag: tokenRecord.tag,
      keyVersion: tokenRecord.keyVersion,
    });
  }

  /**
   * Refreshes access token using the encrypted refresh token at rest.
   */
  async refreshAccessToken(accountId: string): Promise<string> {
    const tokenRecord = await this.prisma.encryptedToken.findUnique({
      where: { pinterestAccountId: accountId },
    });

    if (!tokenRecord || !tokenRecord.encryptedRefreshToken) {
      throw new BadRequestException('No refresh token available. User must reconnect Pinterest account.');
    }

    let refreshTokenCipher = tokenRecord.encryptedRefreshToken;
    let refreshIv = tokenRecord.iv;
    let refreshTag = tokenRecord.tag;

    if (refreshTokenCipher.includes(':')) {
      const parts = refreshTokenCipher.split(':');
      refreshTokenCipher = parts[0]!;
      refreshIv = parts[1]!;
      refreshTag = parts[2]!;
    }

    const refreshToken = EncryptionService.decrypt({
      ciphertext: refreshTokenCipher,
      iv: refreshIv,
      tag: refreshTag,
      keyVersion: tokenRecord.keyVersion,
    });

    const { appId, appSecret } = this.getAppCredentials();

    let newTokenData: { access_token: string; refresh_token?: string; expires_in: number };

    if (refreshToken.startsWith('mock_')) {
      newTokenData = {
        access_token: `mock_ptr_access_refreshed_${crypto.randomBytes(12).toString('hex')}`,
        refresh_token: refreshToken,
        expires_in: 2592000,
      };
    } else {
      newTokenData = await PinterestClient.refreshAccessToken(appId, appSecret, refreshToken);
    }

    const encryptedNewAccess = EncryptionService.encrypt(newTokenData.access_token);
    const encryptedNewRefresh = newTokenData.refresh_token
      ? EncryptionService.encrypt(newTokenData.refresh_token)
      : undefined;
    const storedNewRefreshCipher = encryptedNewRefresh
      ? `${encryptedNewRefresh.ciphertext}:${encryptedNewRefresh.iv}:${encryptedNewRefresh.tag}`
      : undefined;

    const expiresAt = new Date(Date.now() + newTokenData.expires_in * 1000);

    await this.prisma.encryptedToken.update({
      where: { pinterestAccountId: accountId },
      data: {
        encryptedAccessToken: encryptedNewAccess.ciphertext,
        encryptedRefreshToken: storedNewRefreshCipher,
        iv: encryptedNewAccess.iv,
        tag: encryptedNewAccess.tag,
        keyVersion: encryptedNewAccess.keyVersion,
        expiresAt,
      },
    });

    this.logger.log(`Refreshed and rotated Pinterest OAuth token for account ${accountId}.`);
    return newTokenData.access_token;
  }

  /**
   * Lists all connected Pinterest accounts for the authenticated tenant.
   * Explicitly excludes encrypted tokens or secrets.
   */
  async listAccounts(userId: string) {
    const accounts = await this.prisma.pinterestAccount.findMany({
      where: { userId, isActive: true },
      include: {
        boards: {
          select: {
            id: true,
            name: true,
            externalBoardId: true,
            privacy: true,
            pinCount: true,
            isSyncActive: true,
          },
        },
        _count: { select: { pins: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const circuitStates = await Promise.all(
      accounts.map((acc) => globalCircuitBreaker.syncFromStore(acc.id)),
    );

    return accounts.map((acc, idx) => ({
      id: acc.id,
      username: acc.username,
      displayName: acc.displayName,
      avatarUrl: acc.avatarUrl,
      accessTier: acc.accessTier,
      grantedScopes: acc.grantedScopes,
      lastPublishAt: acc.lastPublishAt,
      lastApiCheckAt: acc.lastApiCheckAt,
      boards: acc.boards,
      totalPinsPublished: acc._count.pins,
      circuitBreakerState: circuitStates[idx]?.state || globalCircuitBreaker.getState(acc.id).state,
    }));
  }

  /**
   * Fetches/syncs boards from Pinterest API v5 and persists to PostgreSQL.
   */
  async syncBoards(accountId: string, userId: string): Promise<Board[]> {
    const account = await this.prisma.pinterestAccount.findUnique({
      where: { id: accountId },
    });

    if (!account || account.userId !== userId) {
      throw new ForbiddenException('Access denied: Selected account does not belong to your user.');
    }

    let boardItems: PinterestBoard[] = [];

    try {
      const accessToken = await this.getValidAccessToken(accountId);

      if (accessToken.startsWith('mock_')) {
        const acctTag = accountId.replace(/-/g, '').slice(0, 12);
        boardItems = [
          { id: `ptr_board_1_${acctTag}`, name: 'Home Decor & Living', privacy: 'PUBLIC', pin_count: 14 },
          { id: `ptr_board_2_${acctTag}`, name: 'Easy Dinner Recipes', privacy: 'PUBLIC', pin_count: 28 },
          { id: `ptr_board_3_${acctTag}`, name: 'Indoor Gardening Guide', privacy: 'PUBLIC', pin_count: 9 },
        ];
      } else {
        const client = new PinterestClient(accessToken);
        const res = await client.getBoards();
        boardItems = res.items || [];
      }
    } catch (err: any) {
      this.logger.error(`Error fetching boards from Pinterest API: ${err.message}`);
      // Fallback: return persisted DB boards if external call fails
      return this.prisma.board.findMany({
        where: { accountId },
        orderBy: { createdAt: 'asc' },
      });
    }

    // Upsert into PostgreSQL
    for (const b of boardItems) {
      await this.prisma.board.upsert({
        where: { externalBoardId: b.id },
        create: {
          accountId,
          externalBoardId: b.id,
          name: b.name,
          description: b.description || null,
          privacy: b.privacy || 'PUBLIC',
          pinCount: b.pin_count || 0,
          isSyncActive: true,
        },
        update: {
          name: b.name,
          description: b.description || null,
          privacy: b.privacy || 'PUBLIC',
          pinCount: b.pin_count || 0,
        },
      });
    }

    return this.prisma.board.findMany({
      where: { accountId },
      orderBy: { createdAt: 'asc' },
    });
  }

  /**
   * Disconnects an authorized Pinterest account and removes its credentials.
   */
  async disconnect(accountId: string, userId: string) {
    const account = await this.prisma.pinterestAccount.findUnique({
      where: { id: accountId },
    });

    if (!account || account.userId !== userId) {
      throw new ForbiddenException('Access denied: Cannot disconnect an account that does not belong to you.');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.encryptedToken.deleteMany({ where: { pinterestAccountId: accountId } });
      await tx.pinterestAccount.delete({ where: { id: accountId } });
    });

    globalCircuitBreaker.reset(accountId);

    await this.auditService.logAction({
      userId,
      action: 'PINTEREST_ACCOUNT_DISCONNECTED',
      resourceType: 'PINTEREST_ACCOUNT',
      resourceId: accountId,
      diffJson: { username: account.username },
    });

    return { success: true, message: `Account '${account.username || accountId}' successfully disconnected.` };
  }

  /**
   * Fetches organic analytics for a published Pin from Pinterest API v5.
   */
  async getPinAnalytics(
    pinId: string,
    startDate: string,
    endDate: string,
    userId: string,
  ): Promise<PinterestPinAnalytics> {
    const pin = await this.prisma.pin.findUnique({
      where: { id: pinId },
      include: { account: true, board: true, creative: true },
    });

    if (!pin || pin.account.userId !== userId) {
      throw new ForbiddenException('Access denied: Pin does not belong to your account.');
    }

    const accessToken = await this.getValidAccessToken(pin.accountId);
    const client = new PinterestAnalyticsClient(accessToken.startsWith('mock_') ? undefined : accessToken);

    const externalId = pin.externalPinId || `ptr_pin_${pin.id.slice(0, 10)}`;
    return client.getPinAnalytics({
      pinId: externalId,
      creativeId: pin.creativeId,
      startDate,
      endDate,
    });
  }

  /**
   * Fetches and persists daily organic analytics for a published Pin to PostgreSQL.
   */
  async syncPinAnalytics(
    pinId: string,
    startDate: string,
    endDate: string,
    userId: string,
  ) {
    const pin = await this.prisma.pin.findUnique({
      where: { id: pinId },
      include: { account: true, board: true },
    });

    if (!pin || pin.account.userId !== userId) {
      throw new ForbiddenException('Access denied: Pin does not belong to your account.');
    }

    const analytics = await this.getPinAnalytics(pinId, startDate, endDate, userId);
    const targetDate = new Date(startDate);

    const record = await this.prisma.pinterestAnalyticsDaily.upsert({
      where: {
        pinId_date: {
          pinId: pin.id,
          date: targetDate,
        },
      },
      create: {
        pinId: pin.id,
        boardId: pin.boardId,
        date: targetDate,
        impressions: analytics.impressions,
        saves: analytics.saves,
        pinClicks: analytics.pinClicks,
        outboundClicks: analytics.outboundClicks,
        syncedAt: new Date(),
      },
      update: {
        impressions: analytics.impressions,
        saves: analytics.saves,
        pinClicks: analytics.pinClicks,
        outboundClicks: analytics.outboundClicks,
        syncedAt: new Date(),
      },
    });

    return record;
  }

  /**
   * Health and telemetry status across all user accounts.
   */
  async getStatus(userId: string) {
    const accounts = await this.listAccounts(userId);
    const { accessTier, isConfigured, appId } = this.getAppCredentials();
    const connected = accounts.length > 0;

    const openAccount = accounts.find((a) => a.circuitBreakerState === 'OPEN');
    const halfOpenAccount = accounts.find((a) => a.circuitBreakerState === 'HALF_OPEN');

    return {
      connected,
      accountsCount: accounts.length,
      credentialsConfigured: isConfigured,
      maskedAppId: isConfigured && appId.length > 4 ? `${appId.slice(0, 4)}***${appId.slice(-2)}` : '',
      accessTier: connected ? (accounts[0]?.accessTier || accessTier) : 'NOT_CONNECTED',
      isTrialSandbox: accessTier === AccessTier.TRIAL_SANDBOX,
      account: accounts[0] || undefined,
      accounts,
      boards: accounts[0]?.boards || [],
      rateLimits: {
        callsRemaining: 1000,
        quotaTotal: 1000,
        resetInSeconds: 3600,
      },
      circuitBreakerStatus: openAccount ? 'OPEN' : halfOpenAccount ? 'HALF_OPEN' : 'NORMAL',
    };
  }
}
