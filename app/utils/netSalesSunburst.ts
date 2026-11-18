import type { FinanceCommodity, FinanceCommoditySummaryItem, FinanceSummaryData } from '../../shared/api/finance.ts'
import { formatPercent, formatRupiahFull } from './formatters.ts'

export const NET_SALES_COLORS: Record<FinanceCommodity, string> = {
  karet: '#F97316', teh: '#43A047', arabika: '#8757B5',
  robusta: '#159895', edelweis: '#3B82C4', bulk: '#DB6BA3',
}

export interface NetSalesEstate {
  code: string
  name: string
  real: number | null
  rkap: number | null
  achievementPercent: number | null
  share: number | null
  color: string
}

export interface NetSalesCommodity {
  id: FinanceCommodity
  name: string
  real: number | null
  rkap: number | null
  achievementPercent: number | null
  share: number | null
  color: string
  estates: NetSalesEstate[]
  estateSum: number | null
  estateCoverage: 'complete' | 'partial' | 'unavailable'
}

export interface NetSalesSunburstNode {
  name: string
  value: number
  commodity: FinanceCommodity
  estateCode?: string
  itemType: 'commodity' | 'estate'
  itemStyle: { color: string; opacity?: number }
  children?: NetSalesSunburstNode[]
}

export interface NetSalesSunburstModel {
  total: number | null
  commodities: NetSalesCommodity[]
  nodes: NetSalesSunburstNode[]
  state: 'ready' | 'unavailable' | 'partial' | 'mismatch' | 'signed' | 'zero'
  difference: number | null
}

const validNumber = (value: number | null): value is number => value !== null && Number.isFinite(value)
const normalized = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, '')

function estateShade(base: string, estateKey: string): string {
  let hash = 0
  for (const character of estateKey) hash = (hash * 31 + character.charCodeAt(0)) >>> 0
  const blend = 0.12 + (hash % 6) * 0.055
  const channels = [1, 3, 5].map((index) => parseInt(base.slice(index, index + 2), 16))
  return `#${channels.map((channel) => Math.round(channel + (255 - channel) * blend).toString(16).padStart(2, '0')).join('').toUpperCase()}`
}

function mapCommodity(item: FinanceCommoditySummaryItem): NetSalesCommodity {
  const real = validNumber(item.netSales.real) ? item.netSales.real : null
  const color = NET_SALES_COLORS[item.commodity]
  const seenCodes = new Set<string>()
  const seenNames = new Set<string>()
  let duplicate = false
  const estates = item.estates.map((estate) => {
    const estateKey = normalized(estate.estateCode || estate.estateName)
    const nameKey = normalized(estate.estateName)
    if (seenCodes.has(estateKey) || seenNames.has(nameKey)) duplicate = true
    seenCodes.add(estateKey)
    seenNames.add(nameKey)
    const estateReal = validNumber(estate.netSales.real) ? estate.netSales.real : null
    return {
      code: estate.estateCode, name: estate.estateName, real: estateReal,
      rkap: validNumber(estate.netSales.rkap) ? estate.netSales.rkap : null,
      achievementPercent: validNumber(estate.netSales.achievementPercent) ? estate.netSales.achievementPercent : null,
      share: real !== null && real > 0 && estateReal !== null ? estateReal / real * 100 : null,
      color: estateShade(color, `${item.commodity}|${estateKey}`),
    }
  }).sort((left, right) => (right.real ?? -Infinity) - (left.real ?? -Infinity))
  const known = estates.filter((estate) => estate.real !== null)
  const estateSum = known.length ? known.reduce((sum, estate) => sum + estate.real!, 0) : null
  const estateCoverage = !estates.length ? 'unavailable'
    : duplicate || known.length !== estates.length || real === null || estateSum !== real ? 'partial' : 'complete'
  return {
    id: item.commodity, name: item.commodityName, real,
    rkap: validNumber(item.netSales.rkap) ? item.netSales.rkap : null,
    achievementPercent: validNumber(item.netSales.achievementPercent) ? item.netSales.achievementPercent : null,
    share: null, color, estates, estateSum, estateCoverage,
  }
}

/** The API owns financial totals; this adapter only reconciles them for proportional drawing. */
export function buildNetSalesSunburstModel(data: FinanceSummaryData, filter: FinanceCommodity | 'all' = 'all'): NetSalesSunburstModel {
  const commodities = data.commodities.filter((item) => filter === 'all' || item.commodity === filter).map(mapCommodity)
  const total = validNumber(data.kpi.netSales.real) ? data.kpi.netSales.real : null
  const available = commodities.filter((item) => item.real !== null)
  const commoditySum = available.reduce((sum, item) => sum + item.real!, 0)
  const difference = total !== null && available.length === commodities.length ? total - commoditySum : null
  for (const item of commodities) item.share = total !== null && total > 0 && item.real !== null ? item.real / total * 100 : null

  let state: NetSalesSunburstModel['state']
  if (total === null || !commodities.length || !available.length) state = 'unavailable'
  else if (available.length !== commodities.length) state = 'partial'
  else if (difference !== 0) state = 'mismatch'
  else if (total < 0 || commodities.some((item) => item.real! < 0 || item.estates.some((estate) => estate.real !== null && estate.real < 0))) state = 'signed'
  else if (total === 0) state = 'zero'
  else state = 'ready'

  const nodes: NetSalesSunburstNode[] = state === 'ready' ? commodities
    .filter((item) => item.real !== null && item.real > 0)
    .map((item) => ({
      name: item.name, value: item.real!, commodity: item.id, itemType: 'commodity',
      itemStyle: { color: item.color },
      // Incomplete estate coverage remains visible in the panel, not as a false full ring.
      children: item.estateCoverage === 'complete' ? item.estates
        .filter((estate) => estate.real !== null && estate.real > 0)
        .map((estate) => ({
          name: estate.name, value: estate.real!, commodity: item.id, estateCode: estate.code,
          itemType: 'estate', itemStyle: { color: estate.color },
        })) : [],
    })) : []
  return { total, commodities, nodes, state, difference }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] || character)
}

export function formatNetSalesSunburstTooltip(model: NetSalesSunburstModel, node: NetSalesSunburstNode): string {
  const parent = model.commodities.find((item) => item.id === node.commodity)
  if (!parent) return ''
  const estate = node.itemType === 'estate' ? parent.estates.find((item) => item.code === node.estateCode) : null
  const metric = estate ?? parent
  const title = node.itemType === 'estate' ? `${parent.name} · ${estate?.name ?? node.name}` : parent.name
  const lines = [`<strong>${escapeHtml(title)}</strong>`, `Penjualan Bersih REAL: <b>${formatRupiahFull(metric.real)}</b>`]
  if (node.itemType === 'estate') {
    lines.push(`Porsi dalam ${escapeHtml(parent.name)}: ${formatPercent(estate?.share)}`)
    lines.push(`Porsi total: ${model.total && metric.real !== null ? formatPercent(metric.real / model.total * 100) : '—'}`)
  } else lines.push(`Porsi total: ${formatPercent(parent.share)}`)
  if (metric.rkap !== null) lines.push(`RKAP: ${formatRupiahFull(metric.rkap)}`)
  if (metric.achievementPercent !== null) lines.push(`Capaian RKAP: ${formatPercent(metric.achievementPercent)}`)
  return lines.join('<br/>')
}
