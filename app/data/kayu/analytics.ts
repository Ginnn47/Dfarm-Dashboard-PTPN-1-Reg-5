import { KAYU_GRADES, type KayuDataset, type KayuRecord, type KayuSpecies, type KayuTarget } from '../../../shared/api/kayu.ts'
import { OCEAN_EARTHY_GLOW } from '../../utils/oceanEarthyGlow.ts'

export const KAYU_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
export const KAYU_FULL_MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
export const KAYU_COLORS = [
  ...OCEAN_EARTHY_GLOW,
  '#577D86', '#997B66', '#A5D5CE', '#679B69', '#D8A547', '#CF7951',
  '#3D8880', '#BECBA3', '#D9B8A4', '#B7D8D3', '#406D78', '#BBA36B',
  '#789375', '#B46E55', '#849B92',
]
export const KAYU_GRADE_COLORS = [...OCEAN_EARTHY_GLOW, '#997B66']
export const KAYU_ACTUAL_COLOR = '#16a34a'
export const KAYU_TARGET_COLOR = '#f59e0b'
export type KayuLevel = 'species' | 'estate'
export type KayuMatrixMetric = 'achievement' | 'actual' | 'gap' | 'yield'
export type KayuMatrixSort = 'default' | 'deficit' | 'volume'
export type KayuAchievementTier = 'over' | 'near' | 'mid' | 'low' | 'unplanned' | 'empty'
export interface KayuYieldStatPoint { value: number; label: string }
export interface KayuYieldStats {
  min: KayuYieldStatPoint | null
  max: KayuYieldStatPoint | null
  latest: KayuYieldStatPoint | null
  previous: KayuYieldStatPoint | null
  delta: number | null
}
export interface KayuFilters { month: number | null; day: number | null; estate: string; species: KayuSpecies[]; target: KayuTarget }
export interface KayuFocus { estate?: string; species?: KayuSpecies }
export interface KayuSummary {
  actual: number | null; target: number | null; gap: number | null; achievement: number | null
  trees: number | null; harvestedArea: number | null; yield: number | null
  grades: (number | null)[]; fresh: number | null; afkir: number | null
}
export interface KayuGroup extends KayuSummary { name: string; color: string }
export interface KayuPeriod extends KayuSummary { key: number; label: string; records: KayuRecord[] }
export interface KayuDetail extends KayuSummary { estate: string; species: KayuSpecies }
export interface KayuMatrixCell extends KayuSummary { estate: string; species: KayuSpecies }

export const defaultKayuFilters = (): KayuFilters => ({ month: null, day: null, estate: '', species: [], target: 'rkap' })
export const kayuFormat = (v: number | null | undefined, digits = 2) => v == null ? '—' : v.toLocaleString('id-ID', { maximumFractionDigits: digits })
export const kayuPercent = (v: number | null | undefined) => v == null ? '—' : `${kayuFormat(v, v > 0 && v < 0.01 ? 4 : 1)}%`
export const kayuRatio = (value: number | null, total: number | null) => value != null && total != null && total > 0 ? value / total * 100 : null
export const kayuVolume = (value: number | null, digits = 2) => value == null ? '—' : `${kayuFormat(value, digits)} m³`
export const kayuCompactVolume = (value: number | null | undefined) => {
  if (value == null) return '—'
  const abs = Math.abs(value)
  if (abs >= 1000) return `${kayuFormat(value / 1000, abs >= 10000 ? 1 : 2)}k m³`
  return `${kayuFormat(value, abs >= 100 ? 0 : 1)} m³`
}
export const kayuCompactNumber = (value: number | null | undefined) => {
  if (value == null) return '—'
  const abs = Math.abs(value)
  if (abs >= 1000) return `${kayuFormat(value / 1000, 1)}k`
  return kayuFormat(value, 0)
}
export const kayuSigned = (value: number | null, digits = 2) => value == null ? '—' : `${value > 0 ? '+' : ''}${kayuFormat(value, digits)}`
export const kayuDateLabel = (value: string | null) => value ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z')) : '—'

function add(a: number | null, b: number | null): number | null {
  return b == null ? a : (a ?? 0) + b
}

export function summarizeKayu(rows: KayuRecord[], targetType: KayuTarget): KayuSummary {
  let actual: number | null = null, target: number | null = null, trees: number | null = null, harvestedArea: number | null = null
  const grades: (number | null)[] = KAYU_GRADES.map(() => null)
  for (const row of rows) {
    actual = add(actual, row.actual)
    target = add(target, row[targetType])
    trees = add(trees, row.trees)
    harvestedArea = add(harvestedArea, row.harvestedArea)
    row.grades.forEach((value, i) => { grades[i] = add(grades[i] ?? null, value) })
  }
  const afkir = grades[6] ?? null
  return {
    actual, target, trees, harvestedArea, grades, afkir,
    fresh: actual == null ? null : actual - (afkir ?? 0),
    gap: actual == null || target == null ? null : actual - target,
    achievement: kayuRatio(actual, target),
    yield: actual != null && trees != null && trees > 0 ? actual / trees : null,
  }
}

export function filterKayuScope(rows: KayuRecord[], filters: KayuFilters) {
  return rows.filter(row => (!filters.estate || row.estate === filters.estate)
    && (!filters.species.length || filters.species.includes(row.species))
    && (filters.month == null || Number(row.date.slice(5, 7)) === filters.month))
}
export function focusKayuRows(rows: KayuRecord[], focus: KayuFocus) {
  return rows.filter(row => (!focus.estate || row.estate === focus.estate) && (!focus.species || row.species === focus.species))
}

