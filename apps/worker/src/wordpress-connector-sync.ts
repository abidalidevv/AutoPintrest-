import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { resolvePinReadRoot, resolveUploadsDir } from '@pinpilot/config';
import { prisma, lockOwner, matchesWebsite } from '@pinpilot/database';
import { validateSafeUrl } from '@pinpilot/integrations';
import { EncryptionService, PAUSE_KEY } from '@pinpilot/shared';
import { getSharedWorkerRedis } from './generation-processor.js';

export const WORDPRESS_CONNECTOR_CHANNEL = 'WORDPRESS_CONNECTOR';
const BLOCKING_PIN_STATUSES = ['SCHEDULED', 'PROCESSING', 'PUBLISHED', 'DRY_RUN_READY'] as const;
const DEFAULT_INTERVAL_MINUTES = 120;
const MAX_BATCH_PER_SITE = 10;

export interface WordPressSyncDeps {
  db?: any;
  isPaused?: () => Promise<boolean>;
  httpFetch?: (
    url: string,
    init: RequestInit,
  ) => Promise<{ ok: boolean; status: number; json: () => Promise<any>; text: () => Promise<string> }>;
  readLocalPng?: (imageUrl: string) => Promise<{ buffer: Buffer; filename: string } | null>;
  validateUrl?: (url: string) => Promise<any>;
  now?: () => Date;
}

function slugifyBoard(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'general'
  );
}

function isLocalUrl(raw: string): boolean {
  try {
    const h = new URL(raw).hostname.toLowerCase();
    return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '0.0.0.0';
  } catch {
    return true;
  }
}

function decryptToken(stored: string | null | undefined): string | null {
  if (!stored) return null;
  try {
    return EncryptionService.decrypt(JSON.parse(stored));
  } catch {
    return null;
  }
}

async function defaultReadLocalPng(imageUrl: string): Promise<{ buffer: Buffer; filename: string } | null> {
  if (!imageUrl) return null;
  let relative = '';
  if (imageUrl.startsWith('/uploads/')) {
    relative = imageUrl.slice('/uploads/'.length);
  } else {
    try {
      const parsed = new URL(imageUrl);
      if (parsed.pathname.startsWith('/uploads/')) {
        relative = parsed.pathname.slice('/uploads/'.length);
      }
    } catch {
      return null;
    }
  }
  if (!relative) return null;
  const cleanRel = relative.replace(/^\/+/, '').replace(/\.\./g, '');
  const uploadPath = `/uploads/${cleanRel}`;
  const roots = new Set<string>();
  try {
    roots.add(resolvePinReadRoot(uploadPath));
  } catch {
    // ignore
  }
  try {
    roots.add(resolveUploadsDir());
  } catch {
    // ignore
  }
  for (const root of roots) {
    const candidate = path.resolve(root, cleanRel);
    if (!candidate.startsWith(path.resolve(root))) continue;
    try {
      const buffer = await readFile(candidate);
      if (
        buffer.length >= 24 &&
        buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      ) {
        return { buffer, filename: path.basename(candidate) };
      }
    } catch {
      // try next root
    }
  }
  return null;
}

async function defaultIsPaused(): Promise<boolean> {
  const redis = await getSharedWorkerRedis();
  // Fail closed: if Redis is unavailable we cannot verify Emergency Pause All status.
  if (!redis) return true;
  try {
    const val = await redis.get(PAUSE_KEY);
    return val === 'true' || val === '1';
  } catch {
    return true;
  }
}

export interface WordPressAutoScheduleReport {
  skippedPaused: boolean;
  sitesScanned: number;
  pushedCount: number;
  failedCount: number;
  errors: Array<{ websiteId: string; reason: string }>;
}

/**
 * Persistent background sweep for websites where the owner explicitly opted in:
 * wpConnectorEnabled === true && wpConnectorAutoSchedule === true.
 * Safe for retries and restart recovery because ExternalDelivery.creativeId is unique
 * and unconfirmed reservations are rolled back immediately.
 */
