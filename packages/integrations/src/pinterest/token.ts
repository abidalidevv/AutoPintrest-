import crypto from 'node:crypto';
import { EncryptionService } from '@pinpilot/shared';
import { readPrivateSettings } from '@pinpilot/config';
import { PinterestClient } from './client.js';

export async function resolvePinterestToken(row: {
  encryptedAccessToken: string; encryptedRefreshToken: string | null;
  iv: string; tag: string; keyVersion: number;
}, renew: boolean) {
  const { iv, tag, keyVersion } = row;
  if (!renew) return { token: EncryptionService.decrypt({ ciphertext: row.encryptedAccessToken, iv, tag, keyVersion }) };
  if (!row.encryptedRefreshToken) throw new Error('Reconnect Pinterest.');
  const parts = row.encryptedRefreshToken.split(':');
  if (![1, 3].includes(parts.length)) throw new Error('Invalid refresh record.');
  const refresh = EncryptionService.decrypt({
    ciphertext: parts[0]!, iv: parts[1] ?? iv, tag: parts[2] ?? tag, keyVersion,
  });
  const settings = readPrivateSettings();
  const id = settings.PINTEREST_APP_ID?.trim() || process.env.PINTEREST_APP_ID?.trim();
  const secret = settings.PINTEREST_APP_SECRET?.trim() || process.env.PINTEREST_APP_SECRET?.trim();
  const mock = refresh.startsWith('mock_');
  if (!mock && (!id || !secret)) throw new Error('Configure Pinterest credentials.');
  const result = mock
    ? { access_token: 'mock_ptr_access_refreshed_' + crypto.randomUUID(), expires_in: 2592000, refresh_token: refresh, scope: undefined }
    : await PinterestClient.refreshAccessToken(id!, secret!, refresh);
  if (!result.access_token || !Number.isFinite(result.expires_in) || result.expires_in <= 0) {
    throw new Error('Incomplete refresh response.');
  }
  const access = EncryptionService.encrypt(result.access_token);
  const next = EncryptionService.encrypt(result.refresh_token || refresh);
  return {
    token: result.access_token, scopes: result.scope?.split(/[,\s]+/).filter(Boolean),
    replacement: {
      encryptedAccessToken: access.ciphertext, encryptedRefreshToken: [next.ciphertext,next.iv,next.tag].join(':'),
      iv: access.iv, tag: access.tag, keyVersion: access.keyVersion,
      expiresAt: new Date(Date.now() + result.expires_in * 1000),
    },
  };
}
