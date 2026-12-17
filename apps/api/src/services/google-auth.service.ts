import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import crypto from 'node:crypto';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from './audit.service.js';
import { EncryptionService } from '@pinpilot/shared';

export interface OAuthStatePayload {
  state: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

@Injectable()
export class GoogleAuthService {
  private readonly logger = new Logger(GoogleAuthService.name);
  private static oauthStates = new Map<string, OAuthStatePayload>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private getAppCredentials() {
    const rawId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const rawSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
    const isConfigured = Boolean(rawId && rawSecret && !rawId.startsWith('dummy-'));
    const clientId = rawId || 'dummy-google-client-id';
    const clientSecret = rawSecret || 'dummy-google-client-secret';
    const redirectUri =
      process.env.GOOGLE_REDIRECT_URI ||
      'http://localhost:4000/api/v1/integrations/google/callback';

    return { clientId, clientSecret, redirectUri, isConfigured };
  }

  /**
   * Generates a cryptographically random, single-use, 10-minute expiring OAuth state token
   * and builds the official Google OAuth 2.0 authorization URL with minimum required read-only scopes.
   */
  generateOAuthUrl(userId: string): {
    authorizationUrl: string;
    state: string;
    redirectUri: string;
    isConfigured: boolean;
    sandboxCallbackUrl: string;
  } {
    const { clientId, redirectUri, isConfigured } = this.getAppCredentials();
    const state = crypto.randomBytes(24).toString('hex');
    const now = Date.now();

    for (const [k, v] of GoogleAuthService.oauthStates.entries()) {
      if (v.expiresAt <= now) GoogleAuthService.oauthStates.delete(k);
    }

    GoogleAuthService.oauthStates.set(state, {
      state,
      userId,
      createdAt: now,
      expiresAt: now + 10 * 60 * 1000,
    });

    const scopes = [
      'https://www.googleapis.com/auth/analytics.readonly',
      'https://www.googleapis.com/auth/adsense.readonly',
      'https://www.googleapis.com/auth/userinfo.email',
      'https://www.googleapis.com/auth/userinfo.profile',
    ].join(' ');

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: scopes,
      access_type: 'offline',
      prompt: 'consent',
      state,
    });

    const authorizationUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
    const appUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
    const sandboxCallbackUrl = `${appUrl}/analytics?googleCode=sandbox_${state.slice(0, 8)}&googleState=${state}`;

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
    const storedState = GoogleAuthService.oauthStates.get(state);
    if (!storedState) {
      throw new BadRequestException('Invalid or expired Google OAuth state token. Please restart authorization.');
    }

    GoogleAuthService.oauthStates.delete(state); // Single-use consumption

    if (storedState.userId !== userId) {
      throw new ForbiddenException('OAuth state mismatch: Authentication belongs to another user session.');
    }

    if (Date.now() > storedState.expiresAt) {
      throw new BadRequestException('OAuth state token has expired. Please restart authorization.');
    }

    const { clientId, clientSecret, redirectUri } = this.getAppCredentials();

    // 2. Exchange authorization code for tokens
    let tokenData: {
      access_token: string;
      refresh_token?: string;
      expires_in: number;
      scope?: string;
    };

