import type { FinanceCashCostData, FinanceCommodity, FinanceSummaryData } from '../../shared/api/finance.ts'
import { formatPercent, formatRupiahFull } from './formatters.ts'

export type FinanceSunburstMode = 'profit' | 'cost'
export const FINANCE_SUNBURST_COLORS: Record<FinanceCommodity, string> = {
  karet: '#F97316', teh: '#43A047', arabika: '#8757B5',
  robusta: '#159895', edelweis: '#3B82C4', bulk: '#DB6BA3',
}

export interface FinanceSunburstEstate {
  code: string
  name: string
  real: number | null
  rkap: number | null
  achievementPercent: number | null
  positiveShare: number | null
  isAdjustment: boolean
  color: string
}

export interface FinanceSunburstCommodity {
  id: FinanceCommodity
  name: string
  real: number | null
  rkap: number | null
  achievementPercent: number | null
  positiveTotal: number
  positiveShare: number | null
  color: string
  estates: FinanceSunburstEstate[]
  estateDifference: number | null
  coverage: 'complete' | 'partial' | 'unavailable'
}

export interface FinanceSunburstNode {
  name: string
  value: number
  commodity: FinanceCommodity
  estateCode?: string
  itemType: 'commodity' | 'estate'
  itemStyle: { color: string; opacity?: number }
  children?: FinanceSunburstNode[]
}

export interface FinanceSunburstModel {
  mode: FinanceSunburstMode
  metricName: string
  netTotal: number | null
  positiveTotal: number
  negativeTotal: number
  difference: number | null
  state: 'ready' | 'positive' | 'unavailable' | 'partial' | 'mismatch' | 'zero' | 'nonpositive'
  sourceSheets: string[]
  sourceWarnings: string[]
  commodities: FinanceSunburstCommodity[]
  nodes: FinanceSunburstNode[]
}

const numeric = (value: number | null): value is number => value !== null && Number.isFinite(value)
const normalized = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, '')

function estateShade(base: string, key: string): string {
  let hash = 0
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  const blend = 0.12 + (hash % 6) * 0.055
  return `#${[1, 3, 5].map((index) => {
    const channel = parseInt(base.slice(index, index + 2), 16)
    return Math.round(channel + (255 - channel) * blend).toString(16).padStart(2, '0')
  }).join('').toUpperCase()}`
}

interface RawEstate {
  code: string
  name: string
  real: number | null
  rkap: number | null
  achievementPercent: number | null
  isAdjustment: boolean
}
interface RawCommodity {
  id: FinanceCommodity
  name: string
  real: number | null
  rkap: number | null
  achievementPercent: number | null
  estates: RawEstate[]
}

