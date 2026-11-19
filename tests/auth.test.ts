import { describe, it, expect } from 'vitest';
import * as argon2 from 'argon2';

describe('Authentication & Argon2id Password Hashing', () => {
  it('hashes password with Argon2id and verifies valid credentials', async () => {
    const rawPassword = 'OwnerSecret2026!Secure';
    const hash = await argon2.hash(rawPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    expect(hash).toContain('$argon2id$');
    const isValid = await argon2.verify(hash, rawPassword);
    expect(isValid).toBe(true);
  });

  it('rejects incorrect passwords', async () => {
    const rawPassword = 'OwnerSecret2026!Secure';
    const hash = await argon2.hash(rawPassword);

    const isInvalid = await argon2.verify(hash, 'WrongPassword123');
    expect(isInvalid).toBe(false);
  });
});
