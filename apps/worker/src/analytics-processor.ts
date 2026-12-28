import { Worker, Job } from 'bullmq';
import crypto from 'node:crypto';
import { resolvePinterestToken } from '@pinpilot/integrations';
import { prisma, reportedPin, pinterestToken } from '@pinpilot/database';
import { EncryptionService } from '@pinpilot/shared';
import {
  PinterestAnalyticsClient,
  GA4Client,
  AdSenseClient,
} from '@pinpilot/analytics';
import { getRedisConnection } from './generation-processor.js';

export const ANALYTICS_QUEUE_NAME = 'analytics-sync';

export interface AnalyticsSyncJobData {
  userId?: string;
  websiteId?: string;
  startDate?: string;
  endDate?: string;
  scope?: 'all' | 'pinterest' | 'ga4' | 'adsense';
}

export class AnalyticsProcessor {
  private worker?: Worker;

  start(): Worker {
    console.log(`[AnalyticsWorker] Starting BullMQ consumer on queue: '${ANALYTICS_QUEUE_NAME}'...`);

    this.worker = new Worker<AnalyticsSyncJobData>(
      ANALYTICS_QUEUE_NAME,
      async (job: Job<AnalyticsSyncJobData>) => {
        return await this.processSyncJob(job);
      },
      {
        connection: getRedisConnection(),
        concurrency: 2,
      },
    );

    this.worker.on('completed', (job) => {
      console.log(`[AnalyticsWorker] Job ${job.id} completed successfully.`);
    });

    this.worker.on('failed', (job, err) => {
      console.error(`[AnalyticsWorker] Job ${job?.id} failed: ${err.message}`);
    });

    return this.worker;
  }

  async stop(): Promise<void> {
    if (this.worker) {
      console.log('[AnalyticsWorker] Stopping BullMQ analytics worker...');
      await this.worker.close();
      this.worker = undefined;
    }
  }

  private decryptToken(record: {
    encryptedAccessToken: string;
    iv: string;
    tag: string;
    keyVersion?: number;
  }): string {
    return EncryptionService.decrypt({
      ciphertext: record.encryptedAccessToken,
      iv: record.iv,
      tag: record.tag,
      keyVersion: record.keyVersion || 1,
    });
  }

  async processSyncJob(job: Job<AnalyticsSyncJobData>) {
    const { userId, websiteId, startDate: reqStart, endDate: reqEnd, scope = 'all' } = job.data;
    const startDate = reqStart || new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0]!;
    const endDate = reqEnd || new Date().toISOString().split('T')[0]!;

    console.log(`[AnalyticsWorker] Processing sync job ${job.id} for user=${userId || 'all'}, dateRange=${startDate}..${endDate}`);

    // If userId not specified, find users with active websites/accounts
    let targetUserIds: string[] = [];
    if (userId) {
      targetUserIds = [userId];
    } else {
      const activeWebsites = await prisma.website.findMany({ select: { userId: true }, distinct: ['userId'] });
      targetUserIds = activeWebsites.map((w) => w.userId);
    }

    let totalPinsSynced = 0;
    let totalGa4Rows = 0;
    let totalAdSenseReports = 0;

