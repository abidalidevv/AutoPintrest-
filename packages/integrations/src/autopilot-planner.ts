import { linkIdentity, slotProblem, type SlotUse } from './slots.js';

export interface AutopilotCreativeCandidate {
  id: string;
  campaignId: string;
  userId: string;
  websiteId: string;
  destinationUrl: string;
  boardId?: string | null;
  boardIds?: string[];
  dailyCap?: number;
  articleId?: string | null;
  canonicalUrl?: string | null;
  timeZone?: string;
  pinIntervalHours?: number | null;
  invalidDestination?: boolean;
}

export interface AutopilotAccountSlot {
  accountId: string;
  userId: string;
  defaultBoardId: string;
  boardIds: string[];
  pinsScheduledLast24h: number;
  dailySafeCap?: number;
  createdAt?: Date;
  cooldownUntil?: Date | null;
  disabled?: boolean;
  inactiveBoardIds?: string[];
  recentDestinationUrls24h: string[];
}

export interface PlannedAutopilotAssignment {
  creativeId: string;
  userId: string;
  accountId: string;
  boardId: string;
  websiteId: string;
  destinationUrl: string;
  scheduledFor: Date;
  delayMs: number;
}

export interface AutopilotPlanResult {
  assignments: PlannedAutopilotAssignment[];
  considered: number;
  skippedByReason: Record<string, number>;
  skippedDueToCap: number;
  skippedDueTo24hCooldown: number;
}

// One turn per owner/site before returning to the first site. Stable input order
// makes a preview reproducible for the same timestamp and reservation snapshot.
export function planAutopilotRoundRobin(
  candidates: AutopilotCreativeCandidate[],
  accounts: AutopilotAccountSlot[],
  now: Date = new Date(),
  options: {
    minIntervalMinutes?: number;
    maxJitterMinutes?: number;
    rng?: () => number;
    history?: SlotUse[];
    firstDelayMinutes?: number;
  } = {},
): AutopilotPlanResult {
  const buckets = new Map<string, AutopilotCreativeCandidate[]>();
  for (const c of candidates) {
    const key = JSON.stringify([c.userId, c.websiteId]);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(c);
  }
  const history = [...(options.history ?? [])];
  const interval = Math.max(30, options.minIntervalMinutes ?? 30);
  const start = Math.max(1, options.firstDelayMinutes ?? 5);
  const assignments: PlannedAutopilotAssignment[] = [];
  const skippedByReason: Record<string, number> = {};
  const ordered = accounts.map((account) => ({ ...account, assigned: 0 }));
  const byBoard = new Map<string, (typeof ordered)[number]>();
  for (const a of ordered) {
    for (const id of [...a.boardIds, ...(a.inactiveBoardIds ?? [])]) byBoard.set(id, a);
  }
  function propose(c: AutopilotCreativeCandidate) {
    if (c.invalidDestination) return 'INVALID_DESTINATION';
    const ids = c.boardIds ?? (c.boardId ? [c.boardId] : []);
    if (!ids.length) return 'MISSING_BOARD';
    const routes = ids.map((id) => ({ id, a: byBoard.get(id) })).filter((r) => r.a?.userId === c.userId);
    if (!routes.length) return 'MISSING_ACCOUNT';
    const enabled = routes.filter((r) => !r.a!.disabled);
    if (!enabled.length) return 'DISABLED_ACCOUNT';
    const choices = enabled
      .filter((r) => r.a!.boardIds.includes(r.id))
      .sort((x, y) => x.a!.assigned - y.a!.assigned);
    let reason = 'DISABLED_BOARD';
    for (const route of choices) {
      const a = route.a!;
      const delayMs = (start + interval * a.assigned) * 60000;
      if (delayMs >= 86400000) return 'OUTSIDE_WINDOW';
      const at = new Date(+now + delayMs);
      if (a.pinsScheduledLast24h + a.assigned >= (a.dailySafeCap ?? 25)) {
        reason = 'ACCOUNT_CAP';
        continue;
      }
      if (a.recentDestinationUrls24h.some((u) => linkIdentity(u) === linkIdentity(c.destinationUrl))) {
        reason = 'LINK_24H';
        continue;
      }
      const use = {
        accountId: a.accountId,
        campaignId: c.campaignId,
        websiteId: c.websiteId,
        at,
        articleId: c.articleId,
        canonicalUrl: c.canonicalUrl,
        destinationUrl: c.destinationUrl,
      };
      const problem = slotProblem(use, history, {
        createdAt: a.createdAt ?? now,
        dailyPinCap: c.dailyCap ?? 5,
        timeZone: c.timeZone ?? 'UTC',
        pinIntervalHours: c.pinIntervalHours,
        cooldownUntil: a.cooldownUntil,
      });
      if (problem) {
        reason = problem;
        continue;
      }
      history.push(use);
      assignments.push({
        creativeId: c.id,
        userId: c.userId,
        accountId: a.accountId,
        boardId: route.id,
        websiteId: c.websiteId,
        destinationUrl: c.destinationUrl,
        scheduledFor: at,
        delayMs,
      });
      a.assigned++;
      return null;
    }
    return reason;
  }
  for (let i = 0; buckets.size; i++) {
    for (const [key, list] of buckets) {
      const reason = propose(list[i]!);
      if (reason) skippedByReason[reason] = (skippedByReason[reason] ?? 0) + 1;
      if (i + 1 === list.length) buckets.delete(key);
    }
  }
  return {
    assignments,
    considered: candidates.length,
    skippedByReason,
    skippedDueToCap:
      (skippedByReason.CAMPAIGN_CAP ?? 0) +
      (skippedByReason.ACCOUNT_CAP ?? 0) +
      (skippedByReason.ACCOUNT_WARMUP ?? 0),
    skippedDueTo24hCooldown: skippedByReason.LINK_24H ?? 0,
  };
}
