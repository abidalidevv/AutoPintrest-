import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { resolvePinReadRoot, resolveUploadsDir } from '@pinpilot/config';
import { lockOwner, matchesWebsite } from '@pinpilot/database';
import { validateSafeUrl } from '@pinpilot/integrations';
import { EncryptionService, PAUSE_KEY } from '@pinpilot/shared';
import { PrismaService } from '../common/prisma.service.js';
import { getSharedRedis } from '../common/redis.service.js';
import type {
  ConfigureWordPressConnectorDto,
  PushWordPressConnectorDto,
  PublishingMethod,
} from '../dto/website.dto.js';

export const WORDPRESS_CONNECTOR_CHANNEL = 'WORDPRESS_CONNECTOR';

const BLOCKING_PIN_STATUSES = ['SCHEDULED', 'PROCESSING', 'PUBLISHED', 'DRY_RUN_READY'] as const;

// Valid minimal 1x1 PNG (68 bytes) for verifying WordPress Media Library write end-to-end
const TEST_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

export type ConnectorHttpFetcher = (
  url: string,
  init: RequestInit,
) => Promise<{ ok: boolean; status: number; json: () => Promise<any>; text: () => Promise<string> }>;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function normalizeConnectorUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  if (!['https:', 'http:'].includes(parsed.protocol)) {
    throw new BadRequestException('WordPress Connector URL must use http:// or https://');
  }
  return parsed.toString().replace(/\/+$/, '');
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
    const u = new URL(raw);
    const h = u.hostname.toLowerCase();
    return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '0.0.0.0';
  } catch {
    return true;
  }
}

function encryptPairingToken(plain: string): string {
  const enc = EncryptionService.encrypt(plain);
  return JSON.stringify(enc);
}

function decryptPairingToken(stored: string | null | undefined): string | null {
  if (!stored) return null;
  try {
    const parsed = JSON.parse(stored);
    return EncryptionService.decrypt(parsed);
  } catch {
    return null;
  }
}

/**
 * Resolves a local PinPilot creative image URL (e.g. /uploads/creatives/abc.png or
 * http://localhost:4000/uploads/creatives/abc.png) across default uploads/ and any
 * configured external PinStorage drive (D:\, E:\, etc.) and reads real PNG bytes.
 */
async function readLocalCreativePng(imageUrl: string): Promise<{ buffer: Buffer; filename: string } | null> {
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
    // fallback to default uploads dir
  }
  try {
    roots.add(resolveUploadsDir());
  } catch {
    // ignore
  }

  for (const root of roots) {
    const candidate = path.resolve(root, cleanRel);
    const rootResolved = path.resolve(root);
    if (!candidate.startsWith(rootResolved)) continue;
    try {
      const buffer = await readFile(candidate);
      if (buffer.length >= 24 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
        return { buffer, filename: path.basename(candidate) };
      }
    } catch {
      // try next root (e.g. switched drive)
    }
  }
  return null;
}

@Injectable()
export class WordPressConnectorService {
  constructor(private readonly prisma: PrismaService) {}

  private httpFetcher: ConnectorHttpFetcher = (url, init) => fetch(url, init) as any;
  private pauseChecker: () => Promise<boolean> = async () => {
    const redis = await getSharedRedis();
    // Fail closed: if Redis is unavailable we cannot verify Emergency Pause All status.
    if (!redis) return true;
    try {
      const val = await redis.get(PAUSE_KEY);
      return val === 'true' || val === '1';
    } catch {
      return true;
    }
  };
  private localPngReader: (imageUrl: string) => Promise<{ buffer: Buffer; filename: string } | null> =
    readLocalCreativePng;

  setHttpFetcherForTest(fetcher: ConnectorHttpFetcher) {
    this.httpFetcher = fetcher;
  }

  setPauseCheckerForTest(checker: () => Promise<boolean>) {
    this.pauseChecker = checker;
  }