    for (const uid of targetUserIds) {
      // 1. Fetch user data
      const [websites, googleAccounts, pinterestAccounts] = await Promise.all([
        prisma.website.findMany({
          where: websiteId ? { id: websiteId, userId: uid } : { userId: uid },
        }),
        prisma.googleAccount.findMany({
          where: { userId: uid, isActive: true },
          include: { token: true },
        }),
        prisma.pinterestAccount.findMany({
          where: { userId: uid, isActive: true },
          include: { token: true },
        }),
      ]);

      const resolveGoogleToken = (matcher: (g: (typeof googleAccounts)[number]) => boolean): string | undefined => {
        const matched = googleAccounts.find(matcher) || (googleAccounts.length === 1 ? googleAccounts[0] : undefined);
        return matched?.token ? this.decryptToken(matched.token) : undefined;
      };

      // 2. Cursor-paginated Pinterest Organic Analytics Sync (supports >50 pins cleanly)
      if (scope === 'all' || scope === 'pinterest') {
        let cursorId: string | undefined;
        let syncedCountForUser = 0;
        while (syncedCountForUser < 2000) {
          const page = await prisma.pin.findMany({
            where: {
              account: { userId: uid },
              ...reportedPin,
              creative: { campaign: { userId: uid, websiteId } },
            },
            orderBy: { id: 'asc' },
            take: 50,
            ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
            include: { creative: true },
          });
          if (page.length === 0) break;
          cursorId = page[page.length - 1]!.id;

          for (const pin of page) {
            const externalId = pin.externalPinId!;
            try {
              const pinToken = await pinterestToken(prisma, pin.accountId, resolvePinterestToken);
              const client = new PinterestAnalyticsClient(pinToken);
              const metrics = await client.getPinAnalytics({
                pinId: externalId,
                creativeId: pin.creativeId,
                startDate,
                endDate,
              });

              const buckets =
                metrics.daily && metrics.daily.length > 0
                  ? metrics.daily
                  : [
                      {
                        date: startDate,
                        impressions: metrics.impressions,
                        saves: metrics.saves,
                        pinClicks: metrics.pinClicks,
                        outboundClicks: metrics.outboundClicks,
                      },
                    ];

              for (const day of buckets) {
                const targetDate = new Date(day.date);
                await prisma.pinterestAnalyticsDaily.upsert({
                  where: { pinId_date: { pinId: pin.id, date: targetDate } },
                  create: {
                    pinId: pin.id,
                    boardId: pin.boardId,
                    date: targetDate,
                    impressions: day.impressions,
                    saves: day.saves,
                    pinClicks: day.pinClicks,
                    outboundClicks: day.outboundClicks,
                  },
                  update: {
                    impressions: day.impressions,
                    saves: day.saves,
                    pinClicks: day.pinClicks,
                    outboundClicks: day.outboundClicks,
                  },
                });
              }
              totalPinsSynced++;
              syncedCountForUser++;
            } catch (err: any) {
              console.warn(`[AnalyticsWorker] Pinterest analytics fetch failed for pin ${pin.id}: ${err.message}`);
            }
          }
          if (page.length < 50) break;
        }
      }

      // 3. GA4 Traffic Sync (grouped per day, per-website authorized Google account)
      if (scope === 'all' || scope === 'ga4') {
        for (const web of websites) {
          if (!web.ga4PropertyId) continue;
          const token = resolveGoogleToken((g) => g.ga4PropertyId === web.ga4PropertyId);
          if (!token && process.env.NODE_ENV !== 'test') continue;
          const ga4Client = new GA4Client(token);

          try {
            const rows = await ga4Client.getPinterestTrafficReport({
              propertyId: web.ga4PropertyId,
              startDate,
              endDate,
            });

            const byDay = new Map<string, { sessions: number; engagedSessions: number; pageviews: number }>();
            for (const row of rows) {
              const dayKey = row.date || startDate;
              const prev = byDay.get(dayKey) ?? { sessions: 0, engagedSessions: 0, pageviews: 0 };
              prev.sessions += row.sessions;
              prev.engagedSessions += row.engagedSessions;
              prev.pageviews += row.pageviews;
              byDay.set(dayKey, prev);
            }

            for (const [dayKey, totals] of byDay) {
              const targetDate = new Date(dayKey);
              await prisma.websiteAnalyticsDaily.upsert({
                where: {
                  websiteId_date_source_country: {
                    websiteId: web.id,
                    date: targetDate,
                    source: 'pinterest',
                    country: 'US',
                  },
                },
                create: {
                  websiteId: web.id,
                  date: targetDate,
                  source: 'pinterest',
                  country: 'US',
                  sessions: totals.sessions,
                  engagedSessions: totals.engagedSessions,
                  pageviews: totals.pageviews,
                },
                update: {
                  sessions: totals.sessions,
                  engagedSessions: totals.engagedSessions,
                  pageviews: totals.pageviews,
                },
              });
              totalGa4Rows++;
            }
          } catch (err: any) {
            console.warn(`[AnalyticsWorker] GA4 report sync failed for website ${web.id}: ${err.message}`);
          }
        }
      }

      // 4. AdSense Daily Report Sync (per-website authorized Google account + domain filtered)
      if (scope === 'all' || scope === 'adsense') {
        for (const web of websites) {
          if (!web.adsenseAccountId) continue;
          const token = resolveGoogleToken((g) => g.adsenseAccountId === web.adsenseAccountId);
          if (!token && process.env.NODE_ENV !== 'test') continue;
          const adSenseClient = new AdSenseClient(token);

          try {
            const reports = await adSenseClient.getDailyReport({
              accountId: web.adsenseAccountId,
              domain: web.domain,
              startDate,
              endDate,
            });

            for (const report of reports) {
              const targetDate = new Date(report.date || startDate);

              await prisma.adSenseReport.upsert({
                where: {
                  websiteId_date_reportingDimension: {
                    websiteId: web.id,
                    date: targetDate,
                    reportingDimension: 'SITE',
                  },
                },
                create: {
                  websiteId: web.id,
                  date: targetDate,
                  reportingDimension: 'SITE',
                  pageViews: report.pageviews,
                  adImpressions: report.adImpressions,
                  pageRpm: report.pageRpmUsd,
                  estimatedEarnings: report.estimatedEarningsUsd,
                },
                update: {
                  pageViews: report.pageviews,
                  adImpressions: report.adImpressions,
                  pageRpm: report.pageRpmUsd,
                  estimatedEarnings: report.estimatedEarningsUsd,
                },
              });
              totalAdSenseReports++;
            }
          } catch (err: any) {
            console.warn(`[AnalyticsWorker] AdSense report sync failed for website ${web.id}: ${err.message}`);
          }
        }
      }

      // Do not allocate revenue across unrelated domains or synthetic inputs.
      // Keep provider rows separate until per-delivery attribution is available.
    }

    return {
      success: true,
      totalPinsSynced,
      totalGa4Rows,
      totalAdSenseReports,
      completedAt: new Date().toISOString(),
    };
  }
}
