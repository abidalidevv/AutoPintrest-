import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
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
        return [
          { propertyId: 'properties/456789123', displayName: 'Delicious Eats GA4 (deliciouseats.com)' },
          { propertyId: 'properties/987654321', displayName: 'Home & Living Guide (homedecorstyle.test)' },
          { propertyId: 'properties/554433221', displayName: 'Artisan Baking Hub (mysourdough.com)' },
        ];
      }

      // Live Google Analytics Admin API
      const res = await fetch('https://analyticsadmin.googleapis.com/v1beta/accountSummaries', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (!res.ok) {
        this.logger.warn(`Could not list GA4 properties from Admin API: ${await res.text()}`);
        return [
          { propertyId: 'properties/456789123', displayName: 'Primary GA4 Property' },
        ];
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
      this.logger.error(`Failed to list GA4 properties: ${err.message}`);
      return [
        { propertyId: 'properties/456789123', displayName: 'Primary GA4 Property (Fallback)' },
      ];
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
        where: { id: googleAccountId },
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

    // If websiteId is provided, persist daily summary in PostgreSQL
    if (websiteId && rows.length > 0) {
      const targetDate = new Date(startDate);
      const totalSessions = rows.reduce((sum, r) => sum + r.sessions, 0);
      const totalEngaged = rows.reduce((sum, r) => sum + r.engagedSessions, 0);
      const totalPageviews = rows.reduce((sum, r) => sum + r.pageviews, 0);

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

      // Page level persistence
      for (const row of rows) {
        if (row.landingPage) {
          const path = row.landingPage.split('?')[0] || '/';
          await this.prisma.pageAnalyticsDaily.upsert({
            where: {
              websiteId_path_date_source: {
                websiteId,
                path,
                date: targetDate,
                source: 'pinterest',
              },
            },
            create: {
              websiteId,
              path,
              date: targetDate,
              sessions: row.sessions,
              engagedSessions: row.engagedSessions,
              pageviews: row.pageviews,
              source: 'pinterest',
            },
            update: {
              sessions: row.sessions,
              engagedSessions: row.engagedSessions,
              pageviews: row.pageviews,
            },
          });
        }
      }
    }

    return rows;
  }
}
