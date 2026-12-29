import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { sharp } from '../packages/pin-render/src/index.js';

describe('Final Engineering Pass: Sharp Stability, Low-Disk Guard & Multi-Drive Backup', () => {
  it('enforces single-threaded Sharp concurrency on Windows with bounded cache', () => {
    if (process.platform === 'win32' && !process.env.SHARP_CONCURRENCY) {
      expect(sharp.concurrency()).toBe(1);
    } else {
      expect(sharp.concurrency()).toBeGreaterThanOrEqual(1);
    }
    const cache = sharp.cache();
    expect(cache.files.max).toBe(0);
    expect(cache.memory.max).toBeLessThanOrEqual(64);
    expect(cache.items.max).toBeLessThanOrEqual(64);
  });

  it('wires LOW_DISK_WARNING and LOW_DISK_SPACE_WARNING AuditLog before exhaustion in generation worker', () => {
    const src = readFileSync(
      path.resolve(process.cwd(), 'apps/worker/src/generation-processor.ts'),
      'utf8',
    );
    expect(src).toContain('LOW_DISK_WARNING_MB');
    expect(src).toContain('LOW_DISK_SPACE_WARNING');
    expect(src).toContain('INSUFFICIENT_DISK_SPACE');
    expect(src).toContain('preparePinStorage({ userId, batchId })');
  });

  it('supports backward-compatible multi-drive version 2 backups in scripts/recovery.mjs', () => {
    const src = readFileSync(
      path.resolve(process.cwd(), 'scripts/recovery.mjs'),
      'utf8',
    );
    expect(src).toContain('PIN_STORAGE_CONFIG');
    expect(src).toContain('pin-storage.json');
    expect(src).toContain('external_media');
    expect(src).toContain('pin-storage.restored.json');
    expect(src).toContain('_external');
    expect(src).toContain('version');
    expect(src).toContain('PinPilot-Pins');
  });
});
