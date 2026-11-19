export interface AllocationInput {
  creativeGa4Sessions: number;
  totalSiteGa4Sessions: number;
  totalSiteAdSenseEarningsUsd: number;
  aiComputeCostUsd: number;
  hostingCostShareUsd?: number;
}

export interface UnitEconomicsResult {
  estimatedAllocatedRevenueUsd: number;
  totalOperatingCostUsd: number;
  estimatedNetProfitUsd: number;
  estimatedRpmUsd: number;
  attributionType: 'ESTIMATED_ALLOCATION' | 'UNAVAILABLE';
}

export function calculateUnitEconomics(input: AllocationInput): UnitEconomicsResult {
  if (input.totalSiteGa4Sessions <= 0) {
    return {
      estimatedAllocatedRevenueUsd: 0,
      totalOperatingCostUsd: Number((input.aiComputeCostUsd + (input.hostingCostShareUsd || 0)).toFixed(4)),
      estimatedNetProfitUsd: -Number((input.aiComputeCostUsd + (input.hostingCostShareUsd || 0)).toFixed(4)),
      estimatedRpmUsd: 0,
      attributionType: 'UNAVAILABLE',
    };
  }

  const sessionShare = input.creativeGa4Sessions / input.totalSiteGa4Sessions;
  const estimatedRevenue = sessionShare * input.totalSiteAdSenseEarningsUsd;
  const totalCost = input.aiComputeCostUsd + (input.hostingCostShareUsd || 0);
  const netProfit = estimatedRevenue - totalCost;
  const rpm = input.creativeGa4Sessions > 0 ? (estimatedRevenue / input.creativeGa4Sessions) * 1000 : 0;

  return {
    estimatedAllocatedRevenueUsd: Number(estimatedRevenue.toFixed(4)),
    totalOperatingCostUsd: Number(totalCost.toFixed(4)),
    estimatedNetProfitUsd: Number(netProfit.toFixed(4)),
    estimatedRpmUsd: Number(rpm.toFixed(2)),
    attributionType: 'ESTIMATED_ALLOCATION',
  };
}
