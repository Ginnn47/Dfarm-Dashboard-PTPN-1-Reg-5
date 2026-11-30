import type { FinanceCashCostCompositionMonth, FinanceCostDetailItem } from '../../shared/api/finance.ts'
import { estateVariancePercent } from './financeEstateTrend.ts'

export type CompositionMode = 'cash-cost' | 'plant' | 'processing'

export const COMPOSITION_MODES: { id: CompositionMode; label: string }[] = [
  { id: 'cash-cost', label: 'Cash Cost' },
  { id: 'plant', label: 'Biaya Tanaman' },
  { id: 'processing', label: 'Biaya Pengolahan' },
]

const DETAIL_COLORS = ['#ef6a00', '#cd001a', '#f2cd00', '#79c300', '#1961ae', '#61007d']

export function compositionRows(point: FinanceCashCostCompositionMonth, mode: CompositionMode) {
  const { plantCost, processingCost, cashCost } = point.hierarchy
  const items = mode === 'cash-cost'
    ? [
        { ...plantCost.subtotal, label: 'Biaya Tanaman' },
        { ...processingCost.subtotal, label: 'Biaya Pengolahan' },
      ]
    : mode === 'plant' ? plantCost.items : processingCost.items
  return items.map((item, index) => ({
    ...item,
    color: mode === 'cash-cost' ? (index === 0 ? '#FF6900' : '#75BE80') : DETAIL_COLORS[index]!,
  }))
}

export function compositionTotal(point: FinanceCashCostCompositionMonth, mode: CompositionMode): FinanceCostDetailItem {
  return mode === 'cash-cost' ? point.hierarchy.cashCost
    : mode === 'plant' ? point.hierarchy.plantCost.subtotal : point.hierarchy.processingCost.subtotal
}

/** A partial or non-reconciling stack must never be presented as the canonical total. */
export function compositionCoverage(point: FinanceCashCostCompositionMonth, mode: CompositionMode, field: 'real' | 'rkap') {
  const rows = compositionRows(point, mode)
  const total = compositionTotal(point, mode)[field]
  if (total === null) return 'unavailable'
  if (rows.some((row) => row[field] === null)) return 'partial'
  const sum = rows.reduce((value, row) => value + (row[field] ?? 0), 0)
  return Math.abs(sum - total) <= Math.max(1, Math.abs(total) * 0.000001) ? 'complete' : 'mismatch'
}

/** Labels above a stack are safe only when its visible positive segments equal the source total. */
export function compositionStackLabelTotal(point: FinanceCashCostCompositionMonth, mode: CompositionMode, field: 'real' | 'rkap'): number | null {
  if (compositionCoverage(point, mode, field) !== 'complete') return null
  const total = compositionTotal(point, mode)[field]
  if (total === null || total <= 0 || compositionRows(point, mode).some((row) => (row[field] ?? 0) < 0)) return null
  return total
}

/** Tooltip shares use the amounts actually present in one monthly REAL or RKAP stack. */
export function compositionTooltipDetails(point: FinanceCashCostCompositionMonth, mode: CompositionMode, field: 'real' | 'rkap', componentCode: string) {
  const rows = compositionRows(point, mode)
  const available = rows.filter((row) => row[field] !== null && Number.isFinite(row[field]))
  const selected = available.find((row) => row.code === componentCode)
  if (!selected) return null

  const sum = available.reduce((total, row) => total + row[field]!, 0)
  const total = Number.isFinite(sum) ? sum : null
  const share = (value: number) => total !== null && total > 0 ? value / total * 100 : null
  const toDetail = (row: typeof selected) => ({
    code: row.code, label: row.label, color: row.color,
    value: row[field]!, share: share(row[field]!),
  })

  return {
    selected: toDetail(selected),
    others: available.filter((row) => row.code !== componentCode)
      .sort((a, b) => b[field]! - a[field]!)
      .slice(0, 3).map(toDetail),
    total,
    partial: available.length !== rows.length,
  }
}

export function costVariance(real: number | null, rkap: number | null): number | null {
  return estateVariancePercent(real, rkap)
}
