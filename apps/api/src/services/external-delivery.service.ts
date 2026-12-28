import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { isISO8601 } from 'class-validator';
import { resolveUploadsDir } from '@pinpilot/config';
import { PinStatus, lockOwner, loadUses, matchesWebsite } from '@pinpilot/database';
import { generateExportPack, slotProblem, type ExportPinItem } from '@pinpilot/integrations';
import { publicHttps, verifyPublicImage } from '@pinpilot/pin-render';
import { PrismaService } from '../common/prisma.service.js';
import type { EnableFeedDto, ExportPackDto } from '../dto/publishing.dto.js';

export type PublicFileFetcher = (
  raw: string,
  maxBytes: number,
  mime?: string,
) => Promise<Buffer>;

export type DomainProofChecker = (origin: string, challenge: string) => Promise<boolean>;

function escapeXml(value: string): string {
  return (value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function defaultDomainProofCheck(origin: string, challenge: string): Promise<boolean> {
  const safeOrigin = publicHttps(origin).origin;
  const targets = [
    `${safeOrigin}/.well-known/pinpilot-feed.txt`,
    `${safeOrigin}/`,
  ];
  for (const target of targets) {
    try {
      const res = await fetch(target, {
        redirect: 'error',
        signal: AbortSignal.timeout(6000),
        headers: { 'User-Agent': 'PinPilot-Feed-Verify/1.0' },
      });
      if (!res.ok) continue;
      const text = (await res.text()).slice(0, 200_000);
      if (text.includes(challenge)) return true;
      if (
        /<meta[^>]+name=["']p:domain_verify["'][^>]*content=["'][^"']+["']/i.test(text) ||
        /<meta[^>]+content=["'][^"']+["'][^>]*name=["']p:domain_verify["']/i.test(text)
      ) {
        return true;
      }
    } catch {
      // Try next verification path
    }
  }
  return false;
}

@Injectable()
export class ExternalDeliveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly readPause: () => Promise<boolean>,
    private readonly publicFetcher?: PublicFileFetcher,
    private readonly domainProofChecker: DomainProofChecker = defaultDomainProofCheck,
  ) {}

  private buildFeedUrl(publicId: string | null | undefined): string | null {
    if (!publicId) return null;
    const base = (process.env.API_URL || process.env.APP_URL || 'http://127.0.0.1:4000')
      .trim()
      .replace(/\/$/, '');
    return `${base}/api/v1/feeds/pinterest/site/${publicId}.xml`;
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
        ...(existing?.challenge ? {} : { challenge }),
      },
    });

    return {
      success: true,
      websiteId: website.id,
      origin: siteFeed.origin,
      challenge: siteFeed.challenge,
      enabled: Boolean(siteFeed.publicId && siteFeed.verifiedAt),
      boardName: siteFeed.boardName,
      verifiedAt: siteFeed.verifiedAt ? siteFeed.verifiedAt.toISOString() : null,
      feedUrl: siteFeed.publicId && siteFeed.verifiedAt ? this.buildFeedUrl(siteFeed.publicId) : null,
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

    const website = await this.prisma.website.findFirst({
      where: { id: dto.websiteId, userId },
      include: { siteFeed: true },
    });
    if (!website) {
      throw new ForbiddenException('Website not found or access denied.');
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

    let verifiedAt = siteFeed.verifiedAt;
    if (!verifiedAt || siteFeed.origin !== origin) {
      const ok = await this.domainProofChecker(origin, siteFeed.challenge);
      if (!ok) {
        throw new BadRequestException(
          `Domain ownership proof not found on ${origin}. Place challenge '${siteFeed.challenge}' at /.well-known/pinpilot-feed.txt or meta pinpilot-feed-verify / p:domain_verify.`,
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

    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'SITE_RSS_FEED_ENABLED',
        resourceType: 'WEBSITE',
        resourceId: website.id,
        diffJson: { origin, boardName, publicId },
      },
    });

    return {
      success: true,
      enabled: true,
      websiteId: website.id,
      origin: updated.origin,
      boardName: updated.boardName,
      verifiedAt: updated.verifiedAt?.toISOString() ?? null,
      feedUrl: this.buildFeedUrl(updated.publicId),
    };
  }

  async disable(userId: string, websiteId: string) {
    const website = await this.prisma.website.findFirst({
      where: { id: websiteId, userId },
      include: { siteFeed: true },
    });
    if (!website) {
      throw new ForbiddenException('Website not found or access denied.');
    }

    if (website.siteFeed) {
      await this.prisma.siteFeed.update({
        where: { websiteId: website.id },
        data: { publicId: null, boardName: null },
      });
      await this.prisma.auditLog.create({
        data: {
          userId,
          action: 'SITE_RSS_FEED_DISABLED',
          resourceType: 'WEBSITE',
          resourceId: website.id,
        },
      });
    }

    return { success: true, enabled: false, websiteId: website.id };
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

    // Pre-fetch owned website & ordered creatives to verify public HTTPS PNGs outside the DB write lock
    const website = await this.prisma.website.findFirst({
      where: { id: dto.websiteId, userId },
      include: { siteFeed: true },
    });
    if (!website) {
      throw new ForbiddenException('Website not found or access denied.');
    }
    if (dto.channel === 'RSS') {
      if (!website.siteFeed?.publicId || !website.siteFeed?.verifiedAt) {
        throw new BadRequestException('Enable and verify the site-specific RSS feed before scheduling RSS releases.');
      }
      if (website.siteFeed.boardName !== boardName) {
        throw new BadRequestException(
          `RSS releases for this website must target its configured board '${website.siteFeed.boardName}'.`,
        );
      }
    }

    const initialCreatives = await this.prisma.pinCreative.findMany({
      where: {
        id: { in: dto.creativeIds },
        campaign: { userId },
      },
      include: {
        externalDelivery: true,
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

    const verifiedAssets = await Promise.all(
      initialCreatives.map(async (c, idx) => {
        const releaseAt = new Date(+baseTime + idx * dto.intervalMinutes * 60000);
        let verified: { imageUrl: string; imageBytes: number; imageSha256: string };
        try {
          verified = await verifyPublicImage(c.imageUrl, uploadsRoot, this.publicFetcher);
        } catch (err: any) {
          throw new BadRequestException(
            `Creative '${c.title}' failed public 1000x1500 PNG check: ${err?.message || 'Host unreachable'}`,
          );
        }
        return {
          creative: c,
          releaseAt,
          sourceImage: c.imageUrl,
          imageUrl: verified.imageUrl,
          imageBytes: verified.imageBytes,
          imageSha256: verified.imageSha256,
        };
      }),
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
          channel: dto.channel,
          boardName,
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
        csvPreview: pack.csvContent,
        feedUrl: dto.channel === 'RSS' ? this.buildFeedUrl(website.siteFeed?.publicId) : null,
      };
    }

    if (dto.previewId !== previewId) {
      throw new BadRequestException('Selected creatives or schedule changed after preview. Preview again before confirming.');
    }

    const batchId = randomUUID();
    const externalAccountKey = `external-${website.id}`;

    const createdDeliveries = await this.prisma.$transaction(async (tx) => {
      await lockOwner(tx, userId);

      const lockedWebsite = await tx.website.findFirst({
        where: { id: website.id, userId },
        include: { siteFeed: true },
      });
      if (!lockedWebsite) throw new ForbiddenException('Website not found or access denied.');
      const feedId =
        dto.channel === 'RSS' ? lockedWebsite.siteFeed?.publicId ?? null : null;
      if (dto.channel === 'RSS' && (!feedId || !lockedWebsite.siteFeed?.verifiedAt)) {
        throw new BadRequestException('Site RSS feed is not enabled or verified.');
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
      csvContent: pack.csvContent,
      headers: pack.headers,
      rows: pack.rows,
      receipts: createdDeliveries,
      feedUrl: dto.channel === 'RSS' ? this.buildFeedUrl(website.siteFeed?.publicId) : null,
      message: `${dto.channel} release confirmed for ${createdDeliveries.length} creative(s).`,
    };
  }

  async history(userId: string) {
    const receipts = await this.prisma.externalDelivery.findMany({
      where: { userId },
      orderBy: [{ releaseAt: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });
    return { success: true, total: receipts.length, data: receipts };
  }

  async download(userId: string, receiptOrBatchId: string) {
    const rows = await this.prisma.externalDelivery.findMany({
      where: {
        userId,
        OR: [{ batchId: receiptOrBatchId }, { id: receiptOrBatchId }],
      },
      orderBy: [{ releaseAt: 'asc' }, { id: 'asc' }],
    });
    if (rows.length === 0) {
      throw new NotFoundException('External delivery receipt not found.');
    }
    const items: ExportPinItem[] = rows.map((r) => ({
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
      batchId: rows[0]!.batchId,
      totalItems: pack.totalItems,
      csvContent: pack.csvContent,
      headers: pack.headers,
    };
  }

  async feed(publicFeedId: string) {
    const siteFeed = await this.prisma.siteFeed.findFirst({
      where: {
        publicId: publicFeedId,
        verifiedAt: { not: null },
      },
      include: {
        website: {
          select: { id: true, name: true, domain: true, baseUrl: true },
        },
      },
    });
    if (!siteFeed || !siteFeed.publicId) {
      throw new NotFoundException('Pinterest RSS feed not found or disabled.');
    }

    const now = new Date();
    const deliveries = await this.prisma.externalDelivery.findMany({
      where: {
        feedId: siteFeed.publicId,
        websiteId: siteFeed.websiteId,
        channel: 'RSS',
        releaseAt: { lte: now },
      },
      orderBy: [{ releaseAt: 'desc' }, { id: 'asc' }],
      take: 100,
    });

    const eligible = deliveries.filter((d) => matchesWebsite(d.destinationUrl, siteFeed.website.baseUrl));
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
      '<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">',
      '  <channel>',
      `    <title>${escapeXml(siteFeed.website.name)} — ${escapeXml(siteFeed.boardName || 'Pinterest Feed')}</title>`,
      `    <link>${escapeXml(siteFeed.origin)}</link>`,
      `    <description>Scheduled approved Pinterest creatives for ${escapeXml(siteFeed.website.domain)}.</description>`,
      `    <lastBuildDate>${escapeXml(now.toUTCString())}</lastBuildDate>`,
      itemsXml,
      '  </channel>',
      '</rss>',
    ].join('\n');
  }
}
