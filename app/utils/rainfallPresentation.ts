import type {
  RainfallBmkgCategory,
  RainfallDailyBucketDay,
  RainfallDailyMonthBucket,
  RainfallEstateSummary,
  RainfallMonthClassification,
  RainfallReportingStatus,
  RainfallSchmidtFergusonType,
} from '../../shared/api/rainfall.ts'
import {
  classifyMonthRainfall,
  classifyReportingStatus,
  classifySchmidtFerguson,
} from '../../shared/rainfall/calculator.ts'
import { classifyDailyBmkg } from '../../shared/rainfall/mapper.ts'

export const RAINFALL_MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
] as const

export const RAINFALL_MONTH_FULL = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
] as const

export const RAINFALL_DAY_HEADERS = [
  'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min',
] as const

export type RainfallRankingSortMode = 'wettest' | 'driest' | 'extreme'
export type RainfallMatrixStatusFilter = 'ALL' | 'FULL' | 'PARTIAL' | 'EXTREME' | 'UNREPORTED'

export const QUADRANT_BUBBLE_PALETTE = [
  '#9e2a2b',
  '#fff3b0',
  '#e09f3e',
  '#335c67',
  '#540b0e',
] as const

export interface QuadrantIntensityTier {
  key: 'low' | 'moderate' | 'heavy' | 'very_heavy' | 'extreme'
  label: string
  rangeLabel: string
  color: (typeof QUADRANT_BUBBLE_PALETTE)[number]
  needsDarkBorder?: boolean
}

export const QUADRANT_INTENSITY_TIERS: QuadrantIntensityTier[] = [
  { key: 'low', label: 'Ringan', rangeLabel: '< 20 mm', color: QUADRANT_BUBBLE_PALETTE[0] },
  { key: 'moderate', label: 'Sedang', rangeLabel: '20–50 mm', color: QUADRANT_BUBBLE_PALETTE[1], needsDarkBorder: true },
  { key: 'heavy', label: 'Lebat', rangeLabel: '50–100 mm', color: QUADRANT_BUBBLE_PALETTE[2] },
  { key: 'very_heavy', label: 'Sgt Lebat', rangeLabel: '100–150 mm', color: QUADRANT_BUBBLE_PALETTE[3] },
  { key: 'extreme', label: 'Ekstrem', rangeLabel: '> 150 mm', color: QUADRANT_BUBBLE_PALETTE[4] },
]

export interface PolarVolumeTier {
  tier: 'low' | 'normal' | 'alert' | 'high' | 'very_high'
  label: string
  rangeLabel: string
  color: string
}

export const POLAR_VOLUME_TIERS: PolarVolumeTier[] = [
  { tier: 'low', label: 'Rendah', rangeLabel: '<100', color: '#4ade80' },
  { tier: 'normal', label: 'Normal', rangeLabel: '100–200', color: '#a3e635' },
  { tier: 'alert', label: 'Waspada', rangeLabel: '200–350', color: '#facc15' },
  { tier: 'high', label: 'Tinggi', rangeLabel: '350–500', color: '#fb923c' },
  { tier: 'very_high', label: 'Sangat Tinggi', rangeLabel: '>500 mm', color: '#ef4444' },
]

export function getPolarVolumeTier(mm: number): PolarVolumeTier {
  const val = Number.isFinite(mm) ? mm : 0
  if (val < 100) return POLAR_VOLUME_TIERS[0]!
  if (val < 200) return POLAR_VOLUME_TIERS[1]!
  if (val < 350) return POLAR_VOLUME_TIERS[2]!
  if (val <= 500) return POLAR_VOLUME_TIERS[3]!
  return POLAR_VOLUME_TIERS[4]!
}

export interface BmkgVisualMeta {
  category: RainfallBmkgCategory
  shortLabel: string
  fullLabel: string
  color: string
  cellBgClass: string
  cellTextClass: string
  badgeClass: string
}

