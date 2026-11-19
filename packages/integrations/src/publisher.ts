import { PinterestClient } from './pinterest/client.js';
import { CircuitBreaker, globalCircuitBreaker } from './circuit-breaker.js';
import { isTransientError, calculateBackoffDelay } from './rate-limiter.js';

export interface PublishRequest {
  creativeId: string;
  accountId: string;
  boardId: string;
  title: string;
  description: string;
  link: string;
  imageUrl: string;
  altText?: string;
  dryRun?: boolean;
  idempotencyKey?: string;
  attempt?: number;
}

export interface PublishResult {
  success: boolean;
  status: 'PUBLISHED' | 'DRY_RUN_READY' | 'RETRYABLE_ERROR' | 'FATAL_ERROR' | 'CIRCUIT_BLOCKED';
  pinId?: string;
  idempotencyKey: string;
  latencyMs: number;
  attempt: number;
  error?: string;
  statusCode?: number;
  retryAfterMs?: number;
}

export class IdempotencyStore {
  private publishedKeys = new Map<string, { pinId: string; status: 'PUBLISHED' | 'DRY_RUN_READY'; timestamp: number }>();

  has(key: string): boolean {
    return this.publishedKeys.has(key);
  }

  get(key: string): { pinId: string; status: 'PUBLISHED' | 'DRY_RUN_READY'; timestamp: number } | undefined {
    return this.publishedKeys.get(key);
  }

  set(key: string, pinId: string, status: 'PUBLISHED' | 'DRY_RUN_READY' = 'PUBLISHED'): void {
    this.publishedKeys.set(key, { pinId, status, timestamp: Date.now() });
  }

  clear(): void {
    this.publishedKeys.clear();
  }
}

export const globalIdempotencyStore = new IdempotencyStore();

export class PinDispatcher {
  constructor(
    private circuitBreaker: CircuitBreaker = globalCircuitBreaker,
    private idempotencyStore: IdempotencyStore = globalIdempotencyStore,
    private pinterestClientFactory?: (token?: string) => PinterestClient
  ) {}

  generateIdempotencyKey(creativeId: string, accountId: string, boardId: string): string {
    return `pinpilot:${accountId}:${boardId}:${creativeId}`;
  }

  async dispatch(
    request: PublishRequest,
    accessToken?: string
  ): Promise<PublishResult> {
    const startTime = Date.now();
    const attempt = request.attempt || 1;
    const idempotencyKey =
      request.idempotencyKey ||
      this.generateIdempotencyKey(request.creativeId, request.accountId, request.boardId);

    // 1. Idempotency Check: Prevent duplicate publishing
    if (this.idempotencyStore.has(idempotencyKey)) {
      const existing = this.idempotencyStore.get(idempotencyKey)!;
      return {
        success: true,
        status: existing.status,
        pinId: existing.pinId,
        idempotencyKey,
        latencyMs: Date.now() - startTime,
        attempt,
      };
    }

    // 2. Circuit Breaker Check
    const circuitCheck = this.circuitBreaker.canExecute(request.accountId);
    if (!circuitCheck.allowed) {
      return {
        success: false,
        status: 'CIRCUIT_BLOCKED',
        idempotencyKey,
        latencyMs: Date.now() - startTime,
        attempt,
        error: circuitCheck.reason || 'Circuit breaker is OPEN.',
        retryAfterMs: circuitCheck.retryAfterMs,
      };
    }

    // 3. Dry-Run Mode: Safe simulation without external network calls
    if (request.dryRun) {
      const syntheticPinId = `pin_dryrun_${request.creativeId.slice(0, 8)}_${Date.now()}`;
      this.idempotencyStore.set(idempotencyKey, syntheticPinId, 'DRY_RUN_READY');
      this.circuitBreaker.recordSuccess(request.accountId);

      return {
        success: true,
        status: 'DRY_RUN_READY',
        pinId: syntheticPinId,
        idempotencyKey,
        latencyMs: Date.now() - startTime,
        attempt,
      };
    }

    // 4. Live Dispatch via Pinterest API v5
    try {
      const client = this.pinterestClientFactory
        ? this.pinterestClientFactory(accessToken)
        : new PinterestClient(accessToken);

      const response = await client.createPin({
        board_id: request.boardId,
        title: request.title,
        description: request.description,
        link: request.link,
        alt_text: request.altText,
        media_source: {
          source_type: 'image_url',
          url: request.imageUrl,
        },
      });

      this.circuitBreaker.recordSuccess(request.accountId);
      this.idempotencyStore.set(idempotencyKey, response.id, 'PUBLISHED');

      return {
        success: true,
        status: 'PUBLISHED',
        pinId: response.id,
        idempotencyKey,
        latencyMs: Date.now() - startTime,
        attempt,
      };
    } catch (err: any) {
      const latencyMs = Date.now() - startTime;
      const errorMessage = err?.message || 'Unknown Pinterest API dispatch error';

      // Parse status code from error string if formatted as 'Pinterest API Error (XXX):'
      const statusMatch = errorMessage.match(/Error \((\d{3})\)/);
      const statusCode = statusMatch ? parseInt(statusMatch[1], 10) : 500;

      // Update circuit breaker
      this.circuitBreaker.recordFailure(statusCode, errorMessage, request.accountId);

      // Check if transient (retryable)
      const transient = isTransientError(statusCode);
      const retryAfterMs = transient
        ? calculateBackoffDelay(attempt, { baseDelayMs: 1000 })
        : undefined;

      return {
        success: false,
        status: transient ? 'RETRYABLE_ERROR' : 'FATAL_ERROR',
        idempotencyKey,
        latencyMs,
        attempt,
        error: errorMessage,
        statusCode,
        retryAfterMs,
      };
    }
  }
}
