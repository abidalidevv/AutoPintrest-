import crypto from 'crypto';

export interface EncryptedPayload {
  ciphertext: string;
  iv: string;
  tag: string;
  keyVersion: number;
}

export class EncryptionService {
  private static defaultKeyVersion = 1;

  private static getKey(customKey?: string): Buffer {
    const rawKey = customKey || process.env.TOKEN_ENCRYPTION_KEY;
    if (!rawKey) throw new Error('TOKEN_ENCRYPTION_KEY is required.');

    // Ensure 32 bytes (256 bits)
    if (rawKey.length === 64) {
      return Buffer.from(rawKey, 'hex');
    }
    return crypto.createHash('sha256').update(rawKey).digest();
  }

  static encrypt(plaintext: string, customKey?: string, keyVersion = 1): EncryptedPayload {
    const key = this.getKey(customKey);
    // 96-bit (12 bytes) IV standard for AES-GCM
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

    let ciphertext = cipher.update(plaintext, 'utf8', 'hex');
    ciphertext += cipher.final('hex');
    const tag = cipher.getAuthTag().toString('hex');

    return {
      ciphertext,
      iv: iv.toString('hex'),
      tag,
      keyVersion,
    };
  }

  static decrypt(payload: EncryptedPayload, customKey?: string): string {
    const key = this.getKey(customKey);
    const iv = Buffer.from(payload.iv, 'hex');
    const tag = Buffer.from(payload.tag, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);

    decipher.setAuthTag(tag);
    let decrypted = decipher.update(payload.ciphertext, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  }
}
