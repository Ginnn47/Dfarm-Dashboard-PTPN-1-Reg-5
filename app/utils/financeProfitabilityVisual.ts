import type { FinanceProfitabilityMatrixItem } from '../../shared/api/finance.ts'

export function hasProfitabilityObservation(row: FinanceProfitabilityMatrixItem): boolean {
  const julyAmounts = [row.netSales.real, row.netSales.rkap, row.hpp?.real, row.hpp?.rkap,
    row.grossProfit?.real, row.grossProfit?.rkap]
  return julyAmounts.some((value) => value != null && value !== 0)
    || row.grossProfitYtdTrend?.some((point) =>
      point.comparison.real != null || point.comparison.rkap != null) === true
}

export interface ProfitabilityTrendPlotPoint { x: number; y: number; month: number; value: number }

/** Straight segments preserve the visible month-to-month change. */
export function profitabilityStraightLine(points: ProfitabilityTrendPlotPoint[]) {
  if (!points.length) return ''
  return points.slice(1).reduce((path, point) => `${path} L ${point.x} ${point.y}`,
    `M ${points[0]!.x} ${points[0]!.y}`)
}
