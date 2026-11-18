import type { FinanceCashCostData, FinanceCommodity, FinanceEstateMonthlyPoint, FinanceSummaryData } from '../../shared/api/finance.ts'
import { formatPercent, formatRupiahFull } from './formatters.ts'

export type ContributionMode = 'profit' | 'cost'
export type ContributionSubset = 'positive' | 'negative'
export type ContributionColorRegistry = Record<string, string>

export const COMMODITY_COLORS: Record<FinanceCommodity, string> = {
  karet: '#F88F58', teh: '#8BC28C', arabika: '#EA6759',
  robusta: '#6667AB', edelweis: '#F18AAD', bulk: '#F3C65F',
}

export const ESTATE_SEEDS: Record<FinanceCommodity, readonly string[]> = {
  karet: ['#780116', '#f7b538', '#db7c26', '#d8572a', '#c32f27'],
  teh: ['#245B37', '#388856', '#59A875', '#8BC28C', '#B6DFB5'],
  arabika: ['#9C302B', '#C94C42', '#EA6759', '#F29C90', '#F7C7BF'],
  robusta: ['#353774', '#51549C', '#7779BE', '#A1A3D2', '#CACBE7'],
  edelweis: ['#8E365E', '#B65381', '#D9719E', '#F18AAD', '#F8C5D7'],
  bulk: ['#906315', '#BA872B', '#DFAE47', '#F3C65F', '#FAE4A5'],
}

const HUE_RANGES: Record<FinanceCommodity, [number, number]> = {
  karet: [2, 43], teh: [105, 155], arabika: [0, 22],
  robusta: [230, 275], edelweis: [315, 345], bulk: [35, 57],
}

// The approved five Karet colors remain intact; extra estates fill the gaps
// between neighboring warm colors so the ring reads as a continuous palette.
const KARET_GRADIENT = ['#780116', '#c32f27', '#d8572a', '#db7c26', '#f7b538'] as const

function mixHex(from: string, to: string, ratio: number): string {
  const channels = [1, 3, 5].map((offset) => Math.round(
    parseInt(from.slice(offset, offset + 2), 16) * (1 - ratio)
    + parseInt(to.slice(offset, offset + 2), 16) * ratio,
  ))
  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
}

function fillFraction(index: number): number {
  let value = index
  let fraction = 0
  let place = 0.5
  while (value) { fraction += (value % 2) * place; value = Math.floor(value / 2); place /= 2 }
  return fraction
}

function karetHue(color: string): number {
  const [red, green, blue] = [1, 3, 5].map((offset) => parseInt(color.slice(offset, offset + 2), 16) / 255)
  const max = Math.max(red!, green!, blue!)
  const min = Math.min(red!, green!, blue!)
  const delta = max - min
  if (delta === 0) return 360
  const hue = max === red ? ((green! - blue!) / delta) % 6
    : max === green ? (blue! - red!) / delta + 2 : (red! - green!) / delta + 4
  const degrees = (hue * 60 + 360) % 360
  return degrees < 90 ? degrees + 360 : degrees
}

export interface ContributionEstate {
  id: string
  code: string
  name: string
  real: number | null
  rkap: number | null
  achievementPercent: number | null
  isAdjustment: boolean
  color: string
  positiveShare: number | null
  negativeShare: number | null
  monthlyTrend: FinanceEstateMonthlyPoint[]
}

export interface ContributionCommodity {
  id: FinanceCommodity
  name: string
  real: number | null
  rkap: number | null
  achievementPercent: number | null
  color: string
  positiveShare: number | null
  negativeShare: number | null
  estates: ContributionEstate[]
  estatePositiveTotal: number
  estateNegativeMagnitude: number
  estateDifference: number | null
  coverage: 'complete' | 'partial' | 'unavailable'
}