  setLocalPngReaderForTest(reader: (imageUrl: string) => Promise<{ buffer: Buffer; filename: string } | null>) {
    this.localPngReader = reader;
  }

  private async getOwnedWebsite(websiteId: string, userId: string) {
    const website = await this.prisma.website.findFirst({
      where: { id: websiteId, userId },
    });
    if (!website) {
      throw new NotFoundException(`Website ${websiteId} not found`);
    }
    return website;
  }

  private resolveAuthToken(website: any, headerToken?: string): string | null {
    if (headerToken && headerToken.trim()) return headerToken.trim();
    return decryptPairingToken(website.wpConnectorTokenEncrypted);
  }

  private async getBoardFeedLinks(websiteId: string, userId: string, base: string) {
    const grouped = await this.prisma.externalDelivery.findMany({
      where: { userId, websiteId, channel: WORDPRESS_CONNECTOR_CHANNEL },
      select: { boardName: true, releaseAt: true },
    });
    const now = Date.now();
    const map = new Map<string, { boardName: string; boardSlug: string; dueCount: number; scheduledCount: number; rssUrl: string }>();
    for (const row of grouped) {
      const name = row.boardName || 'General';
      const slug = slugifyBoard(name);
      if (!map.has(slug)) {
        map.set(slug, {
          boardName: name,
          boardSlug: slug,
          dueCount: 0,
          scheduledCount: 0,
          rssUrl: `${base}/boards/${slug}.xml`,
        });
      }
      const entry = map.get(slug)!;
      if (row.releaseAt.getTime() > now) entry.scheduledCount++;
      else entry.dueCount++;
    }
    return [...map.values()];
  }

  async getStatus(websiteId: string, userId: string) {
    const website = await this.getOwnedWebsite(websiteId, userId);
    const [wpDeliveries, otherDeliveries, scheduledDeliveries] = await Promise.all([
      this.prisma.externalDelivery.count({
        where: { userId, websiteId, channel: WORDPRESS_CONNECTOR_CHANNEL },
      }),
      this.prisma.externalDelivery.count({
        where: { userId, websiteId, channel: { not: WORDPRESS_CONNECTOR_CHANNEL } },
      }),
      this.prisma.externalDelivery.count({
        where: {
          userId,
          websiteId,
          channel: WORDPRESS_CONNECTOR_CHANNEL,
          releaseAt: { gt: new Date() },
        },
      }),
    ]);

    const defaultBase = `${website.baseUrl.replace(/\/+$/, '')}/wp-json/pinpilot-connector/v1`;
    const connectorUrl = (website.wpConnectorUrl || defaultBase).replace(/\/+$/, '');
    const boards = await this.getBoardFeedLinks(website.id, userId, connectorUrl);

    return {
      websiteId: website.id,
      websiteName: website.name,
      preferredPublishingMethod: (website.preferredPublishingMethod || 'PINTEREST_API') as PublishingMethod,
      wpConnectorEnabled: Boolean(website.wpConnectorEnabled),
      autoSchedule: Boolean(website.wpConnectorAutoSchedule),
      defaultBoard: website.wpConnectorDefaultBoard || `${website.name} Pins`,
      connectorUrl,
      rssFeedUrl: `${connectorUrl}/rss.xml`,
      boards,
      hasToken: Boolean(website.wpConnectorTokenHash),
      persistentPairing: Boolean(website.wpConnectorTokenEncrypted),
      verifiedAt: website.wpConnectorVerifiedAt,
      lastPushAt: website.wpConnectorLastPushAt,
      lastError: website.wpConnectorLastError,
      deliveredViaWordPressConnector: wpDeliveries,
      scheduledOnWordPress: scheduledDeliveries,
      deliveredViaOtherChannels: otherDeliveries,
      note: 'Optional integration. Disabled by default. Existing Pinterest API, RSS, CSV, and Sandbox workflows keep working without installing the WordPress plugin.',
    };
  }

