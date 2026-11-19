export interface ScheduledPinSlot {
  id?: string;
  accountId: string;
  boardId?: string;
  destinationUrl: string;
  scheduledTime: Date;
}

export interface SchedulerConfig {
  startHourUtc?: number; // Default: 9 (09:00 UTC)
  endHourUtc?: number; // Default: 21 (21:00 UTC)
  minSlotIntervalMinutes?: number; // Default: 30 minutes between any pins
  urlSpacingBufferHours?: number; // Default: 24 hours between identical URLs
  accountCreatedAt?: Date; // To apply warm-up rules
  dailyCap?: number; // Optional hard daily limit
}

export class SlotPlanner {
  /**
   * Calculates the recommended maximum daily pin volume based on account age (warm-up schedule).
   * Prevents algorithmic penalties or spam triggers on fresh Pinterest accounts.
   */
  static getWarmUpDailyLimit(accountCreatedAt: Date, currentDate: Date = new Date()): number {
    const diffMs = currentDate.getTime() - accountCreatedAt.getTime();
    const daysActive = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));

    if (daysActive <= 3) {
      return 5; // Days 1-3: Conservative warm-up
    }
    if (daysActive <= 7) {
      return 10; // Days 4-7: Moderate ramp
    }
    if (daysActive <= 14) {
      return 15; // Days 8-14: Steady volume
    }
    return 25; // Day 15+: Standard daily limit
  }

  /**
   * Validates whether a candidate slot timestamp complies with:
   * 1. 24-hour spacing buffer for identical destination URLs.
   * 2. Minimum interval (e.g. 30m) between any pin for this account/board.
   * 3. Posting window (allowed daily hours).
   * 4. Daily cap / warm-up limits.
   */
  static validateSlot(
    candidateTime: Date,
    destinationUrl: string,
    accountId: string,
    boardId: string | undefined,
    existingSlots: ScheduledPinSlot[],
    config: SchedulerConfig = {}
  ): { valid: boolean; reason?: string; earliestSuggestedTime?: Date } {
    const {
      startHourUtc = 9,
      endHourUtc = 21,
      minSlotIntervalMinutes = 30,
      urlSpacingBufferHours = 24,
      accountCreatedAt,
      dailyCap,
    } = config;

    const candidateMs = candidateTime.getTime();
    const candidateHour = candidateTime.getUTCHours();

    // 1. Posting window validation
    if (candidateHour < startHourUtc || candidateHour >= endHourUtc) {
      return {
        valid: false,
        reason: `Slot ${candidateTime.toISOString()} is outside allowed posting window (${startHourUtc}:00 - ${endHourUtc}:00 UTC).`,
      };
    }

    // 2. 24-hour spacing buffer for identical destination URLs
    const normalizedUrl = destinationUrl.trim().toLowerCase().replace(/\/$/, '');
    const urlBufferMs = urlSpacingBufferHours * 60 * 60 * 1000;

    for (const slot of existingSlots) {
      if (slot.accountId !== accountId) continue;
      const slotNormalizedUrl = slot.destinationUrl.trim().toLowerCase().replace(/\/$/, '');
      if (slotNormalizedUrl === normalizedUrl) {
        const timeDiff = Math.abs(candidateMs - slot.scheduledTime.getTime());
        if (timeDiff < urlBufferMs) {
          const earliestPossible = new Date(slot.scheduledTime.getTime() + urlBufferMs);
          return {
            valid: false,
            reason: `Identical destination URL was scheduled within ${urlSpacingBufferHours} hours at ${slot.scheduledTime.toISOString()}.`,
            earliestSuggestedTime: earliestPossible,
          };
        }
      }
    }

    // 3. Minimum slot interval between any pins on this account
    const minIntervalMs = minSlotIntervalMinutes * 60 * 1000;
    for (const slot of existingSlots) {
      if (slot.accountId !== accountId) continue;
      const diff = Math.abs(candidateMs - slot.scheduledTime.getTime());
      if (diff < minIntervalMs) {
        return {
          valid: false,
          reason: `Slot is within ${minSlotIntervalMinutes} minutes of another scheduled pin (${slot.scheduledTime.toISOString()}).`,
        };
      }
    }

    // 4. Daily volume cap & warm-up check
    const candidateDateKey = candidateTime.toISOString().split('T')[0];
    const sameDayPinsCount = existingSlots.filter(
      (s) => s.accountId === accountId && s.scheduledTime.toISOString().split('T')[0] === candidateDateKey
    ).length;

    let effectiveCap = dailyCap ?? 25;
    if (accountCreatedAt) {
      const warmUpLimit = this.getWarmUpDailyLimit(accountCreatedAt, candidateTime);
      effectiveCap = Math.min(effectiveCap, warmUpLimit);
    }

    if (sameDayPinsCount >= effectiveCap) {
      return {
        valid: false,
        reason: `Daily pin volume cap (${effectiveCap} pins/day) reached for ${candidateDateKey}.`,
      };
    }

    return { valid: true };
  }

  /**
   * Computes the next available valid publishing slot starting from a desired candidate date.
   */
  static findNextAvailableSlot(
    initialCandidate: Date,
    destinationUrl: string,
    accountId: string,
    boardId: string | undefined,
    existingSlots: ScheduledPinSlot[],
    config: SchedulerConfig = {}
  ): Date {
    const {
      startHourUtc = 9,
      endHourUtc = 21,
      minSlotIntervalMinutes = 30,
    } = config;

    let candidate = new Date(initialCandidate.getTime());

    // Ensure within posting hours
    if (candidate.getUTCHours() < startHourUtc) {
      candidate.setUTCHours(startHourUtc, 0, 0, 0);
    } else if (candidate.getUTCHours() >= endHourUtc) {
      // Roll forward to tomorrow's start hour
      candidate.setUTCDate(candidate.getUTCDate() + 1);
      candidate.setUTCHours(startHourUtc, 0, 0, 0);
    }

    // Search forward iteratively in minSlotIntervalMinutes steps
    const maxIterations = 500; // safety ceiling
    for (let i = 0; i < maxIterations; i++) {
      const check = this.validateSlot(candidate, destinationUrl, accountId, boardId, existingSlots, config);
      if (check.valid) {
        return candidate;
      }

      if (check.earliestSuggestedTime && check.earliestSuggestedTime > candidate) {
        candidate = new Date(check.earliestSuggestedTime.getTime());
      } else {
        candidate = new Date(candidate.getTime() + minSlotIntervalMinutes * 60 * 1000);
      }

      // Check window again
      if (candidate.getUTCHours() >= endHourUtc) {
        candidate.setUTCDate(candidate.getUTCDate() + 1);
        candidate.setUTCHours(startHourUtc, 0, 0, 0);
      } else if (candidate.getUTCHours() < startHourUtc) {
        candidate.setUTCHours(startHourUtc, 0, 0, 0);
      }
    }

    return candidate;
  }
}
