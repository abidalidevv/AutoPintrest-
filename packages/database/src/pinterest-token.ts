import type { PrismaClient, EncryptedToken } from '@prisma/client';

type Resolve = (row: EncryptedToken, renew: boolean) => Promise<{
  token: string;
  replacement?: Pick<EncryptedToken, 'encryptedAccessToken' | 'encryptedRefreshToken' | 'iv' | 'tag' | 'keyVersion' | 'expiresAt'>;
  scopes?: string[];
}>;

// Lock the account first, matching disconnect and reconnect lock order. Recheck
// the token under the lock so parallel workers can reuse the first renewal.
export async function pinterestToken(db: PrismaClient, id: string, resolve: Resolve, force = false) {
  const before = await db.encryptedToken.findUnique({
    where: { pinterestAccountId: id }, select: { encryptedAccessToken: true },
  });
  if (!before) throw new Error('Reconnect Pinterest.');
  const token = await db.$transaction(async tx => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM pinterest_accounts
      WHERE id = ${id} AND is_active = true AND access_tier <> 'RECONNECT_REQUIRED' FOR UPDATE`;
    if (!rows.length) return null;
    const row = await tx.encryptedToken.findUnique({ where: { pinterestAccountId: id } });
    if (!row) return null;
    const renew = before.encryptedAccessToken === row.encryptedAccessToken &&
      (force || !!row.expiresAt && row.expiresAt.getTime() < Date.now() + 60_000);
    if (!renew && row.expiresAt && row.expiresAt.getTime() <= Date.now()) return null;
    const result = await resolve(row, renew).catch(() => null);
    if (!result || !result.token || (renew && !result.replacement)) {
      await tx.pinterestAccount.update({ where: { id }, data: { accessTier: 'RECONNECT_REQUIRED' } });
      return null;
    }
    if (result.replacement) {
      await tx.encryptedToken.update({ where: { id: row.id }, data: result.replacement });
      if (result.scopes) await tx.pinterestAccount.update({ where: { id }, data: { grantedScopes: result.scopes } });
    }
    return result.token;
  }, { maxWait: 10000, timeout: 35000 });
  if (!token) throw new Error('Reconnect Pinterest.');
  return token;
}
