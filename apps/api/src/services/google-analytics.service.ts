import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ServiceUnavailableException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from './audit.service.js';
import { GoogleAuthService } from './google-auth.service.js';
import { GA4Client, GA4ReportRow } from '@pinpilot/analytics';

export interface GA4PropertyDto {
  propertyId: string;
  displayName: string;
  createTime?: string;
}

@Injectable()
export class GoogleAnalyticsService {
  private readonly logger = new Logger(GoogleAnalyticsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly googleAuthService: GoogleAuthService,
  ) {}

  /**
   * Lists GA4 properties available to the connected Google account.
   */
  async listProperties(googleAccountId: string, userId: string): Promise<GA4PropertyDto[]> {
    const account = await this.prisma.googleAccount.findUnique({
      where: { id: googleAccountId },
    });

    if (!account || account.userId !== userId) {
      throw new ForbiddenException('Access denied: Google account does not belong to your user.');
    }

    try {
      const accessToken = await this.googleAuthService.getValidAccessToken(googleAccountId);

      if (accessToken.startsWith('mock_')) {
        if (process.env.NODE_ENV === 'test' && process.env.DISABLE_ANALYTICS_MOCKS !== 'true') {
          return [
            { propertyId: 'properties/456789123', displayName: 'Delicious Eats GA4 (deliciouseats.com)' },
            { propertyId: 'properties/987654321', displayName: 'Home & Living Guide (homedecorstyle.test)' },
            { propertyId: 'properties/554433221', displayName: 'Artisan Baking Hub (mysourdough.com)' },
          ];
        }
        throw new BadRequestException('A live Google Analytics connection is required to list GA4 properties.');
      }

      // Live Google Analytics Admin API
      const res = await fetch('https://analyticsadmin.googleapis.com/v1beta/accountSummaries', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (!res.ok) {
        const msg = await res.text();
        this.logger.warn(`Could not list GA4 properties from Admin API: ${msg}`);
        throw new ServiceUnavailableException(`GA4 property lookup failed (${res.status}).`);
      }

      const data = (await res.json()) as any;
      const properties: GA4PropertyDto[] = [];

      for (const summary of data.accountSummaries || []) {
        for (const prop of summary.propertySummaries || []) {
          properties.push({
            propertyId: prop.property,
            displayName: `${prop.displayName} (${summary.displayName})`,
          });
        }
      }

      return properties;
    } catch (err: any) {
      if (err instanceof BadRequestException || err instanceof ForbiddenException || err instanceof ServiceUnavailableException) {
        throw err;
      }
      this.logger.error(`Failed to list GA4 properties: ${err.message}`);
      throw new ServiceUnavailableException(`Failed to list GA4 properties: ${err.message}`);
    }
  }

  /**
   * Associates a GA4 property with a website profile.
   */
  async associateWebsite(
    websiteId: string,
    ga4PropertyId: string,
    ga4PropertyName: string | undefined,
    googleAccountId: string | undefined,
    userId: string,
  ) {
    const website = await this.prisma.website.findUnique({ where: { id: websiteId } });

    if (!website || website.userId !== userId) {
      throw new ForbiddenException('Access denied: Website does not belong to your user.');
    }

    let googleAccount = null;
    if (googleAccountId) {
      googleAccount = await this.prisma.googleAccount.findUnique({ where: { id: googleAccountId } });
    } else {
      googleAccount = await this.prisma.googleAccount.findFirst({ where: { userId, isActive: true } });
    }

    if (!googleAccount || googleAccount.userId !== userId) {
      throw new ForbiddenException('Access denied: Google account does not belong to your user.');
    }

    const cleanPropertyId = ga4PropertyId.startsWith('properties/')
      ? ga4PropertyId
      : `properties/${ga4PropertyId}`;

    await this.prisma.$transaction(async (tx) => {
      await tx.website.update({
        where: { id: websiteId },
        data: { ga4PropertyId: cleanPropertyId },
      });

      await tx.googleAccount.update({
        where: { id: googleAccount.id },
        data: {
          ga4PropertyId: cleanPropertyId,
          ga4PropertyName: ga4PropertyName || cleanPropertyId,
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'GA4_PROPERTY_ASSOCIATED',
          resourceType: 'WEBSITE',
          resourceId: websiteId,
          diffJson: { websiteId, ga4PropertyId: cleanPropertyId, ga4PropertyName },
        },
      });
    });

    return {
      success: true,
      message: `GA4 property '${cleanPropertyId}' successfully associated with website '${website.name}'.`,
      websiteId,
      ga4PropertyId: cleanPropertyId,
    };
  }

  /**
   * Fetches Pinterest traffic report from GA4 Data API v1.
   */
  async fetchPinterestTraffic(
    googleAccountId: string,
    propertyId: string,
    startDate: string,
    endDate: string,
    websiteId?: string,
  ): Promise<GA4ReportRow[]> {
    const accessToken = await this.googleAuthService.getValidAccessToken(googleAccountId);
    const cleanPropId = propertyId.replace(/^properties\//, '');

    const client = new GA4Client(accessToken.startsWith('mock_') ? undefined : accessToken);
    const rows = await client.getPinterestTrafficReport({
      propertyId: cleanPropId,
      startDate,
      endDate,
      sourceFilter: 'pinterest',
    });

    // If websiteId is provided, group rows by date so multi-day syncs never overwrite a single day
    if (websiteId && rows.length > 0) {
      const byDay = new Map<string, GA4ReportRow[]>();
      for (const row of rows) {
        const dayKey = row.date || startDate;
        const list = byDay.get(dayKey) ?? [];
        list.push(row);
        byDay.set(dayKey, list);
      }

      for (const [dayKey, dayRows] of byDay) {
        const targetDate = new Date(dayKey);
        const totalSessions = dayRows.reduce((sum, r) => sum + r.sessions, 0);
        const totalEngaged = dayRows.reduce((sum, r) => sum + r.engagedSessions, 0);
        const totalPageviews = dayRows.reduce((sum, r) => sum + r.pageviews, 0);

        await this.prisma.websiteAnalyticsDaily.upsert({
          where: {
            websiteId_date_source_country: {
              websiteId,
              date: targetDate,
              source: 'pinterest',
              country: 'US',
            },
          },
          create: {
            websiteId,
            date: targetDate,
            sessions: totalSessions,
            engagedSessions: totalEngaged,
            pageviews: totalPageviews,
            source: 'pinterest',
            country: 'US',
          },
          update: {
            sessions: totalSessions,
            engagedSessions: totalEngaged,
            pageviews: totalPageviews,
          },
        });

        // Page level persistence grouped by date + path
        const byPath = new Map<string, { sessions: number; engagedSessions: number; pageviews: number }>();
        for (const row of dayRows) {
          if (!row.landingPage) continue;
          const cleanPath = row.landingPage.split('?')[0] || '/';
          const prev = byPath.get(cleanPath) ?? { sessions: 0, engagedSessions: 0, pageviews: 0 };
          prev.sessions += row.sessions;
          prev.engagedSessions += row.engagedSessions;
          prev.pageviews += row.pageviews;
          byPath.set(cleanPath, prev);
        }

        for (const [cleanPath, totals] of byPath) {
          await this.prisma.pageAnalyticsDaily.upsert({
            where: {
              websiteId_path_date_source: {
                websiteId,
                path: cleanPath,
                date: targetDate,
                source: 'pinterest',
              },
            },
            create: {
              websiteId,
              path: cleanPath,
              date: targetDate,
              sessions: totals.sessions,
              engagedSessions: totals.engagedSessions,
              pageviews: totals.pageviews,
              source: 'pinterest',
            },
            update: {
              sessions: totals.sessions,
              engagedSessions: totals.engagedSessions,
              pageviews: totals.pageviews,
            },
          });
        }
      }
    }

    return rows;
  }
}
