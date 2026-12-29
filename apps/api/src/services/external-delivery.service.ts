import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { isISO8601 } from 'class-validator';
import { resolveUploadsDir, resolvePinReadRoot } from '@pinpilot/config';
import { PinStatus, lockOwner, loadUses, matchesWebsite } from '@pinpilot/database';
import { generateExportPack, slotProblem, type ExportPinItem } from '@pinpilot/integrations';
import { assertRenderDigest, publicHttps, readPublicFile, verifyPublicImage } from '@pinpilot/pin-render';
import { PrismaService } from '../common/prisma.service.js';
import type { EnableFeedDto, ExportPackDto, ReceiptHistoryQueryDto } from '../dto/publishing.dto.js';

export type PublicFileFetcher = (
  raw: string,
  maxBytes: number,
  mime?: string,
) => Promise<Buffer>;

export type DomainProofChecker = (origin: string, challenge: string) => Promise<boolean>;
export type FeedRouteChecker = (feedUrl: string, expectedTitlePart: string) => Promise<boolean>;

const MAX_PNG_VERIFY_CONCURRENCY = 4;
const RSS_PAGE_SIZE = 5000;

function escapeXml(value: string): string {
  return (value || '')
    .replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function isLoopbackOrPrivateFeedHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^fe80:/i.test(host) ||
    /^f[cd][0-9a-f]{2}:/i.test(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  return false;
}

async function defaultDomainProofCheck(origin: string, challenge: string): Promise<boolean> {
  const safeOrigin = publicHttps(origin).origin;
  const targets = [
    `${safeOrigin}/.well-known/pinpilot-feed.txt`,
    `${safeOrigin}/`,
  ];
  for (const target of targets) {
    try {
      const text = (await readPublicFile(target, 2 * 1024 * 1024)).toString('utf8');
      if (target.endsWith('.txt') && text.trim() === challenge) return true;
      const metas = text.match(/<meta\s[^>]*>/gi) ?? [];
      if (metas.some(tag => /\sname=["']pinpilot-feed-verify["']/i.test(tag) &&
        new RegExp('\\scontent=["\']' + challenge + '["\']').test(tag))) return true;
    } catch {
      // Try next verification path
    }
  }
  return false;
}

async function defaultFeedRouteCheck(feedUrl: string, expectedDomain: string): Promise<boolean> {
  const parsed = new URL(feedUrl);
  if (parsed.protocol !== 'https:' || isLoopbackOrPrivateFeedHost(parsed.hostname)) {
    return false;
  }
  try {
    const body = (await readPublicFile(feedUrl, 16 * 1024 * 1024)).toString('utf8');
    return body.includes('<rss') && body.includes(expectedDomain);
  } catch {
    return false;
  }
}

@Injectable()
export class ExternalDeliveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly readPause: () => Promise<boolean>,
    private readonly publicFetcher?: PublicFileFetcher,
    private readonly domainProofChecker: DomainProofChecker = defaultDomainProofCheck,
    private readonly feedRouteChecker: FeedRouteChecker = defaultFeedRouteCheck,
  ) {}

  private resolveFeedOrigin(): {
    baseUrl: string | null;
    localBaseUrl: string;
    isPublicReachable: boolean;
    setupBlocker: string | null;
  } {
    const raw = (process.env.PUBLIC_FEED_BASE_URL || process.env.API_URL || process.env.APP_URL || '').trim();
    const fallbackLocal = 'http://127.0.0.1:4000';
    if (!raw) {
      return {
        baseUrl: null,
        localBaseUrl: fallbackLocal,
        isPublicReachable: false,
        setupBlocker: 'Configure a public HTTPS PUBLIC_FEED_BASE_URL or API_URL (non-loopback) before enabling a live Pinterest RSS feed.',
      };
    }
    try {
      const parsed = new URL(raw);
      const origin = `${parsed.protocol}//${parsed.host}`.replace(/\/$/, '');
      if (parsed.protocol !== 'https:' || isLoopbackOrPrivateFeedHost(parsed.hostname)) {
        return {
          baseUrl: null,
          localBaseUrl: origin,
          isPublicReachable: false,
          setupBlocker: `Feed origin '${origin}' is local/non-HTTPS and unreachable by Pinterest. Configure a public HTTPS PUBLIC_FEED_BASE_URL or API_URL.`,
        };
      }
      return { baseUrl: origin, localBaseUrl: origin, isPublicReachable: true, setupBlocker: null };
    } catch {
      return {
        baseUrl: null,
        localBaseUrl: fallbackLocal,
        isPublicReachable: false,
        setupBlocker: 'Invalid PUBLIC_FEED_BASE_URL / API_URL. Set a valid public HTTPS URL.',
      };
    }
  }

  private buildFeedUrl(publicId: string | null | undefined): string | null {
    if (!publicId) return null;
    const { baseUrl, isPublicReachable } = this.resolveFeedOrigin();
    if (!isPublicReachable || !baseUrl) return null;
    return `${baseUrl}/api/v1/feeds/pinterest/site/${publicId}.xml`;
  }

  private buildLocalPreviewFeedUrl(publicId: string | null | undefined): string | null {
    if (!publicId) return null;
    const { localBaseUrl, isPublicReachable } = this.resolveFeedOrigin();
    if (isPublicReachable) return null;
    return `${localBaseUrl}/api/v1/feeds/pinterest/site/${publicId}.xml`;
  }

  async setup(userId: string, websiteId: string) {
    const website = await this.prisma.website.findFirst({
      where: { id: websiteId, userId },
      include: { siteFeed: true },
    });
    if (!website) {
      throw new ForbiddenException('Website not found or access denied.');
    }

    const origin = publicHttps(website.baseUrl).origin;
    const existing = website.siteFeed;
    const challenge = existing?.challenge || randomBytes(16).toString('hex');

    const siteFeed = await this.prisma.siteFeed.upsert({
      where: { websiteId: website.id },
      create: {
        websiteId: website.id,
        origin,
        challenge,
        publicId: null,
        boardName: null,
        verifiedAt: null,
      },
      update: {
        origin,
        ...(existing?.origin !== origin ? { verifiedAt: null, publicId: null } : {}),
        ...(existing?.challenge ? {} : { challenge }),
      },
    });

    const { isPublicReachable, setupBlocker } = this.resolveFeedOrigin();
    const isEnabled = Boolean(siteFeed.publicId && siteFeed.verifiedAt && isPublicReachable);
    const dueCount =
      siteFeed.publicId && siteFeed.boardName
        ? await this.prisma.externalDelivery.count({
            where: {
              feedId: siteFeed.publicId,
              websiteId: siteFeed.websiteId,
              channel: 'RSS',
              boardName: siteFeed.boardName,
              heldReason: null,
              releaseAt: { lte: new Date() },
            },
          })
        : 0;
    const capacityLimit = RSS_PAGE_SIZE;
    const capacityWarning =
      dueCount > capacityLimit
        ? `RSS feed exceeds ${capacityLimit} due items (${dueCount}). Older releases are on following pages. Check imports because feed readers may only fetch the first page.`
        : dueCount >= 4000
          ? `RSS has ${dueCount} due items. Each page holds up to ${capacityLimit} releases. Check imports before older items move to the next page.`
          : null;

    return {
      success: true,
      websiteId: website.id,
      origin: siteFeed.origin,
      challenge: siteFeed.challenge,
      enabled: isEnabled,
      isPublicReachable,
      setupBlocker,
      dueCount,
      capacityLimit,
      capacityWarning,
      boardName: siteFeed.boardName,
      verifiedAt: siteFeed.verifiedAt ? siteFeed.verifiedAt.toISOString() : null,
      feedUrl: isEnabled ? this.buildFeedUrl(siteFeed.publicId) : null,
      localPreviewUrl: siteFeed.publicId ? this.buildLocalPreviewFeedUrl(siteFeed.publicId) : null,
      metaTag: `<meta name="pinpilot-feed-verify" content="${siteFeed.challenge}" />`,
      wellKnownPath: '/.well-known/pinpilot-feed.txt',
    };
  }

  async enable(userId: string, dto: EnableFeedDto) {
    if (dto.claimed !== true) {
      throw new BadRequestException('Confirm domain claim in Pinterest before enabling RSS feed.');
    }
    const boardName = dto.boardName.trim();
    if (!boardName) {
      throw new BadRequestException('Target Pinterest board name is required.');
    }

    const { isPublicReachable, setupBlocker } = this.resolveFeedOrigin();
    if (!isPublicReachable) {
      throw new BadRequestException(
        setupBlocker || 'Configure a public HTTPS PUBLIC_FEED_BASE_URL or API_URL before enabling a live RSS feed.',
      );
    }

    const website = await this.prisma.website.findFirst({
      where: { id: dto.websiteId, userId },
      include: { siteFeed: true, user: { select: { isActive: true } } },
    });
    if (!website || !website.user.isActive) {
      throw new ForbiddenException('Website not found or owner inactive.');
    }
    if (!website.isActive) {
      throw new BadRequestException('Activate this website before enabling its RSS feed.');
    }

    const origin = publicHttps(website.baseUrl).origin;
    let siteFeed = website.siteFeed;
    if (!siteFeed) {
      siteFeed = await this.prisma.siteFeed.create({
        data: {
          websiteId: website.id,
          origin,
          challenge: randomBytes(16).toString('hex'),
        },
      });
    }

    const mustVerifyOrigin = !siteFeed.verifiedAt || siteFeed.origin !== origin;
    let verifiedAt = siteFeed.verifiedAt;
    if (mustVerifyOrigin) {
      const ok = await this.domainProofChecker(origin, siteFeed.challenge);
      if (!ok) {
        throw new BadRequestException(
          `Domain ownership proof not found on ${origin}. Place challenge '${siteFeed.challenge}' at /.well-known/pinpilot-feed.txt or meta pinpilot-feed-verify.`,
        );
      }
      verifiedAt = new Date();
    }

    const publicId = siteFeed.publicId || randomUUID().replace(/-/g, '').slice(0, 20);
    const updated = await this.prisma.siteFeed.update({
      where: { websiteId: website.id },
      data: {
        origin,
        publicId,
        boardName,
        verifiedAt,
      },
    });

    const candidateFeedUrl = this.buildFeedUrl(updated.publicId);
    if (!candidateFeedUrl) {
      throw new BadRequestException('Unable to build public HTTPS feed URL.');
    }
    const routeReachable = await this.feedRouteChecker(candidateFeedUrl, website.domain).catch(() => false);
    if (!routeReachable) {
      await this.prisma.siteFeed.update({
        where: { websiteId: website.id },
        data: { publicId: null },
      });
      throw new BadRequestException(
        `Published RSS endpoint '${candidateFeedUrl}' could not be verified publicly. Check HTTPS reverse proxy routing before marking live.`,
      );
    }

    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'SITE_RSS_FEED_ENABLED',
        resourceType: 'WEBSITE',
        resourceId: website.id,
        diffJson: { origin, boardName, publicId, feedUrl: candidateFeedUrl },
      },
    });

    return {
      success: true,
      enabled: true,
      isPublicReachable: true,
      websiteId: website.id,
      origin: updated.origin,
      boardName: updated.boardName,
      verifiedAt: updated.verifiedAt?.toISOString() ?? null,
      feedUrl: candidateFeedUrl,
    };
  }

  async disable(userId: string, websiteId: string, cancelFutureReleases = false) {
    const website = await this.prisma.website.findFirst({
      where: { id: websiteId, userId },
      include: { siteFeed: true },
    });
    if (!website) {
      throw new ForbiddenException('Website not found or access denied.');
    }

    let cancelledFutureCount = 0;
    if (website.siteFeed) {
      await this.prisma.$transaction(async (tx) => {
        await tx.siteFeed.update({
          where: { websiteId: website.id },
          data: { publicId: null, boardName: null },
        });
        if (cancelFutureReleases) {
          const futureRows = await tx.externalDelivery.findMany({
            where: {
              websiteId: website.id,
              userId,
              channel: 'RSS',
              releaseAt: { gt: new Date() },
            },
            select: { id: true, creativeId: true },
          });
          if (futureRows.length > 0) {
            await tx.externalDelivery.deleteMany({
              where: { id: { in: futureRows.map((r) => r.id) } },
            });
            await tx.pinCreative.updateMany({
              where: { id: { in: futureRows.map((r) => r.creativeId) } },
              data: { status: PinStatus.APPROVED },
            });
            cancelledFutureCount = futureRows.length;
          }
        }
        await tx.auditLog.create({
          data: {
            userId,
            action: 'SITE_RSS_FEED_DISABLED',
            resourceType: 'WEBSITE',
            resourceId: website.id,
            diffJson: { cancelFutureReleases, cancelledFutureCount },
          },
        });
      });
    }

    return { success: true, enabled: false, websiteId: website.id, cancelledFutureCount };
  }

  private async verifyAssetsBounded(
    creatives: Array<{ id: string; title: string; imageUrl: string; mediaAssets: Array<{publicUrl:string;sha256Hash:string;fileSize:number}> }>,
    baseTime: Date,
    intervalMinutes: number,
    uploadsRoot: string,
  ) {
    const results: Array<{
      creative: any;
      releaseAt: Date;
      sourceImage: string;
      imageUrl: string;
      imageBytes: number;
      imageSha256: string;
    }> = new Array(creatives.length);

    let cursor = 0;
    const errors: Array<{ index: number; title: string; error: string }> = [];

    const runWorker = async () => {
      while (cursor < creatives.length) {
        const idx = cursor++;
        const c = creatives[idx]!;
        const releaseAt = new Date(+baseTime + idx * intervalMinutes * 60000);
        try {
          const verified = await verifyPublicImage(c.imageUrl, resolvePinReadRoot(c.imageUrl, uploadsRoot), this.publicFetcher);
          assertRenderDigest(c.imageUrl, c.mediaAssets, verified);
          results[idx] = {
            creative: c,
            releaseAt,
            sourceImage: c.imageUrl,
            imageUrl: verified.imageUrl,
            imageBytes: verified.imageBytes,
            imageSha256: verified.imageSha256,
          };
        } catch (err: any) {
          errors.push({
            index: idx + 1,
            title: c.title,
            error: err?.message || 'Host unreachable',
          });
        }
      }
    };

    const workerCount = Math.min(MAX_PNG_VERIFY_CONCURRENCY, creatives.length);
    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

    if (errors.length > 0) {
      errors.sort((a, b) => a.index - b.index);
      const summary = errors
        .slice(0, 3)
        .map((e) => `#${e.index} '${e.title}': ${e.error}`)
        .join('; ');
      throw new BadRequestException(
        `Public 1000x1500 PNG check failed for ${errors.length} creative(s): ${summary}`,
      );
    }

    return results;
  }

  async release(userId: string, dto: ExportPackDto) {
    if (!dto.creativeIds || dto.creativeIds.length === 0) {
      throw new BadRequestException('Select between 1 and 200 approved creatives.');
    }
    if (new Set(dto.creativeIds).size !== dto.creativeIds.length) {
      throw new BadRequestException('Duplicate creative IDs are not allowed.');
    }
    if (
      !isISO8601(dto.scheduledFor, { strict: true, strictSeparator: true }) ||
      !/(Z|[+-]\d{2}:\d{2})$/.test(dto.scheduledFor) ||
      !(Date.parse(dto.scheduledFor) > Date.now())
    ) {
      throw new BadRequestException('Choose a future release timestamp with an explicit timezone offset.');
    }
    const boardName = dto.boardName.trim();
    if (!boardName) {
      throw new BadRequestException('Board name is required.');
    }
    if (!Number.isInteger(dto.intervalMinutes) || dto.intervalMinutes < 30 || dto.intervalMinutes > 10080) {
      throw new BadRequestException('Choose a release spacing between 30 and 10080 minutes.');
    }

    if (dto.previewId) {
      try {
        if (await this.readPause()) {
          throw new BadRequestException('Publishing controls are paused. Resume before confirming a new release.');
        }
      } catch (err) {
        if (err instanceof BadRequestException) throw err;
        throw new ServiceUnavailableException('Publishing controls offline. Cannot confirm external release.');
      }
    }

    const baseTime = new Date(dto.scheduledFor);
    const uploadsRoot = resolveUploadsDir();

    const website = await this.prisma.website.findFirst({
      where: { id: dto.websiteId, userId },
      include: { siteFeed: true, user: { select: { isActive: true } } },
    });
    if (!website || !website.user.isActive) {
      throw new ForbiddenException('Website not found or access denied.');
    }
    if (!website.isActive) {
      throw new BadRequestException(`Website '${website.domain}' is currently inactive.`);
    }

    const currentOrigin = publicHttps(website.baseUrl).origin;
    const feedOriginState = this.resolveFeedOrigin();
    if (dto.channel === 'RSS') {
      if (!website.siteFeed?.publicId || !website.siteFeed?.verifiedAt || website.siteFeed.origin !== currentOrigin) {
        throw new BadRequestException('Enable and verify the site-specific RSS feed for the current domain before scheduling RSS releases.');
      }
      if (website.siteFeed.boardName !== boardName) {
        throw new BadRequestException(
          `RSS releases for this website must target its configured board '${website.siteFeed.boardName}'.`,
        );
      }
    }

    // Safe recovery path for lost confirmation responses: return original receipt when previewHash already confirmed identically
    if (dto.previewId) {
      const existingReceipts = await this.prisma.externalDelivery.findMany({
        where: {
          userId,
          websiteId: website.id,
          channel: dto.channel,
          boardName,
          previewHash: dto.previewId,
        },
        orderBy: [{ releaseAt: 'asc' }, { id: 'asc' }],
      });
      if (existingReceipts.length > 0) {
        const sameSet =
          existingReceipts.length === dto.creativeIds.length &&
          existingReceipts.every((r, idx) => r.creativeId === dto.creativeIds[idx]);
        if (sameSet) {
            if (existingReceipts.some(r => r.heldReason)) throw new BadRequestException('Review held deliveries before re-exporting.');
          const batchId = existingReceipts[0]!.batchId;
          const items: ExportPinItem[] = existingReceipts.map((r) => ({
            title: r.title,
            description: r.description,
            destinationUrl: r.destinationUrl,
            boardName: r.boardName,
            imageUrl: r.imageUrl,
            scheduledFor: r.releaseAt.toISOString(),
          }));
          const replayPack = generateExportPack(items);
          return {
            success: true,
            preview: false,
            confirmed: true,
            replayed: true,
            batchId,
            channel: dto.channel,
            websiteId: website.id,
            boardName,
            totalItems: existingReceipts.length,
            csvContent: dto.channel === 'CSV' ? replayPack.csvContent : null,
            csvPreview: null,
            headers: replayPack.headers,
            rows: replayPack.rows,
            receipts: existingReceipts,
            feedUrl: dto.channel === 'RSS' ? this.buildFeedUrl(website.siteFeed?.publicId) : null,
            localPreviewUrl: dto.channel === 'RSS' ? this.buildLocalPreviewFeedUrl(website.siteFeed?.publicId) : null,
            isPublicReachable: dto.channel === 'RSS' ? feedOriginState.isPublicReachable : undefined,
            message: `Existing ${dto.channel} receipt returned idempotently for batch ${batchId}.`,
          };
        }
      }
    }

    const initialCreatives = await this.prisma.pinCreative.findMany({
      where: {
        id: { in: dto.creativeIds },
        campaign: { userId },
      },
      include: {
        externalDelivery: true,
        mediaAssets: {select:{publicUrl:true,sha256Hash:true,fileSize:true}},
        article: { select: { websiteId: true, canonicalUrl: true } },
        campaign: {
          include: {
            website: { select: { baseUrl: true } },
          },
        },
        pins: {
          where: {
            status: {
              in: [
                PinStatus.SCHEDULED,
                PinStatus.PROCESSING,
                PinStatus.PUBLISHED,
                PinStatus.NEEDS_ATTENTION,
                PinStatus.RETRY_WAIT,
                PinStatus.RATE_LIMITED,
              ],
            },
          },
          select: { id: true, status: true },
        },
      },
    });

    if (initialCreatives.length !== dto.creativeIds.length) {
      throw new ForbiddenException('One or more selected creatives were not found or do not belong to your account.');
    }

    const orderMap = new Map(dto.creativeIds.map((id, idx) => [id, idx]));
    initialCreatives.sort((a, b) => orderMap.get(a.id)! - orderMap.get(b.id)!);

    for (const c of initialCreatives) {
      if (c.campaign.websiteId !== website.id) {
        throw new BadRequestException(`Creative '${c.title}' belongs to another website.`);
      }
      if (!c.campaign.isActive) {
        throw new BadRequestException(`Campaign '${c.campaign.name}' is paused.`);
      }
      if (c.status !== PinStatus.SELECTED && c.status !== PinStatus.APPROVED) {
        throw new BadRequestException(`Creative '${c.title}' must be SELECTED or APPROVED (found ${c.status}).`);
      }
      if (c.externalDelivery) {
        throw new BadRequestException(`Creative '${c.title}' already has an external delivery receipt.`);
      }
      if (c.pins.length > 0) {
        throw new BadRequestException(`Creative '${c.title}' already has an active or published Pinterest Pin.`);
      }
      if (
        !matchesWebsite(c.destinationUrl, website.baseUrl) ||
        (c.article && c.article.websiteId !== website.id)
      ) {
        throw new BadRequestException(`Destination URL for '${c.title}' does not match ${website.domain}.`);
      }
    }

    // Bounded concurrent PNG verification outside DB write lock (<= 4 at a time)
    const verifiedAssets = await this.verifyAssetsBounded(
      initialCreatives,
      baseTime,
      dto.intervalMinutes,
      uploadsRoot,
    );

    const exportItems: ExportPinItem[] = verifiedAssets.map((entry) => ({
      title: entry.creative.title,
      description: entry.creative.description,
      destinationUrl: entry.creative.destinationUrl,
      boardName,
      imageUrl: entry.imageUrl,
      altText: entry.creative.altText,
      scheduledFor: entry.releaseAt.toISOString(),
    }));
    const pack = generateExportPack(exportItems);

    const previewId = createHash('sha256')
      .update(
        JSON.stringify({
          userId,
          websiteId: website.id,
          origin: currentOrigin,
          channel: dto.channel,
          boardName,
          feedId: dto.channel === 'RSS' ? website.siteFeed?.publicId ?? null : null,
          scheduledFor: dto.scheduledFor,
          intervalMinutes: dto.intervalMinutes,
          items: verifiedAssets.map((v) => ({
            id: v.creative.id,
            updatedAt: v.creative.updatedAt.toISOString(),
            imageUrl: v.imageUrl,
            imageSha256: v.imageSha256,
            releaseAt: v.releaseAt.toISOString(),
          })),
        }),
      )
      .digest('hex')
      .slice(0, 32);

    if (!dto.previewId) {
      return {
        success: true,
        preview: true,
        confirmed: false,
        previewId,
        channel: dto.channel,
        websiteId: website.id,
        boardName,
        totalItems: verifiedAssets.length,
        headers: pack.headers,
        rows: pack.rows,
        csvPreview: null,
        csvContent: null,
        feedUrl: dto.channel === 'RSS' ? this.buildFeedUrl(website.siteFeed?.publicId) : null,
        localPreviewUrl: dto.channel === 'RSS' ? this.buildLocalPreviewFeedUrl(website.siteFeed?.publicId) : null,
        isPublicReachable: dto.channel === 'RSS' ? feedOriginState.isPublicReachable : undefined,
        setupBlocker: dto.channel === 'RSS' ? feedOriginState.setupBlocker : null,
      };
    }

    if (dto.previewId !== previewId) {
      throw new BadRequestException('Selected creatives, feed binding, or schedule changed after preview. Preview again before confirming.');
    }

    if (dto.channel === 'RSS' && !feedOriginState.isPublicReachable) {
      throw new BadRequestException(
        feedOriginState.setupBlocker || 'Configure a public HTTPS PUBLIC_FEED_BASE_URL or API_URL before confirming a live RSS release.',
      );
    }

    // Re-check pause immediately before entering DB transaction
    try {
      if (await this.readPause()) {
        throw new BadRequestException('Publishing controls are paused. Resume before confirming a new release.');
      }
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new ServiceUnavailableException('Publishing controls offline. Cannot confirm external release.');
    }

    const batchId = randomUUID();
    const externalAccountKey = `external-${website.id}`;

    const createdDeliveries = await this.prisma.$transaction(async (tx) => {
      await lockOwner(tx, userId);

      const lockedWebsite = await tx.website.findFirst({
        where: { id: website.id, userId },
        include: { siteFeed: true, user: { select: { isActive: true } } },
      });
      if (!lockedWebsite || !lockedWebsite.user.isActive) throw new ForbiddenException('Website not found or access denied.');
      if (!lockedWebsite.isActive) throw new BadRequestException('Website is inactive.');

      const lockedOrigin = publicHttps(lockedWebsite.baseUrl).origin;
      const feedId = dto.channel === 'RSS' ? lockedWebsite.siteFeed?.publicId ?? null : null;
      if (
        dto.channel === 'RSS' &&
        (!feedId ||
          !lockedWebsite.siteFeed?.verifiedAt ||
          lockedWebsite.siteFeed.boardName !== boardName ||
          lockedWebsite.siteFeed.origin !== lockedOrigin)
      ) {
        throw new BadRequestException('Site RSS feed configuration or domain verification changed. Re-verify feed before confirming.');
      }

      const freshCreatives = await tx.pinCreative.findMany({
        where: {
          id: { in: dto.creativeIds },
          campaign: { userId, websiteId: website.id, isActive: true },
          status: { in: [PinStatus.SELECTED, PinStatus.APPROVED] },
          externalDelivery: null,
          pins: {
            none: {
              status: {
                in: [
                  PinStatus.SCHEDULED,
                  PinStatus.PROCESSING,
                  PinStatus.PUBLISHED,
                  PinStatus.NEEDS_ATTENTION,
                  PinStatus.RETRY_WAIT,
                  PinStatus.RATE_LIMITED,
                ],
              },
            },
          },
        },
        include: {
          article: { select: { websiteId: true, canonicalUrl: true } },
          campaign: true,
        },
      });
      if (freshCreatives.length !== dto.creativeIds.length) {
        throw new BadRequestException('One or more creatives changed state or were already delivered.');
      }
      const freshById = new Map(freshCreatives.map((c) => [c.id, c]));

      const endAt = new Date(+baseTime + (verifiedAssets.length - 1) * dto.intervalMinutes * 60000);
      const uses = await loadUses(tx, userId, baseTime, endAt);
      const rows = [];

      for (const [idx, entry] of verifiedAssets.entries()) {
        const fresh = freshById.get(entry.creative.id)!;
        if (fresh.updatedAt.getTime() !== entry.creative.updatedAt.getTime()) {
          throw new BadRequestException(`Creative '${fresh.title}' was edited during confirmation.`);
        }
        const slot = {
          accountId: externalAccountKey,
          campaignId: fresh.campaignId,
          websiteId: website.id,
          articleId: fresh.articleId,
          canonicalUrl: fresh.article?.canonicalUrl,
          at: entry.releaseAt,
          destinationUrl: fresh.destinationUrl,
        };
        const reason = slotProblem(slot, uses, {
          createdAt: lockedWebsite.createdAt,
          dailyPinCap: fresh.campaign.dailyPinCap,
          timeZone: fresh.campaign.timeZone,
          pinIntervalHours: fresh.campaign.pinIntervalHours,
          cooldownUntil: null,
        });
        if (reason) {
          throw new BadRequestException(`Release slot ${idx + 1} blocked by ${reason}. Choose a later time.`);
        }
        uses.push(slot);

        const row = await tx.externalDelivery.create({
          data: {
            id: randomUUID(),
            batchId,
            creativeId: fresh.id,
            websiteId: website.id,
            userId,
            channel: dto.channel,
            feedId,
            previewHash: previewId,
            boardName,
            releaseAt: entry.releaseAt,
            title: fresh.title,
            description: fresh.description,
            destinationUrl: fresh.destinationUrl,
            sourceImage: entry.sourceImage,
            imageUrl: entry.imageUrl,
            imageBytes: entry.imageBytes,
            imageSha256: entry.imageSha256,
          },
        });
        rows.push(row);
      }

      await tx.auditLog.create({
        data: {
          userId,
          action: 'EXTERNAL_DELIVERY_RELEASED',
          resourceType: 'WEBSITE',
          resourceId: website.id,
          diffJson: {
            batchId,
            previewHash: previewId,
            channel: dto.channel,
            boardName,
            count: rows.length,
          },
        },
      });

      return rows;
    });

    return {
      success: true,
      preview: false,
      confirmed: true,
      batchId,
      channel: dto.channel,
      websiteId: website.id,
      boardName,
      totalItems: createdDeliveries.length,
      csvContent: dto.channel === 'CSV' ? pack.csvContent : null,
      csvPreview: null,
      headers: pack.headers,
      rows: pack.rows,
      receipts: createdDeliveries,
      feedUrl: dto.channel === 'RSS' ? this.buildFeedUrl(website.siteFeed?.publicId) : null,
      localPreviewUrl: dto.channel === 'RSS' ? this.buildLocalPreviewFeedUrl(website.siteFeed?.publicId) : null,
      isPublicReachable: dto.channel === 'RSS' ? feedOriginState.isPublicReachable : undefined,
      message: `${dto.channel} release confirmed for ${createdDeliveries.length} creative(s).`,
    };
  }

  async history(userId: string, query?: ReceiptHistoryQueryDto) {
    const page = Math.max(query?.page ?? 1, 1);
    const limit = Math.min(Math.max(query?.limit ?? 50, 1), 100);
    const skip = (page - 1) * limit;
    const where: any = {
      userId,
      ...(query?.channel ? { channel: query.channel } : {}),
      ...(query?.websiteId ? { websiteId: query.websiteId } : {}),
    };
    const [receipts, total] = await Promise.all([
      this.prisma.externalDelivery.findMany({
        where,
        orderBy: [{ releaseAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.externalDelivery.count({ where }),
    ]);
    return {
      success: true,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      data: receipts,
    };
  }

  async download(userId: string, receiptOrBatchId: string) {
    const allRows = await this.prisma.externalDelivery.findMany({
      where: {
        userId,
        OR: [{ batchId: receiptOrBatchId }, { id: receiptOrBatchId }],
      },
      orderBy: [{ releaseAt: 'asc' }, { id: 'asc' }],
    });
    if (allRows.length === 0) {
      throw new NotFoundException('External delivery receipt not found.');
    }
    if (allRows.some(r => r.heldReason)) throw new BadRequestException('Delivery held after a source change. Review the affected creatives first.');
    const csvRows = allRows.filter((r) => r.channel === 'CSV');
    if (csvRows.length === 0) {
      throw new BadRequestException(
        'RSS receipts cannot be exported as CSV. Select the CSV channel to download a bulk upload CSV.',
      );
    }
    const items: ExportPinItem[] = csvRows.map((r) => ({
      title: r.title,
      description: r.description,
      destinationUrl: r.destinationUrl,
      boardName: r.boardName,
      imageUrl: r.imageUrl,
      scheduledFor: r.releaseAt.toISOString(),
    }));
    const pack = generateExportPack(items);
    return {
      success: true,
      batchId: csvRows[0]!.batchId,
      totalItems: pack.totalItems,
      csvContent: pack.csvContent,
      headers: pack.headers,
    };
  }

  async feed(publicFeedId: string, after?: string) {
    let isPaused = false;
    try {
      isPaused = await this.readPause();
    } catch {
      throw new ServiceUnavailableException(
        'Publishing controls are offline. RSS feed paused; previously downloaded files or Pins already fetched by Pinterest cannot be recalled.',
      );
    }
    if (isPaused) {
      throw new ServiceUnavailableException(
        'Publishing controls are paused. RSS feed suspended; previously fetched items cannot be recalled via Pause All.',
      );
    }

    const siteFeed = await this.prisma.siteFeed.findFirst({
      where: {
        publicId: publicFeedId,
        verifiedAt: { not: null },
      },
      include: {
        website: {
          select: {
            id: true,
            name: true,
            domain: true,
            baseUrl: true,
            isActive: true,
            user: { select: { isActive: true } },
          },
        },
      },
    });
    if (
      !siteFeed ||
      !siteFeed.publicId ||
      !siteFeed.boardName ||
      !siteFeed.website.isActive ||
      !siteFeed.website.user.isActive
    ) {
      throw new NotFoundException('Pinterest RSS feed not found or disabled (site or owner inactive).');
    }

    if (siteFeed.origin !== publicHttps(siteFeed.website.baseUrl).origin) {
      throw new NotFoundException('Site origin changed since RSS feed verification.');
    }

    // Keep the same (releaseAt DESC, id ASC) boundary when newer releases arrive.
    let boundary: { releaseAt: Date; id: string } | undefined;
    if (after !== undefined) {
      const parts = typeof after === 'string' && /^(\d{1,15})\.([a-zA-Z0-9_-]{1,100})$/.exec(after);
      if (!parts) throw new BadRequestException('Invalid RSS continuation.');
      boundary = { releaseAt: new Date(Number(parts[1])), id: parts[2]! };
    }
    const now = new Date();
    const deliveries = await this.prisma.externalDelivery.findMany({
      where: {
        feedId: siteFeed.publicId,
        websiteId: siteFeed.websiteId,
        channel: 'RSS',
        boardName: siteFeed.boardName,
        heldReason: null,
        releaseAt: { lte: now },
        ...(boundary && { OR: [
          { releaseAt: { lt: boundary.releaseAt } },
          { releaseAt: boundary.releaseAt, id: { gt: boundary.id } },
        ] }),
      },
      include: {
        creative: {
          select: {
            status: true,
            title: true,
            description: true,
            destinationUrl: true,
            imageUrl: true,
            mediaAssets: { select: { publicUrl: true, hostingState: true, hostedUrl: true, sha256Hash: true, nextCheckAt: true } },
            campaign: { select: { isActive: true, websiteId: true } },
          },
        },
      },
      orderBy: [{ releaseAt: 'desc' }, { id: 'asc' }],
      take: RSS_PAGE_SIZE + 1,
    });
    let nextLink = '';
    if (deliveries.length > RSS_PAGE_SIZE) {
      deliveries.pop();
      const last = deliveries[RSS_PAGE_SIZE - 1]!;
      const base = this.buildFeedUrl(siteFeed.publicId) || this.buildLocalPreviewFeedUrl(siteFeed.publicId);
      const href = base + '?after=' + last.releaseAt.getTime() + '.' + encodeURIComponent(last.id);
      nextLink = '    <atom:link rel="next" href="' + escapeXml(href) + '" type="application/rss+xml" />';
    }

    const eligible = deliveries.filter(
      (d) =>
        d.creative &&
        (d.creative.status === PinStatus.SELECTED || d.creative.status === PinStatus.APPROVED) &&
        d.creative.campaign.isActive &&
        d.creative.campaign.websiteId === siteFeed.websiteId &&
        d.creative.imageUrl === d.sourceImage &&
        (process.env.ASSET_SYNC_ENABLED !== 'true' || !d.sourceImage.startsWith('/uploads/') ||
          d.creative.mediaAssets.some(a => a.publicUrl === d.sourceImage && a.hostingState === 'READY' &&
            a.hostedUrl === d.imageUrl && a.sha256Hash === d.imageSha256 && a.nextCheckAt && a.nextCheckAt > now)) &&
        d.creative.title === d.title &&
        d.creative.description === d.description &&
        d.creative.destinationUrl === d.destinationUrl &&
        matchesWebsite(d.destinationUrl, siteFeed.website.baseUrl),
    );
    const itemsXml = eligible
      .map((item) =>
        [
          '    <item>',
          `      <title>${escapeXml(item.title)}</title>`,
          `      <link>${escapeXml(item.destinationUrl)}</link>`,
          `      <guid isPermaLink="false">${escapeXml(item.id)}</guid>`,
          `      <pubDate>${escapeXml(item.releaseAt.toUTCString())}</pubDate>`,
          `      <description>${escapeXml(item.description)}</description>`,
          `      <enclosure url="${escapeXml(item.imageUrl)}" length="${item.imageBytes}" type="image/png" />`,
          `      <media:content url="${escapeXml(item.imageUrl)}" medium="image" type="image/png" width="1000" height="1500" />`,
          '    </item>',
        ].join('\n'),
      )
      .join('\n');

    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:atom="http://www.w3.org/2005/Atom">',
      '  <channel>',
      ...(nextLink ? [nextLink] : []),
      `    <title>${escapeXml(siteFeed.website.name)} — ${escapeXml(siteFeed.boardName)}</title>`,
      `    <link>${escapeXml(siteFeed.origin)}</link>`,
      `    <description>Scheduled approved Pinterest creatives for ${escapeXml(siteFeed.website.domain)}.</description>`,
      `    <lastBuildDate>${escapeXml(now.toUTCString())}</lastBuildDate>`,
      itemsXml,
      '  </channel>',
      '</rss>',
    ].join('\n');
  }
}
