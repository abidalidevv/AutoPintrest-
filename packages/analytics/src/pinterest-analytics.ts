export interface PinterestPinDailyMetric {
  date: string;
  impressions: number;
  pinClicks: number;
  outboundClicks: number;
  saves: number;
}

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
  daily?: PinterestPinDailyMetric[];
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
    if (!this.accessToken || this.accessToken.startsWith('mock_') || process.env.PINTEREST_DRY_RUN === 'true') {
      if (
        process.env.NODE_ENV === 'test' &&
        process.env.DISABLE_ANALYTICS_MOCKS !== 'true' &&
        (!this.accessToken || this.accessToken.startsWith('mock_'))
      ) {
        return this.getMockPinAnalytics(options);
      }
      throw new Error('Analytics unavailable. A live provider connection is required.');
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

    const data = (await response.json()) as any;
    return this.parsePinterestAnalytics(options, data);
  }

  private parsePinterestAnalytics(options: PinterestAnalyticsQueryOptions, data: any): PinterestPinAnalytics {
    if (!data || typeof data !== 'object') {
      throw new Error('Unrecognized Pinterest Analytics API payload format.');
    }
    const summary = data.summary_metrics ?? data.all?.summary_metrics;
    const rawDaily = Array.isArray(data.daily_metrics)
      ? data.daily_metrics
      : Array.isArray(data.all?.daily_metrics)
        ? data.all.daily_metrics
        : undefined;

    if (!summary && !rawDaily) {
      throw new Error('Unrecognized Pinterest Analytics API payload format: missing summary_metrics and daily_metrics.');
    }

    const daily: PinterestPinDailyMetric[] | undefined = rawDaily?.map((d: any) => ({
      date: d.date || options.startDate,
      impressions: Number(d.metrics?.IMPRESSION ?? 0),
      pinClicks: Number(d.metrics?.PIN_CLICK ?? 0),
      outboundClicks: Number(d.metrics?.OUTBOUND_CLICK ?? 0),
      saves: Number(d.metrics?.SAVE ?? 0),
    }));

    const impressions = Number(summary?.IMPRESSION ?? daily?.reduce((s, d) => s + d.impressions, 0) ?? 0);
    const pinClicks = Number(summary?.PIN_CLICK ?? daily?.reduce((s, d) => s + d.pinClicks, 0) ?? 0);
    const outboundClicks = Number(summary?.OUTBOUND_CLICK ?? daily?.reduce((s, d) => s + d.outboundClicks, 0) ?? 0);
    const saves = Number(summary?.SAVE ?? daily?.reduce((s, d) => s + d.saves, 0) ?? 0);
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
      ...(daily ? { daily } : {}),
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
