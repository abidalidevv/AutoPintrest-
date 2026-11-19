import { Controller, Get, Post } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { DEMO_OVERVIEW_METRICS } from '@pinpilot/shared';

@ApiTags('Analytics & Revenue')
@Controller('analytics')
export class AnalyticsController {
  @Get('overview')
  @ApiOperation({ summary: 'High-level performance, traffic and net profit overview' })
  getOverview() {
    return DEMO_OVERVIEW_METRICS;
  }

  @Get('timeseries')
  @ApiOperation({ summary: '30-day time series data for charts' })
  getTimeSeries() {
    const dates = Array.from({ length: 14 }).map((_, i) => {
      const d = new Date(Date.now() - (13 - i) * 86400000);
      return d.toISOString().split('T')[0];
    });

    return dates.map((date, index) => ({
      date,
      pinsPublished: Math.floor(4 + (index % 3) * 2),
      pinterestClicks: Math.floor(80 + index * 12 + Math.random() * 20),
      ga4Sessions: Math.floor(65 + index * 9 + Math.random() * 15),
      adSenseRevenue: Number((1.8 + index * 0.28 + Math.random() * 0.5).toFixed(2)),
      aiComputeCost: Number((0.35 + (index % 2) * 0.15).toFixed(2)),
    }));
  }

  @Post('sync')
  @ApiOperation({ summary: 'Sync GA4, AdSense and Pinterest metrics' })
  syncAnalytics() {
    return {
      success: true,
      syncedAt: new Date().toISOString(),
      itemsUpdated: 48,
    };
  }
}