/** Reconciles API values for drawing; financial amounts are calculated by the backend. */
export function buildFinanceSunburstModel(
  mode: FinanceSunburstMode,
  summary: FinanceSummaryData,
  cost: FinanceCashCostData | null | undefined,
  filter: FinanceCommodity | 'all' = 'all',
  periodAvailable = true,
): FinanceSunburstModel {
  const profit = summary.profitComposition
  const raw: RawCommodity[] = mode === 'profit'
    ? (profit?.commodities ?? []).filter((item) => filter === 'all' || item.commodity === filter).map((item) => ({
      id: item.commodity, name: item.commodityName, real: item.real,
      rkap: item.rkap, achievementPercent: item.achievementPercent,
      estates: item.estates.map((estate) => ({
        code: estate.estateCode, name: estate.estateName, real: estate.real,
        rkap: estate.rkap, achievementPercent: estate.achievementPercent, isAdjustment: false,
      })),
    }))
    : !periodAvailable ? [] : (cost?.commodities ?? []).filter((item) => filter === 'all' || item.commodity === filter).map((item) => ({
      id: item.commodity, name: item.commodityName, real: item.cashCostTotal.real,
      rkap: item.cashCostTotal.rkap, achievementPercent: item.cashCostTotal.achievementPercent,
      estates: (cost?.estates ?? []).filter((estate) => estate.commodity === item.commodity).map((estate) => ({
        code: estate.estateCode, name: estate.estateName, real: estate.cashCostTotal.real,
        rkap: estate.cashCostTotal.rkap, achievementPercent: estate.cashCostTotal.achievementPercent,
        isAdjustment: Boolean(estate.isSpecialAllocation),
      })),
    }))
  const netTotal = !periodAvailable ? null : mode === 'profit' ? profit?.totalReal ?? null : cost?.kpi.totalCashCost.real ?? null
  let coverageComplete = mode === 'profit' ? profit?.status === 'complete'
    : Boolean(cost) && raw.length === (filter === 'all' ? 6 : 1)
  const commodities = raw.map((item): FinanceSunburstCommodity => {
    const seen = new Set<string>()
    let duplicate = false
    const color = FINANCE_SUNBURST_COLORS[item.id]
    const estates = item.estates.map((estate): FinanceSunburstEstate => {
      const key = normalized(estate.name)
      if (seen.has(key)) duplicate = true
      seen.add(key)
      return { ...estate, positiveShare: null, color: estateShade(color, `${item.id}|${estate.code}|${key}`) }
    })
    const known = estates.filter((estate) => numeric(estate.real))
    const estateSum = known.reduce((sum, estate) => sum + estate.real!, 0)
    const estateDifference = numeric(item.real) && known.length === estates.length ? item.real - estateSum : null
    const coverage = !estates.length ? 'unavailable'
      : duplicate || known.length !== estates.length || !numeric(item.real) || estateDifference !== 0 ? 'partial' : 'complete'
    if (coverage !== 'complete') coverageComplete = false
    const positiveTotal = known.reduce((sum, estate) => sum + Math.max(0, estate.real!), 0)
    for (const estate of estates) {
      estate.positiveShare = numeric(estate.real) && estate.real >= 0 && positiveTotal > 0
        ? estate.real / positiveTotal * 100 : null
    }
    estates.sort((a, b) => (b.real ?? -Infinity) - (a.real ?? -Infinity))
    return { id: item.id, name: item.name, real: item.real, rkap: item.rkap,
      achievementPercent: item.achievementPercent, positiveTotal, positiveShare: null,
      color, estates, estateDifference, coverage }
  })
  const positiveTotal = commodities.reduce((sum, item) => sum + item.positiveTotal, 0)
  const negativeTotal = commodities.flatMap((item) => item.estates)
    .reduce((sum, estate) => sum + (numeric(estate.real) && estate.real < 0 ? estate.real : 0), 0)
  const difference = numeric(netTotal) && raw.length && raw.every((item) => numeric(item.real))
    ? netTotal - raw.reduce((sum, item) => sum + item.real!, 0) : null
  for (const item of commodities) item.positiveShare = positiveTotal > 0 ? item.positiveTotal / positiveTotal * 100 : null
  const state: FinanceSunburstModel['state'] = !numeric(netTotal) || !raw.length ? 'unavailable'
    : !coverageComplete ? 'partial'
    : difference !== 0 || positiveTotal + negativeTotal !== netTotal ? 'mismatch'
    : positiveTotal === 0 ? netTotal === 0 ? 'zero' : 'nonpositive'
    : negativeTotal < 0 ? 'positive' : 'ready'
  const nodes: FinanceSunburstNode[] = state === 'ready' || state === 'positive'
    ? commodities.filter((item) => item.positiveTotal > 0).map((item) => ({
      name: item.name, value: item.positiveTotal, commodity: item.id, itemType: 'commodity',
      itemStyle: { color: item.color },
      children: item.estates.filter((estate) => numeric(estate.real) && estate.real > 0).map((estate) => ({
        name: estate.name, value: estate.real!, commodity: item.id, estateCode: estate.code,
        itemType: 'estate', itemStyle: { color: estate.color },
      })),
    })) : []
  return { mode, metricName: mode === 'profit' ? 'Laba Kotor' : 'Total Cash Cost',
    netTotal, positiveTotal, negativeTotal, difference, state,
    sourceSheets: mode === 'profit' ? profit?.sourceSheets ?? [] : ['LM 13 Biaya Produksi'],
    sourceWarnings: mode === 'profit' ? profit?.sourceWarnings ?? [] : [], commodities, nodes }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] || character)
}

export function formatFinanceSunburstTooltip(model: FinanceSunburstModel, node: FinanceSunburstNode, period: string): string {
  const parent = model.commodities.find((item) => item.id === node.commodity)
  if (!parent) return ''
  const estate = node.itemType === 'estate' ? parent.estates.find((item) => item.code === node.estateCode) : null
  const metric = estate ?? parent
  const title = estate ? `${parent.name} · ${estate.name}` : parent.name
  const share = estate ? estate.positiveShare : parent.positiveShare
  const lines = [
    `<strong>${escapeHtml(title)}</strong>`,
    `${escapeHtml(model.metricName)} REAL YTD: <b>${formatRupiahFull(metric.real)}</b>`,
    `Porsi kontribusi positif: ${formatPercent(share)}`,
    `Total bersih bertanda: ${formatRupiahFull(model.netTotal)}`,
    `Periode: ${escapeHtml(period)}`,
  ]
  if (metric.rkap !== null) lines.push(`RKAP YTD: ${formatRupiahFull(metric.rkap)}`)
  if (metric.achievementPercent !== null) lines.push(`Capaian RKAP: ${formatPercent(metric.achievementPercent)}`)
  return lines.join('<br/>')
}