  async configure(websiteId: string, userId: string, dto: ConfigureWordPressConnectorDto) {
    const website = await this.getOwnedWebsite(websiteId, userId);

    const nextConnectorUrl = dto.connectorUrl !== undefined
      ? normalizeConnectorUrl(dto.connectorUrl)
      : website.wpConnectorUrl;

    if (nextConnectorUrl) {
      await validateSafeUrl(nextConnectorUrl);
    }

    let generatedToken: string | null = null;
    let nextTokenHash = website.wpConnectorTokenHash;
    let nextTokenEncrypted = website.wpConnectorTokenEncrypted;
    if (dto.rotateToken || (dto.enabled === true && !website.wpConnectorTokenHash)) {
      generatedToken = `pp_wp_${randomBytes(24).toString('hex')}`;
      nextTokenHash = hashToken(generatedToken);
      nextTokenEncrypted = encryptPairingToken(generatedToken);
    }

    const updated = await this.prisma.website.update({
      where: { id: website.id },
      data: {
        ...(dto.preferredPublishingMethod !== undefined
          ? { preferredPublishingMethod: dto.preferredPublishingMethod }
          : {}),
        ...(dto.enabled !== undefined ? { wpConnectorEnabled: dto.enabled } : {}),
        ...(dto.autoSchedule !== undefined ? { wpConnectorAutoSchedule: dto.autoSchedule } : {}),
        ...(dto.defaultBoard !== undefined ? { wpConnectorDefaultBoard: dto.defaultBoard.trim() || null } : {}),
        ...(dto.connectorUrl !== undefined ? { wpConnectorUrl: nextConnectorUrl } : {}),
        ...(generatedToken
          ? {
              wpConnectorTokenHash: nextTokenHash,
              wpConnectorTokenEncrypted: nextTokenEncrypted,
              wpConnectorVerifiedAt: null,
            }
          : {}),
        wpConnectorLastError: null,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'WORDPRESS_CONNECTOR_UPDATED',
        resourceType: 'WEBSITE',
        resourceId: website.id,
        diffJson: {
          preferredPublishingMethod: updated.preferredPublishingMethod,
          wpConnectorEnabled: updated.wpConnectorEnabled,
          wpConnectorAutoSchedule: updated.wpConnectorAutoSchedule,
          connectorUrl: updated.wpConnectorUrl,
          tokenRotated: Boolean(generatedToken),
        },
      },
    });

    return {
      status: await this.getStatus(website.id, userId),
      ...(generatedToken ? { pairingTokenOnce: generatedToken } : {}),
    };
  }

  async testConnection(websiteId: string, userId: string, headerToken?: string) {
    const website = await this.getOwnedWebsite(websiteId, userId);
    if (!website.wpConnectorEnabled) {
      throw new BadRequestException(
        'WordPress Connector is disabled for this website. Enable it first to test.',
      );
    }
    const base = normalizeConnectorUrl(
      website.wpConnectorUrl || `${website.baseUrl.replace(/\/+$/, '')}/wp-json/pinpilot-connector/v1`,
    );
    await validateSafeUrl(base);

    const token = this.resolveAuthToken(website, headerToken);
    if (!token) {
      throw new BadRequestException('No pairing token stored. Generate a pairing token first.');
    }

    try {
      const res = await this.httpFetcher(`${base}/health`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'PinPilotAI-WordPressConnector/1.1',
          'X-PinPilot-Token': token,
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        const message = `HTTP ${res.status} from ${base}/health`;
        await this.prisma.website.update({
          where: { id: website.id },
          data: { wpConnectorLastError: message },
        });
        return { ok: false, status: res.status, message, rssFeedUrl: `${base}/rss.xml` };
      }
      const data = await res.json().catch(() => ({}));
      const verifiedAt = new Date();
      await this.prisma.website.update({
        where: { id: website.id },
        data: { wpConnectorVerifiedAt: verifiedAt, wpConnectorLastError: null },
      });
      return {
        ok: true,
        status: res.status,
        verifiedAt,
        pluginVersion: data.version || 'unknown',
        itemCount: data.itemCount ?? 0,
        mediaCount: data.mediaCount ?? 0,
        dueCount: data.dueCount ?? 0,
        scheduledCount: data.scheduledCount ?? 0,
        rssFeedUrl: data.rssUrl || `${base}/rss.xml`,
        boards: data.boards || [],
      };
    } catch (err: any) {
      const message = err?.message || 'Unable to reach WordPress Connector endpoint';
      await this.prisma.website.update({
        where: { id: website.id },
        data: { wpConnectorLastError: message },
      });
      throw new ServiceUnavailableException(message);
    }
  }

