import type { FinancePeriodMeta } from '../../shared/api/finance.ts'

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

export function financeRangeLabel(meta: FinancePeriodMeta | undefined): string {
  if (!meta) return 'Periode aktif'
  const range = meta.analysisRange
  if (!range) return `${meta.monthName} ${meta.year} · ${meta.periodBasis === 'cumulative' ? 'YTD' : 'Bulanan'}`
  const start = MONTHS[range.startMonth - 1] ?? ''
  const end = MONTHS[range.endMonth - 1] ?? ''
  return `${start === end ? start : `${start}–${end}`} ${meta.year}`
}
