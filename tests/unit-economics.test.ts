import { describe, it, expect } from 'vitest';
import { calculateUnitEconomics } from '../packages/analytics/src/attribution.js';

describe('AdSense Revenue Allocation & Net Unit Economics', () => {
  it('accurately allocates revenue based on GA4 session share and calculates net margin', () => {
    const input = {
      creativeGa4Sessions: 250,
      totalSiteGa4Sessions: 1000, // 25% share
      totalSiteAdSenseEarningsUsd: 40.0, // 25% of $40 = $10.00 allocated revenue
      aiComputeCostUsd: 1.5,
      hostingCostShareUsd: 0.25,
    };

    const result = calculateUnitEconomics(input);

    expect(result.estimatedAllocatedRevenueUsd).toBe(10.0);
    expect(result.totalOperatingCostUsd).toBe(1.75);
    expect(result.estimatedNetProfitUsd).toBe(8.25);
    expect(result.attributionType).toBe('ESTIMATED_ALLOCATION');
    expect(result.estimatedRpmUsd).toBe(40.0); // ($10 / 250) * 1000 = $40 RPM
  });

  it('handles zero site traffic gracefully without division by zero', () => {
    const input = {
      creativeGa4Sessions: 0,
      totalSiteGa4Sessions: 0,
      totalSiteAdSenseEarningsUsd: 0,
      aiComputeCostUsd: 0.5,
    };

    const result = calculateUnitEconomics(input);

    expect(result.estimatedAllocatedRevenueUsd).toBe(0);
    expect(result.estimatedNetProfitUsd).toBe(-0.5);
    expect(result.attributionType).toBe('UNAVAILABLE');
    expect(result.estimatedRpmUsd).toBe(0);
  });
});
