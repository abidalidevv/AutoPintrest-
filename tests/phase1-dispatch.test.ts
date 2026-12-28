import { describe, it, expect, vi, afterEach } from 'vitest';
import { deliveryPolicy, canDispatch } from '../packages/shared/src/dispatch.js';
import { PublishingService } from '../apps/api/src/services/publishing.service.js';
import * as connections from '../apps/api/src/common/redis.service.js';
import { PublishingProcessor } from '../apps/worker/src/publishing-processor.js';
import { getValidatedEnv } from '../packages/config/src/env.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const open = { paused: false, dry: false, degraded: false };
const blocked = { paused: true, dry: true, degraded: true };
const schedule = { creativeIds: ['c'], accountId: 'a', boardId: 'b' };

describe('Dispatch controls', () => {
  it('treats missing, corrupt and unavailable state as paused', async () => {
    expect(await deliveryPolicy(null)).toEqual(blocked);
    expect(await deliveryPolicy({ mget: async () => { throw new Error('offline'); } })).toEqual(blocked);
    for (const raw of [[null, null], ['false', '{'], ['false', '{"dryRun":"false"}'], ['no', '{"dryRun":false}']]) {
      expect(await deliveryPolicy({ mget: async () => raw })).toEqual(blocked);
    }
    expect(await deliveryPolicy({ mget: async () => ['false', '{"dryRun":false}'] })).toEqual(open);
    expect(await deliveryPolicy({ mget: async () => ['true', '{"dryRun":false}'] })).toMatchObject({ paused: true });
    expect(await deliveryPolicy({ mget: async () => ['false', '{"dryRun":true}'] })).toMatchObject({ dry: true });
  });

  it('blocks batch and single immediate publication before any DB writes or sends', async () => {
    const publisher = { publishPin: vi.fn() };
    const service = new PublishingService({} as any, { logAction: vi.fn() } as any, publisher as any);
    await service.pauseAll('u');
    await expect(service.schedule({ ...schedule, publishNow: true }, 'u')).rejects.toThrow(/paused/);
    await expect(service.publishNow('p', 'u')).rejects.toThrow(/paused/);
    expect(publisher.publishPin).not.toHaveBeenCalled();
  });

  it('refuses to confirm an emergency pause if the Redis write fails', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const set = vi.fn().mockRejectedValue(new Error('offline'));
    vi.spyOn(connections, 'getSharedRedis').mockResolvedValue({ set } as any);
    const service = new PublishingService({} as any, {} as any, {} as any);
    await expect(service.pauseAll('u')).rejects.toThrow(/not confirmed/);
    expect(set).toHaveBeenCalledWith('pinpilot:publishing_paused', 'true');
  });

  it('delays a paused worker job before the DB claim', async () => {
    const processor = new PublishingProcessor() as any;
    vi.spyOn(processor, 'policy').mockResolvedValue(blocked);
    const moveToDelayed = vi.fn().mockResolvedValue(undefined);
    const start = Date.now();
    await expect(processor.processPublishJob({ data: { pinId: 'p' }, moveToDelayed }, 'lock')).rejects.toThrow();
    expect(moveToDelayed).toHaveBeenCalledWith(expect.any(Number), 'lock');
    expect(moveToDelayed.mock.calls[0][0]).toBeGreaterThanOrEqual(start + 60_000);
  });

  it('rejects stale or malformed dates, duplicate IDs and ambiguous requests', async () => {
    const service = new PublishingService({} as any, {} as any, {} as any);
    for (const scheduledFor of ['yesterday', '2001-01-01T00:00:00Z', '2099-04-01T10:00:00']) {
      await expect(service.schedule({ ...schedule, scheduledFor }, 'u')).rejects.toThrow(/future date/);
    }
    await expect(service.schedule({ ...schedule, scheduledFor: '2099-04-01T10:00:00Z', publishNow: true }, 'u')).rejects.toThrow(/future date/);
    await expect(service.schedule({ ...schedule, creativeIds: ['c','c'] }, 'u')).rejects.toThrow(/Duplicate/);
  });

  it('rejects cancelled, disconnected, cross-owner, paused and unselected work', () => {
    const pin = { accountId: 'a', boardId: 'b', status: 'SCHEDULED', account: { userId: 'u', isActive: true },
      board: { accountId: 'a' }, scheduledJob: { status: 'PENDING' },
      creative: { status: 'SELECTED', campaign: { userId: 'u', isActive: true } } };
    expect(canDispatch(pin, 'u')).toBe(true);
    expect(canDispatch(pin, 'wrong')).toBe(false);
    for (const patch of [{ status: 'CANCELLED' }, { scheduledJob: null }, { board: { accountId: 'other' } },
      { account: { ...pin.account, isActive: false } }, { creative: { ...pin.creative, status: 'DRAFT' } },
      { creative: { ...pin.creative, campaign: { userId: 'u', isActive: false } } }]) {
      expect(canDispatch({ ...pin, ...patch }, 'u')).toBe(false);
    }
  });

  it('parses literal false and rejects invalid config instead of silently loading defaults', () => {
    vi.stubEnv('DRY_RUN_DEFAULT', 'false');
    vi.stubEnv('ENABLE_AUTO_APPROVAL', 'false');
    expect(getValidatedEnv()).toMatchObject({ DRY_RUN_DEFAULT: false, ENABLE_AUTO_APPROVAL: false });
    vi.stubEnv('DRY_RUN_DEFAULT', 'no');
    expect(() => getValidatedEnv()).toThrow(/DRY_RUN_DEFAULT/);
  });
});