export function groupKayu(rows: KayuRecord[], key: KayuLevel, names: readonly string[], target: KayuTarget, palette: readonly string[] = KAYU_COLORS): KayuGroup[] {
  const buckets = new Map<string, KayuRecord[]>()
  for (const row of rows) {
    const value = row[key]
    const bucket = buckets.get(value) ?? []
    bucket.push(row)
    buckets.set(value, bucket)
  }
  return names.map((name, index) => ({ name, color: palette[index % palette.length]!, ...summarizeKayu(buckets.get(name) ?? [], target) }))
    .sort((a, b) => (b.actual ?? 0) - (a.actual ?? 0))
}

export function buildKayuPeriods(rows: KayuRecord[], dataset: KayuDataset, month: number | null, target: KayuTarget): KayuPeriod[] {
  const cutoffMonth = Number(dataset.reportDate.slice(5, 7))
  const count = month == null ? cutoffMonth : month === cutoffMonth ? Number(dataset.reportDate.slice(8)) : new Date(dataset.reportingYear, month, 0).getDate()
  const buckets = new Map<number, KayuRecord[]>()
  for (const row of rows) {
    const key = Number(row.date.slice(month == null ? 5 : 8, month == null ? 7 : 10))
    const bucket = buckets.get(key) ?? []
    bucket.push(row)
    buckets.set(key, bucket)
  }
  return Array.from({ length: count }, (_, i) => {
    const records = buckets.get(i + 1) ?? []
    return { key: i + 1, label: month == null ? KAYU_MONTHS[i]! : String(i + 1), records, ...summarizeKayu(records, target) }
  })
}

export function kayuMatrix(rows: KayuRecord[], estates: readonly string[], species: readonly KayuSpecies[], target: KayuTarget): KayuMatrixCell[] {
  const buckets = new Map<string, KayuRecord[]>()
  for (const row of rows) {
    const key = `${row.estate}\u0000${row.species}`
    const bucket = buckets.get(key) ?? []
    bucket.push(row)
    buckets.set(key, bucket)
  }
  return estates.flatMap(estate => species.map(kind => ({ estate, species: kind, ...summarizeKayu(buckets.get(`${estate}\u0000${kind}`) ?? [], target) })))
}

export function combineKayuSummaries(items: readonly KayuSummary[]): KayuSummary {
  let actual: number | null = null, target: number | null = null, trees: number | null = null, harvestedArea: number | null = null
  const grades: (number | null)[] = KAYU_GRADES.map(() => null)
  for (const item of items) {
    actual = add(actual, item.actual)
    target = add(target, item.target)
    trees = add(trees, item.trees)
    harvestedArea = add(harvestedArea, item.harvestedArea)
    item.grades.forEach((value, i) => { grades[i] = add(grades[i] ?? null, value) })
  }
  const afkir = grades[6] ?? null
  return {
    actual, target, trees, harvestedArea, grades, afkir,
    fresh: actual == null ? null : actual - (afkir ?? 0),
    gap: actual == null || target == null ? null : actual - target,
    achievement: kayuRatio(actual, target),
    yield: actual != null && trees != null && trees > 0 ? actual / trees : null,
  }
}

export function kayuYieldStats(periods: readonly Pick<KayuPeriod, 'label' | 'yield'>[]): KayuYieldStats {
  const valid = periods.filter((p): p is { label: string; yield: number } => p.yield != null)
  if (!valid.length) return { min: null, max: null, latest: null, previous: null, delta: null }
  let min = valid[0]!, max = valid[0]!
  for (const point of valid) {
    if (point.yield < min.yield) min = point
    if (point.yield > max.yield) max = point
  }
  const latest = valid[valid.length - 1]!
  const previous = valid.length >= 2 ? valid[valid.length - 2]! : null
  return {
    min: { value: min.yield, label: min.label },
    max: { value: max.yield, label: max.label },
    latest: { value: latest.yield, label: latest.label },
    previous: previous ? { value: previous.yield, label: previous.label } : null,
    delta: previous ? latest.yield - previous.yield : null,
  }
}

export function kayuMatrixAchievementTier(cell?: Pick<KayuSummary, 'actual' | 'target' | 'achievement'>): KayuAchievementTier {
  if (!cell) return 'empty'
  if (cell.achievement != null) {
    if (cell.achievement >= 100) return 'over'
    if (cell.achievement >= 85) return 'near'
    if (cell.achievement >= 60) return 'mid'
    return 'low'
  }
  if ((cell.actual ?? 0) > 0 && (cell.target == null || cell.target <= 0)) return 'unplanned'
  return 'empty'
}

export function kayuLargeGradeShare(summary: Pick<KayuSummary, 'grades' | 'actual'>): { volume: number | null; ratio: number | null } {
  // Grades index 3..5 = A2.2, A3, > A3 (kelompok kayu besar)
  let volume: number | null = null
  for (const idx of [3, 4, 5]) volume = add(volume, summary.grades[idx] ?? null)
  return { volume, ratio: kayuRatio(volume, summary.actual) }
}

export function sortKayuEstates(estates: readonly string[], totalsByEstate: ReadonlyMap<string, KayuSummary>, sortBy: KayuMatrixSort): string[] {
  if (sortBy === 'default') return [...estates]
  return [...estates].sort((a, b) => {
    const sa = totalsByEstate.get(a), sb = totalsByEstate.get(b)
    if (sortBy === 'deficit') {
      const ga = sa?.gap ?? Number.POSITIVE_INFINITY
      const gb = sb?.gap ?? Number.POSITIVE_INFINITY
      if (ga !== gb) return ga - gb
      return (sa?.achievement ?? Number.POSITIVE_INFINITY) - (sb?.achievement ?? Number.POSITIVE_INFINITY)
    }
    return (sb?.actual ?? -1) - (sa?.actual ?? -1)
  })
}