  async testImageUpload(websiteId: string, userId: string, headerToken?: string) {
    const website = await this.getOwnedWebsite(websiteId, userId);
    if (!website.wpConnectorEnabled) {
      throw new BadRequestException('Enable WordPress Connector before testing image upload.');
    }
    const base = normalizeConnectorUrl(
      website.wpConnectorUrl || `${website.baseUrl.replace(/\/+$/, '')}/wp-json/pinpilot-connector/v1`,
    );
    await validateSafeUrl(base);

    const token = this.resolveAuthToken(website, headerToken);
    if (!token) {
      throw new BadRequestException('No pairing token stored. Generate a pairing token first.');
    }

    const res = await this.httpFetcher(`${base}/media`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'PinPilotAI-WordPressConnector/1.1',
        'X-PinPilot-Token': token,
      },
      body: JSON.stringify({
        creativeId: `pinpilot-healthcheck-${website.id.slice(0, 8)}`,
        filename: 'pinpilot-connector-check.png',
        title: 'PinPilot Connector Media Upload Check',
        contentBase64: TEST_PNG_BUFFER.toString('base64'),
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      const msg = `Media upload test failed (HTTP ${res.status}): ${text.slice(0, 200)}`;
      await this.prisma.website.update({
        where: { id: website.id },
        data: { wpConnectorLastError: msg },
      });
      throw new ServiceUnavailableException(msg);
    }

    const data = await res.json().catch(() => ({}));
    if (!data?.url || typeof data.url !== 'string' || !data.url.startsWith('https://')) {
      throw new ServiceUnavailableException('WordPress did not return a permanent HTTPS media URL.');
    }

    return {
      ok: true,
      url: data.url,
      attachmentId: data.attachmentId ?? 0,
      bytes: data.bytes ?? TEST_PNG_BUFFER.length,
      deduplicated: Boolean(data.deduplicated),
    };
  }

  /**
   * Uploads real PNG bytes from local / D-drive / external PinStorage to WordPress Media Library
   * so Pinterest receives a permanent public HTTPS URL even while the user's PC is switched off.
   */
  private async uploadCreativeMediaToWordPress(
    base: string,
    token: string,
    creativeId: string,
    title: string,
    imageUrl: string,
  ): Promise<{ url: string; bytes: number; sha256: string }> {
    const local = await this.localPngReader(imageUrl);
    if (!local) {
      // Only allow forwarding if it is ALREADY a public HTTPS URL (never localhost!)
      if (imageUrl.startsWith('https://') && !isLocalUrl(imageUrl)) {
        return {
          url: imageUrl,
          bytes: 0,
          sha256: createHash('sha256').update(`${creativeId}|${imageUrl}`).digest('hex'),
        };
      }
      throw new Error(`LOCAL_PNG_NOT_FOUND: Cannot locate PNG bytes for ${imageUrl} on configured storage drives.`);
    }

    const res = await this.httpFetcher(`${base}/media`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'PinPilotAI-WordPressConnector/1.1',
        'X-PinPilot-Token': token,
      },
      body: JSON.stringify({
        creativeId,
        filename: local.filename.endsWith('.png') ? local.filename : `${creativeId}.png`,
        title,
        contentBase64: local.buffer.toString('base64'),
      }),
      signal: AbortSignal.timeout(20000),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`WP_MEDIA_HTTP_${res.status}: ${text.slice(0, 180)}`);
    }

