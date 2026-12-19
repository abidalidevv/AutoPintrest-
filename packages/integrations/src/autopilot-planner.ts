export interface AutopilotCreativeCandidate {
  id: string;
  campaignId: string;
  userId: string;
  websiteId: string;
  destinationUrl: string;
  boardId?: string | null;
  dailyCap?: number;
}

export interface AutopilotAccountSlot {
  accountId: string;
  userId: string;
  defaultBoardId: string;
  boardIds: string[];
  pinsScheduledLast24h: number;
  dailySafeCap?: number;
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
  skippedDueToCap: number;
  skippedDueTo24hCooldown: number;
}

function shuffleArray<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

function extractDomainBucket(candidate: AutopilotCreativeCandidate): string {
  if (candidate.websiteId) return candidate.websiteId;
  try {
    return new URL(candidate.destinationUrl).hostname.toLowerCase();
  } catch {
    return candidate.campaignId;
  }
}

/**
 * Interleaves creative candidates in randomized multi-domain round-robin order
 * across active Pinterest accounts, enforcing safe daily per-account caps and 24h URL cooldowns.
 */
export function planAutopilotRoundRobin(
  candidates: AutopilotCreativeCandidate[],
  accounts: AutopilotAccountSlot[],
  now: Date = new Date(),
  options: { minIntervalMinutes?: number; maxJitterMinutes?: number; rng?: () => number } = {},
): AutopilotPlanResult {
  const rng = options.rng ?? Math.random;
  const minInterval = options.minIntervalMinutes ?? 20;
  const maxJitter = options.maxJitterMinutes ?? 15;

  if (candidates.length === 0 || accounts.length === 0) {
    return { assignments: [], skippedDueToCap: 0, skippedDueTo24hCooldown: 0 };
  }

  // 1. Group candidates by website/domain and randomize domain order
  const buckets = new Map<string, AutopilotCreativeCandidate[]>();
  for (const c of candidates) {
    const key = extractDomainBucket(c);
    const list = buckets.get(key) || [];
    list.push(c);
    buckets.set(key, list);
  }

  const randomizedDomainKeys = shuffleArray(Array.from(buckets.keys()), rng);
  for (const key of randomizedDomainKeys) {
    buckets.set(key, shuffleArray(buckets.get(key)!, rng));
  }

  // 2. Interleave 1 creative from Domain 1 -> Domain 2 -> ... -> Domain N -> repeat
  const roundRobinQueue: AutopilotCreativeCandidate[] = [];
  let hasRemaining = true;
  while (hasRemaining) {
    hasRemaining = false;
    for (const key of randomizedDomainKeys) {
      const bucket = buckets.get(key)!;
      const nextItem = bucket.shift();
      if (nextItem) {
        roundRobinQueue.push(nextItem);
        if (bucket.length > 0) hasRemaining = true;
      }
    }
  }

  // 3. Track mutable per-account remaining daily caps, URL sets, and scheduled stagger counts
  const accountStates = accounts.map((acc) => {
    const safeCap = acc.dailySafeCap ?? 12;
    return {
      ...acc,
      remainingCap: Math.max(0, safeCap - acc.pinsScheduledLast24h),
      urlSet: new Set(acc.recentDestinationUrls24h.map((u) => u.trim().toLowerCase())),
      assignedOffsetCount: 0,
      cumulativeOffsetMinutes: 5,
    };
  });

  const assignments: PlannedAutopilotAssignment[] = [];
  let skippedDueToCap = 0;
  let skippedDueTo24hCooldown = 0;
  let accountCursor = 0;

  for (const creative of roundRobinQueue) {
    const userAccounts = accountStates.filter((a) => a.userId === creative.userId && a.defaultBoardId);
    if (userAccounts.length === 0) continue;

    let chosenAccount: (typeof accountStates)[number] | null = null;
    let sawCapExhausted = false;
    let sawCooldown = false;

    const cleanUrl = creative.destinationUrl.trim().toLowerCase();
    for (let probe = 0; probe < userAccounts.length; probe++) {
      const acct = userAccounts[(accountCursor + probe) % userAccounts.length]!;
      if (acct.remainingCap <= 0) {
        sawCapExhausted = true;
        continue;
      }
      if (cleanUrl && acct.urlSet.has(cleanUrl)) {
        sawCooldown = true;
        continue;
      }
      chosenAccount = acct;
      accountCursor = (accountCursor + probe + 1) % userAccounts.length;
      break;
    }

    if (!chosenAccount) {
      if (sawCooldown && !sawCapExhausted) skippedDueTo24hCooldown++;
      else skippedDueToCap++;
      continue;
    }

    const jitter = Math.floor(rng() * (maxJitter + 1));
    if (chosenAccount.assignedOffsetCount > 0) {
      chosenAccount.cumulativeOffsetMinutes += minInterval + jitter;
    } else {
      chosenAccount.cumulativeOffsetMinutes += Math.floor(rng() * 5);
    }

    const scheduledFor = new Date(now.getTime() + chosenAccount.cumulativeOffsetMinutes * 60 * 1000);
    const delayMs = Math.max(0, scheduledFor.getTime() - now.getTime());
    const resolvedBoardId =
      creative.boardId && chosenAccount.boardIds.includes(creative.boardId)
        ? creative.boardId
        : chosenAccount.defaultBoardId;

    assignments.push({
      creativeId: creative.id,
      userId: creative.userId,
      accountId: chosenAccount.accountId,
      boardId: resolvedBoardId,
      websiteId: creative.websiteId,
      destinationUrl: creative.destinationUrl,
      scheduledFor,
      delayMs,
    });

    chosenAccount.remainingCap -= 1;
    chosenAccount.assignedOffsetCount += 1;
    if (cleanUrl) chosenAccount.urlSet.add(cleanUrl);
  }

  return { assignments, skippedDueToCap, skippedDueTo24hCooldown };
}
