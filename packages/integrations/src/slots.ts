import { SlotPlanner } from './scheduler.js';

export interface SlotUse {
  accountId: string;
  campaignId: string;
  websiteId: string;
  articleId?: string | null;
  destinationUrl: string;
  canonicalUrl?: string | null;
  at: Date;
}

export function linkIdentity(raw: string) {
  const url = new URL(raw);
  for (const key of Array.from(url.searchParams.keys())) {
    if (/^(utm_.*|fbclid|gclid|msclkid|dclid|_ga|epik)$/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return url.host.replace(/^www\./, '').replace(/\.$/, '') + url.pathname.replace(/\/+$/, '') + url.search;
}

const calendars = new Map<string, Intl.DateTimeFormat>();
const DAY = 86400000;
export function slotProblem(
  slot: SlotUse,
  history: SlotUse[],
  rules: {
    createdAt: Date;
    dailyPinCap: number;
    timeZone: string;
    pinIntervalHours?: number | null;
    cooldownUntil?: Date | null;
  },
) {
  if (rules.cooldownUntil && slot.at < rules.cooldownUntil) return 'ACCOUNT_COOLDOWN';
  let calendar = calendars.get(rules.timeZone);
  if (!calendar) {
    calendar = new Intl.DateTimeFormat('en-CA', { timeZone: rules.timeZone });
    calendars.set(rules.timeZone, calendar);
  }
  const day = calendar.format(slot.at);
  const links = new Set([
    linkIdentity(slot.destinationUrl),
    linkIdentity(slot.canonicalUrl || slot.destinationUrl),
  ]);
  let count = 0;
  const times = [slot.at.getTime()];
  for (const prev of history) {
    const distance = Math.abs(+slot.at - +prev.at);
    if (prev.campaignId === slot.campaignId) {
      if (calendar.format(prev.at) === day) count++;
      if (distance < (rules.pinIntervalHours ?? 0) * 3600000) return 'CAMPAIGN_INTERVAL';
    }
    if (distance >= DAY) continue;
    if (
      prev.websiteId === slot.websiteId &&
      ((slot.articleId && prev.articleId === slot.articleId) ||
        links.has(linkIdentity(prev.destinationUrl)) ||
        (prev.canonicalUrl && links.has(linkIdentity(prev.canonicalUrl))))
    ) {
      return 'LINK_24H';
    }
    if (prev.accountId === slot.accountId) {
      if (distance < 1800000) return 'ACCOUNT_INTERVAL';
      times.push(+prev.at);
    }
  }
  if (count >= rules.dailyPinCap) return 'CAMPAIGN_CAP';
  // Check every rolling window containing the proposed send, including later bookings.
  times.sort((a, b) => a - b);
  let first = 0;
  for (let i = 0; i < times.length; i++) {
    const end = times[i]!;
    while (end - times[first]! >= DAY) first++;
    if (end >= +slot.at && i - first + 1 > SlotPlanner.getWarmUpDailyLimit(rules.createdAt, new Date(end))) {
      return 'ACCOUNT_WARMUP';
    }
  }
  return null;
}
