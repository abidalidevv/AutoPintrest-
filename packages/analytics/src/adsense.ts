export interface AdSenseDailyReport {
  date: string; // YYYY-MM-DD
  domain: string;
  estimatedEarningsUsd: number;
  adImpressions: number;
  pageviews: number;
  pageRpmUsd: number;
  adClicks: number;
}

export interface AdSenseQueryOptions {
  accountId: string;
  domain?: string;
  startDate: string;
  endDate: string;
}

export class AdSenseClient {
  constructor(private accessToken?: string) { }

  /**
   * Fetches or simulates Google AdSense Management API v2 reports.
   */
  async getDailyReport(options: AdSenseQueryOptions): Promise<AdSenseDailyReport[]> {
    if (!this.accessToken || this.accessToken.startsWith('mock_')) {
      if (process.env.NODE_ENV === 'test' && process.env.DISABLE_ANALYTICS_MOCKS !== 'true') {
        return this.getMockAdSenseData(options);
      }
      throw new Error('Analytics unavailable. A live provider connection is required.');
    }

    const cleanAccountId = options.accountId.replace(/^accounts\//, '');
    const endpoint = `https://adsense.googleapis.com/v2/accounts/${cleanAccountId}/reports:generate`;
    const params = new URLSearchParams({
      startDate: options.startDate,
      endDate: options.endDate,
      metrics: 'ESTIMATED_EARNINGS,IMPRESSIONS,PAGE_VIEWS,PAGE_VIEWS_RPM,CLICKS',
      dimensions: 'DATE,DOMAIN_NAME',
    });
    if (options.domain) {
      params.append('filters', `DOMAIN_NAME==${options.domain}`);
    }

    const response = await fetch(`${endpoint}?${params.toString()}`, {
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
      },
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`AdSense API Error (${response.status}): ${err}`);
    }

    const data = (await response.json()) as any;
    const reports = this.parseAdSenseResponse(data);
    if (options.domain) {
      const targetDomain = options.domain.toLowerCase();
      return reports.filter((r) => !r.domain || r.domain.toLowerCase() === targetDomain);
    }
    return reports;
  }

  private parseAdSenseResponse(data: any): AdSenseDailyReport[] {
    if (!data.rows) return [];

    return data.rows.map((row: any) => {
      const date = row.cells?.[0]?.value || '';
      const domain = row.cells?.[1]?.value || '';
      const estimatedEarningsUsd = parseFloat(row.cells?.[2]?.value || '0');
      const adImpressions = parseInt(row.cells?.[3]?.value || '0', 10);
      const pageviews = parseInt(row.cells?.[4]?.value || '0', 10);
      const pageRpmUsd = parseFloat(row.cells?.[5]?.value || '0');
      const adClicks = parseInt(row.cells?.[6]?.value || '0', 10);

      return {
        date,
        domain,
        estimatedEarningsUsd,
        adImpressions,
        pageviews,
        pageRpmUsd,
        adClicks,
      };
    });
  }

  private getMockAdSenseData(options: AdSenseQueryOptions): AdSenseDailyReport[] {
    return [
      {
        date: options.startDate,
        domain: options.domain || 'deliciouseats.com',
        estimatedEarningsUsd: 48.75,
        adImpressions: 8200,
        pageviews: 2450,
        pageRpmUsd: 19.9,
        adClicks: 94,
      },
    ];
  }
}
