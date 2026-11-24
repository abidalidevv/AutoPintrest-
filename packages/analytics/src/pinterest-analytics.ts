export interface PinterestPinAnalytics {
  pinId: string;
  creativeId?: string;
  impressions: number;
  pinClicks: number;
  outboundClicks: number;
  saves: number;
  outboundCtr: number;
  startDate: string;
  endDate: string;
}

export interface PinterestAnalyticsQueryOptions {
  pinId: string;
  creativeId?: string;
  startDate: string;
  endDate: string;
}

export class PinterestAnalyticsClient {
  constructor(private accessToken?: string) {}

  async getPinAnalytics(options: PinterestAnalyticsQueryOptions): Promise<PinterestPinAnalytics> {
    if (!this.accessToken || this.accessToken.startsWith('mock_') || process.env.NODE_ENV === 'test' || process.env.PINTEREST_DRY_RUN === 'true') {
      return this.getMockPinAnalytics(options);
    }

    const endpoint = `https://api.pinterest.com/v5/pins/${options.pinId}/analytics`;
    const params = new URLSearchParams({
      start_date: options.startDate,
      end_date: options.endDate,
      metric_types: 'IMPRESSION,PIN_CLICK,OUTBOUND_CLICK,SAVE',
    });

    const response = await fetch(`${endpoint}?${params.toString()}`, {
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
      },
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Pinterest Analytics API Error (${response.status}): ${err}`);
    }

    const data = await response.json() as any;
    return this.parsePinterestAnalytics(options, data);
  }

  private parsePinterestAnalytics(options: PinterestAnalyticsQueryOptions, data: any): PinterestPinAnalytics {
    const impressions = data.summary_metrics?.IMPRESSION || 0;
    const pinClicks = data.summary_metrics?.PIN_CLICK || 0;
    const outboundClicks = data.summary_metrics?.OUTBOUND_CLICK || 0;
    const saves = data.summary_metrics?.SAVE || 0;
    const outboundCtr = impressions > 0 ? outboundClicks / impressions : 0;

    return {
      pinId: options.pinId,
      creativeId: options.creativeId,
      impressions,
      pinClicks,
      outboundClicks,
      saves,
      outboundCtr: Number(outboundCtr.toFixed(4)),
      startDate: options.startDate,
      endDate: options.endDate,
    };
  }

  private getMockPinAnalytics(options: PinterestAnalyticsQueryOptions): PinterestPinAnalytics {
    return {
      pinId: options.pinId,
      creativeId: options.creativeId,
      impressions: 4200,
      pinClicks: 280,
      outboundClicks: 140,
      saves: 52,
      outboundCtr: 0.0333,
      startDate: options.startDate,
      endDate: options.endDate,
    };
  }
}