export async function syncWordPressConnectorAutoSchedule(
  deps: WordPressSyncDeps = {},
): Promise<WordPressAutoScheduleReport> {
  const db = deps.db ?? prisma;
  const isPaused = deps.isPaused ?? defaultIsPaused;
  const httpFetch = deps.httpFetch ?? ((url, init) => fetch(url, init) as any);
  const readLocalPng = deps.readLocalPng ?? defaultReadLocalPng;
  const validateUrl = deps.validateUrl ?? validateSafeUrl;
  const nowFn = deps.now ?? (() => new Date());

  const report: WordPressAutoScheduleReport = {
    skippedPaused: false,
    sitesScanned: 0,
    pushedCount: 0,
    failedCount: 0,
    errors: [],
  };

  if (await isPaused()) {
    report.skippedPaused = true;
    return report;
  }

  const sites = await db.website.findMany({
    where: {
      isActive: true,
      wpConnectorEnabled: true,
      wpConnectorAutoSchedule: true,
      wpConnectorTokenEncrypted: { not: null },
    },
    orderBy: { updatedAt: 'asc' },
  });

  for (const site of sites) {
    report.sitesScanned++;
    const token = decryptToken(site.wpConnectorTokenEncrypted);
    if (!token) {
      report.errors.push({ websiteId: site.id, reason: 'TOKEN_DECRYPT_FAILED' });
      continue;
    }

    const base = String(
      site.wpConnectorUrl || `${String(site.baseUrl).replace(/\/+$/, '')}/wp-json/pinpilot-connector/v1`,
    ).replace(/\/+$/, '');

    try {
      await validateUrl(base);
    } catch (err: any) {
      report.errors.push({ websiteId: site.id, reason: err?.message || 'SSRF_BLOCKED' });
      continue;
    }

    const creatives = await db.pinCreative.findMany({
      where: {
        status: 'APPROVED',
        externalDelivery: null,
        pins: { none: { status: { in: [...BLOCKING_PIN_STATUSES] } } },
        campaign: {
          websiteId: site.id,
          userId: site.userId,
          isActive: true,
          OR: [
            { preferredPublishingMethod: WORDPRESS_CONNECTOR_CHANNEL },
            { wpConnectorEnabled: true },
            { preferredPublishingMethod: null },
          ],
        },
      },
      include: {
        campaign: {
          select: {
            id: true,
            preferredPublishingMethod: true,
            wpConnectorEnabled: true,
            pinIntervalHours: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
      take: MAX_BATCH_PER_SITE,
    });

    const eligible = creatives.filter((c: any) => {
      const effectiveMethod =
        c.campaign?.preferredPublishingMethod || site.preferredPublishingMethod || 'PINTEREST_API';
      const allowed = effectiveMethod === WORDPRESS_CONNECTOR_CHANNEL || c.campaign?.wpConnectorEnabled === true;
      return allowed && matchesWebsite(c.destinationUrl, site.baseUrl);
    });

    if (eligible.length === 0) continue;

    // Determine next safe release slot after latest WordPress release for spacing
    const latest = await db.externalDelivery.findFirst({
      where: { userId: site.userId, websiteId: site.id, channel: WORDPRESS_CONNECTOR_CHANNEL },
      orderBy: { releaseAt: 'desc' },
      select: { releaseAt: true },
    });
    const nowMs = nowFn().getTime();
    const minIntervalMin = Math.max(
      15,
      eligible[0]?.campaign?.pinIntervalHours
        ? Number(eligible[0].campaign.pinIntervalHours) * 60
        : DEFAULT_INTERVAL_MINUTES,
    );
    const intervalMs = minIntervalMin * 60_000;
    let nextReleaseMs = Math.max(nowMs + 5 * 60_000, latest?.releaseAt ? latest.releaseAt.getTime() + intervalMs : 0);

    const boardName = site.wpConnectorDefaultBoard || `${site.name} Pins`;
    const boardSlug = slugifyBoard(boardName);
    const uploaded: Array<{
      creativeId: string;
      title: string;
      description: string;
      destinationUrl: string;
      sourceImageUrl: string;
      imageUrl: string;
      imageBytes: number;
      imageSha256: string;
      boardName: string;
      boardSlug: string;
      releaseAt: Date;
    }> = [];

    for (const c of eligible) {
      try {
        const local = await readLocalPng(c.imageUrl);
        if (!local) {
          if (String(c.imageUrl).startsWith('https://') && !isLocalUrl(c.imageUrl)) {
            uploaded.push({
              creativeId: c.id,
              title: c.title,
              description: c.description,
              destinationUrl: c.destinationUrl,
              sourceImageUrl: c.imageUrl,
              imageUrl: c.imageUrl,
              imageBytes: 0,
              imageSha256: createHash('sha256').update(`${c.id}|${c.imageUrl}`).digest('hex'),
              boardName,
              boardSlug,
              releaseAt: new Date(nextReleaseMs),
            });
            nextReleaseMs += intervalMs;
            continue;
          }
          report.failedCount++;
          report.errors.push({ websiteId: site.id, reason: `LOCAL_PNG_NOT_FOUND:${c.id}` });
          continue;
        }

        const mediaRes = await httpFetch(`${base}/media`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'User-Agent': 'PinPilotAI-WordPressConnector/1.1',
            'X-PinPilot-Token': token,
          },
          body: JSON.stringify({
            creativeId: c.id,
            filename: local.filename.endsWith('.png') ? local.filename : `${c.id}.png`,
            title: c.title,
            contentBase64: local.buffer.toString('base64'),
          }),
          signal: AbortSignal.timeout(20000),
        });
        if (!mediaRes.ok) {
          report.failedCount++;
          report.errors.push({ websiteId: site.id, reason: `MEDIA_HTTP_${mediaRes.status}:${c.id}` });
          continue;
        }
        const mediaAck = await mediaRes.json().catch(() => null);
        if (
          !mediaAck ||
          typeof mediaAck.url !== 'string' ||
          !mediaAck.url.startsWith('https://') ||
          isLocalUrl(mediaAck.url)
        ) {
          report.failedCount++;
          report.errors.push({ websiteId: site.id, reason: `MEDIA_INVALID_URL:${c.id}` });
          continue;
        }

        uploaded.push({
          creativeId: c.id,
          title: c.title,
          description: c.description,
          destinationUrl: c.destinationUrl,
          sourceImageUrl: c.imageUrl,
          imageUrl: mediaAck.url,
          imageBytes: Number(mediaAck.bytes || local.buffer.length),
          imageSha256: String(mediaAck.sha256 || createHash('sha256').update(local.buffer).digest('hex')),
          boardName,
          boardSlug,
          releaseAt: new Date(nextReleaseMs),
        });
        nextReleaseMs += intervalMs;
      } catch (err: any) {
        report.failedCount++;
        report.errors.push({ websiteId: site.id, reason: err?.message || `UPLOAD_ERROR:${c.id}` });
      }
    }

    if (uploaded.length === 0) continue;

    // Re-check pause immediately before reservation/delivery
    if (await isPaused()) {
      report.skippedPaused = true;
      break;
    }

    const batchId = randomUUID();
    const reserved: typeof uploaded = await db.$transaction(async (tx: any) => {
      await lockOwner(tx, site.userId);
      const created: typeof uploaded = [];
      for (const item of uploaded) {
        const dup = await tx.externalDelivery.findUnique({ where: { creativeId: item.creativeId } });
        if (dup) continue;
        const activePin = await tx.pin.findFirst({
          where: { creativeId: item.creativeId, status: { in: [...BLOCKING_PIN_STATUSES] } },
          select: { id: true },
        });
        if (activePin) continue;
        await tx.externalDelivery.create({
          data: {
            batchId,
            creativeId: item.creativeId,
            websiteId: site.id,
            userId: site.userId,
            channel: WORDPRESS_CONNECTOR_CHANNEL,
            boardName: item.boardName,
            releaseAt: item.releaseAt,
            title: item.title,
            description: item.description,
            destinationUrl: item.destinationUrl,
            sourceImage: item.sourceImageUrl,
            imageUrl: item.imageUrl,
            imageBytes: item.imageBytes,
            imageSha256: item.imageSha256,
          },
        });
        created.push(item);
      }
      return created;
    });

    if (reserved.length === 0) continue;

    try {
      const res = await httpFetch(`${base}/pins`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'PinPilotAI-WordPressConnector/1.1',
          'X-PinPilot-Token': token,
        },
        body: JSON.stringify({
          batchId,
          websiteDomain: site.domain,
          items: reserved.map((r) => ({
            creativeId: r.creativeId,
            title: r.title,
            description: r.description,
            destinationUrl: r.destinationUrl,
            imageUrl: r.imageUrl,
            boardName: r.boardName,
            boardSlug: r.boardSlug,
            releaseAt: r.releaseAt.toISOString(),
          })),
        }),
        signal: AbortSignal.timeout(15000),
      });

      let ack: any = null;
      if (res.ok) {
        try {
          ack = await res.json();
        } catch {
          ack = null;
        }
      }

      if (!res.ok || !ack || typeof ack !== 'object' || ack.ok !== true || !Array.isArray(ack.acceptedIds)) {
        await db.externalDelivery.deleteMany({
          where: { userId: site.userId, batchId, channel: WORDPRESS_CONNECTOR_CHANNEL },
        });
        const reason = !res.ok ? `WP_PINS_HTTP_${res.status}` : 'INVALID_WORDPRESS_ACK';
        await db.website.update({
          where: { id: site.id },
          data: { wpConnectorLastError: reason },
        });
        report.failedCount += reserved.length;
        report.errors.push({ websiteId: site.id, reason });
        continue;
      }

      const reservedSet = new Set(reserved.map((r) => r.creativeId));
      const confirmed = new Set<string>([
        ...ack.acceptedIds.filter((id: unknown): id is string => typeof id === 'string' && reservedSet.has(id)),
        ...(Array.isArray(ack.duplicateIds)
          ? ack.duplicateIds.filter((id: unknown): id is string => typeof id === 'string' && reservedSet.has(id))
          : []),
      ]);
      const unconfirmed = reserved.map((r) => r.creativeId).filter((id) => !confirmed.has(id));
      if (unconfirmed.length > 0) {
        await db.externalDelivery.deleteMany({
          where: {
            userId: site.userId,
            batchId,
            channel: WORDPRESS_CONNECTOR_CHANNEL,
            creativeId: { in: unconfirmed },
          },
        });
        report.failedCount += unconfirmed.length;
      }

      report.pushedCount += confirmed.size;
      await db.website.update({
        where: { id: site.id },
        data: {
          wpConnectorLastPushAt: new Date(nowMs),
          wpConnectorLastError:
            unconfirmed.length > 0 ? `${unconfirmed.length} item(s) unconfirmed; retryable.` : null,
        },
      });
    } catch (err: any) {
      await db.externalDelivery.deleteMany({
        where: { userId: site.userId, batchId, channel: WORDPRESS_CONNECTOR_CHANNEL },
      });
      const reason = err?.message || 'WP_PINS_NETWORK_ERROR';
      await db.website.update({
        where: { id: site.id },
        data: { wpConnectorLastError: reason },
      });
      report.failedCount += reserved.length;
      report.errors.push({ websiteId: site.id, reason });
    }
  }

  return report;
}
