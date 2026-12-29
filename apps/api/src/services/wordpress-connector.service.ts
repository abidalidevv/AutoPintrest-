import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { lockOwner, matchesWebsite } from '@pinpilot/database';
import { validateSafeUrl } from '@pinpilot/integrations';
import { PrismaService } from '../common/prisma.service.js';
import type {
  ConfigureWordPressConnectorDto,
  PushWordPressConnectorDto,
  PublishingMethod,
} from '../dto/website.dto.js';

export const WORDPRESS_CONNECTOR_CHANNEL = 'WORDPRESS_CONNECTOR';

const BLOCKING_PIN_STATUSES = ['SCHEDULED', 'PROCESSING', 'PUBLISHED', 'DRY_RUN_READY'] as const;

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

@Injectable()
export class WordPressConnectorService {
  constructor(private readonly prisma: PrismaService) {}

  private httpFetcher: ConnectorHttpFetcher = (url, init) => fetch(url, init) as any;

  setHttpFetcherForTest(fetcher: ConnectorHttpFetcher) {
    this.httpFetcher = fetcher;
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

  async getStatus(websiteId: string, userId: string) {
    const website = await this.getOwnedWebsite(websiteId, userId);
    const [wpDeliveries, otherDeliveries] = await Promise.all([
      this.prisma.externalDelivery.count({
        where: { userId, websiteId, channel: WORDPRESS_CONNECTOR_CHANNEL },
      }),
      this.prisma.externalDelivery.count({
        where: { userId, websiteId, channel: { not: WORDPRESS_CONNECTOR_CHANNEL } },
      }),
    ]);

    const defaultBase = `${website.baseUrl.replace(/\/+$/, '')}/wp-json/pinpilot-connector/v1`;
    const connectorUrl = website.wpConnectorUrl || defaultBase;

    return {
      websiteId: website.id,
      websiteName: website.name,
      preferredPublishingMethod: (website.preferredPublishingMethod || 'PINTEREST_API') as PublishingMethod,
      wpConnectorEnabled: Boolean(website.wpConnectorEnabled),
      connectorUrl,
      rssFeedUrl: `${connectorUrl.replace(/\/+$/, '')}/rss.xml`,
      hasToken: Boolean(website.wpConnectorTokenHash),
      verifiedAt: website.wpConnectorVerifiedAt,
      lastPushAt: website.wpConnectorLastPushAt,
      lastError: website.wpConnectorLastError,
      deliveredViaWordPressConnector: wpDeliveries,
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
    if (dto.rotateToken || (dto.enabled === true && !website.wpConnectorTokenHash)) {
      generatedToken = `pp_wp_${randomBytes(24).toString('hex')}`;
      nextTokenHash = hashToken(generatedToken);
    }

    const updated = await this.prisma.website.update({
      where: { id: website.id },
      data: {
        ...(dto.preferredPublishingMethod !== undefined
          ? { preferredPublishingMethod: dto.preferredPublishingMethod }
          : {}),
        ...(dto.enabled !== undefined ? { wpConnectorEnabled: dto.enabled } : {}),
        ...(dto.connectorUrl !== undefined ? { wpConnectorUrl: nextConnectorUrl } : {}),
        ...(generatedToken ? { wpConnectorTokenHash: nextTokenHash, wpConnectorVerifiedAt: null } : {}),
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

  async testConnection(websiteId: string, userId: string, plainToken?: string) {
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

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'PinPilotAI-WordPressConnector/1.0',
    };
    if (plainToken) {
      headers['X-PinPilot-Token'] = plainToken;
    }

    try {
      const res = await this.httpFetcher(`${base}/health`, {
        method: 'GET',
        headers,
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
      const verifiedAt = new Date();
      await this.prisma.website.update({
        where: { id: website.id },
        data: { wpConnectorVerifiedAt: verifiedAt, wpConnectorLastError: null },
      });
      return {
        ok: true,
        status: res.status,
        verifiedAt,
        rssFeedUrl: `${base}/rss.xml`,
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

  /**
   * Pushes explicitly selected creatives to the optional WordPress Connector plugin.
   * Strictly enforces cross-method duplicate prevention against:
   *  - ExternalDelivery (CSV Export, Existing RSS, or prior WordPress Connector push)
   *  - Active Pin rows (Official Pinterest API or Sandbox Dry-Run)
   */
  async pushCreatives(
    websiteId: string,
    userId: string,
    dto: PushWordPressConnectorDto,
    plainToken?: string,
  ) {
    const website = await this.getOwnedWebsite(websiteId, userId);

    if (!website.wpConnectorEnabled) {
      throw new BadRequestException(
        'WordPress Connector is disabled by default for this website. Enable it in Websites → WordPress Connector before pushing.',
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

    const uniqueIds = [...new Set((dto.creativeIds || []).filter(Boolean))];
    if (uniqueIds.length === 0) {
      throw new BadRequestException('Select at least one creative ID to push.');
    }

    const isDryRun = dto.dryRun !== false;
    const base = normalizeConnectorUrl(
      website.wpConnectorUrl || `${website.baseUrl.replace(/\/+$/, '')}/wp-json/pinpilot-connector/v1`,
    );
    const rssFeedUrl = `${base}/rss.xml`;

    if (!isDryRun) {
      await validateSafeUrl(base);
    }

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
    const accepted: Array<{ creativeId: string; title: string; destinationUrl: string; imageUrl: string; boardName: string }> = [];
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

      accepted.push({
        creativeId: creative.id,
        title: creative.title,
        destinationUrl: creative.destinationUrl,
        imageUrl: creative.imageUrl,
        boardName: dto.boardName?.trim() || `${website.name} Pins`,
      });
    }

    if (isDryRun) {
      return {
        dryRun: true,
        channel: WORDPRESS_CONNECTOR_CHANNEL,
        connectorUrl: base,
        rssFeedUrl,
        pushedCount: 0,
        wouldPushCount: accepted.length,
        blockedCount: blocked.length,
        wouldPush: accepted,
        blocked,
      };
    }

    if (accepted.length === 0) {
      return {
        dryRun: false,
        channel: WORDPRESS_CONNECTOR_CHANNEL,
        connectorUrl: base,
        rssFeedUrl,
        pushedCount: 0,
        blockedCount: blocked.length,
        pushed: [],
        blocked,
      };
    }

    // Re-check inside owner-locked PostgreSQL transaction and reserve ExternalDelivery records
    const batchId = randomUUID();
    const now = new Date();

    const reserved = await this.prisma.$transaction(async (tx) => {
      await lockOwner(tx, userId);
      const created: typeof accepted = [];
      for (const item of accepted) {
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

        const creative = foundById.get(item.creativeId)!;
        const sha = createHash('sha256')
          .update(`${item.creativeId}|${item.destinationUrl}|${item.imageUrl}`)
          .digest('hex');

        await tx.externalDelivery.create({
          data: {
            batchId,
            creativeId: item.creativeId,
            websiteId: website.id,
            userId,
            channel: WORDPRESS_CONNECTOR_CHANNEL,
            boardName: item.boardName,
            releaseAt: now,
            title: creative.title,
            description: creative.description,
            destinationUrl: creative.destinationUrl,
            sourceImage: creative.imageUrl,
            imageUrl: creative.imageUrl,
            imageBytes: 0,
            imageSha256: sha,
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
        connectorUrl: base,
        rssFeedUrl,
        pushedCount: 0,
        blockedCount: blocked.length,
        pushed: [],
        blocked,
      };
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': 'PinPilotAI-WordPressConnector/1.0',
    };
    if (plainToken) {
      headers['X-PinPilot-Token'] = plainToken;
    }

    try {
      const res = await this.httpFetcher(`${base}/pins`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          batchId,
          websiteDomain: website.domain,
          items: reserved,
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        // Roll back reservations so owner can retry safely after fixing WP endpoint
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

      await this.prisma.website.update({
        where: { id: website.id },
        data: { wpConnectorLastPushAt: now, wpConnectorLastError: null },
      });

      return {
        dryRun: false,
        channel: WORDPRESS_CONNECTOR_CHANNEL,
        batchId,
        connectorUrl: base,
        rssFeedUrl,
        pushedCount: reserved.length,
        blockedCount: blocked.length,
        pushed: reserved,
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
