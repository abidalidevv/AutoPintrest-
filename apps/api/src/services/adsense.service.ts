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
import { AdSenseClient, AdSenseDailyReport } from '@pinpilot/analytics';

export interface AdSenseAccountDto {
  accountId: string;
  displayName: string;
}

export interface AdSenseSiteDto {
  domain: string;
  state: string;
}

@Injectable()
export class AdSenseService {
  private readonly logger = new Logger(AdSenseService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly googleAuthService: GoogleAuthService,
  ) {}

  /**
   * Lists AdSense accounts available to the connected Google account.
   */
  async listAccounts(googleAccountId: string, userId: string): Promise<AdSenseAccountDto[]> {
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
            { accountId: 'accounts/pub-987654321', displayName: 'Primary AdSense Account (pub-987654321)' },
            { accountId: 'accounts/pub-112233445', displayName: 'Media Network AdSense (pub-112233445)' },
          ];
        }
        throw new BadRequestException('A live Google AdSense connection is required to list accounts.');
      }

      // Live Google AdSense Management API v2
      const res = await fetch('https://adsense.googleapis.com/v2/accounts', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (!res.ok) {
        const msg = await res.text();
        this.logger.warn(`Could not list AdSense accounts: ${msg}`);
        throw new ServiceUnavailableException(`AdSense accounts lookup failed (${res.status}).`);
      }

      const data = (await res.json()) as any;
      return (data.accounts || []).map((acc: any) => ({
        accountId: acc.name,
        displayName: acc.displayName || acc.name,
      }));
    } catch (err: any) {
      if (err instanceof BadRequestException || err instanceof ForbiddenException || err instanceof ServiceUnavailableException) {
        throw err;
      }
      this.logger.error(`Failed to list AdSense accounts: ${err.message}`);
      throw new ServiceUnavailableException(`Failed to list AdSense accounts: ${err.message}`);
    }
  }

  /**
   * Lists sites verified under an AdSense account.
   */
  async listSites(adsenseAccountId: string, googleAccountId: string, userId: string): Promise<AdSenseSiteDto[]> {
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
            { domain: 'deliciouseats.com', state: 'READY' },
            { domain: 'homedecorstyle.test', state: 'READY' },
            { domain: 'mysourdough.com', state: 'READY' },
          ];
        }
        throw new BadRequestException('A live Google AdSense connection is required to list verified sites.');
      }

      const cleanAccountId = adsenseAccountId.startsWith('accounts/')
        ? adsenseAccountId
        : `accounts/${adsenseAccountId}`;

      const res = await fetch(`https://adsense.googleapis.com/v2/${cleanAccountId}/sites`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (!res.ok) {
        throw new ServiceUnavailableException(`AdSense sites lookup failed (${res.status}).`);
      }

      const data = (await res.json()) as any;
      return (data.sites || []).map((s: any) => ({
        domain: s.domain,
        state: s.state || 'READY',
      }));
    } catch (err: any) {
      if (err instanceof BadRequestException || err instanceof ForbiddenException || err instanceof ServiceUnavailableException) {
        throw err;
      }
      throw new ServiceUnavailableException(`Failed to list AdSense sites: ${err?.message || 'Unknown error'}`);
    }
  }

  /**
   * Associates an AdSense account with a website.
   */
  async associateWebsite(
    websiteId: string,
    adsenseAccountId: string,
    adsenseAccountName: string | undefined,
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

    const cleanAccountId = adsenseAccountId.startsWith('accounts/')
      ? adsenseAccountId
      : `accounts/${adsenseAccountId}`;

    await this.prisma.$transaction(async (tx) => {
      await tx.website.update({
        where: { id: websiteId },
        data: { adsenseAccountId: cleanAccountId },
      });

      await tx.googleAccount.update({
        where: { id: googleAccount.id },
        data: {
          adsenseAccountId: cleanAccountId,
          adsenseAccountName: adsenseAccountName || cleanAccountId,
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'ADSENSE_ACCOUNT_ASSOCIATED',
          resourceType: 'WEBSITE',
          resourceId: websiteId,
          diffJson: { websiteId, adsenseAccountId: cleanAccountId, adsenseAccountName },
        },
      });
    });

    return {
      success: true,
      message: `AdSense account '${cleanAccountId}' successfully associated with website '${website.name}'.`,
      websiteId,
      adsenseAccountId: cleanAccountId,
    };
  }

  /**
   * Fetches daily earnings and RPM report from AdSense Management API v2.
   * Clearly labels all values as ESTIMATED EARNINGS (not finalized payments).
   */
  async fetchDailyReports(
    googleAccountId: string,
    adsenseAccountId: string,
    domain: string,
    startDate: string,
    endDate: string,
    websiteId?: string,
  ): Promise<AdSenseDailyReport[]> {
    const accessToken = await this.googleAuthService.getValidAccessToken(googleAccountId);
    const cleanAccountId = adsenseAccountId.startsWith('accounts/')
      ? adsenseAccountId
      : `accounts/${adsenseAccountId}`;

    const client = new AdSenseClient(accessToken.startsWith('mock_') ? undefined : accessToken);
    const reports = await client.getDailyReport({
      accountId: cleanAccountId,
      domain,
      startDate,
      endDate,
    });

    // If websiteId is provided, persist daily AdSense report in PostgreSQL
    if (websiteId && reports.length > 0) {
      for (const rep of reports) {
        const targetDate = new Date(rep.date || startDate);
        await this.prisma.adSenseReport.upsert({
          where: {
            websiteId_date_reportingDimension: {
              websiteId,
              date: targetDate,
              reportingDimension: 'SITE',
            },
          },
          create: {
            websiteId,
            date: targetDate,
            estimatedEarnings: rep.estimatedEarningsUsd,
            pageViews: rep.pageviews,
            adImpressions: rep.adImpressions,
            pageRpm: rep.pageRpmUsd,
            reportingDimension: 'SITE',
          },
          update: {
            estimatedEarnings: rep.estimatedEarningsUsd,
            pageViews: rep.pageviews,
            adImpressions: rep.adImpressions,
            pageRpm: rep.pageRpmUsd,
          },
        });
      }
    }

    return reports;
  }
}
