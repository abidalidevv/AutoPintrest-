export interface GA4ReportRow {
  landingPage: string;
  creativeId?: string; // from utm_content
  campaignId?: string; // from utm_campaign
  sessions: number;
  engagedSessions: number;
  pageviews: number;
  bounceRate: number;
  averageEngagementTimeSeconds: number;
}

export interface GA4QueryOptions {
  propertyId: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  sourceFilter?: string; // Default: 'pinterest'
}

export class GA4Client {
  constructor(private accessToken?: string) {}

  /**
   * Fetches or simulates GA4 Data API runReport response filtered by Pinterest traffic.
   */
  async getPinterestTrafficReport(options: GA4QueryOptions): Promise<GA4ReportRow[]> {
    if (!this.accessToken || this.accessToken.startsWith('mock_') || process.env.NODE_ENV === 'test') {
      // In sandbox/testing mode, return mock verified data structure
      return this.getMockTrafficData(options);
    }

    const endpoint = `https://analyticsdata.googleapis.com/v1beta/properties/${options.propertyId}:runReport`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.accessToken}`,
      },
      body: JSON.stringify({
        dateRanges: [{ startDate: options.startDate, endDate: options.endDate }],
        dimensions: [
          { name: 'landingPagePlusQueryString' },
          { name: 'sessionSource' },
          { name: 'sessionMedium' },
          { name: 'manualAdContent' }, // utm_content holds creativeId
          { name: 'campaignName' }, // utm_campaign
        ],
        metrics: [
          { name: 'sessions' },
          { name: 'engagedSessions' },
          { name: 'screenPageViews' },
          { name: 'bounceRate' },
          { name: 'averageSessionDuration' },
        ],
        dimensionFilter: {
          filter: {
            fieldName: 'sessionSource',
            stringFilter: {
              matchType: 'CONTAINS',
              value: options.sourceFilter || 'pinterest',
            },
          },
        },
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`GA4 API Error (${response.status}): ${err}`);
    }

    const data = await response.json() as any;
    return this.parseGA4Response(data);
  }

  private parseGA4Response(data: any): GA4ReportRow[] {
    if (!data.rows) return [];

    return data.rows.map((row: any) => {
      const landingPage = row.dimensionValues?.[0]?.value || '';
      const creativeId = row.dimensionValues?.[3]?.value || undefined;
      const campaignId = row.dimensionValues?.[4]?.value || undefined;

      const sessions = parseInt(row.metricValues?.[0]?.value || '0', 10);
      const engagedSessions = parseInt(row.metricValues?.[1]?.value || '0', 10);
      const pageviews = parseInt(row.metricValues?.[2]?.value || '0', 10);
      const bounceRate = parseFloat(row.metricValues?.[3]?.value || '0');
      const averageEngagementTimeSeconds = parseFloat(row.metricValues?.[4]?.value || '0');

      return {
        landingPage,
        creativeId,
        campaignId,
        sessions,
        engagedSessions,
        pageviews,
        bounceRate,
        averageEngagementTimeSeconds,
      };
    });
  }

  private getMockTrafficData(options: GA4QueryOptions): GA4ReportRow[] {
    return [
      {
        landingPage: '/healthy-pasta-salad',
        creativeId: 'crt_pasta_01',
        campaignId: 'cmp_recipes',
        sessions: 142,
        engagedSessions: 98,
        pageviews: 284,
        bounceRate: 0.31,
        averageEngagementTimeSeconds: 84.5,
      },
      {
        landingPage: '/apple-pie',
        creativeId: 'crt_pie_02',
        campaignId: 'cmp_baking',
        sessions: 215,
        engagedSessions: 165,
        pageviews: 430,
        bounceRate: 0.23,
        averageEngagementTimeSeconds: 112.0,
      },
      {
        landingPage: '/summer-smoothie',
        creativeId: 'crt_smoothie_03',
        campaignId: 'cmp_recipes',
        sessions: 64,
        engagedSessions: 38,
        pageviews: 96,
        bounceRate: 0.41,
        averageEngagementTimeSeconds: 45.2,
      },
    ];
  }
}
