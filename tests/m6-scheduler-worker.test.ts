import { describe, it, expect, beforeEach } from 'vitest';
import {
  SlotPlanner,
  ScheduledPinSlot,
  CircuitBreaker,
  isTransientError,
  isPermanentError,
  calculateBackoffDelay,
  PinDispatcher,
  IdempotencyStore,
  JobReconciler,
  RecoverableJob,
} from '../packages/integrations/src/index.js';

describe('Milestone M6: Publishing Scheduler, Circuit Breaker & Background Worker', () => {
  describe('Smart Slot Planner & 24h Spacing Buffer', () => {
    const accountId = 'acc_pin_01';
    const boardId = 'board_recipes_01';
    const destinationUrl = 'https://deliciouseats.com/healthy-pasta-salad';

    it('enforces 24-hour minimum spacing buffer between identical destination URLs', () => {
      const scheduledTime = new Date('2026-11-20T10:00:00Z');
      const existingSlots: ScheduledPinSlot[] = [
        {
          id: 'slot_1',
          accountId,
          boardId,
          destinationUrl,
          scheduledTime,
        },
      ];

      // Try scheduling same URL only 4 hours later (violates 24h buffer)
      const candidateTime = new Date('2026-11-20T14:00:00Z');
      const validation = SlotPlanner.validateSlot(
        candidateTime,
        destinationUrl,
        accountId,
        boardId,
        existingSlots,
        { startHourUtc: 9, endHourUtc: 21, urlSpacingBufferHours: 24 }
      );

      expect(validation.valid).toBe(false);
      expect(validation.reason).toContain('Identical destination URL was scheduled within 24 hours');
      expect(validation.earliestSuggestedTime?.toISOString()).toBe('2026-11-21T10:00:00.000Z');
    });

    it('allows scheduling identical URL once 24-hour buffer has passed', () => {
      const scheduledTime = new Date('2026-11-20T10:00:00Z');
      const existingSlots: ScheduledPinSlot[] = [
        {
          id: 'slot_1',
          accountId,
          boardId,
          destinationUrl,
          scheduledTime,
        },
      ];

      // Exactly 25 hours later
      const candidateTime = new Date('2026-11-21T11:00:00Z');
      const validation = SlotPlanner.validateSlot(
        candidateTime,
        destinationUrl,
        accountId,
        boardId,
        existingSlots,
        { startHourUtc: 9, endHourUtc: 21, urlSpacingBufferHours: 24 }
      );

      expect(validation.valid).toBe(true);
    });

    it('rejects candidate slots outside configured daily posting window', () => {
      const outsideWindowTime = new Date('2026-11-20T03:00:00Z'); // 3 AM UTC
      const validation = SlotPlanner.validateSlot(
        outsideWindowTime,
        'https://deliciouseats.com/smoothie-bowl',
        accountId,
        boardId,
        [],
        { startHourUtc: 9, endHourUtc: 21 }
      );

      expect(validation.valid).toBe(false);
      expect(validation.reason).toContain('outside allowed posting window');
    });

    it('finds next available valid slot respecting posting window and URL buffers', () => {
      const baseTime = new Date('2026-11-20T10:00:00Z');
      const existingSlots: ScheduledPinSlot[] = [
        {
          id: 'slot_1',
          accountId,
          boardId,
          destinationUrl,
          scheduledTime: baseTime,
        },
      ];

      // Request next slot starting from same day 11:00 UTC
      const nextSlot = SlotPlanner.findNextAvailableSlot(
        new Date('2026-11-20T11:00:00Z'),
        destinationUrl,
        accountId,
        boardId,
        existingSlots,
        { startHourUtc: 9, endHourUtc: 21, urlSpacingBufferHours: 24 }
      );

      // Must roll forward at least 24h to 2026-11-21 10:00:00Z or later within posting window
      expect(nextSlot.getTime()).toBeGreaterThanOrEqual(new Date('2026-11-21T10:00:00Z').getTime());
      expect(nextSlot.getUTCHours()).toBeGreaterThanOrEqual(9);
      expect(nextSlot.getUTCHours()).toBeLessThan(21);
    });

    it('enforces account warm-up limits based on age', () => {
      const freshAccountDate = new Date('2026-11-18T00:00:00Z');
      const day2Date = new Date('2026-11-20T12:00:00Z');
      const limitDay2 = SlotPlanner.getWarmUpDailyLimit(freshAccountDate, day2Date);
      expect(limitDay2).toBe(5); // <= 3 days = 5 pins/day

      const day6Date = new Date('2026-11-24T12:00:00Z');
      const limitDay6 = SlotPlanner.getWarmUpDailyLimit(freshAccountDate, day6Date);
      expect(limitDay6).toBe(10); // 4-7 days = 10 pins/day

      const day20Date = new Date('2026-12-08T12:00:00Z');
      const limitDay20 = SlotPlanner.getWarmUpDailyLimit(freshAccountDate, day20Date);
      expect(limitDay20).toBe(25); // 15+ days = 25 pins/day
    });
  });

  describe('Circuit Breaker & Backoff Resilience', () => {
    let circuitBreaker: CircuitBreaker;

    beforeEach(() => {
      circuitBreaker = new CircuitBreaker({ failureThreshold: 3, cooldownPeriodMs: 5000 });
    });

    it('remains CLOSED and allows execution when failures are below threshold', () => {
      expect(circuitBreaker.canExecute('account_1').allowed).toBe(true);

      circuitBreaker.recordFailure(500, 'Server error', 'account_1');
      circuitBreaker.recordFailure(502, 'Bad gateway', 'account_1');

      expect(circuitBreaker.getState('account_1').state).toBe('CLOSED');
      expect(circuitBreaker.canExecute('account_1').allowed).toBe(true);
    });

    it('trips to OPEN state after 3 consecutive failures', () => {
      circuitBreaker.recordFailure(500, 'Server error 1', 'account_1');
      circuitBreaker.recordFailure(500, 'Server error 2', 'account_1');
      circuitBreaker.recordFailure(503, 'Service unavailable 3', 'account_1');

      const status = circuitBreaker.getState('account_1');
      expect(status.state).toBe('OPEN');
      expect(status.consecutiveFailures).toBe(3);

      const check = circuitBreaker.canExecute('account_1');
      expect(check.allowed).toBe(false);
      expect(check.reason).toContain('Circuit breaker is OPEN');
    });

    it('instantly trips to OPEN on permanent 401 or 403 authorization failures', () => {
      circuitBreaker.recordFailure(401, 'Invalid or expired Pinterest access token', 'account_2');
      const status = circuitBreaker.getState('account_2');
      expect(status.state).toBe('OPEN');
      expect(circuitBreaker.canExecute('account_2').allowed).toBe(false);
    });

    it('resets to CLOSED when successful execution occurs', () => {
      circuitBreaker.recordFailure(500, 'Error 1', 'account_1');
      circuitBreaker.recordSuccess('account_1');

      const status = circuitBreaker.getState('account_1');
      expect(status.state).toBe('CLOSED');
      expect(status.consecutiveFailures).toBe(0);
    });

    it('distinguishes transient vs permanent errors correctly', () => {
      expect(isTransientError(429)).toBe(true);
      expect(isTransientError(500)).toBe(true);
      expect(isTransientError(503)).toBe(true);

      expect(isPermanentError(400)).toBe(true);
      expect(isPermanentError(401)).toBe(true);
      expect(isPermanentError(403)).toBe(true);
      expect(isPermanentError(404)).toBe(true);
      expect(isPermanentError(429)).toBe(false); // 429 is rate limit, not permanent bad request
    });

    it('calculates backoff delay honoring Retry-After headers', () => {
      // Header with 12 seconds
      const delay = calculateBackoffDelay(1, { retryAfterHeader: '12' });
      expect(delay).toBe(12000);

      // Exponential delay without jitter for deterministic test
      const expDelay = calculateBackoffDelay(3, { baseDelayMs: 1000, jitter: false });
      // 1000 * 2^(3-1) = 4000ms
      expect(expDelay).toBe(4000);
    });
  });

  describe('Idempotent Pin Dispatcher', () => {
    let idempotencyStore: IdempotencyStore;
    let circuitBreaker: CircuitBreaker;
    let dispatcher: PinDispatcher;

    beforeEach(() => {
      idempotencyStore = new IdempotencyStore();
      circuitBreaker = new CircuitBreaker();
      dispatcher = new PinDispatcher(circuitBreaker, idempotencyStore);
    });

    it('dispatches pin in Dry-Run mode and generates synthetic pin ID without API calls', async () => {
      const result = await dispatcher.dispatch({
        creativeId: 'crt_123',
        accountId: 'acc_01',
        boardId: 'board_01',
        title: 'Delicious Apple Pie Recipe',
        description: 'Best homemade apple pie with flaky crust.',
        link: 'https://deliciouseats.com/apple-pie',
        imageUrl: 'https://deliciouseats.com/pie.jpg',
        dryRun: true,
      });

      expect(result.success).toBe(true);
      expect(result.status).toBe('DRY_RUN_READY');
      expect(result.pinId).toMatch(/^pin_dryrun_crt_123_/);
      expect(result.attempt).toBe(1);
    });

    it('prevents double publishing by returning existing result on identical idempotency key', async () => {
      const request = {
        creativeId: 'crt_repeat',
        accountId: 'acc_01',
        boardId: 'board_01',
        title: 'Delicious Apple Pie Recipe',
        description: 'Best homemade apple pie with flaky crust.',
        link: 'https://deliciouseats.com/apple-pie',
        imageUrl: 'https://deliciouseats.com/pie.jpg',
        dryRun: true,
      };

      const first = await dispatcher.dispatch(request);
      const second = await dispatcher.dispatch(request);

      expect(second.success).toBe(true);
      expect(second.status).toBe('DRY_RUN_READY');
      expect(second.pinId).toBe(first.pinId); // Identical cached pin ID
    });

    it('blocks dispatch when account circuit breaker is OPEN', async () => {
      circuitBreaker.recordFailure(401, 'OAuth token revoked', 'acc_broken');

      const result = await dispatcher.dispatch({
        creativeId: 'crt_blocked',
        accountId: 'acc_broken',
        boardId: 'board_01',
        title: 'Title',
        description: 'Desc',
        link: 'https://example.com',
        imageUrl: 'https://example.com/img.jpg',
      });

      expect(result.success).toBe(false);
      expect(result.status).toBe('CIRCUIT_BLOCKED');
      expect(result.error).toContain('Circuit breaker is OPEN');
    });
  });

  describe('Crash Recovery & Reconciliation', () => {
    it('reconciles orphaned jobs stuck in PROCESSING', () => {
      const idempotencyStore = new IdempotencyStore();
      idempotencyStore.set('pinpilot:acc1:board1:crt_already_done', 'pin_external_999');

      const reconciler = new JobReconciler(idempotencyStore, 5 * 60 * 1000); // 5 min threshold
      const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);

      const jobs: RecoverableJob[] = [
        {
          id: 'job_1',
          creativeId: 'crt_already_done',
          accountId: 'acc1',
          boardId: 'board1',
          status: 'PROCESSING',
          attempts: 1,
          maxAttempts: 3,
          lastUpdatedAt: tenMinutesAgo,
        },
        {
          id: 'job_2',
          creativeId: 'crt_interrupted_can_retry',
          accountId: 'acc1',
          boardId: 'board1',
          status: 'PROCESSING',
          attempts: 1,
          maxAttempts: 3,
          lastUpdatedAt: tenMinutesAgo,
        },
        {
          id: 'job_3',
          creativeId: 'crt_exhausted_retries',
          accountId: 'acc1',
          boardId: 'board1',
          status: 'PROCESSING',
          attempts: 3,
          maxAttempts: 3,
          lastUpdatedAt: tenMinutesAgo,
        },
        {
          id: 'job_4_recent',
          creativeId: 'crt_still_fresh',
          accountId: 'acc1',
          boardId: 'board1',
          status: 'PROCESSING',
          attempts: 1,
          maxAttempts: 3,
          lastUpdatedAt: new Date(), // Just started, NOT orphaned
        },
      ];

      const report = reconciler.reconcile(jobs);

      expect(report.scanned).toBe(3); // job_4 is fresh, not scanned
      expect(report.recoveredToPublished).toBe(1);
      expect(report.requeued).toBe(1);
      expect(report.markedFailed).toBe(1);

      expect(jobs[0].status).toBe('PUBLISHED');
      expect(jobs[1].status).toBe('QUEUED');
      expect(jobs[2].status).toBe('FAILED');
      expect(jobs[3].status).toBe('PROCESSING'); // untouched
    });
  });
});