export const BMKG_VISUAL_MAP: Record<RainfallBmkgCategory, BmkgVisualMeta> = {
  kering: {
    category: 'kering',
    shortLabel: 'Kering',
    fullLabel: 'Kering (0 mm)',
    color: '#cbd5e1',
    cellBgClass: 'bg-slate-50 border-slate-200/80',
    cellTextClass: 'text-slate-500',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  ringan: {
    category: 'ringan',
    shortLabel: 'Ringan',
    fullLabel: 'Ringan (0,1–20 mm)',
    color: '#7dd3fc',
    cellBgClass: 'bg-sky-50/75 border-sky-200/80',
    cellTextClass: 'text-sky-700',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  sedang: {
    category: 'sedang',
    shortLabel: 'Sedang',
    fullLabel: 'Sedang (20,1–50 mm)',
    color: '#38bdf8',
    cellBgClass: 'bg-sky-100/80 border-sky-300/80',
    cellTextClass: 'text-sky-800',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-300',
  },
  lebat: {
    category: 'lebat',
    shortLabel: 'Lebat',
    fullLabel: 'Lebat (50,1–100 mm)',
    color: '#0284c7',
    cellBgClass: 'bg-blue-100/85 border-blue-300',
    cellTextClass: 'text-blue-800',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-300',
  },
  sangat_lebat: {
    category: 'sangat_lebat',
    shortLabel: 'Sangat Lebat',
    fullLabel: 'Sangat Lebat (100,1–150 mm)',
    color: '#6366f1',
    cellBgClass: 'bg-indigo-100/85 border-indigo-300',
    cellTextClass: 'text-indigo-800',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-300',
  },
  ekstrem: {
    category: 'ekstrem',
    shortLabel: 'Ekstrem',
    fullLabel: 'Ekstrem (>150 mm)',
    color: '#e11d48',
    cellBgClass: 'bg-rose-100/90 border-rose-300',
    cellTextClass: 'text-rose-700',
    badgeClass: 'bg-rose-100 text-rose-700 border-rose-300',
  },
}

export function getBmkgVisualMeta(category: RainfallBmkgCategory | null | undefined): BmkgVisualMeta | null {
  if (!category) return null
  return BMKG_VISUAL_MAP[category] ?? null
}

export function getQuadrantBmkgColor(category: RainfallBmkgCategory | null | undefined): string {
  switch (category) {
    case 'ekstrem':
      return QUADRANT_BUBBLE_PALETTE[4]
    case 'sangat_lebat':
      return QUADRANT_BUBBLE_PALETTE[3]
    case 'lebat':
      return QUADRANT_BUBBLE_PALETTE[2]
    case 'sedang':
      return QUADRANT_BUBBLE_PALETTE[1]
    case 'ringan':
    case 'kering':
    default:
      return QUADRANT_BUBBLE_PALETTE[0]
  }
}

export function getMonthClassColor(monthClass: RainfallMonthClassification): string {
  switch (monthClass) {
    case 'basah':
      return '#0284c7'
    case 'lembap':
      return '#14b8a6'
    case 'kering':
    default:
      return '#f59e0b'
  }
}

export function getMonthClassLabel(monthClass: RainfallMonthClassification): string {
  switch (monthClass) {
    case 'basah':
      return 'Basah (>100 mm)'
    case 'lembap':
      return 'Lembap (60–100 mm)'
    case 'kering':
    default:
      return 'Kering (<60 mm)'
  }
}

export function formatRainfallNumber(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return value.toLocaleString('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}

export function formatRainfallInt(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return Math.round(value).toLocaleString('id-ID')
}

export function formatDateIndo(dateIso: string | null | undefined): string {
  if (!dateIso) return '—'
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso.trim())
  if (!match) return dateIso
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const monthName = RAINFALL_MONTH_FULL[month - 1]
  if (!monthName) return dateIso
  return `${day} ${monthName} ${year}`
}

export function formatDateIndoShort(dateIso: string | null | undefined): string {
  if (!dateIso) return '—'
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso.trim())
  if (!match) return dateIso
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const monthName = RAINFALL_MONTH_SHORT[month - 1]
  if (!monthName) return dateIso
  return `${day} ${monthName} ${year}`
}

export type RainfallQuadrantId =
  | 'basah_intensif'
  | 'hujan_ekstrem_singkat'
  | 'hujan_merata'
  | 'kering_defisit'

export interface RainfallQuadrantInfo {
  id: RainfallQuadrantId
  name: string
  riskNote: string
  badgeColor: string
  areaColor: string
  toneClass: string
}

export const RAINFALL_QUADRANT_DEFS: Record<RainfallQuadrantId, RainfallQuadrantInfo> = {
  basah_intensif: {
    id: 'basah_intensif',
    name: 'Basah Intensif',
    riskNote: 'Risiko erosi, gangguan sadap/panen & akses jalan kebun; prioritaskan drainase.',
    badgeColor: '#0284c7',
    areaColor: 'rgba(186, 230, 253, 0.48)',
    toneClass: 'text-sky-700',
  },
  hujan_ekstrem_singkat: {
    id: 'hujan_ekstrem_singkat',
    name: 'Badai Ekstrem Singkat',
    riskNote: 'Volume harian ekstrem memicu banjir kilat meski hari hujan tidak dominan.',
    badgeColor: '#b23a3a',
    areaColor: 'rgba(254, 205, 211, 0.45)',
    toneClass: 'text-rose-700',
  },
  hujan_merata: {
    id: 'hujan_merata',
    name: 'Gerimis Merata',
    riskNote: 'Distribusi hujan relatif seimbang mendukung pertumbuhan vegetatif.',
    badgeColor: '#2e8540',
    areaColor: 'rgba(209, 250, 229, 0.52)',
    toneClass: 'text-emerald-700',
  },
  kering_defisit: {
    id: 'kering_defisit',
    name: 'Relatif Kering / Parsial',
    riskNote: 'Waspada defisit air tanah & risiko kekeringan; pantau penyiraman/konservasi lengas.',
    badgeColor: '#c68a2b',
    areaColor: 'rgba(254, 243, 199, 0.54)',
    toneClass: 'text-amber-700',
  },
}

function median(values: number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) return sorted[mid]!
  return (sorted[mid - 1]! + sorted[mid]!) / 2
}

export function computeQuadrantThresholds(estates: RainfallEstateSummary[]): {
  xThreshold: number
  yThreshold: number
} {
  const active = estates.filter((e) => e.totalRainfallMm > 0 && e.totalRainyDays >= 0)
  if (active.length < 2) {
    return { xThreshold: 120, yThreshold: 2000 }
  }
  const medX = median(active.map((e) => e.totalRainyDays))
  const medY = median(active.map((e) => e.totalRainfallMm))
  return {
    xThreshold: medX !== null && medX > 0 ? Math.round(medX) : 120,
    yThreshold: medY !== null && medY > 0 ? Math.round(medY) : 2000,
  }
}

export function classifyRainfallQuadrant(
  totalRainfallMm: number,
  totalRainyDays: number,
  xThreshold: number,
  yThreshold: number,
): RainfallQuadrantInfo {
  const isHighRain = totalRainfallMm >= yThreshold
  const isHighFreq = totalRainyDays >= xThreshold
  if (isHighRain && isHighFreq) return RAINFALL_QUADRANT_DEFS.basah_intensif
  if (isHighRain && !isHighFreq) return RAINFALL_QUADRANT_DEFS.hujan_ekstrem_singkat
  if (!isHighRain && isHighFreq) return RAINFALL_QUADRANT_DEFS.hujan_merata
  return RAINFALL_QUADRANT_DEFS.kering_defisit
}

export function selectQuadrantLandmarkKeys(
  estates: RainfallEstateSummary[],
  xThreshold: number,
  yThreshold: number,
): Set<string> {
  const result = new Set<string>()
  const byQuad = new Map<RainfallQuadrantId, RainfallEstateSummary[]>()

  for (const e of estates) {
    if (e.totalRainfallMm <= 0) continue
    const q = classifyRainfallQuadrant(e.totalRainfallMm, e.totalRainyDays, xThreshold, yThreshold)
    const bucket = byQuad.get(q.id) ?? []
    bucket.push(e)
    byQuad.set(q.id, bucket)
  }

  const pickKey = (e: RainfallEstateSummary) => `${e.estateCode}|${e.year}`

  // Top-Left (Badai Ekstrem Singkat): highest maxDailyMm / totalRainfallMm
  const tl = byQuad.get('hujan_ekstrem_singkat')
  if (tl?.length) {
    const best = [...tl].sort((a, b) => (b.maxDailyMm - a.maxDailyMm) || (b.totalRainfallMm - a.totalRainfallMm))[0]
    if (best) result.add(pickKey(best))
  }

  // Top-Right (Basah Intensif): top-1 wettest + top-2 if well separated
  const tr = byQuad.get('basah_intensif')
  if (tr?.length) {
    const sorted = [...tr].sort((a, b) => b.totalRainfallMm - a.totalRainfallMm)
    if (sorted[0]) result.add(pickKey(sorted[0]))
    if (sorted[1] && sorted[0]) {
      const dx = Math.abs(sorted[1].totalRainyDays - sorted[0].totalRainyDays)
      const dy = Math.abs(sorted[1].totalRainfallMm - sorted[0].totalRainfallMm)
      if (dx >= 18 || dy >= 450) {
        result.add(pickKey(sorted[1]))
      }
    }
  }

  // Bottom-Right (Gerimis Merata): highest rainy days
  const br = byQuad.get('hujan_merata')
  if (br?.length) {
    const best = [...br].sort((a, b) => b.totalRainyDays - a.totalRainyDays)[0]
    if (best) result.add(pickKey(best))
  }

  return result
}

export function computeQuadrantBubbleSize(maxDailyMm: number): number {
  const clamped = Math.max(0, Number.isFinite(maxDailyMm) ? maxDailyMm : 0)
  const scaled = 12 + (Math.min(clamped, 300) / 300) * 26
  return Math.round(Math.max(12, Math.min(38, scaled)))
}

export function isActiveReportingEstate(summary: RainfallEstateSummary): boolean {
  return (
    (summary.reportingStatus === 'full' || summary.reportingStatus === 'partial') &&
    summary.totalRainfallMm > 0
  )
}

export function sortRainfallRanking(
  estates: RainfallEstateSummary[],
  mode: RainfallRankingSortMode,
): RainfallEstateSummary[] {
  const active = estates.filter(isActiveReportingEstate)
  return [...active].sort((a, b) => {
    if (mode === 'driest') {
      if (a.totalRainfallMm !== b.totalRainfallMm) return a.totalRainfallMm - b.totalRainfallMm
    } else if (mode === 'extreme') {
      if (b.maxDailyMm !== a.maxDailyMm) return b.maxDailyMm - a.maxDailyMm
      if (b.totalRainfallMm !== a.totalRainfallMm) return b.totalRainfallMm - a.totalRainfallMm
    } else {
      if (b.totalRainfallMm !== a.totalRainfallMm) return b.totalRainfallMm - a.totalRainfallMm
    }
    const codeDiff = a.estateCode.localeCompare(b.estateCode)
    if (codeDiff !== 0) return codeDiff
    return b.year - a.year
  })
}

export interface RainfallMatrixStatusComparable {
  estateCode: string
  estateName: string
  reportingStatus: RainfallReportingStatus
  maxDailyMm: number
  year?: number
}

export function matchesMatrixStatus(
  summary: Pick<RainfallEstateSummary, 'reportingStatus' | 'maxDailyMm'>,
  status: RainfallMatrixStatusFilter,
): boolean {
  switch (status) {
    case 'ALL':
      return true
    case 'FULL':
      return summary.reportingStatus === 'full'
    case 'PARTIAL':
      return summary.reportingStatus === 'partial'
    case 'EXTREME':
      return summary.maxDailyMm > 150
    case 'UNREPORTED':
      return summary.reportingStatus === 'all-zero' || summary.reportingStatus === 'blank'
  }
}

export function filterRainfallMatrixRows<T extends RainfallMatrixStatusComparable>(
  estates: T[],
  options: { search?: string; status?: RainfallMatrixStatusFilter },
): T[] {
  const query = (options.search ?? '').trim().toLowerCase()
  const status = options.status ?? 'ALL'

  return estates.filter((item) => {
    if (!matchesMatrixStatus(item, status)) return false
    if (!query) return true
    const matchesNameOrCode =
      item.estateName.toLowerCase().includes(query) ||
      item.estateCode.toLowerCase().includes(query)
    if (matchesNameOrCode) return true
    return item.year !== undefined && String(item.year).includes(query)
  })
}

export function countRainfallMatrixStatuses<T extends Pick<RainfallEstateSummary, 'reportingStatus' | 'maxDailyMm'>>(
  estates: T[],
): Record<RainfallMatrixStatusFilter, number> {
  return {
    ALL: estates.length,
    FULL: estates.filter((e) => matchesMatrixStatus(e, 'FULL')).length,
    PARTIAL: estates.filter((e) => matchesMatrixStatus(e, 'PARTIAL')).length,
    EXTREME: estates.filter((e) => matchesMatrixStatus(e, 'EXTREME')).length,
    UNREPORTED: estates.filter((e) => matchesMatrixStatus(e, 'UNREPORTED')).length,
  }
}

export function getMonthlyHeatCellClass(value: number | null): string {
  if (value === null) return 'text-slate-300'
  if (value < 60) return 'bg-amber-100/80 text-amber-800 hover:bg-amber-200/80'
  if (value <= 100) return 'bg-teal-100/80 text-teal-800 hover:bg-teal-200/80'
  if (value <= 350) return 'bg-sky-100/85 text-sky-800 hover:bg-sky-200/85'
  return 'bg-blue-200/85 text-blue-900 font-bold hover:bg-blue-300/85'
}

export function pickDefaultDrawerMonth(
  summary: Pick<RainfallEstateSummary, 'monthlyTotals'>,
  bulanAwal = 1,
  bulanAkhir = 12,
): number {
  let bestInRangeMonth: number | null = null
  let bestInRangeVal = -1
  let bestAnyMonth: number | null = null
  let bestAnyVal = -1

  for (let m = 1; m <= 12; m++) {
    const val = summary.monthlyTotals[m - 1] ?? null
    if (val === null) continue
    if (val > bestAnyVal) {
      bestAnyVal = val
      bestAnyMonth = m
    }
    if (m >= bulanAwal && m <= bulanAkhir && val > bestInRangeVal) {
      bestInRangeVal = val
      bestInRangeMonth = m
    }
  }

  return bestInRangeMonth ?? bestAnyMonth ?? Math.max(1, Math.min(12, bulanAwal))
}

export interface CalendarGridDayCell {
  day: number
  dateIso: string
  dayOfWeek: number // 0 = Mon ... 6 = Sun
  isSunday: boolean
  rainfallMm: number | null
  isRainyDay: boolean | null
  bmkgCategory: RainfallBmkgCategory | null
  rawStatus: RainfallDailyBucketDay['rawStatus']
  isPeak: boolean
}

export interface MonthlyCalendarGrid {
  year: number
  month: number
  monthLabel: string
  daysInMonth: number
  leadingBlanks: number
  cells: CalendarGridDayCell[]
}

export function getDaysInCalendarMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export function buildMonthlyCalendarGrid(
  year: number,
  month: number,
  bucket: RainfallDailyMonthBucket | null,
): MonthlyCalendarGrid {
  const safeMonth = Math.max(1, Math.min(12, Math.trunc(month)))
  const daysInMonth = getDaysInCalendarMonth(year, safeMonth)
  const leadingBlanks = (new Date(Date.UTC(year, safeMonth - 1, 1)).getUTCDay() + 6) % 7

  const dayMap = new Map<number, RainfallDailyBucketDay>()
  if (bucket) {
    for (const d of bucket.days) {
      dayMap.set(d.day, d)
    }
  }

  const peakDay =
    bucket && bucket.maxDailyMm > 0 && bucket.maxDailyDay !== null ? bucket.maxDailyDay : null

  const cells: CalendarGridDayCell[] = []
  for (let day = 1; day <= daysInMonth; day++) {
    const entry = dayMap.get(day)
    const dow = (leadingBlanks + day - 1) % 7
    const dateIso =
      entry?.dateIso ??
      `${year}-${String(safeMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`

    cells.push({
      day,
      dateIso,
      dayOfWeek: dow,
      isSunday: dow === 6,
      rainfallMm: entry ? entry.rainfallMm : null,
      isRainyDay: entry ? entry.isRainyDay : null,
      bmkgCategory: entry ? entry.bmkgCategory : null,
      rawStatus: entry ? entry.rawStatus : 'blank',
      isPeak: peakDay === day,
    })
  }

  return {
    year,
    month: safeMonth,
    monthLabel: RAINFALL_MONTH_FULL[safeMonth - 1] ?? `Bulan ${safeMonth}`,
    daysInMonth,
    leadingBlanks,
    cells,
  }
}

export function formatRainfallRangeCaption(bulanAwal: number, bulanAkhir: number): string {
  const start = RAINFALL_MONTH_FULL[Math.max(0, Math.min(11, bulanAwal - 1))] ?? 'Januari'
  const end = RAINFALL_MONTH_FULL[Math.max(0, Math.min(11, bulanAkhir - 1))] ?? 'Desember'
  return bulanAwal === bulanAkhir ? start : `${start}–${end}`
}

export function formatRainfallShortRangeBadge(
  bulanAwal: number,
  bulanAkhir: number,
  selectedYear: 'ALL' | number,
): string {
  const start = RAINFALL_MONTH_SHORT[Math.max(0, Math.min(11, bulanAwal - 1))] ?? 'Jan'
  const end = RAINFALL_MONTH_SHORT[Math.max(0, Math.min(11, bulanAkhir - 1))] ?? 'Des'
  const rangePart = bulanAwal === bulanAkhir ? start : `${start} – ${end}`
  const prefix = bulanAwal === 1 && bulanAkhir === 12 ? 'YTD ' : ''
  const yearPart = selectedYear === 'ALL' ? 'Semua Tahun' : String(selectedYear)
  return `${prefix}${rangePart} ${yearPart}`
}

function roundPresentation1(value: number): number {
  return Math.round(value * 10) / 10
}

export interface RainfallTopExtremeItem {
  rank: number
  estateCode: string
  estateName: string
  dateIso: string | null
  dateLabel: string
  rainfallMm: number
  bmkgCategory: RainfallBmkgCategory | null
  bmkgShortLabel: string
}

export interface RainfallTopExtremeResult {
  mode: 'regional' | 'single-estate'
  estateName: string | null
  items: RainfallTopExtremeItem[]
}

function compactBmkgLabel(category: RainfallBmkgCategory | null): string {
  if (!category) return '—'
  if (category === 'sangat_lebat') return 'Sgt Lebat'
  return BMKG_VISUAL_MAP[category]?.shortLabel ?? '—'
}

export function buildTopExtremeHighlights(params: {
  estateSummaries: RainfallEstateSummary[]
  dailyBuckets: Record<string, RainfallDailyMonthBucket>
  selectedEstate: string
  selectedYear?: 'ALL' | number
  bulanAwal?: number
  bulanAkhir?: number
  limit?: number
}): RainfallTopExtremeResult {
  const limit = Math.max(1, params.limit ?? 5)
  const bulanAwal = Math.max(1, Math.min(12, params.bulanAwal ?? 1))
  const bulanAkhir = Math.max(bulanAwal, Math.min(12, params.bulanAkhir ?? 12))
  const selectedYear = params.selectedYear ?? 'ALL'

  if (params.selectedEstate !== 'ALL') {
    const matchedSummary = params.estateSummaries.find(
      (s) => s.estateCode === params.selectedEstate,
    )
    let resolvedName = matchedSummary?.estateName ?? null
    const bestByDate = new Map<
      string,
      {
        dateIso: string
        estateCode: string
        estateName: string
        rainfallMm: number
        bmkgCategory: RainfallBmkgCategory | null
      }
    >()

    for (const bucket of Object.values(params.dailyBuckets)) {
      if (bucket.estateCode !== params.selectedEstate) continue
      if (selectedYear !== 'ALL' && bucket.year !== selectedYear) continue
      if (bucket.month < bulanAwal || bucket.month > bulanAkhir) continue
      if (!resolvedName && bucket.estateName) resolvedName = bucket.estateName

      for (const day of bucket.days) {
        if (day.rainfallMm === null || !Number.isFinite(day.rainfallMm) || day.rainfallMm <= 0) {
          continue
        }
        const existing = bestByDate.get(day.dateIso)
        if (!existing || day.rainfallMm > existing.rainfallMm) {
          bestByDate.set(day.dateIso, {
            dateIso: day.dateIso,
            estateCode: bucket.estateCode,
            estateName: bucket.estateName,
            rainfallMm: roundPresentation1(day.rainfallMm),
            bmkgCategory: day.bmkgCategory ?? classifyDailyBmkg(day.rainfallMm),
          })
        }
      }
    }

    const items = [...bestByDate.values()]
      .sort((a, b) => {
        if (b.rainfallMm !== a.rainfallMm) return b.rainfallMm - a.rainfallMm
        return b.dateIso.localeCompare(a.dateIso)
      })
      .slice(0, limit)
      .map((entry, idx) => ({
        rank: idx + 1,
        estateCode: entry.estateCode,
        estateName: entry.estateName,
        dateIso: entry.dateIso,
        dateLabel: formatDateIndoShort(entry.dateIso),
        rainfallMm: entry.rainfallMm,
        bmkgCategory: entry.bmkgCategory,
        bmkgShortLabel: compactBmkgLabel(entry.bmkgCategory),
      }))

    return {
      mode: 'single-estate',
      estateName: resolvedName ?? params.selectedEstate,
      items,
    }
  }

  // Regional mode: top N unique estates deduplicated by estateCode
  const bestByEstate = new Map<string, RainfallEstateSummary>()
  for (const summary of params.estateSummaries) {
    if (selectedYear !== 'ALL' && summary.year !== selectedYear) continue
    if (!Number.isFinite(summary.maxDailyMm) || summary.maxDailyMm <= 0) continue

    const existing = bestByEstate.get(summary.estateCode)
    if (
      !existing ||
      summary.maxDailyMm > existing.maxDailyMm ||
      (summary.maxDailyMm === existing.maxDailyMm &&
        summary.totalRainfallMm > existing.totalRainfallMm) ||
      (summary.maxDailyMm === existing.maxDailyMm &&
        summary.totalRainfallMm === existing.totalRainfallMm &&
        summary.year > existing.year)
    ) {
      bestByEstate.set(summary.estateCode, summary)
    }
  }

  const items = [...bestByEstate.values()]
    .sort((a, b) => {
      if (b.maxDailyMm !== a.maxDailyMm) return b.maxDailyMm - a.maxDailyMm
      if (b.totalRainfallMm !== a.totalRainfallMm) return b.totalRainfallMm - a.totalRainfallMm
      return a.estateCode.localeCompare(b.estateCode)
    })
    .slice(0, limit)
    .map((summary, idx) => {
      const bmkgCategory = summary.maxDailyBmkg ?? classifyDailyBmkg(summary.maxDailyMm)
      return {
        rank: idx + 1,
        estateCode: summary.estateCode,
        estateName: summary.estateName,
        dateIso: summary.maxDailyDateIso,
        dateLabel: formatDateIndoShort(summary.maxDailyDateIso),
        rainfallMm: roundPresentation1(summary.maxDailyMm),
        bmkgCategory,
        bmkgShortLabel: compactBmkgLabel(bmkgCategory),
      }
    })

  return {
    mode: 'regional',
    estateName: null,
    items,
  }
}

export interface RainfallMatrixEstateRow {
  key: string
  estateCode: string
  estateName: string
  trackedYears: number[]
  yearSummaries: Record<number, RainfallEstateSummary>
  primarySummary: RainfallEstateSummary
  monthlyTotals: Array<number | null>
  totalRainfallMm: number
  totalRainyDays: number
  intensityMmPerDay: number | null
  maxDailyMm: number
  maxDailyDateIso: string | null
  maxDailyBmkg: RainfallBmkgCategory | null
  bulanBasah: number
  bulanLembap: number
  bulanKering: number
  schmidtQ: number | null
  climateType: RainfallSchmidtFergusonType
  climateLabel: string
  monthsReported: number
  daysReported: number
  reportingStatus: RainfallReportingStatus
  isMultiYearAverage: boolean
}

function buildRowFromSingleSummary(
  summary: RainfallEstateSummary,
  trackedYears: number[],
): RainfallMatrixEstateRow {
  return {
    key: summary.estateCode,
    estateCode: summary.estateCode,
    estateName: summary.estateName,
    trackedYears,
    yearSummaries: { [summary.year]: summary },
    primarySummary: summary,
    monthlyTotals: [...summary.monthlyTotals],
    totalRainfallMm: summary.totalRainfallMm,
    totalRainyDays: summary.totalRainyDays,
    intensityMmPerDay: summary.intensityMmPerDay,
    maxDailyMm: summary.maxDailyMm,
    maxDailyDateIso: summary.maxDailyDateIso,
    maxDailyBmkg: summary.maxDailyBmkg,
    bulanBasah: summary.bulanBasah,
    bulanLembap: summary.bulanLembap,
    bulanKering: summary.bulanKering,
    schmidtQ: summary.schmidtQ,
    climateType: summary.climateType,
    climateLabel: summary.climateLabel,
    monthsReported: summary.monthsReported,
    daysReported: summary.daysReported,
    reportingStatus: summary.reportingStatus,
    isMultiYearAverage: false,
  }
}

export function consolidateRainfallMatrixEstates(
  summaries: RainfallEstateSummary[],
  selectedYear: 'ALL' | number,
): RainfallMatrixEstateRow[] {
  const scoped =
    selectedYear === 'ALL' ? summaries : summaries.filter((s) => s.year === selectedYear)

  const grouped = new Map<string, RainfallEstateSummary[]>()
  for (const summary of scoped) {
    const list = grouped.get(summary.estateCode) ?? []
    list.push(summary)
    grouped.set(summary.estateCode, list)
  }

  const rows: RainfallMatrixEstateRow[] = []

  for (const [, group] of grouped.entries()) {
    const sortedByYearDesc = [...group].sort((a, b) => b.year - a.year)
    const activeSummaries = sortedByYearDesc.filter(isActiveReportingEstate)

    if (selectedYear !== 'ALL') {
      const target = activeSummaries[0] ?? sortedByYearDesc[0]
      if (!target) continue
      rows.push(
        buildRowFromSingleSummary(
          target,
          isActiveReportingEstate(target) ? [target.year] : [],
        ),
      )
      continue
    }

    if (activeSummaries.length === 1) {
      const only = activeSummaries[0]!
      rows.push(buildRowFromSingleSummary(only, [only.year]))
      continue
    }

    if (activeSummaries.length > 1) {
      const primary = activeSummaries[0]!
      const trackedYears = activeSummaries.map((s) => s.year)
      const yearSummaries: Record<number, RainfallEstateSummary> = {}
      for (const s of activeSummaries) {
        yearSummaries[s.year] = s
      }

      const monthlyTotals: Array<number | null> = Array.from({ length: 12 }, (_, idx) => {
        const vals = activeSummaries
          .map((s) => s.monthlyTotals[idx])
          .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v))
        if (vals.length === 0) return null
        const avg = vals.reduce((acc, v) => acc + v, 0) / vals.length
        return roundPresentation1(avg)
      })

      const totalRainfallMm = roundPresentation1(
        activeSummaries.reduce((acc, s) => acc + s.totalRainfallMm, 0) / activeSummaries.length,
      )
      const totalRainyDays = Math.round(
        activeSummaries.reduce((acc, s) => acc + s.totalRainyDays, 0) / activeSummaries.length,
      )
      const intensityMmPerDay =
        totalRainyDays > 0 ? roundPresentation1(totalRainfallMm / totalRainyDays) : null

      const peakSummary = [...activeSummaries].sort((a, b) => {
        if (b.maxDailyMm !== a.maxDailyMm) return b.maxDailyMm - a.maxDailyMm
        return b.year - a.year
      })[0]!

      let bulanBasah = 0
      let bulanLembap = 0
      let bulanKering = 0
      let monthsReported = 0
      for (const val of monthlyTotals) {
        if (val === null) continue
        monthsReported++
        const cls = classifyMonthRainfall(val)
        if (cls === 'basah') bulanBasah++
        else if (cls === 'lembap') bulanLembap++
        else bulanKering++
      }

      const schmidtQ =
        bulanBasah > 0 ? roundPresentation1((bulanKering / bulanBasah) * 100) : null
      const { climateType, climateLabel } = classifySchmidtFerguson(schmidtQ)
      const daysReported = Math.round(
        activeSummaries.reduce((acc, s) => acc + s.daysReported, 0) / activeSummaries.length,
      )
      const reportingStatus = classifyReportingStatus({
        monthsReported,
        daysReported,
        totalRainfallMm,
      })

      rows.push({
        key: primary.estateCode,
        estateCode: primary.estateCode,
        estateName: primary.estateName,
        trackedYears,
        yearSummaries,
        primarySummary: primary,
        monthlyTotals,
        totalRainfallMm,
        totalRainyDays,
        intensityMmPerDay,
        maxDailyMm: peakSummary.maxDailyMm,
        maxDailyDateIso: peakSummary.maxDailyDateIso,
        maxDailyBmkg: peakSummary.maxDailyBmkg,
        bulanBasah,
        bulanLembap,
        bulanKering,
        schmidtQ,
        climateType,
        climateLabel,
        monthsReported,
        daysReported,
        reportingStatus,
        isMultiYearAverage: true,
      })
      continue
    }

    const fallback =
      sortedByYearDesc.find((s) => s.reportingStatus === 'all-zero') ?? sortedByYearDesc[0]
    if (!fallback) continue
    rows.push(buildRowFromSingleSummary(fallback, []))
  }

  return rows.sort((a, b) => {
    const aActive = a.reportingStatus === 'full' || a.reportingStatus === 'partial'
    const bActive = b.reportingStatus === 'full' || b.reportingStatus === 'partial'
    if (aActive !== bActive) return aActive ? -1 : 1
    if (aActive && bActive && b.totalRainfallMm !== a.totalRainfallMm) {
      return b.totalRainfallMm - a.totalRainfallMm
    }
    return a.estateCode.localeCompare(b.estateCode)
  })
}

export function pickDefaultDrawerYearForMonth(
  row: RainfallMatrixEstateRow,
  month?: number,
): number {
  if (row.trackedYears.length === 0) return row.primarySummary.year
  if (month !== undefined && month >= 1 && month <= 12) {
    for (const yr of row.trackedYears) {
      const summary = row.yearSummaries[yr]
      const val = summary?.monthlyTotals[month - 1]
      if (val !== null && val !== undefined) return yr
    }
  }
  return row.trackedYears[0]!
}
