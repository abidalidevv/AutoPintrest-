/** Reject stale deliveries even when a queue message survived a disconnect or cancellation. */
interface DispatchSnapshot {
  status: string;
  accountId: string;
  boardId: string;
  account: { isActive: boolean; userId: string };
  board: { accountId: string };
  creative: { status: string; campaign: { userId: string; isActive: boolean } };
  scheduledJob: { status: string } | null;
}

export function canDispatch(pin: DispatchSnapshot, userId: string): boolean {
  const { creative, account, board } = pin;
  return account.userId === userId && account.isActive && board.accountId === pin.accountId &&
    creative.campaign.userId === userId && creative.campaign.isActive &&
    ['APPROVED', 'SELECTED', 'SCHEDULED'].includes(creative.status) &&
    ['SCHEDULED', 'PROCESSING', 'RETRY_WAIT', 'RATE_LIMITED'].includes(pin.status) &&
    !!pin.scheduledJob && ['PENDING', 'LOCKED'].includes(pin.scheduledJob.status);
}

export const PAUSE_KEY = 'pinpilot:publishing_paused';
export const SETTINGS_KEY = 'pinpilot:runtime_settings';

export interface DeliveryPolicy { paused: boolean; dry: boolean; degraded: boolean }

/** Missing state is unsafe. Never use an old "resume" while Redis is down. */
export async function deliveryPolicy(redis: { mget(...keys: string[]): Promise<(string | null)[]> } | null): Promise<DeliveryPolicy> {
  const unavailable = { paused: true, dry: true, degraded: true };
  if (!redis) return unavailable;
  try {
    const [paused, raw] = await redis.mget(PAUSE_KEY, SETTINGS_KEY);
    if (!['true', 'false'].includes(paused ?? '') || !raw) return unavailable;
    const settings = JSON.parse(raw);
    if (typeof settings.dryRun !== 'boolean') return unavailable;
    return { paused: paused !== 'false', dry: settings.dryRun, degraded: false };
  } catch {
    return unavailable;
  }
}