export interface ContributionModel {
  mode: ContributionMode
  metricName: string
  netTotal: number | null
  positiveTotal: number
  negativeTotal: number
  difference: number | null
  state: 'ready' | 'partial' | 'mismatch' | 'unavailable' | 'zero'
  sourceSheets: string[]
  sourceWarnings: string[]
  commodities: ContributionCommodity[]
}

export interface ContributionSegment {
  id: string
  name: string
  value: number
  real: number
  commodityId: FinanceCommodity
  estateId?: string
  itemStyle: { color: string; borderColor: string; borderWidth: number }
}

const numeric = (value: number | null | undefined): value is number => value !== null && value !== undefined && Number.isFinite(value)
const normalized = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, '')
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char)

function stableHash(key: string): number {
  let hash = 2166136261
  for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0
  return hash
}

function estateColor(commodity: FinanceCommodity, stableIndex: number, key: string): string {
  const seeds = ESTATE_SEEDS[commodity]
  if (stableIndex < seeds.length) return seeds[stableIndex]!
  if (commodity === 'karet') {
    const extra = stableIndex - seeds.length
    const gap = extra % (KARET_GRADIENT.length - 1)
    const layer = Math.floor(extra / (KARET_GRADIENT.length - 1)) + 1
    return mixHex(KARET_GRADIENT[gap]!, KARET_GRADIENT[gap + 1]!, fillFraction(layer))
  }
  const hash = stableHash(key)
  const [start, end] = HUE_RANGES[commodity]
  const hue = start + hash % (end - start + 1)
  const saturation = 56 + (hash >>> 8) % 28
  const lightness = 34 + (hash >>> 16) % 30
  return `hsl(${hue} ${saturation}% ${lightness}%)`
}

function retainedEstateColor(commodity: FinanceCommodity, key: string, registry: ContributionColorRegistry): string {
  if (registry[key]) return registry[key]
  const used = new Set(Object.entries(registry)
    .filter(([id]) => id.startsWith(`${commodity}|`)).map(([, color]) => color))
  const seed = ESTATE_SEEDS[commodity].find((color) => !used.has(color))
  if (seed) return (registry[key] = seed)
  let attempt = 0
  let color = estateColor(commodity, used.size, key)
  while (used.has(color)) {
    attempt++
    color = estateColor(commodity, commodity === 'karet' ? used.size + attempt : used.size,
      `${key}|${attempt}`)
  }
  return (registry[key] = color)
}

interface RawEstate {
  code: string
  name: string
  real: number | null
  rkap: number | null
  achievementPercent: number | null
  isAdjustment: boolean
  monthlyTrend: FinanceEstateMonthlyPoint[]
}
interface RawCommodity {
  id: FinanceCommodity
  name: string
  real: number | null
  rkap: number | null
  achievementPercent: number | null
  estates: RawEstate[]
}

