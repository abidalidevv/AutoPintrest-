import { describe, it, expect, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { PublishingService } from '../apps/api/src/services/publishing.service.js';
import { AnalyticsService } from '../apps/api/src/services/analytics.service.js';
import { ExternalDeliveryService } from '../apps/api/src/services/external-delivery.service.js';
import { extractStepsFromArticleText } from '../apps/worker/src/generation-processor.js';
import { renderPinToPng, sharp } from '../packages/pin-render/src/index.js';
import { discoverArticles } from '../packages/integrations/src/discover.js';
import { persistDiscovery } from '../packages/database/src/ingestion.js';
import { WordPressClient } from '../packages/integrations/src/wordpress/client.js';
import * as safety from '../packages/integrations/src/ssrf-guard.js';

describe('Phase 20: Independent Release Check Defect Regressions', () => {
  it('Defect #1: rotates owner cursor past 2,500 unmapped creatives to reach eligible ID 02501', async () => {
    const allCreatives = Array.from({ length: 2501 }, (_, idx) => {
      const n = idx + 1;
      const id = `c${String(n).padStart(5, '0')}`;
      const isMapped = n === 2501;
      return {
        id,
        campaignId: isMapped ? 'camp-mapped' : 'camp-unmapped',
        destinationUrl: isMapped ? 'https://garden.example/post' : 'https://unmapped.example/post',
        articleId: `art-${id}`,
        article: { canonicalUrl: isMapped ? 'https://garden.example/post' : 'https://unmapped.example/post', websiteId: isMapped ? 'site-mapped' : 'site-unmapped' },
        campaign: {
          websiteId: isMapped ? 'site-mapped' : 'site-unmapped',
          website: { baseUrl: isMapped ? 'https://garden.example' : 'https://unmapped.example' },
          dailyPinCap: 10,
          pinIntervalHours: 1,
          timeZone: 'UTC',
          nicheId: 'niche-1',
          boardMappings: isMapped ? [{ boardId: 'board-1', websiteId: 'site-mapped', nicheId: 'niche-1' }] : [],
        },
      };
    });

    const prismaMock: any = {
      pinterestAccount: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'acc-1',
            userId: 'owner-1',
            isActive: true,
            createdAt: new Date(Date.now() - 30 * 86400_000),
            cooldownUntil: null,
            lastBoardSyncAt: new Date(),
            boardSyncFailedAt: null,
            accessTier: 'STANDARD',
            simulated: false,
            grantedScopes: ['pins:write'],
            boards: [{ id: 'board-1', isSyncActive: true }],
          },
        ]),
      },
      pinCreative: {
        findMany: vi.fn().mockImplementation(async ({ where, take }: any) => {
          const gt = where?.id?.gt || '';
          return allCreatives.filter((c) => c.id > gt).slice(0, take);
        }),
      },
      pin: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      externalDelivery: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };

    const service = new PublishingService(prismaMock, { logAction: vi.fn() } as any, {} as any);
    const run1 = await service.runAutopilotDispatch('owner-1');
    expect(run1.proposals).toHaveLength(0);
    expect(run1.hasMore).toBe(true);
    expect(run1.nextCursor).toBe('c02500');

    const run2 = await service.runAutopilotDispatch('owner-1');
    expect(run2.proposals).toHaveLength(1);
    expect(run2.proposals![0]!.creativeId).toBe('c02501');
    expect(run2.wrappedAround).toBe(true);
    expect(run2.hasMore).toBe(false);
    expect(run2.nextCursor).toBeNull();

    allCreatives.pop();
    const exact = await service.runAutopilotDispatch('owner-1');
    expect(exact.hasMore).toBe(false);
    expect(exact.nextCursor).toBeNull();
  });

  it('Defect #2: isolates recommendations per website, counts only measured placements, and re-verifies on approve', async () => {
    const sites = [
      { id: 'site-a', userId: 'owner-1', domain: 'site-a.example', name: 'Site A', preferredLayouts: ['editorial-cover'] },
      { id: 'site-b', userId: 'owner-1', domain: 'site-b.example', name: 'Site B', preferredLayouts: ['editorial-cover'] },
    ];

    const pinRowsOneMeasured = [
      {
        id: 'pin-1',
        boardId: 'b1',
        board: { name: 'Board 1' },
        creativeId: 'cr-1',
        creative: { templateId: 'gallery-print', campaignId: 'camp-a', updatedAt: new Date(), campaign: { websiteId: 'site-a', website: { domain: 'site-a.example', name: 'Site A' } } },
        analytics: [{ impressions: 1200, outboundClicks: 90, saves: 15, pinClicks: 110 }],
      },
      {
        id: 'pin-2',
        boardId: 'b1',
        board: { name: 'Board 1' },
        creativeId: 'cr-2',
        creative: { templateId: 'gallery-print', campaignId: 'camp-a', updatedAt: new Date(), campaign: { websiteId: 'site-a', website: { domain: 'site-a.example', name: 'Site A' } } },
        analytics: [],
      },
      {
        id: 'pin-3',
        boardId: 'b1',
        board: { name: 'Board 1' },
        creativeId: 'cr-3',
        creative: { templateId: 'gallery-print', campaignId: 'camp-a', updatedAt: new Date(), campaign: { websiteId: 'site-a', website: { domain: 'site-a.example', name: 'Site A' } } },
        analytics: [],
      },
    ];

    const prismaMock: any = {
      pin: { findMany: vi.fn().mockResolvedValue(pinRowsOneMeasured) },
      website: {
        findMany: vi.fn().mockImplementation(async ({ where }: any) =>
          sites.filter((s) => !where?.id || s.id === where.id),
        ),
        findUnique: vi.fn().mockImplementation(async ({ where }: any) => sites.find((s) => s.id === where.id) ?? null),
        update: vi.fn().mockImplementation(async ({ where, data }: any) => ({
          ...sites.find((s) => s.id === where.id)!,
          ...data,
        })),
      },
    };

    const service = new AnalyticsService(
      prismaMock,
      { logAction: vi.fn() } as any,
      {} as any,
      {} as any,
      {} as any,
    );

    const recUnderSample = await service.getLearningRecommendations('owner-1');
    expect(recUnderSample.status).toBe('INSUFFICIENT_DATA');
    expect(recUnderSample.recommendations).toHaveLength(0);
    expect(recUnderSample.sampleSummary.totalSamplePlacements).toBe(1);

    await expect(service.approvePresetRecommendation('site-b', ['arch-frame'], 'owner-1')).rejects.toThrow(
      BadRequestException,
    );

    // Give Site A 3 distinct measured placements; Site B still has 0.
    prismaMock.pin.findMany.mockResolvedValue(
      [1, 2, 3].map((idx) => ({
        id: `pin-m-${idx}`,
        boardId: 'b1',
        board: { name: 'Board 1' },
        creativeId: `cr-m-${idx}`,
        creative: { templateId: 'gallery-print', campaignId: 'camp-a', updatedAt: new Date(), campaign: { websiteId: 'site-a', website: { domain: 'site-a.example', name: 'Site A' } } },
        analytics: [{ impressions: 400, outboundClicks: 30, saves: 5, pinClicks: 40 }],
      })),
    );

    const recSiteAOnly = await service.getLearningRecommendations('owner-1');
    expect(recSiteAOnly.status).toBe('RECOMMENDATIONS_READY');
    expect(recSiteAOnly.recommendations).toHaveLength(1);
    expect(recSiteAOnly.recommendations[0]!.websiteId).toBe('site-a');
    expect(recSiteAOnly.recommendations[0]!.recommendedLayouts).toEqual(['gallery-print']);

    await expect(service.approvePresetRecommendation('site-b', ['gallery-print'], 'owner-1')).rejects.toThrow(
      BadRequestException,
    );

    const updatedA = await service.approvePresetRecommendation('site-a', ['gallery-print'], 'owner-1');
    expect(updatedA.preferredLayouts).toEqual(['gallery-print']);
  });

  it('Defect #3: editorial preview changes PNG output when headline font or logo changes, and falls back gracefully', async () => {
    const photo = await sharp(
      Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1200">
          <defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#2b5f4a"/><stop offset="1" stop-color="#d8e2cf"/></linearGradient></defs>
          <rect width="1000" height="1200" fill="url(#g)"/>
          <circle cx="500" cy="540" r="240" fill="#af5035" opacity="0.5"/>
        </svg>`,
      ),
    )
      .png()
      .toBuffer();

    const logoPng = await sharp(
      Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="28" fill="#134E4A"/><circle cx="32" cy="32" r="10" fill="#FBF5E8"/></svg>`),
    )
      .png()
      .toBuffer();
    const logoDataUrl = `data:image/png;base64,${logoPng.toString('base64')}`;

    const base = {
      templateId: 'editorial-cover',
      headline: 'Seasonal Herb Care on Sunny Balconies',
      domain: 'https://gardencrafted.online',
      brandName: 'Garden Crafted',
      imageBuffer: photo,
    };

    const serifPng = await renderPinToPng({ ...base, brandFontSerif: 'Noto Serif' });
    const sansPng = await renderPinToPng({ ...base, brandFontSerif: 'Noto Sans' });
    expect(serifPng.equals(sansPng)).toBe(false);

    const withLogoPng = await renderPinToPng({ ...base, brandFontSerif: 'Noto Serif', brandLogoUrl: logoDataUrl });
    expect(withLogoPng.equals(serifPng)).toBe(false);

    const brokenLogoPng = await renderPinToPng({
      ...base,
      brandFontSerif: 'Noto Serif',
      brandLogoUrl: 'data:image/png;base64,NOT_VALID_IMAGE_BYTES',
    });
    const meta = await sharp(brokenLogoPng).metadata();
    expect(meta.width).toBe(1000);
    expect(meta.height).toBe(1500);
  }, 20000);

  it('extracts genuine ordered steps from real articles and returns empty for narrative text', () => {
    const htmlWithSteps = `
      <p>Start your balcony herb box carefully.</p>
      <ol>
        <li>Fill terracotta pots with loose potting mix and perlite.</li>
        <li>Space basil and rosemary seedlings six inches apart.</li>
        <li>Water gently at sunrise until drainage starts.</li>
      </ol>
    `;
    expect(extractStepsFromArticleText(htmlWithSteps)).toEqual([
      'Fill terracotta pots with loose potting mix and perlite.',
      'Space basil and rosemary seedlings six inches apart.',
      'Water gently at sunrise until drainage starts.',
    ]);
    // Unnumbered HTML list without step markers or prose returns [] cleanly (never fabricates steps)
    expect(extractStepsFromArticleText('<p>Just a relaxing garden story about sunny mornings and warm soil.</p>')).toEqual([]);
  });

  it('keeps ordered Garden Crafted steps through WordPress and RSS discovery without treating supplies as steps', async () => {
    const baseUrl = 'https://gardencrafted.example';
    const steps = ['Fill the pot with soil.', 'Plant the basil seeds.', 'Water the soil gently.'];
    const markup = '<p>Growing herbs</p><ol>' + steps.map(s => '<li><strong>' + s + '</strong></li>').join('') + '</ol><p>Done.</p>';
    const supplyList = '<ul><li>Basil seeds</li><li>Compost mix</li><li>Small pot</li></ul>';
    vi.spyOn(safety, 'validateSafeUrl').mockResolvedValue(undefined as any);
    vi.spyOn(WordPressClient.prototype, 'fetchPostsWithResume').mockResolvedValue({
      posts: [{ title: { rendered: 'Basil' }, link: baseUrl + '/basil', content: { rendered: markup } }],
      completed: true, lastCompletedPage: 1, totalPagesHeader: 1, pagesFetched: 1,
    } as any);
    vi.spyOn(safety, 'safeFetch').mockResolvedValue(new Response('<rss><channel><item><title>Herbs</title><link>' +
      baseUrl + '/herbs</link><description><![CDATA[' + markup + ']]></description></item></channel></rss>'));
    vi.spyOn(safety, 'safeFetchText').mockResolvedValue({ ok: false } as any);
    try {
      const discovery = await discoverArticles({ platform: 'WORDPRESS', baseUrl, wpRestUrl: null, rssUrl: null,
        sitemapUrl: null, sitemapOffset: 0 }, { startPage: 1, maxPages: 1 });
      expect(discovery.items).toHaveLength(2);
      for (const row of discovery.items) expect(extractStepsFromArticleText(row.content)).toEqual(steps);
      expect(extractStepsFromArticleText(supplyList)).toEqual([]);
      const imageBuffer = await sharp(Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1500"><rect width="1000" height="1500" fill="#345553"/><ellipse cx="540" cy="750" rx="260" ry="380" fill="#a3cd79"/></svg>',
      )).png().toBuffer();
      const png = await renderPinToPng({
        imageBuffer, domain: baseUrl, templateId: 'editorial-cheat-sheet', headline: 'How to start basil seeds',
        brandName: 'Garden Crafted', steps: extractStepsFromArticleText(discovery.items[0]!.content),
      });
      expect(await sharp(png).metadata()).toMatchObject({ width: 1000, height: 1500, format: 'png' });

      // An unchanged article from the pre-upgrade importer must not invalidate approved work.
      const item = discovery.items[0]!;
      expect(item.legacyContent).toContain('Fill the pot');
      const prior = { ...item, id: 'old', content: item.legacyContent };
      const db: any = {
        $transaction: (run: any) => run(db), $queryRaw: vi.fn(),
        website: { update: vi.fn() }, campaign: { findMany: async () => [] },
        article: { findMany: async () => [prior], findUnique: async () => prior, update: vi.fn() },
        articleVersion: { create: vi.fn() },
      };
      const result = await persistDiscovery(db, { id: 'garden', userId: 'owner', baseUrl } as any, 'sync', 1,
        { ...discovery, singleImport: true, items: [item] }, url => url);
      expect(result.articlesUpdated).toBe(0);
      expect(db.article.update.mock.calls[0][0].data.content).toBe(item.content);
      expect(db.articleVersion.create).not.toHaveBeenCalled();
    } finally { vi.restoreAllMocks(); }
  });

  it('serves 5,001 due rows across bounded RSS pages, with stable ties and pause checks on continuation', async () => {
    const origin = 'https://gardencrafted.example';
    const releaseAt = new Date('2026-01-02T01:02:03Z');
    const content = { title: 'Basil care', description: 'Water gently', destinationUrl: origin + '/basil', imageUrl: origin + '/basil.png' };
    const rows = Array.from({ length: 5001 }, (_, i) => ({
      ...content, id: 'p' + String(i).padStart(5, '0'), releaseAt, imageBytes: 50, sourceImage: content.imageUrl,
      creative: { ...content, status: 'APPROVED', campaign: { websiteId: 's', isActive: true } },
    }));
    let paused = false;
    const db = {
      siteFeed: { findFirst: async () => ({ publicId: 'f', boardName: 'Basil', origin, websiteId: 's',
        website: { name: 'Garden', domain: 'gardencrafted.example', baseUrl: origin, isActive: true, user: { isActive: true } } }) },
      externalDelivery: { findMany: async ({ where, take }: any) => {
        expect(where).toMatchObject({ feedId: 'f', websiteId: 's', boardName: 'Basil', channel: 'RSS', heldReason: null });
        expect(take).toBeLessThanOrEqual(5001);
        const anchor = where.OR?.[1];
        if (anchor) expect(anchor.releaseAt).toEqual(releaseAt);
        return rows.filter(row => !anchor || row.id > anchor.id.gt).slice(0, take);
      } },
    };
    const service = new ExternalDeliveryService(db as any, async () => paused);
    const page1 = await service.feed('f');
    expect(page1.match(/<item>/g)).toHaveLength(5000);
    const next = page1.match(/<atom:link rel="next" href="([^"]+)"/)?.[1];
    expect(next).toBeTruthy();
    const after = new URL(next!, origin).searchParams.get('after')!;
    const page2 = await service.feed('f', after);
    expect(page2.match(/<item>/g)).toHaveLength(1);
    expect(page2).toContain('p05000');
    expect(page2).not.toContain('rel="next"');
    await expect(service.feed('f', 'bad input')).rejects.toThrow();
    paused = true;
    await expect(service.feed('f', after)).rejects.toThrow(/paused/);
  });

  it('surfaces RSS capacityWarning when due items approach or exceed 5,000', async () => {
    const prismaMock: any = {
      website: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'site-1',
          userId: 'owner-1',
          baseUrl: 'https://gardencrafted.online',
          siteFeed: {
            websiteId: 'site-1',
            origin: 'https://gardencrafted.online',
            challenge: 'abc123',
            publicId: 'feed-1',
            boardName: 'Garden Board',
            verifiedAt: new Date(),
          },
        }),
      },
      siteFeed: {
        upsert: vi.fn().mockResolvedValue({
          websiteId: 'site-1',
          origin: 'https://gardencrafted.online',
          challenge: 'abc123',
          publicId: 'feed-1',
          boardName: 'Garden Board',
          verifiedAt: new Date(),
        }),
      },
      externalDelivery: {
        count: vi.fn().mockResolvedValueOnce(4500).mockResolvedValueOnce(5001),
      },
    };
    const svc = new ExternalDeliveryService(prismaMock, async () => false);
    const nearing = await svc.setup('owner-1', 'site-1');
    expect(nearing.dueCount).toBe(4500);
    expect(nearing.capacityLimit).toBe(5000);
    expect(nearing.capacityWarning).toMatch(/4500/);

    const exceeded = await svc.setup('owner-1', 'site-1');
    expect(exceeded.dueCount).toBe(5001);
    expect(exceeded.capacityWarning).toMatch(/exceeds 5000/i);
  });
});
