import { randomUUID } from 'node:crypto';
import { prisma as sharedDb, persistDiscovery, type PrismaClient } from '@pinpilot/database';
import { discoverArticles, linkIdentity } from '@pinpilot/integrations';

function interleaveByOwner<T extends { userId: string }>(items: T[], limit: number): T[] {
  const byOwner = new Map<string, T[]>();
  for (const item of items) {
    const bucket = byOwner.get(item.userId) ?? [];
    bucket.push(item);
    byOwner.set(item.userId, bucket);
  }
  const ordered: T[] = [];
  let round = 0;
  while (ordered.length < limit) {
    let added = false;
    for (const bucket of byOwner.values()) {
      if (round < bucket.length) {
        ordered.push(bucket[round]!);
        added = true;
        if (ordered.length >= limit) break;
      }
    }
    if (!added) break;
    round++;
  }
  return ordered;
}

/**
 * Periodically syncs active websites whose schedule is due.
 * Selects due work in PostgreSQL BEFORE applying the sweep limit, interleaves owners fairly,
 * acquires an atomic claim shared with manual sync, and applies retry backoff on total failure.
 */
export async function syncDueWebsites(
  now = new Date(),
  limit = 25,
  options: { prismaClient?: PrismaClient } = {},
): Promise<number> {
  const prisma = options.prismaClient ?? sharedDb;
  const safeLimit = Math.max(1, Math.min(limit || 25, 100));
  const poolLimit = Math.min(safeLimit * 4, 250);

  const rawDue = await prisma.$queryRaw<Array<{ id: string; user_id: string }>>`
    SELECT id, user_id
    FROM websites
    WHERE is_active = true
      AND (sync_lease_until IS NULL OR sync_lease_until <= ${now})
      AND COALESCE(
        next_sync_at,
        last_sync_at + (GREATEST(import_frequency_min, 5) * INTERVAL '1 minute'),
        ${now}
      ) <= ${now}
    ORDER BY COALESCE(
      next_sync_at,
      last_sync_at + (GREATEST(import_frequency_min, 5) * INTERVAL '1 minute'),
      ${now}
    ) ASC, created_at ASC
    LIMIT ${poolLimit}
  `;

  if (rawDue.length === 0) return 0;

  const selectedIds = interleaveByOwner(
    rawDue.map((r) => ({ id: r.id, userId: r.user_id })),
    safeLimit,
  ).map((r) => r.id);

  const websites = await prisma.website.findMany({
    where: { id: { in: selectedIds } },
  });
  const byId = new Map(websites.map((w) => [w.id, w]));
  const orderedSites = selectedIds.map((id) => byId.get(id)).filter((w): w is NonNullable<typeof w> => Boolean(w));

  let syncedCount = 0;

  const syncSingleWebsite = async (website: (typeof orderedSites)[number]): Promise<boolean> => {
    const leaseOwner = `worker-${randomUUID()}`;
    const claimed = await prisma.website.updateMany({
      where: {
        id: website.id,
        isActive: true,
        OR: [{ syncLeaseUntil: null }, { syncLeaseUntil: { lte: now } }],
      },
      data: {
        syncLeaseOwner: leaseOwner,
        syncLeaseUntil: new Date(now.getTime() + 5 * 60_000),
      },
    });
    if (claimed.count === 0) return false;

    const syncLog = await prisma.websiteSync.create({
      data: { websiteId: website.id, status: 'SYNCING' },
    });

    const freqMs = Math.max(website.importFrequencyMin || 60, 5) * 60_000;
    try {
      const site = await prisma.website.findUniqueOrThrow({
        where: { id: website.id, syncLeaseOwner: leaseOwner },
      });
      const startPage = site.wpResumePage;
      const data = await discoverArticles(site, { startPage, maxPages: 10 });
      const { articlesNew, articlesUpdated, articlesFound } = await persistDiscovery(
        prisma,
        site,
        leaseOwner,
        startPage,
        data,
        linkIdentity,
      );
      const doneAt = new Date();
      await prisma.websiteSync.update({
        where: { id: syncLog.id },
        data: {
          status: 'COMPLETED',
          articlesFound,
          articlesNew,
          articlesUpdated,
          completedAt: doneAt,
        },
      });
      await prisma.website.updateMany({
        where: { id: website.id, syncLeaseOwner: leaseOwner },
        data: {
          lastSyncAt: doneAt,
          nextSyncAt: new Date(doneAt.getTime() + freqMs),
          syncRetryCount: 0,
          syncLeaseOwner: null,
          syncLeaseUntil: null,
          lastSyncError: data.partialCursor ? `Resumable at page ${data.partialCursor}` : null,
        },
      });
      return true;
    } catch (err: any) {
      const failAt = new Date();
      const nextRetryCount = (website.syncRetryCount || 0) + 1;
      const backoffMs = Math.min(freqMs, Math.max(60_000, 60_000 * Math.pow(2, Math.min(nextRetryCount - 1, 6))));
      const msg = err?.message || 'Scheduled sync error';

      await prisma.websiteSync.update({
        where: { id: syncLog.id },
        data: { status: 'FAILED', errorMessage: msg, completedAt: failAt },
      });
      await prisma.website.updateMany({
        where: { id: website.id, syncLeaseOwner: leaseOwner },
        data: {
          nextSyncAt: new Date(failAt.getTime() + backoffMs),
          syncRetryCount: nextRetryCount,
          syncLeaseOwner: null,
          syncLeaseUntil: null,
          lastSyncError: msg,
        },
      });
      return false;
    }
  };

  for (let i = 0; i < orderedSites.length; i += 3) {
    const chunk = orderedSites.slice(i, i + 3);
    const settled = await Promise.allSettled(chunk.map((site) => syncSingleWebsite(site)));
    for (const res of settled) {
      if (res.status === 'fulfilled' && res.value) syncedCount++;
    }
  }

  return syncedCount;
}