/** Presentation-only composition: financial amounts come unchanged from the API. */
export function buildContributionModel(
  mode: ContributionMode,
  summary: FinanceSummaryData,
  cost: FinanceCashCostData | null | undefined,
  filter: FinanceCommodity | 'all' = 'all',
  periodAvailable = true,
  colorRegistry?: ContributionColorRegistry,
): ContributionModel {
  const profit = summary.profitComposition
  const raw: RawCommodity[] = mode === 'profit'
    ? (profit?.commodities ?? []).filter((item) => filter === 'all' || item.commodity === filter).map((item) => ({
      id: item.commodity, name: item.commodityName, real: item.real, rkap: item.rkap,
      achievementPercent: item.achievementPercent,
      estates: item.estates.map((estate) => ({ code: estate.estateCode, name: estate.estateName,
        real: estate.real, rkap: estate.rkap, achievementPercent: estate.achievementPercent,
        isAdjustment: false, monthlyTrend: estate.monthlyTrend ?? [] })),
    }))
    : !periodAvailable ? [] : (cost?.commodities ?? []).filter((item) => filter === 'all' || item.commodity === filter).map((item) => ({
      id: item.commodity, name: item.commodityName, real: item.cashCostTotal.real,
      rkap: item.cashCostTotal.rkap, achievementPercent: item.cashCostTotal.achievementPercent,
      estates: (cost?.estates ?? []).filter((estate) => estate.commodity === item.commodity && !estate.isRegionalConsolidated)
        .map((estate) => ({ code: estate.estateCode, name: estate.estateName,
          real: estate.cashCostTotal.real, rkap: estate.cashCostTotal.rkap,
          achievementPercent: estate.cashCostTotal.achievementPercent, isAdjustment: Boolean(estate.isSpecialAllocation),
          monthlyTrend: estate.monthlyTrend ?? [] })),
    }))
  const netTotal = !periodAvailable ? null : mode === 'profit' ? profit?.totalReal ?? null : cost?.kpi.totalCashCost.real ?? null
  const order = new Map(Object.keys(COMMODITY_COLORS).map((id, index) => [id, index]))
  const commodities = raw.map((item): ContributionCommodity => {
    // Finance source codes can change between periods; the verified name and commodity identify an estate.
    const catalog = item.estates.map((estate) => ({ ...estate, id: `${item.id}|${normalized(estate.name) || normalized(estate.code)}` }))
      .sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
    const seen = new Set<string>()
    let duplicate = false
    const estates = catalog.flatMap((estate, index): ContributionEstate[] => {
      if (seen.has(estate.id)) { duplicate = true; return [] }
      seen.add(estate.id)
      return [{ ...estate, color: colorRegistry
        ? retainedEstateColor(item.id, estate.id, colorRegistry)
        : estateColor(item.id, index, estate.id), positiveShare: null, negativeShare: null }]
    })
    const available = estates.filter((estate) => numeric(estate.real))
    const estatePositiveTotal = available.reduce((sum, estate) => sum + Math.max(0, estate.real!), 0)
    const estateNegativeMagnitude = available.reduce((sum, estate) => sum + Math.max(0, -estate.real!), 0)
    for (const estate of estates) {
      estate.positiveShare = numeric(estate.real) && estate.real > 0 && estatePositiveTotal > 0 ? estate.real / estatePositiveTotal * 100 : null
      estate.negativeShare = numeric(estate.real) && estate.real < 0 && estateNegativeMagnitude > 0 ? -estate.real / estateNegativeMagnitude * 100 : null
    }
    const estateDifference = numeric(item.real) && available.length === estates.length
      ? item.real - available.reduce((sum, estate) => sum + estate.real!, 0) : null
    const coverage = !estates.length ? 'unavailable'
      : duplicate || available.length !== estates.length || estateDifference === null || Math.abs(estateDifference) > 1 ? 'partial' : 'complete'
    return { id: item.id, name: item.name, real: item.real, rkap: item.rkap,
      achievementPercent: item.achievementPercent, color: COMMODITY_COLORS[item.id], positiveShare: null,
      negativeShare: null, estates, estatePositiveTotal, estateNegativeMagnitude, estateDifference, coverage }
  }).sort((left, right) => (order.get(left.id) ?? 99) - (order.get(right.id) ?? 99))
  const available = commodities.filter((item) => numeric(item.real))
  const positiveTotal = available.reduce((sum, item) => sum + Math.max(0, item.real!), 0)
  const negativeMagnitude = available.reduce((sum, item) => sum + Math.max(0, -item.real!), 0)
  for (const item of commodities) {
    item.positiveShare = numeric(item.real) && item.real > 0 && positiveTotal > 0 ? item.real / positiveTotal * 100 : null
    item.negativeShare = numeric(item.real) && item.real < 0 && negativeMagnitude > 0 ? -item.real / negativeMagnitude * 100 : null
  }
  const difference = numeric(netTotal) && available.length === commodities.length
    ? netTotal - available.reduce((sum, item) => sum + item.real!, 0) : null
  const state: ContributionModel['state'] = !numeric(netTotal) || !commodities.length || !available.length ? 'unavailable'
    : difference !== null && Math.abs(difference) > 1 ? 'mismatch'
    : available.length !== commodities.length || commodities.some((item) => item.coverage !== 'complete') ? 'partial'
    : positiveTotal === 0 && negativeMagnitude === 0 ? 'zero' : 'ready'
  return { mode, metricName: mode === 'profit' ? 'Laba Kotor' : 'Total Cash Cost', netTotal,
    positiveTotal, negativeTotal: -negativeMagnitude, difference, state,
    sourceSheets: mode === 'profit' ? profit?.sourceSheets ?? [] : ['LM 13 Biaya Produksi'],
    sourceWarnings: mode === 'profit' ? profit?.sourceWarnings ?? [] : [], commodities }
}

