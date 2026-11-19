export interface BackoffOptions {
  baseDelayMs?: number; // Default: 1000ms
  maxDelayMs?: number; // Default: 60,000ms
  retryAfterHeader?: string | number | null;
  jitter?: boolean; // Default: true
}

export function isTransientError(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 504);
}

export function isPermanentError(status: number): boolean {
  return status >= 400 && status < 500 && status !== 429;
}

export function calculateBackoffDelay(
  attempt: number,
  options: BackoffOptions = {}
): number {
  const {
    baseDelayMs = 1000,
    maxDelayMs = 60000,
    retryAfterHeader,
    jitter = true,
  } = options;

  // 1. Honor explicit Retry-After header if present
  if (retryAfterHeader !== undefined && retryAfterHeader !== null) {
    if (typeof retryAfterHeader === 'number') {
      return Math.min(Math.max(0, retryAfterHeader * 1000), maxDelayMs);
    }

    const numericSeconds = parseInt(retryAfterHeader, 10);
    if (!Number.isNaN(numericSeconds)) {
      return Math.min(Math.max(0, numericSeconds * 1000), maxDelayMs);
    }

    // Try parsing as HTTP-date (e.g. "Wed, 21 Oct 2026 07:28:00 GMT")
    const dateMs = Date.parse(retryAfterHeader);
    if (!Number.isNaN(dateMs)) {
      const diffMs = dateMs - Date.now();
      return Math.min(Math.max(0, diffMs), maxDelayMs);
    }
  }

  // 2. Exponential backoff: baseDelay * 2^(attempt - 1)
  const safeAttempt = Math.max(1, attempt);
  const rawDelay = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, safeAttempt - 1));

  if (!jitter) {
    return rawDelay;
  }

  // 3. Full jitter between 50% and 100% of calculated exponential delay
  const factor = 0.5 + Math.random() * 0.5;
  return Math.floor(rawDelay * factor);
}