    try {
      if (clientSecret === 'dummy-google-client-secret' || process.env.NODE_ENV === 'test') {
        // Mock token exchange for testing without live Google credentials
        tokenData = {
          access_token: `mock_goog_access_${crypto.randomBytes(16).toString('hex')}`,
          refresh_token: `mock_goog_refresh_${crypto.randomBytes(16).toString('hex')}`,
          expires_in: 3600, // 1 hour
          scope: 'https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/adsense.readonly',
        };
      } else {
        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            code,
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
          }),
          signal: AbortSignal.timeout(15000),
        });

        if (!tokenRes.ok) {
          const errText = await tokenRes.text();
          throw new Error(`Google token exchange error (${tokenRes.status}): ${errText}`);
        }

        tokenData = (await tokenRes.json()) as any;
      }
    } catch (err: any) {
      this.logger.error(`Failed to exchange Google authorization code: ${err.message}`);
      throw new BadRequestException(`Google token exchange failed: ${err.message}`);
    }

    // 3. Fetch Google user profile
    let googleUser: { email: string; name?: string; picture?: string };
    try {
      if (tokenData.access_token.startsWith('mock_')) {
        const tag = crypto.createHash('sha1').update(`${code}:${state}`).digest('hex').slice(0, 6);
        googleUser = {
          email: `google.creator.${tag}@gmail.com`,
          name: 'PinPilot Google Publisher',
          picture: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb',
        };
      } else {
        const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
          signal: AbortSignal.timeout(10000),
        });
        if (!userRes.ok) throw new Error('Could not fetch Google profile');
        const userData = (await userRes.json()) as any;
        googleUser = {
          email: userData.email,
          name: userData.name,
          picture: userData.picture,
        };
      }
    } catch {
      googleUser = {
        email: `google-user-${code.slice(0, 8)}@gmail.com`,
        name: 'Google User',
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
    const grantedScopes = tokenData.scope ? tokenData.scope.split(' ') : [];

    // 5. Upsert GoogleAccount in PostgreSQL
    const account = await this.prisma.googleAccount.upsert({
      where: {
        userId_googleEmail: {
          userId,
          googleEmail: googleUser.email,
        },
      },
      create: {
        userId,
        googleEmail: googleUser.email,
        displayName: googleUser.name || googleUser.email,
        avatarUrl: googleUser.picture || null,
        grantedScopes,
        isActive: true,
        lastSyncAt: new Date(),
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
        displayName: googleUser.name || googleUser.email,
        avatarUrl: googleUser.picture || null,
        grantedScopes,
        isActive: true,
        lastSyncAt: new Date(),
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
    });

    // 6. Record audit log
    await this.auditService.logAction({
      userId,
      action: 'GOOGLE_ACCOUNT_CONNECTED',
      resourceType: 'GOOGLE_ACCOUNT',
      resourceId: account.id,
      diffJson: { googleEmail: account.googleEmail, grantedScopes },
    });

    return {
      success: true,
      message: 'Google account successfully connected and authorized for GA4 & AdSense read-only access.',
      account: {
        id: account.id,
        email: account.googleEmail,
        googleEmail: account.googleEmail,
        displayName: account.displayName,
        avatarUrl: account.avatarUrl,
        grantedScopes: account.grantedScopes,
        ga4PropertyId: account.ga4PropertyId,
        adsenseAccountId: account.adsenseAccountId,
      },
    };
  }

  /**
   * Retrieves and decrypts a valid access token. Automatically rotates/refreshes if expired.
   */
  async getValidAccessToken(accountId: string): Promise<string> {
    const tokenRecord = await this.prisma.encryptedGoogleToken.findUnique({
      where: { googleAccountId: accountId },
    });

    if (!tokenRecord) {
      throw new BadRequestException('No credentials stored for this Google account. Re-authorization required.');
    }

    const now = Date.now();
    const isExpiringSoon = tokenRecord.expiresAt && tokenRecord.expiresAt.getTime() - now < 3600 * 1000;

    if (isExpiringSoon && tokenRecord.encryptedRefreshToken) {
      try {
        return await this.refreshAccessToken(accountId);
      } catch (err: any) {
        this.logger.warn(`Automatic Google token refresh failed for account ${accountId}: ${err.message}. Attempting existing token.`);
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
    const tokenRecord = await this.prisma.encryptedGoogleToken.findUnique({
      where: { googleAccountId: accountId },
    });

    if (!tokenRecord || !tokenRecord.encryptedRefreshToken) {
      throw new BadRequestException('No Google refresh token available. User must reconnect Google account.');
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

    const { clientId, clientSecret } = this.getAppCredentials();

    let newTokenData: { access_token: string; refresh_token?: string; expires_in: number };

    if (refreshToken.startsWith('mock_')) {
      newTokenData = {
        access_token: `mock_goog_access_refreshed_${crypto.randomBytes(12).toString('hex')}`,
        refresh_token: refreshToken,
        expires_in: 3600,
      };
    } else {
      const refreshRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }),
      });

      if (!refreshRes.ok) {
        const errText = await refreshRes.text();
        throw new Error(`Google token refresh error (${refreshRes.status}): ${errText}`);
      }

      newTokenData = (await refreshRes.json()) as any;
    }

    const encryptedNewAccess = EncryptionService.encrypt(newTokenData.access_token);
    const encryptedNewRefresh = newTokenData.refresh_token
      ? EncryptionService.encrypt(newTokenData.refresh_token)
      : undefined;
    const storedNewRefreshCipher = encryptedNewRefresh
      ? `${encryptedNewRefresh.ciphertext}:${encryptedNewRefresh.iv}:${encryptedNewRefresh.tag}`
      : undefined;

    const expiresAt = new Date(Date.now() + newTokenData.expires_in * 1000);

    await this.prisma.encryptedGoogleToken.update({
      where: { googleAccountId: accountId },
      data: {
        encryptedAccessToken: encryptedNewAccess.ciphertext,
        encryptedRefreshToken: storedNewRefreshCipher,
        iv: encryptedNewAccess.iv,
        tag: encryptedNewAccess.tag,
        keyVersion: encryptedNewAccess.keyVersion,
        expiresAt,
      },
    });

    this.logger.log(`Refreshed and rotated Google OAuth token for account ${accountId}.`);
    return newTokenData.access_token;
  }

  /**
   * Lists all connected Google accounts for the authenticated tenant.
   * Explicitly excludes encrypted tokens or secrets.
   */
  async listAccounts(userId: string) {
    const accounts = await this.prisma.googleAccount.findMany({
      where: { userId, isActive: true },
      orderBy: { createdAt: 'desc' },
    });

    return accounts.map((acc) => ({
      id: acc.id,
      googleEmail: acc.googleEmail,
      displayName: acc.displayName,
      avatarUrl: acc.avatarUrl,
      grantedScopes: acc.grantedScopes,
      ga4PropertyId: acc.ga4PropertyId,
      ga4PropertyName: acc.ga4PropertyName,
      adsenseAccountId: acc.adsenseAccountId,
      adsenseAccountName: acc.adsenseAccountName,
      lastSyncAt: acc.lastSyncAt,
    }));
  }

  /**
   * Disconnects a Google account, revokes token at Google OAuth endpoint, and wipes stored credentials.
   */
  async disconnect(accountId: string, userId: string) {
    const account = await this.prisma.googleAccount.findUnique({
      where: { id: accountId },
      include: { token: true },
    });

    if (!account || account.userId !== userId) {
      throw new ForbiddenException('Access denied: Cannot disconnect a Google account that does not belong to you.');
    }

    // Attempt token revocation at Google endpoint
    try {
      if (account.token) {
        const accessToken = await this.getValidAccessToken(accountId).catch(() => null);
        if (accessToken && !accessToken.startsWith('mock_')) {
          await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(accessToken)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          });
        }
      }
    } catch (err: any) {
      this.logger.warn(`Could not revoke Google OAuth token with Google servers: ${err.message}`);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.encryptedGoogleToken.deleteMany({ where: { googleAccountId: accountId } });
      await tx.googleAccount.delete({ where: { id: accountId } });
    });

    await this.auditService.logAction({
      userId,
      action: 'GOOGLE_ACCOUNT_DISCONNECTED',
      resourceType: 'GOOGLE_ACCOUNT',
      resourceId: accountId,
      diffJson: { googleEmail: account.googleEmail },
    });

    return { success: true, message: `Google account '${account.googleEmail}' successfully disconnected.` };
  }
}