    const data = await res.json().catch(() => ({}));
    if (!data?.url || typeof data.url !== 'string' || !data.url.startsWith('https://') || isLocalUrl(data.url)) {
      throw new Error('WP_MEDIA_INVALID_URL: WordPress did not return a permanent public HTTPS URL.');
    }

    return {
      url: data.url,
      bytes: Number(data.bytes || local.buffer.length),
      sha256: String(data.sha256 || createHash('sha256').update(local.buffer).digest('hex')),
    };
  }

  /**
   * Pushes explicitly selected creatives to the optional WordPress Connector plugin.
   * - Respects Redis emergency PAUSE ALL.
   * - Uploads actual PNG binaries from local / D-drive PinStorage to WordPress Media Library.
   * - Supports future UTC releaseAt scheduling (so WordPress serves RSS while PC is off).
   * - Verifies actual WordPress acceptance response and handles partial failures cleanly.
   * - Strictly prevents duplicate publishing across API / existing RSS / CSV / Sandbox / WP Connector.
   */
  async pushCreatives(
    websiteId: string,
    userId: string,
    dto: PushWordPressConnectorDto,
    headerToken?: string,
  ) {
    const website = await this.getOwnedWebsite(websiteId, userId);

    if (!website.wpConnectorEnabled) {
      throw new BadRequestException(
        'WordPress Connector is disabled by default for this website. Enable it in Websites → WP Connector before pushing.',
      );
    }

    if (dto.campaignId) {
      const campaign = await this.prisma.campaign.findFirst({
        where: { id: dto.campaignId, userId, websiteId: website.id },
      });
      if (!campaign) {
        throw new NotFoundException(`Campaign ${dto.campaignId} not found for this website`);
      }
      const effectiveMethod = campaign.preferredPublishingMethod || website.preferredPublishingMethod || 'PINTEREST_API';
      if (effectiveMethod !== WORDPRESS_CONNECTOR_CHANNEL && !campaign.wpConnectorEnabled) {
        throw new BadRequestException(
          `Campaign "${campaign.name}" is configured to use ${effectiveMethod}. Switch its preferred publishing method to WORDPRESS_CONNECTOR or enable the WordPress Connector on the campaign.`,
        );
      }
    }

    const isDryRun = dto.dryRun !== false;
    if (!isDryRun && (await this.pauseChecker())) {
      throw new ServiceUnavailableException(
        'PUBLISHING_PAUSED_OR_REDIS_UNAVAILABLE: Emergency Pause All (pinpilot:publishing_paused) is active or Redis is unavailable. Previously transferred WordPress releases require separate cancellation or suspension in WordPress Admin.',
      );
    }

    const uniqueIds = [...new Set((dto.creativeIds || []).filter(Boolean))];
    if (uniqueIds.length === 0) {
      throw new BadRequestException('Select at least one creative ID to push.');
    }

    const base = normalizeConnectorUrl(
      website.wpConnectorUrl || `${website.baseUrl.replace(/\/+$/, '')}/wp-json/pinpilot-connector/v1`,
    );
    const rssFeedUrl = `${base}/rss.xml`;
    const boardName = dto.boardName?.trim() || website.wpConnectorDefaultBoard || `${website.name} Pins`;
    const boardSlug = slugifyBoard(boardName);

    let token: string | null = null;
    if (!isDryRun) {
      await validateSafeUrl(base);
      token = this.resolveAuthToken(website, headerToken);
      if (!token) {
        throw new BadRequestException('No pairing token stored. Generate a pairing token first.');
      }
    }

    const baseReleaseMs = dto.releaseAt ? Date.parse(dto.releaseAt) : Date.now();
    if (dto.releaseAt && Number.isNaN(baseReleaseMs)) {
      throw new BadRequestException('releaseAt must be a valid ISO-8601 date string.');
    }
    const intervalMs = Math.max(0, Number(dto.intervalMinutes ?? 0)) * 60_000;

    const candidates = await this.prisma.pinCreative.findMany({
      where: {
        id: { in: uniqueIds },
        campaign: { userId, websiteId: website.id },
      },
      include: {
        campaign: { include: { website: true } },
        externalDelivery: true,
        pins: {
          where: { status: { in: [...BLOCKING_PIN_STATUSES] } },
          select: { id: true, status: true },
        },
      },
    });

    const foundById = new Map(candidates.map((c) => [c.id, c]));
    const accepted: Array<{
      creativeId: string;
      title: string;
      description: string;
      destinationUrl: string;
      sourceImageUrl: string;
      boardName: string;
      boardSlug: string;
      releaseAt: Date;
    }> = [];
    const blocked: Array<{ creativeId: string; reason: string; existingChannel?: string }> = [];

    for (const creativeId of uniqueIds) {
      const creative = foundById.get(creativeId);
      if (!creative) {
        blocked.push({ creativeId, reason: 'NOT_FOUND_OR_WRONG_WEBSITE' });
        continue;
      }
      if (!['APPROVED', 'SELECTED', 'SCHEDULED'].includes(creative.status)) {
        blocked.push({ creativeId, reason: `INVALID_STATUS_${creative.status}` });
        continue;
      }
      if (!matchesWebsite(creative.destinationUrl, website.baseUrl)) {
        blocked.push({ creativeId, reason: 'DESTINATION_DOMAIN_MISMATCH' });
        continue;
      }
      if (creative.externalDelivery) {
        blocked.push({
          creativeId,
          reason: 'DUPLICATE_EXTERNAL_DELIVERY',
          existingChannel: creative.externalDelivery.channel,
        });
        continue;
      }
      if (creative.pins.length > 0) {
        blocked.push({
          creativeId,
          reason: 'DUPLICATE_PIN_ALREADY_SCHEDULED_OR_PUBLISHED',
          existingChannel: creative.pins[0]!.status === 'DRY_RUN_READY' ? 'SANDBOX_DRY_RUN' : 'PINTEREST_API',
        });
        continue;
      }

      const releaseAt = new Date(baseReleaseMs + accepted.length * intervalMs);
      accepted.push({
        creativeId: creative.id,
        title: creative.title,
        description: creative.description,
        destinationUrl: creative.destinationUrl,
        sourceImageUrl: creative.imageUrl,
        boardName,
        boardSlug,
        releaseAt,
      });
    }

    if (isDryRun) {
      return {
        dryRun: true,
        channel: WORDPRESS_CONNECTOR_CHANNEL,
        connectorUrl: base,
        rssFeedUrl,
        boardRssFeedUrl: `${base}/boards/${boardSlug}.xml`,
        pushedCount: 0,
        wouldPushCount: accepted.length,
        blockedCount: blocked.length,
        wouldPush: accepted.map((a) => ({
          creativeId: a.creativeId,
          title: a.title,
          destinationUrl: a.destinationUrl,
          boardName: a.boardName,
          releaseAt: a.releaseAt.toISOString(),
        })),
        blocked,
      };
    }

    if (accepted.length === 0) {
      return {
        dryRun: false,
        channel: WORDPRESS_CONNECTOR_CHANNEL,
        connectorUrl: base,
        rssFeedUrl,
        boardRssFeedUrl: `${base}/boards/${boardSlug}.xml`,
        pushedCount: 0,
        failedCount: 0,
        blockedCount: blocked.length,
        pushed: [],
        failed: [],
        blocked,
      };
    }

    const batchId = randomUUID();
    const uploadedItems: Array<{
      creativeId: string;
      title: string;
      description: string;
      destinationUrl: string;
      imageUrl: string;
      sourceImageUrl: string;
      imageBytes: number;
      imageSha256: string;
      boardName: string;
      boardSlug: string;
      releaseAt: Date;
    }> = [];
    const failed: Array<{ creativeId: string; reason: string }> = [];

    // 1. Upload real PNG binaries to WordPress Media Library per item (handles partial failures cleanly)
    for (const item of accepted) {
      try {
        const media = await this.uploadCreativeMediaToWordPress(
          base,
          token!,
          item.creativeId,
          item.title,
          item.sourceImageUrl,
        );
        uploadedItems.push({
          ...item,
          imageUrl: media.url,
          imageBytes: media.bytes,
          imageSha256: media.sha256,
        });
      } catch (err: any) {
        failed.push({
          creativeId: item.creativeId,
          reason: err?.message || 'MEDIA_UPLOAD_FAILED',
        });
      }
    }

    if (uploadedItems.length === 0) {
      const msg = failed[0]?.reason || 'All media uploads failed';
      await this.prisma.website.update({
        where: { id: website.id },
        data: { wpConnectorLastError: msg },
      });
      return {
        dryRun: false,
        channel: WORDPRESS_CONNECTOR_CHANNEL,
        batchId,
        connectorUrl: base,
        rssFeedUrl,
        boardRssFeedUrl: `${base}/boards/${boardSlug}.xml`,
        pushedCount: 0,
        failedCount: failed.length,
        blockedCount: blocked.length,
        pushed: [],
        failed,
        blocked,
      };
    }

    // 2. Reserve ExternalDelivery rows inside owner-locked PostgreSQL transaction
    const reserved = await this.prisma.$transaction(async (tx) => {
      await lockOwner(tx, userId);
      const created: typeof uploadedItems = [];
      for (const item of uploadedItems) {
        const existingDelivery = await tx.externalDelivery.findUnique({
          where: { creativeId: item.creativeId },
        });
        if (existingDelivery) {
          blocked.push({
            creativeId: item.creativeId,
            reason: 'DUPLICATE_EXTERNAL_DELIVERY',
            existingChannel: existingDelivery.channel,
          });
          continue;
        }
        const existingPin = await tx.pin.findFirst({
          where: { creativeId: item.creativeId, status: { in: [...BLOCKING_PIN_STATUSES] } },
          select: { id: true, status: true },
        });
        if (existingPin) {
          blocked.push({
            creativeId: item.creativeId,
            reason: 'DUPLICATE_PIN_ALREADY_SCHEDULED_OR_PUBLISHED',
            existingChannel: existingPin.status === 'DRY_RUN_READY' ? 'SANDBOX_DRY_RUN' : 'PINTEREST_API',
          });
          continue;
        }

        await tx.externalDelivery.create({
          data: {
            batchId,
            creativeId: item.creativeId,
            websiteId: website.id,
            userId,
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

    if (reserved.length === 0) {
      return {
        dryRun: false,
        channel: WORDPRESS_CONNECTOR_CHANNEL,
        batchId,
        connectorUrl: base,
        rssFeedUrl,
        boardRssFeedUrl: `${base}/boards/${boardSlug}.xml`,
        pushedCount: 0,
        failedCount: failed.length,
        blockedCount: blocked.length,
        pushed: [],
        failed,
        blocked,
      };
    }

    // 3. Register scheduled Pin entries in WordPress & verify actual acceptance response
    try {
      const res = await this.httpFetcher(`${base}/pins`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'PinPilotAI-WordPressConnector/1.1',
          'X-PinPilot-Token': token!,
        },
        body: JSON.stringify({
          batchId,
          websiteDomain: website.domain,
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

      if (!res.ok) {
        const body = await res.text().catch(() => '');
        await this.prisma.externalDelivery.deleteMany({
          where: { userId, batchId, channel: WORDPRESS_CONNECTOR_CHANNEL },
        });
        const msg = `WordPress Connector returned HTTP ${res.status}: ${body.slice(0, 200)}`;
        await this.prisma.website.update({
          where: { id: website.id },
          data: { wpConnectorLastError: msg },
        });
        throw new ServiceUnavailableException(msg);
      }

      let ack: any;
      try {
        ack = await res.json();
      } catch {
        ack = null;
      }

      if (!ack || typeof ack !== 'object' || ack.ok !== true || !Array.isArray(ack.acceptedIds)) {
        await this.prisma.externalDelivery.deleteMany({
          where: { userId, batchId, channel: WORDPRESS_CONNECTOR_CHANNEL },
        });
        const msg =
          'INVALID_WORDPRESS_ACK: WordPress did not return a valid acceptance acknowledgement ({ ok: true, acceptedIds: [...] }). Reservations rolled back; retry safely.';
        await this.prisma.website.update({
          where: { id: website.id },
          data: { wpConnectorLastError: msg },
        });
        throw new ServiceUnavailableException(msg);
      }

      const reservedIdSet = new Set(reserved.map((r) => r.creativeId));
      const acceptedIds: string[] = ack.acceptedIds.filter(
        (id: unknown): id is string => typeof id === 'string' && reservedIdSet.has(id),
      );
      const duplicateIds: string[] = Array.isArray(ack.duplicateIds)
        ? ack.duplicateIds.filter((id: unknown): id is string => typeof id === 'string' && reservedIdSet.has(id))
        : [];
      const confirmedSet = new Set([...acceptedIds, ...duplicateIds]);

      // Remove reservations for any item WordPress explicitly rejected so it stays retryable
      const unconfirmedIds = reserved
        .map((r) => r.creativeId)
        .filter((id) => !confirmedSet.has(id));
      if (unconfirmedIds.length > 0) {
        await this.prisma.externalDelivery.deleteMany({
          where: {
            userId,
            batchId,
            channel: WORDPRESS_CONNECTOR_CHANNEL,
            creativeId: { in: unconfirmedIds },
          },
        });
        for (const uid of unconfirmedIds) {
          const rej = Array.isArray(ack?.rejected) ? ack.rejected.find((x: any) => x.creativeId === uid) : null;
          failed.push({ creativeId: uid, reason: rej?.reason || 'NOT_ACCEPTED_BY_WORDPRESS' });
        }
      }

      const confirmedItems = reserved.filter((r) => confirmedSet.has(r.creativeId));
      await this.prisma.website.update({
        where: { id: website.id },
        data: {
          wpConnectorLastPushAt: new Date(),
          wpConnectorLastError: failed.length > 0 ? `${failed.length} item(s) failed; retryable.` : null,
        },
      });

      return {
        dryRun: false,
        channel: WORDPRESS_CONNECTOR_CHANNEL,
        batchId,
        connectorUrl: base,
        rssFeedUrl: ack?.rssUrl || rssFeedUrl,
        boardRssFeedUrl: `${base}/boards/${boardSlug}.xml`,
        pushedCount: confirmedItems.length,
        failedCount: failed.length,
        blockedCount: blocked.length,
        pushed: confirmedItems.map((c) => ({
          creativeId: c.creativeId,
          imageUrl: c.imageUrl,
          boardName: c.boardName,
          releaseAt: c.releaseAt.toISOString(),
        })),
        failed,
        blocked,
      };
    } catch (err: any) {
      if (err instanceof ServiceUnavailableException) throw err;
      await this.prisma.externalDelivery.deleteMany({
        where: { userId, batchId, channel: WORDPRESS_CONNECTOR_CHANNEL },
      });
      const msg = err?.message || 'Failed to deliver pins to WordPress Connector';
      await this.prisma.website.update({
        where: { id: website.id },
        data: { wpConnectorLastError: msg },
      });
      throw new ServiceUnavailableException(msg);
    }
  }
}
