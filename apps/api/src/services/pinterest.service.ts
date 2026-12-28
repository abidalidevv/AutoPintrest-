import { Injectable, NotFoundException, ForbiddenException, BadRequestException, Logger } from '@nestjs/common';
import crypto from 'node:crypto';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from './audit.service.js';
import { EncryptionService } from '@pinpilot/shared';
import { saveRootSettings } from '@pinpilot/config';
import { resolvePinterestToken, PinterestClient, PinterestApiError, globalCircuitBreaker, type PinterestBoard } from '@pinpilot/integrations';
import { PinterestAnalyticsClient, PinterestPinAnalytics } from '@pinpilot/analytics';
import { pinterestToken, AccessTier, type Board } from '@pinpilot/database';


@Injectable()
export class PinterestService {
  private readonly logger = new Logger(PinterestService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) { }

  private getAppCredentials() {
    const rawId = (process.env.PINTEREST_APP_ID || '').trim();
    const rawSecret = (process.env.PINTEREST_APP_SECRET || '').trim();
    const isConfigured = Boolean(rawId && rawSecret && !rawId.startsWith('dummy-') && !rawSecret.startsWith('dummy-'));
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
  async generateOAuthUrl(userId: string) {
    const { appId, redirectUri, isConfigured } = this.getAppCredentials();
    const state = crypto.randomBytes(24).toString('hex');
    const now = Date.now();

    await this.prisma.pinterestOAuthState.deleteMany({ where: { expiresAt: { lte: new Date(now) } } });
    await this.prisma.pinterestOAuthState.create({
      data: {
        digest: crypto.createHash('sha256').update(state).digest('hex'),
        userId, clientId: appId, redirectUri, expiresAt: new Date(now + 600000),
      }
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
    if (!state) throw new BadRequestException('OAuth state is required.');
    const { appId, appSecret, redirectUri, accessTier, isConfigured } = this.getAppCredentials();
    const digest = crypto.createHash('sha256').update(state).digest('hex');
    const stored = await this.prisma.pinterestOAuthState.findUnique({ where: { digest } });
    if (stored && stored.userId !== userId) throw new ForbiddenException('OAuth state mismatch.');
    const used = await this.prisma.pinterestOAuthState.deleteMany({ where: { digest, userId } });
    if (!stored || used.count !== 1 || stored.expiresAt <= new Date() ||
      stored.redirectUri !== redirectUri || stored.clientId !== appId) {
      throw new BadRequestException('Invalid or expired OAuth state token. Please restart authorization.');
    }
    if (!code) throw new BadRequestException('Authorization denied. Restart the connection.');
    if (!isConfigured && process.env.NODE_ENV !== 'test' && code !== 'sandbox_' + state.slice(0, 8)) {
      throw new BadRequestException('Configure Pinterest before authorizing.');
    }

    // 2. Exchange authorization code for tokens
    let tokenData: { access_token: string; refresh_token?: string; expires_in: number; scope: string };

    try {
      if (!isConfigured || process.env.NODE_ENV === 'test') {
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
      throw new BadRequestException('Pinterest token exchange failed. Restart authorization.');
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
      throw new BadRequestException('Unable to verify Pinterest account identity.');
    }
    if (!pinterestUser.id || !tokenData.access_token || !Number.isFinite(tokenData.expires_in) || tokenData.expires_in <= 0) {
      throw new BadRequestException('Incomplete Pinterest authorization.');
    }

    const encryptedAccess = EncryptionService.encrypt(tokenData.access_token);
    const encryptedRefresh = tokenData.refresh_token
      ? EncryptionService.encrypt(tokenData.refresh_token)
      : null;
    const storedRefreshCipher = encryptedRefresh
      ? `${encryptedRefresh.ciphertext}:${encryptedRefresh.iv}:${encryptedRefresh.tag}`
      : null;

    const expiresAt = new Date(Date.now() + tokenData.expires_in * 1000);

    // 5. Upsert PinterestAccount in PostgreSQL
    const linked = await this.prisma.pinterestAccount.findUnique({
      where: { pinterestUserId: pinterestUser.id }, select: { userId: true },
    });
    if (linked && linked.userId !== userId) {
      throw new ForbiddenException('This Pinterest identity is associated with another workspace.');
    }
    const account = await this.prisma.pinterestAccount.upsert({
      where: { pinterestUserId: pinterestUser.id, userId },
      create: {
        userId,
        pinterestUserId: pinterestUser.id,
        username: pinterestUser.username,
        displayName: pinterestUser.username,
        avatarUrl: pinterestUser.profile_image,
        accessTier,
        simulated: tokenData.access_token.startsWith('mock_'),
        grantedScopes: (tokenData.scope || '').split(/[,\s]+/).filter(Boolean),
        lastBoardSyncAt: null, boardSyncFailedAt: null,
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
        username: pinterestUser.username,
        displayName: pinterestUser.username,
        avatarUrl: pinterestUser.profile_image,
        accessTier,
        simulated: tokenData.access_token.startsWith('mock_'),
        grantedScopes: (tokenData.scope || '').split(/[,\s]+/).filter(Boolean),
        lastBoardSyncAt: null, boardSyncFailedAt: null,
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
    const boardsSynced = await this.syncBoards(account.id, userId).then(() => true, () => false);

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
      message: boardsSynced ? 'Pinterest account connected.' : 'Account saved. Retry board sync.',
      boardsSynced,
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

    try {
      await saveRootSettings({ PINTEREST_APP_ID: cleanId, PINTEREST_APP_SECRET: cleanSecret });
    } catch {
      throw new BadRequestException('App credentials could not be saved. Check local file permissions.');
    }
    process.env.PINTEREST_APP_ID = cleanId;
    process.env.PINTEREST_APP_SECRET = cleanSecret;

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
    if (payload.authCode) throw new BadRequestException('Use Connect Pinterest to complete OAuth with its one-use state.');
    const accessToken = payload.accessToken?.trim();
    if (!accessToken) throw new BadRequestException('Pinterest access token required.');
    const refreshToken = payload.refreshToken?.trim();
    const { accessTier } = this.getAppCredentials();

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
      try {
        pinterestUser = await client.getUserAccount();
      } catch {
        throw new BadRequestException('Could not verify Pinterest identity. Check token and profile permission.');
      }
    }

    if (!pinterestUser.id) throw new BadRequestException('Pinterest did not verify this identity.');
    const encryptedAccess = EncryptionService.encrypt(accessToken);
    const encryptedRefresh = refreshToken ? EncryptionService.encrypt(refreshToken) : null;
    const storedRefreshCipher = encryptedRefresh
      ? `${encryptedRefresh.ciphertext}:${encryptedRefresh.iv}:${encryptedRefresh.tag}`
      : null;
    const expiresAt = null;

    const linked = await this.prisma.pinterestAccount.findUnique({
      where: { pinterestUserId: pinterestUser.id }, select: { userId: true },
    });
    if (linked && linked.userId !== userId) {
      throw new ForbiddenException('This Pinterest identity is associated with another workspace.');
    }
    const account = await this.prisma.pinterestAccount.upsert({
      where: { pinterestUserId: pinterestUser.id, userId },
      create: {
        userId,
        pinterestUserId: pinterestUser.id,
        username: pinterestUser.username,
        displayName: pinterestUser.username,
        avatarUrl: pinterestUser.profile_image,
        accessTier,
        simulated: accessToken.startsWith('mock_') || process.env.NODE_ENV === 'test',
        grantedScopes: [],
        lastBoardSyncAt: null, boardSyncFailedAt: null,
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
        username: pinterestUser.username,
        displayName: pinterestUser.username,
        avatarUrl: pinterestUser.profile_image,
        accessTier,
        simulated: accessToken.startsWith('mock_') || process.env.NODE_ENV === 'test',
        grantedScopes: [],
        lastBoardSyncAt: null, boardSyncFailedAt: null,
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

    const boardsSynced = await this.syncBoards(account.id, userId).then(() => true, () => false);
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
      message: boardsSynced ? 'Direct token saved. Publishing requires verified OAuth permission.' : 'Token saved. Retry board sync.',
      boardsSynced,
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
    return this.resolveToken(accountId, false);
  }

  async refreshAccessToken(accountId: string): Promise<string> {
    return this.resolveToken(accountId, true);
  }

  private async resolveToken(id: string, force: boolean) {
    try {
      return await pinterestToken(this.prisma, id, resolvePinterestToken, force);
    } catch {
      throw new BadRequestException('Reconnect Pinterest before continuing.');
    }
  }

  async listAccounts(userId: string) {
    const accounts = await this.prisma.pinterestAccount.findMany({
      where: { userId, isActive: true },
      include: {
        token: { select: { expiresAt: true } },
        boards: {
          where: { isSyncActive: true },
          select: {
            id: true,
            name: true,
            externalBoardId: true,
            privacy: true,
            pinCount: true,
            isSyncActive: true,
          },
        },
        _count: { select: { pins: { where: { status: 'PUBLISHED', externalPinId: { not: null }, NOT: { externalPinId: { startsWith: 'mock' } } } } } },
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
      lastBoardSyncAt: acc.lastBoardSyncAt,
      boardsStale: !acc.lastBoardSyncAt || !!acc.boardSyncFailedAt,
      expiresAt: acc.token?.expiresAt ?? null,
      connectionState: !acc.token || acc.accessTier === 'RECONNECT_REQUIRED' || acc.simulated == null ? 'RECONNECT_REQUIRED'
        : acc.simulated ? 'SIMULATED'
          : acc.token.expiresAt && acc.token.expiresAt <= new Date() ? 'EXPIRED'
            : !acc.grantedScopes.includes('pins:write') ? 'SCOPE_UNVERIFIED'
              : 'AUTHORIZED',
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

    if (!account.isActive) throw new BadRequestException('Reconnect the account before syncing boards.');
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
      return await this.prisma.$transaction(async tx => {
        // A failed page or a concurrent reconnect must never retire cached boards.
        await tx.pinterestAccount.update({
          where: { id: accountId, userId, isActive: true, updatedAt: account.updatedAt },
          data: { lastBoardSyncAt: new Date(), boardSyncFailedAt: null },
        });
        for (const b of boardItems) {
          const details = {
            name: b.name, description: b.description || null,
            privacy: b.privacy || 'PUBLIC', pinCount: b.pin_count ?? 0, isSyncActive: true
          };
          await tx.board.upsert({
            where: { externalBoardId: b.id, accountId },
            create: { accountId, externalBoardId: b.id, ...details },
            update: details,
          });
        }
        await tx.board.updateMany({
          where: { accountId, externalBoardId: { notIn: boardItems.map(b => b.id) } },
          data: { isSyncActive: false },
        });
        return tx.board.findMany({ where: { accountId, isSyncActive: true }, orderBy: { createdAt: 'asc' } });
      }, { timeout: 30000 });
    } catch {
      await this.prisma.pinterestAccount.updateMany({
        where: { id: accountId, userId, updatedAt: account.updatedAt }, data: { boardSyncFailedAt: new Date() },
      });
      throw new BadRequestException('Board sync incomplete. Cached boards are stale. Retry before scheduling.');
    }
  }

  async disconnectPreview(accountId: string, userId: string) {
    const account = await this.prisma.pinterestAccount.findFirst({
      where: { id: accountId, userId },
      select: { isActive: true, _count: { select: { boards: true, pins: true } } },
    });
    if (!account) throw new ForbiddenException('Pinterest account unavailable.');
    const pendingJobs = await this.prisma.scheduledJob.count({
      where: { pin: { accountId }, status: { in: ['PENDING', 'LOCKED'] } },
    });
    return { ...account._count, pendingJobs, isActive: account.isActive };
  }

  // Local disconnection is reversible by authorizing the same external identity.
  // Never delete the account row here. Its foreign keys own historical receipts.
  async disconnect(accountId: string, userId: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const account = await tx.pinterestAccount.findFirst({
        where: { id: accountId, userId }, select: { id: true },
      });
      if (!account) throw new ForbiddenException('Pinterest account unavailable.');

      await tx.pinterestAccount.update({
        where: { id: accountId, userId },
        data: { isActive: false, accessTier: AccessTier.NOT_CONNECTED, grantedScopes: [] },
      });
      await tx.encryptedToken.deleteMany({ where: { pinterestAccountId: accountId } });
      const queued = await tx.pin.updateMany({
        where: { accountId, status: { in: ['SCHEDULED', 'RETRY_WAIT', 'RATE_LIMITED', 'AUTH_REQUIRED'] } },
        data: { status: 'CANCELLED', lastError: 'Account disconnected. Schedule again after reconnecting.' },
      });
      // A request already sent to Pinterest cannot be recalled. Never retry it blindly.
      const uncertain = await tx.pin.updateMany({
        where: { accountId, status: 'PROCESSING' },
        data: { status: 'NEEDS_ATTENTION', lastError: 'Disconnected during dispatch. Check the remote receipt.' },
      });
      const jobs = await tx.scheduledJob.updateMany({
        where: { pin: { accountId }, status: { in: ['PENDING', 'LOCKED'] } },
        data: { status: 'CANCELLED', lockedAt: null, lockedBy: null },
      });
      const counts = { cancelledPins: queued.count, cancelledJobs: jobs.count, checkReceipts: uncertain.count };
      await tx.auditLog.create({
        data: {
          userId, action: 'PINTEREST_ACCOUNT_DISCONNECTED', resourceType: 'PINTEREST_ACCOUNT',
          resourceId: accountId, diffJson: counts,
        }
      });
      return counts;
    });
    globalCircuitBreaker.reset(accountId);
    return { success: true, message: 'Disconnected locally. Publishing history retained.', ...result };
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

    const externalId = pin.externalPinId;
    if (pin.status !== 'PUBLISHED' || !externalId || externalId.startsWith('mock')) {
      throw new BadRequestException('A confirmed Pinterest receipt is required for analytics.');
    }
    const accessToken = await this.getValidAccessToken(pin.accountId);
    const client = new PinterestAnalyticsClient(accessToken);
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
    const buckets =
      analytics.daily && analytics.daily.length > 0
        ? analytics.daily
        : [
          {
            date: startDate,
            impressions: analytics.impressions,
            saves: analytics.saves,
            pinClicks: analytics.pinClicks,
            outboundClicks: analytics.outboundClicks,
          },
        ];

    let lastRecord: any = null;
    for (const day of buckets) {
      const targetDate = new Date(day.date);
      lastRecord = await this.prisma.pinterestAnalyticsDaily.upsert({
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
          impressions: day.impressions,
          saves: day.saves,
          pinClicks: day.pinClicks,
          outboundClicks: day.outboundClicks,
          syncedAt: new Date(),
        },
        update: {
          impressions: day.impressions,
          saves: day.saves,
          pinClicks: day.pinClicks,
          outboundClicks: day.outboundClicks,
          syncedAt: new Date(),
        },
      });
    }

    return lastRecord;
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
        callsRemaining: null, quotaTotal: null, resetInSeconds: null,
      },
      circuitBreakerStatus: openAccount ? 'OPEN' : halfOpenAccount ? 'HALF_OPEN' : 'NORMAL',
    };
  }
}
