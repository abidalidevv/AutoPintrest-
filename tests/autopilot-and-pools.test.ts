import { describe, it, expect } from 'vitest';
import { ApiKeyPool } from '../packages/ai/src/providers/key-pool.js';
import {
  planAutopilotRoundRobin,
  type AutopilotCreativeCandidate,
  type AutopilotAccountSlot,
} from '../packages/integrations/src/autopilot-planner.js';
import { CircuitBreaker, type CircuitStatus } from '../packages/integrations/src/circuit-breaker.js';

describe('ApiKeyPool', () => {
  it('parses comma/newline separated keys and distributes via round-robin', () => {
    const pool = new ApiKeyPool('key_one_123456, key_two_654321\nkey_three_999999');
    expect(pool.count).toBe(3);
    expect(pool.hasKeys).toBe(true);
    expect(pool.maskedSummary).toContain('+2 pooled');

    const picked = [pool.nextKey(), pool.nextKey(), pool.nextKey(), pool.nextKey()];
    expect(picked).toEqual([
      'key_one_123456',
      'key_two_654321',
      'key_three_999999',
      'key_one_123456',
    ]);
  });

  it('skips rate-limited keys while other keys in the pool stay healthy', () => {
    const pool = new ApiKeyPool('alpha_key_1111,beta_key_2222');
    pool.markRateLimited('alpha_key_1111', 60_000);

    const picks = [pool.nextKey(), pool.nextKey()];
    expect(picks).toEqual(['beta_key_2222', 'beta_key_2222']);
  });
});

describe('planAutopilotRoundRobin', () => {
  it('interleaves domains round-robin, enforces 24h URL cooldown, and caps daily pins per account', () => {
    const now = new Date('2026-12-19T12:00:00Z');
    const candidates: AutopilotCreativeCandidate[] = [
      { id: 'c1', campaignId: 'camp1', userId: 'u1', boardId: 'b1', websiteId: 'siteA', destinationUrl: 'https://sitea.com/p1' },
      { id: 'c2', campaignId: 'camp1', userId: 'u1', boardId: 'b1', websiteId: 'siteA', destinationUrl: 'https://sitea.com/p1' }, // same URL -> blocked on same account within 24h
      { id: 'c3', campaignId: 'camp2', userId: 'u1', boardId: 'b1', websiteId: 'siteB', destinationUrl: 'https://siteb.com/p1' },
      { id: 'c4', campaignId: 'camp3', userId: 'u1', boardId: 'b1', websiteId: 'siteC', destinationUrl: 'https://sitec.com/p1' },
    ];
    const accounts: AutopilotAccountSlot[] = [
      {
        accountId: 'acc1',
        userId: 'u1',
        defaultBoardId: 'b1',
        boardIds: ['b1'],
        pinsScheduledLast24h: 10,
        dailySafeCap: 12, // only 2 slots remaining today!
        recentDestinationUrls24h: [],
      },
    ];

    const plan = planAutopilotRoundRobin(candidates, accounts, now, {
      minIntervalMinutes: 20,
      maxJitterMinutes: 0,
      rng: () => 0.1,
    });

    // Account only has 2 slots left AND duplicate URLs for acc1 are skipped cleanly
    const noMatch = planAutopilotRoundRobin(candidates.map(c => ({ ...c, boardId: 'missing' })), accounts, now);
    expect(noMatch.assignments).toEqual([]);
    const twoSites = planAutopilotRoundRobin([
      { ...candidates[0]!, boardId: 'b2' }, { ...candidates[2]!, boardId: 'b1' },
    ], [...accounts, { ...accounts[0]!, accountId: 'acc2', boardIds: ['b2'], defaultBoardId: 'b2' }], now);
    expect(twoSites.assignments).toHaveLength(2);
    expect(twoSites.assignments.find(p => p.websiteId === 'siteA')).toMatchObject({ boardId: 'b2', accountId: 'acc2' });
    expect(twoSites.assignments.find(p => p.websiteId === 'siteB')).toMatchObject({ boardId: 'b1', accountId: 'acc1' });
    expect(plan.assignments.length).toBe(2);
    expect(plan.assignments.every((a) => a.accountId === 'acc1')).toBe(true);
    expect(new Set(plan.assignments.map((a) => a.websiteId)).size).toBe(2);
    expect(plan.assignments[1]!.scheduledFor.getTime()).toBeGreaterThan(
      plan.assignments[0]!.scheduledFor.getTime(),
    );
  });
});

describe('CircuitBreaker Redis sync adapter', () => {
  it('publishes failures/successes and syncs across instances', async () => {
    const store = new Map<string, CircuitStatus>();
    const workerBreaker = new CircuitBreaker({ failureThreshold: 2, cooldownPeriodMs: 60_000 });
    const apiBreaker = new CircuitBreaker({ failureThreshold: 2, cooldownPeriodMs: 60_000 });

    const adapter = {
      publish: async (k: string, s: CircuitStatus) => {
        store.set(k, s);
      },
      read: async (k: string) => store.get(k) || null,
      remove: async (k: string) => {
        store.delete(k);
      },
    };

    workerBreaker.attachSyncAdapter(adapter);
    apiBreaker.attachSyncAdapter(adapter);

    workerBreaker.recordFailure(401, 'Unauthorized', 'acc_99');
    await new Promise((r) => setTimeout(r, 15));

    const synced = await apiBreaker.syncFromStore('acc_99');
    expect(synced.state).toBe('OPEN');
    expect(synced.lastStatusCode).toBe(401);
  });
});
