import { FINANCE_COMMODITY_LIST, type FinanceCommodity, type FinanceMetricComparison, type FinancePeriodMeta, type FinanceProfitabilityMatrixItem } from '../../shared/api/finance.ts'

// Explicit presentation scope for the Profit & Loss matrix. Source totals and other charts retain their own scope.
const MATRIX_ESTATES: Record<FinanceCommodity, readonly string[]> = {
  karet: ['Pasewaran', 'Sungai Lembu', 'Sumber Jambe', 'Kalikempit', 'Kendeng Lembu', 'Malangsari',
    'Silosanen', 'Glantangan', 'Kalisanen', 'Banjarsari', 'Zeelandia', 'Gunung Gambir', 'Pancursari', 'Ngrangkah Pawon', 'Tretes'],
  teh: ['Kertowono', 'Wonosari'],
  arabika: ['Pancur Angkrek', 'Blawan', 'Kertowono'],
  robusta: ['Pasewaran', 'Malangsari', 'Silosanen', 'Banjarsari', 'Gunung Gumitir', 'Bantaran'],
  edelweis: ['Kendeng Lembu'],
  bulk: ['Kendeng Lembu'],
}

const estateKey = (name: string) => name.trim().replace(/^kebun\s+/i, '').toUpperCase().replace(/[^A-Z0-9]/g, '')

export function selectProfitabilityMatrixRows(
  rows: readonly FinanceProfitabilityMatrixItem[],
  selection?: Pick<FinancePeriodMeta, 'selectedCommodity' | 'selectedEstate'>,
): FinanceProfitabilityMatrixItem[] {
  const byPair = new Map<string, FinanceProfitabilityMatrixItem>()
  const estateFilter = selection?.selectedEstate?.toUpperCase()
  const estateSelected = Boolean(estateFilter && estateFilter !== 'ALL')
  for (const row of rows) {
    if (row.kind !== 'estate' || !row.commodity || !row.estateName || row.reportingEntity?.kind === 'group') continue
    if (estateSelected && row.estateCode?.toUpperCase() !== estateFilter) continue
    const key = `${row.commodity}/${estateKey(row.estateName)}`
    if (!byPair.has(key)) byPair.set(key, row)
  }

  const unavailable: FinanceMetricComparison = { real: null, rkap: null, variance: null, achievementPercent: null, status: 'unavailable' }
  const visible: FinanceProfitabilityMatrixItem[] = []
  for (const [commodity, estates] of Object.entries(MATRIX_ESTATES) as [FinanceCommodity, readonly string[]][]) {
    if (selection?.selectedCommodity && selection.selectedCommodity !== 'all' && selection.selectedCommodity !== commodity) continue
    const commodityName = FINANCE_COMMODITY_LIST.find((item) => item.id === commodity)?.name ?? commodity
    for (const estateName of estates) {
      const key = `${commodity}/${estateKey(estateName)}`
      const observed = byPair.get(key)
      if (observed) visible.push({ ...observed, estateName })
      else if (!estateSelected) visible.push({
        id: `unavailable-${key.replace('/', '-')}`, kind: 'estate', commodity, commodityName,
        estateName, label: `${estateName} · ${commodityName}`, netSales: unavailable, grossProfit: unavailable,
        profitBeforeTax: unavailable, operatingProfit: unavailable, marginReal: null, trend: [],
      })
    }
  }
  return visible
}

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
