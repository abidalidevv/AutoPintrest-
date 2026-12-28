/**
 * Thread-safe round-robin API Key Pool supporting comma/newline/semicolon-separated keys
 * with temporary cooldown backoff on 429 rate-limit or auth failures.
 */
export class ApiKeyPool {
  private keys: string[] = [];
  private cursor = 0;
  private cooldownUntil = new Map<string, number>();

  constructor(rawKeys?: string) {
    this.setKeys(rawKeys || '');
  }

  setKeys(rawKeys: string): void {
    this.keys = (rawKeys || '')
      .split(/[\r\n,;]+/)
      .map((k) => k.trim())
      .filter(Boolean);
    this.cursor = 0;
    this.cooldownUntil.clear();
  }

  get hasKeys(): boolean {
    return this.keys.length > 0;
  }

  get count(): number {
    return this.keys.length;
  }

  get primaryKey(): string {
    return this.keys[0] || '';
  }

  get maskedSummary(): string {
    if (this.keys.length === 0) return '';
    const first = this.keys[0];
    const maskedFirst = first.length <= 6 ? '••••••' : `${first.slice(0, 4)}••••${first.slice(-3)}`;
    return this.keys.length > 1 ? `${maskedFirst} (+${this.keys.length - 1} pooled)` : maskedFirst;
  }

  /**
   * Returns next healthy key in round-robin order, or '' if all keys are currently cooling down.
   */
  nextKey(): string {
    if (this.keys.length === 0) return '';
    const now = Date.now();
    for (let i = 0; i < this.keys.length; i++) {
      const idx = (this.cursor + i) % this.keys.length;
      const candidate = this.keys[idx];
      const until = this.cooldownUntil.get(candidate) || 0;
      if (until <= now) {
        this.cursor = (idx + 1) % this.keys.length;
        return candidate;
      }
    }
    return '';
  }

  /**
   * Returns milliseconds until the earliest cooled key becomes available (0 if any key is healthy or none configured).
   */
  retryAfterMs(): number {
    if (this.keys.length === 0) return 0;
    const now = Date.now();
    let earliest = Number.POSITIVE_INFINITY;
    for (const key of this.keys) {
      const until = this.cooldownUntil.get(key) || 0;
      if (until <= now) return 0;
      if (until < earliest) earliest = until;
    }
    return Number.isFinite(earliest) ? Math.max(0, earliest - now) : 0;
  }

  markRateLimited(key: string, cooldownMs = 60_000): void {
    if (key) {
      this.cooldownUntil.set(key, Date.now() + cooldownMs);
    }
  }
}
