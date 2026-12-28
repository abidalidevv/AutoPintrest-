import { assertRuntimeSecrets, allowsLiveDelivery, saveRootSettings, readPrivateSettings } from '../packages/config/src/env.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../apps/api/src/services/auth.service.js';
import { PrismaService } from '../apps/api/src/common/prisma.service.js';
import { AuditService } from '../apps/api/src/services/audit.service.js';
import { PinterestService } from '../apps/api/src/services/pinterest.service.js';
import { OwnerGuard } from '../apps/api/src/guards/auth.guard.js';
import { SettingsService } from '../apps/api/src/services/settings.service.js';
import { SettingsController } from '../apps/api/src/controllers/settings.controller.js';
import { PinterestController } from '../apps/api/src/controllers/pinterest.controller.js';
import { PublishingController } from '../apps/api/src/controllers/publishing.controller.js';
import * as redis from '../apps/api/src/common/redis.service.js';
import { PinterestClient, resolvePinterestToken } from '../packages/integrations/dist/index.js';
import { UserRole, pinterestToken, matchesWebsite } from '../packages/database/src/index.js';
import { EncryptionService } from '../packages/shared/src/crypto.js';

describe('Phase 2 account isolation and recovery', () => {
  const db = new PrismaService();
  const db2 = new PrismaService();
  const auth = new AuthService(db);
  const service = new PinterestService(db, new AuditService(db));
  const other = new PinterestService(db2, new AuditService(db2));
  const email = randomUUID() + '@fixture.invalid';
  const password = randomUUID();
  let uid: string;
  let accountId: string;
  beforeAll(async () => {
    uid = (await auth.registerUser(email, password, 'Disposable fixture', UserRole.OWNER)).id;
    const state = await service.generateOAuthUrl(uid);
    accountId = (await other.handleOAuthCallback('fixture', state.state, uid)).account.id;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  afterAll(async () => {
    if (uid) {
      await db.pinterestOAuthState.deleteMany({ where: { userId: uid } });
      await db.user.deleteMany({ where: { id: uid } });
    }
    await Promise.all([db.$disconnect(), db2.$disconnect()]);
  });

  it('validates runtime secrets and refuses failed or malformed credential writes', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pp-config-'));
    const file = path.join(dir, '.env');
    try {
      vi.stubEnv('PINPILOT_ROOT', dir);
      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('TOKEN_ENCRYPTION_KEY', '');
      expect(() => assertRuntimeSecrets()).toThrow(/secret/i);
      vi.stubEnv('TOKEN_ENCRYPTION_KEY', randomUUID());
      vi.stubEnv('SESSION_SECRET', randomUUID());
      expect(() => assertRuntimeSecrets()).not.toThrow();
      await fs.mkdir(file);
      const before = process.env.PINTEREST_APP_ID;
      await expect(service.setAppCredentials('test-id','private',uid)).rejects.toThrow(/saved/);
      expect(process.env.PINTEREST_APP_ID).toBe(before);
      await fs.rmdir(file);
      await Promise.all([saveRootSettings({ DRY_RUN_DEFAULT: 'true' }), saveRootSettings({ PINTEREST_APP_ID: 'fixture' })]);
      expect(readPrivateSettings()).toMatchObject({ DRY_RUN_DEFAULT: 'true', PINTEREST_APP_ID: 'fixture' });
      await expect(saveRootSettings({ PINTEREST_APP_ID: 'bad\nDRY_RUN_DEFAULT=false' })).rejects.toThrow();
      expect(await allowsLiveDelivery()).toBe(false);
    } finally {
      await fs.unlink(file).catch(() => {});
      await fs.rmdir(dir).catch(() => {});
    }
  });

  it('checks exact destination hosts instead of matching domain substrings', () => {
    const site = 'https://gardencrafted.online';
    expect(matchesWebsite('https://www.gardencrafted.online/roses', site)).toBe(true);
    for (const url of ['https://other.invalid/', 'https://gardencrafted.online.other.invalid/', 'https://u@gardencrafted.online/', 'invalid']) {
      expect(matchesWebsite(url, site)).toBe(false);
    }
  });

  it('rejects editors from shared controls and verifies the route bindings', () => {
    const context = (role: string) => ({ switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }) } as any);
    expect(() => new OwnerGuard().canActivate(context('EDITOR'))).toThrow(/owner/i);
    expect(new OwnerGuard().canActivate(context('OWNER'))).toBe(true);
    for (const target of [SettingsController, PinterestController.prototype.saveCredentials,
      PublishingController.prototype.pauseAll, PublishingController.prototype.resumeAll]) {
      expect(Reflect.getMetadata('__guards__', target)).toContain(OwnerGuard);
    }
  });

  it('excludes provider secrets from Redis even when configured locally', async () => {
    const settings = new SettingsService() as any;
    settings.runtimeConfig.openaiApiKey = randomUUID();
    settings.runtimeConfig.pexelsApiKey = randomUUID();
    vi.stubEnv('NODE_ENV', 'production');
    const set = vi.fn().mockResolvedValue('OK');
    vi.spyOn(redis, 'getSharedRedis').mockResolvedValue({ set } as any);
    await settings.syncToRedis();
    const value = set.mock.calls.find(c => c[0] === 'pinpilot:runtime_settings')![1];
    expect(JSON.parse(value).dryRun).toBeTypeOf('boolean');
    expect(value).not.toMatch(/apikey|accesskey|password|secret/i);
    expect(value).not.toContain(settings.runtimeConfig.pexelsApiKey);
  });

  it('checks deactivation immediately even after another instance authenticated', async () => {
    const { token } = await auth.login(email, password);
    expect((await auth.validateSession(token)).userId).toBe(uid);
    await db2.user.update({ where: { id: uid }, data: { isActive: false } });
    try { await expect(auth.validateSession(token)).rejects.toThrow(/disabled/); }
    finally { await db2.user.update({ where: { id: uid }, data: { isActive: true } }); }
    await new AuthService(db2).revokeSession(token);
    await expect(auth.validateSession(token)).rejects.toThrow(/invalidated/);
  });

  it('consumes denial and mismatched callback states and rejects replay across instances', async () => {
    const { state } = await service.generateOAuthUrl(uid);
    await expect(other.handleOAuthCallback('', state, uid)).rejects.toThrow(/denied/);
    await expect(service.handleOAuthCallback('code', state, uid)).rejects.toThrow(/expired/);
    const next = await service.generateOAuthUrl(uid);
    vi.stubEnv('PINTEREST_REDIRECT_URI', 'https://fixture.invalid/changed');
    await expect(other.handleOAuthCallback('code', next.state, uid)).rejects.toThrow(/expired/);
    vi.unstubAllEnvs();
    await expect(service.handleOAuthCallback('code', next.state, uid)).rejects.toThrow(/expired/);
  });

  it('renews once under a database lock and preserves rotated credentials and lifetime', async () => {
    const old = EncryptionService.encrypt('test-refresh-only');
    const where = { pinterestAccountId: accountId };
    await db.encryptedToken.update({ where, data: {
      expiresAt: new Date(0), encryptedRefreshToken: [old.ciphertext, old.iv, old.tag].join(':'),
    } });
    vi.stubEnv('PINTEREST_APP_ID', 'fixture');
    vi.stubEnv('PINTEREST_APP_SECRET', 'fixture');
    const now = Date.now();
    const renew = vi.spyOn(PinterestClient, 'refreshAccessToken').mockResolvedValue({
      access_token: 'new-access', refresh_token: 'next-refresh', expires_in: 7200, scope: 'boards:read pins:write', token_type: 'bearer',
    });
    const result = await Promise.all([
      service.getValidAccessToken(accountId), pinterestToken(db2, accountId, resolvePinterestToken),
    ]);
    expect(result).toEqual(['new-access', 'new-access']);
    expect(renew).toHaveBeenCalledTimes(1);
    const stored = await db.encryptedToken.findUniqueOrThrow({ where });
    expect(stored.expiresAt!.getTime() - now).toBeGreaterThanOrEqual(7200000);
    expect(stored.expiresAt!.getTime() - now).toBeLessThan(7210000);
    const [ciphertext, iv, tag] = stored.encryptedRefreshToken!.split(':');
    expect(EncryptionService.decrypt({ ciphertext: ciphertext!, iv: iv!, tag: tag!, keyVersion: stored.keyVersion })).toBe('next-refresh');
  });

  it('keeps prior boards after page two fails and retires missing boards after all three pages succeed', async () => {
    const pages = vi.fn().mockResolvedValueOnce(Response.json({ items: [{ id: 'tmp', name: 'tmp' }], bookmark: 'x' }))
      .mockResolvedValueOnce(new Response('', { status: 503 }));
    vi.stubGlobal('fetch', pages);
    vi.spyOn(service, 'getValidAccessToken').mockResolvedValue('test-only');
    const active = () => db.board.count({ where: { accountId, isSyncActive: true } });
    const before = await active();
    const previous = (await service.listAccounts(uid))[0]!.lastBoardSyncAt;
    await expect(service.syncBoards(accountId, uid)).rejects.toThrow(/stale/i);
    expect(await active()).toBe(before);
    expect((await service.listAccounts(uid))[0]).toMatchObject({ boardsStale: true, lastBoardSyncAt: previous });
    for (const i of [1, 2, 3]) pages.mockResolvedValueOnce(Response.json({
      items: [{ id: uid + i, name: 'Fixture ' + i }], bookmark: i === 3 ? null : 'cursor-' + i,
    }));
    const boards = await service.syncBoards(accountId, uid);
    expect(boards.map(b => b.externalBoardId).sort()).toEqual([uid + 1, uid + 2, uid + 3]);
    expect(pages.mock.calls[4][0]).toContain('bookmark=cursor-2');
    expect((await service.listAccounts(uid))[0]!.boardsStale).toBe(false);
    expect(await db.board.count({ where: { accountId, isSyncActive: false } })).toBe(before);
  });

  it('does not reuse an expired token or make repeated refresh requests on failure', async () => {
    vi.stubEnv('PINTEREST_APP_ID', 'fixture');
    vi.stubEnv('PINTEREST_APP_SECRET', 'fixture');
    await db.encryptedToken.update({ where: { pinterestAccountId: accountId }, data: { expiresAt: new Date(0) } });
    const renew = vi.spyOn(PinterestClient, 'refreshAccessToken').mockRejectedValue(new Error('denied'));
    const results = await Promise.allSettled([service.getValidAccessToken(accountId), other.getValidAccessToken(accountId)]);
    expect(results.every(r => r.status === 'rejected')).toBe(true);
    expect(renew).toHaveBeenCalledTimes(1);
    expect((await service.listAccounts(uid))[0]!.connectionState).toBe('RECONNECT_REQUIRED');
  });
});