export function preferredSubset(commodity: ContributionCommodity): ContributionSubset {
  return numeric(commodity.real) && commodity.real < 0 && commodity.estateNegativeMagnitude > 0
    ? 'negative' : commodity.estatePositiveTotal > 0 ? 'positive' : 'negative'
}

export function contributionSegments(model: ContributionModel, commodityId: FinanceCommodity | null, subset: ContributionSubset): ContributionSegment[] {
  if (!commodityId) return model.commodities.filter((item) => numeric(item.real) && item.real > 0).map((item) => ({
    id: item.id, name: item.name, value: item.real!, real: item.real!, commodityId: item.id,
    itemStyle: { color: item.color, borderColor: '#fff', borderWidth: 2 },
  }))
  const parent = model.commodities.find((item) => item.id === commodityId)
  if (!parent) return []
  const segments = parent.estates.filter((estate) => numeric(estate.real) && (subset === 'positive' ? estate.real > 0 : estate.real < 0))
    .map((estate) => ({ id: estate.id, name: estate.name, value: subset === 'positive' ? estate.real! : -estate.real!,
      real: estate.real!, commodityId, estateId: estate.id,
      itemStyle: { color: estate.color, borderColor: '#fff', borderWidth: 2 },
    }))
  return commodityId === 'karet'
    ? segments.sort((left, right) => karetHue(left.itemStyle.color) - karetHue(right.itemStyle.color) || left.id.localeCompare(right.id))
    : segments
}

export function formatContributionTooltip(model: ContributionModel, segment: ContributionSegment, _period: string, _subset: ContributionSubset): string {
  const parent = model.commodities.find((item) => item.id === segment.commodityId)
  if (!parent) return ''
  const estate = segment.estateId ? parent.estates.find((item) => item.id === segment.estateId) : null
  const item = estate ?? parent
  const lines = [
    `<strong>${escapeHtml(estate ? `${parent.name} · ${estate.name}` : parent.name)}</strong>`,
    `${escapeHtml(model.metricName)} REAL: <b>${formatRupiahFull(item.real)}</b>`,
  ]
  if (!estate) {
    const share = item.real !== null && item.real < 0 ? parent.negativeShare : parent.positiveShare
    lines.push(`Porsi ${item.real !== null && item.real < 0 ? model.mode === 'profit' ? 'rugi' : 'penyesuaian negatif' : 'positif'}: ${formatPercent(share)}`)
  }
  return lines.join('<br/>')
}

export function regionalReconciliation(model: ContributionModel, period: string): string {
  const lines = [
    `${model.metricName} REAL YTD · ${period}`,
    `Total bersih: ${formatRupiahFull(model.netTotal)}`,
    `Kontribusi positif: ${formatRupiahFull(model.positiveTotal)}`,
    `${model.mode === 'profit' ? 'Rugi' : 'Penyesuaian negatif'}: ${formatRupiahFull(model.negativeTotal)}`,
  ]
  if (model.difference !== null) lines.push(`Selisih rekonsiliasi: ${formatRupiahFull(model.difference)}`)
  lines.push(`Sumber: ${model.sourceSheets.join(', ') || 'Belum tersedia'}`)
  return lines.join('\n')
}
