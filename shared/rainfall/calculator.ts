import type {
  RainfallAggregationMode,
  RainfallAlertItem,
  RainfallBmkgCategory,
  RainfallDailyBucketDay,
  RainfallDailyMonthBucket,
  RainfallDailyObservation,
  RainfallDashboardMeta,
  RainfallDashboardPayload,
  RainfallClimateMonthlyDistribution,
  RainfallClimateDistributionBucket,
  RainfallDashboardQuery,
  RainfallEstateSummary,
  RainfallMonthClassification,
  RainfallMonthlyPoint,
  RainfallQualityDiagnostics,
  RainfallReportingStatus,
  RainfallSchmidtFergusonType,
} from '../api/rainfall.ts'
import { buildRainfallMonthlyAlerts } from './alerts.ts'
import {
  INDONESIAN_MONTH_LABELS,
  classifyDailyBmkg,
  daysInCalendarMonth,
} from './mapper.ts'

export interface RainfallCalculationInput {
  observations: RainfallDailyObservation[]
  estates: Array<{ estateCode: string; estateName: string }>
  yearsLoaded: number[]
  availableYears?: number[]
  sheetNames: string[]
  source?: {
    id: 'google-sheets' | 'development'
    label: string
    connectionStatus: 'available' | 'error'
  }
  query?: RainfallDashboardQuery
  qualityDiagnostics?: RainfallQualityDiagnostics
}

export interface RainfallCalculationOutput {
  data: RainfallDashboardPayload
  meta: RainfallDashboardMeta
}

export const BMKG_CATEGORY_META: ReadonlyArray<{
  category: RainfallBmkgCategory
  label: string
}> = [
  { category: 'kering', label: 'Kering (0 mm)' },
  { category: 'ringan', label: 'Ringan (0,1–20 mm)' },
  { category: 'sedang', label: 'Sedang (20,1–50 mm)' },
  { category: 'lebat', label: 'Lebat (50,1–100 mm)' },
  { category: 'sangat_lebat', label: 'Sangat Lebat (100,1–150 mm)' },
  { category: 'ekstrem', label: 'Ekstrem (>150 mm)' },
] as const

const SCHMIDT_FERGUSON_LABELS: Readonly<Record<RainfallSchmidtFergusonType, string>> = {
  A: 'Sangat Basah',
  B: 'Basah',
  C: 'Agak Basah',
  D: 'Sedang',
  E: 'Agak Kering',
  F: 'Kering',
  G: 'Sangat Kering',
  H: 'Luar Biasa Kering',
  'N/A': 'Belum Tersedia',
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export function classifyMonthRainfall(rainfallMm: number): RainfallMonthClassification {
  if (rainfallMm < 60) return 'kering'
  if (rainfallMm <= 100) return 'lembap'
  return 'basah'
}

/** Counts each observed estate-year-month once, before any regional averaging. */
export function summarizeClimateMonthlyDistribution(
  summaries: ReadonlyArray<Pick<RainfallEstateSummary, 'year' | 'monthlyTotals'>>,
): RainfallClimateMonthlyDistribution {
  const byYear = new Map<number, RainfallClimateDistributionBucket>()
  const byMonth = new Map<number, RainfallClimateDistributionBucket>()
  const emptyBucket = (): RainfallClimateDistributionBucket => ({
    basah: 0, lembap: 0, kering: 0, totalObserved: 0,
    basahPercent: 0, lembapPercent: 0, keringPercent: 0,
  })
  for (const summary of summaries) {
    for (let index = 0; index < summary.monthlyTotals.length; index++) {
      const value = summary.monthlyTotals[index]
      if (value === null || value === undefined || !Number.isFinite(value)) continue
      const month = index + 1
      if (!byYear.has(summary.year)) byYear.set(summary.year, { ...emptyBucket(), year: summary.year })
      if (!byMonth.has(month)) byMonth.set(month, { ...emptyBucket(), month })
      const category = classifyMonthRainfall(value)
      for (const bucket of [byYear.get(summary.year)!, byMonth.get(month)!]) {
        bucket[category]++
        bucket.totalObserved++
      }
    }
  }
  const finalize = (buckets: Map<number, RainfallClimateDistributionBucket>) =>
    [...buckets.entries()].sort(([a], [b]) => a - b).map(([, bucket]) => ({
      ...bucket,
      basahPercent: round1(bucket.basah / bucket.totalObserved * 100),
      lembapPercent: round1(bucket.lembap / bucket.totalObserved * 100),
      keringPercent: round1(bucket.kering / bucket.totalObserved * 100),
    }))
  return { byYear: finalize(byYear), byMonth: finalize(byMonth) }
}

export interface RainfallEstateOverview extends RainfallEstateSummary {
  history: RainfallEstateSummary[]
  observedYears: number
  hasDailyPeak: boolean
}

/** One comparable point per estate; annual totals are averaged over observed years. */
export function summarizeRainfallEstatesByPeriod(
  summaries: ReadonlyArray<RainfallEstateSummary>,
): RainfallEstateOverview[] {
  const grouped = new Map<string, RainfallEstateSummary[]>()
  for (const summary of summaries) {
    const list = grouped.get(summary.estateCode) ?? []
    list.push(summary)
    grouped.set(summary.estateCode, list)
  }
  return [...grouped.entries()].map(([, rows]) => {
    const history = [...rows].sort((a, b) => a.year - b.year)
    const observed = history.filter((row) => row.monthsReported > 0)
    const base = history[history.length - 1]!
    const count = observed.length
    const totalCh = observed.reduce((sum, row) => sum + row.totalRainfallMm, 0)
    const totalHh = observed.reduce((sum, row) => sum + row.totalRainyDays, 0)
    const peaks = history.filter((row) => row.maxDailyDateIso !== null)
      .sort((a, b) => b.maxDailyMm - a.maxDailyMm)
    const peak = peaks[0]
    const averageCh = count > 0 ? totalCh / count : 0
    const averageHh = count > 0 ? totalHh / count : 0
    const overview: RainfallEstateOverview = {
      ...base,
      totalRainfallMm: round2(averageCh),
      totalRainyDays: round2(averageHh),
      intensityMmPerDay: totalHh > 0 ? round2(totalCh / totalHh) : null,
      maxDailyMm: peak?.maxDailyMm ?? 0,
      maxDailyDateIso: peak?.maxDailyDateIso ?? null,
      maxDailyBmkg: peak?.maxDailyBmkg ?? null,
      reportingStatus: count === 0 ? 'blank' : observed.every((row) => row.reportingStatus === 'full') ? 'full' : 'partial',
      climateType: count === 1 ? observed[0]!.climateType : 'N/A',
      climateLabel: count === 1 ? observed[0]!.climateLabel : 'Bervariasi menurut tahun',
      schmidtQ: count === 1 ? observed[0]!.schmidtQ : null,
      history,
      observedYears: count,
      hasDailyPeak: peak !== undefined,
    }
    return overview
  }).sort((a, b) => a.estateCode.localeCompare(b.estateCode))
}

export function classifySchmidtFerguson(q: number | null): {
  climateType: RainfallSchmidtFergusonType
  climateLabel: string
} {
  if (q === null || !Number.isFinite(q)) {
    return { climateType: 'N/A', climateLabel: SCHMIDT_FERGUSON_LABELS['N/A'] }
  }
  let climateType: RainfallSchmidtFergusonType
  if (q < 14.3) climateType = 'A'
  else if (q < 33.3) climateType = 'B'
  else if (q < 60) climateType = 'C'
  else if (q < 100) climateType = 'D'
  else if (q < 167) climateType = 'E'
  else if (q < 300) climateType = 'F'
  else if (q < 700) climateType = 'G'
  else climateType = 'H'

  return { climateType, climateLabel: SCHMIDT_FERGUSON_LABELS[climateType] }
}

export function classifyReportingStatus(params: {
  monthsReported: number
  daysReported: number
  totalRainfallMm: number
}): RainfallReportingStatus {
  const { monthsReported, daysReported, totalRainfallMm } = params
  if (daysReported === 0) return 'blank'
  if (totalRainfallMm === 0) return 'all-zero'
  if (monthsReported >= 11) return 'full'
  return 'partial'
}

export function computeStreaks(days: ReadonlyArray<{ rainfallMm: number | null }>): {
  maxWetStreak: number
  maxDryStreak: number
} {
  let currentWet = 0
  let maxWetStreak = 0
  let currentDry = 0
  let maxDryStreak = 0

  for (const entry of days) {
    if (entry.rainfallMm === null) {
      currentWet = 0
      currentDry = 0
      continue
    }
    if (entry.rainfallMm > 0) {
      currentWet++
      if (currentWet > maxWetStreak) maxWetStreak = currentWet
      currentDry = 0
    } else {
      currentDry++
      if (currentDry > maxDryStreak) maxDryStreak = currentDry
      currentWet = 0
    }
  }

  return { maxWetStreak, maxDryStreak }
}

function matchesEstateFilter(
  estate: { estateCode: string; estateName: string },
  selectedEstate: string | null,
): boolean {
  if (!selectedEstate) return true
  const target = selectedEstate.trim().toLowerCase()
  return (
    estate.estateCode.toLowerCase() === target
    || estate.estateName.trim().toLowerCase() === target
  )
}

interface EstateYearRecord {
  estateCode: string
  estateName: string
  year: number
  reportingStatus: RainfallReportingStatus
  isActiveYear: boolean
  observationsByMonth: Map<number, RainfallDailyObservation[]>
  summary: RainfallEstateSummary
}

function buildEstateYearRecords(
  observations: RainfallDailyObservation[],
  estates: Array<{ estateCode: string; estateName: string }>,
  years: number[],
  bulanAwal: number,
  bulanAkhir: number,
): EstateYearRecord[] {
  const grouped = new Map<string, {
    estateCode: string
    estateName: string
    year: number
    observationsByMonth: Map<number, RainfallDailyObservation[]>
  }>()

  for (const year of years) {
    for (const estate of estates) {
      const key = `${estate.estateCode}|${year}`
      if (!grouped.has(key)) {
        grouped.set(key, {
          estateCode: estate.estateCode,
          estateName: estate.estateName,
          year,
          observationsByMonth: new Map(),
        })
      }
    }
  }

  for (const obs of observations) {
    const key = `${obs.estateCode}|${obs.year}`
    let group = grouped.get(key)
    if (!group) {
      group = {
        estateCode: obs.estateCode,
        estateName: obs.estateName,
        year: obs.year,
        observationsByMonth: new Map(),
      }
      grouped.set(key, group)
    }
    const list = group.observationsByMonth.get(obs.month) ?? []
    list.push(obs)
    group.observationsByMonth.set(obs.month, list)
  }

  const records: EstateYearRecord[] = []

  for (const group of grouped.values()) {
    let fullYearDaysReported = 0
    let fullYearMonthsReported = 0
    let fullYearTotalCh = 0

    for (let month = 1; month <= 12; month++) {
      const monthObs = group.observationsByMonth.get(month) ?? []
      let monthValidCount = 0
      for (const obs of monthObs) {
        if (obs.rainfallMm !== null) {
          monthValidCount++
          fullYearDaysReported++
          fullYearTotalCh += obs.rainfallMm
        }
      }
      if (monthValidCount > 0) fullYearMonthsReported++
    }

    const reportingStatus = classifyReportingStatus({
      monthsReported: fullYearMonthsReported,
      daysReported: fullYearDaysReported,
      totalRainfallMm: fullYearTotalCh,
    })
    const isActiveYear = fullYearTotalCh > 0

    let totalRainfallMm = 0
    let totalRainyDays = 0
    let maxDailyMm = 0
    let maxDailyDateIso: string | null = null
    let maxDailyBmkg: RainfallBmkgCategory | null = null
    let bulanBasah = 0
    let bulanLembap = 0
    let bulanKering = 0
    let monthsReported = 0
    let daysReported = 0
    const monthlyTotals: Array<number | null> = Array.from({ length: 12 }, () => null)

    for (let month = 1; month <= 12; month++) {
      if (month < bulanAwal || month > bulanAkhir) continue
      const monthObs = group.observationsByMonth.get(month) ?? []
      let monthValidCount = 0
      let monthSum = 0

      for (const obs of monthObs) {
        if (obs.rainfallMm === null) continue
        monthValidCount++
        daysReported++
        monthSum += obs.rainfallMm
        if (obs.isRainyDay) totalRainyDays++
        if (maxDailyDateIso === null || obs.rainfallMm > maxDailyMm) {
          maxDailyMm = obs.rainfallMm
          maxDailyDateIso = obs.dateIso
          maxDailyBmkg = obs.bmkgCategory ?? classifyDailyBmkg(obs.rainfallMm)
        }
      }

      if (monthValidCount > 0) {
        monthsReported++
        const roundedMonthSum = round2(monthSum)
        monthlyTotals[month - 1] = roundedMonthSum
        totalRainfallMm += monthSum

        const monthClass = classifyMonthRainfall(monthSum)
        if (monthClass === 'basah') bulanBasah++
        else if (monthClass === 'lembap') bulanLembap++
        else bulanKering++
      }
    }

    const roundedTotal = round2(totalRainfallMm)
    const intensityMmPerDay = totalRainyDays > 0 ? round2(roundedTotal / totalRainyDays) : null
    const schmidtQ = bulanBasah > 0 ? round1((bulanKering / bulanBasah) * 100) : null
    const { climateType, climateLabel } = classifySchmidtFerguson(schmidtQ)

    records.push({
      estateCode: group.estateCode,
      estateName: group.estateName,
      year: group.year,
      reportingStatus,
      isActiveYear,
      observationsByMonth: group.observationsByMonth,
      summary: {
        estateCode: group.estateCode,
        estateName: group.estateName,
        year: group.year,
        totalRainfallMm: roundedTotal,
        totalRainyDays,
        intensityMmPerDay,
        maxDailyMm: round2(maxDailyMm),
        maxDailyDateIso,
        maxDailyBmkg,
        bulanBasah,
        bulanLembap,
        bulanKering,
        schmidtQ,
        climateType,
        climateLabel,
        monthsReported,
        daysReported,
        reportingStatus,
        monthlyTotals,
      },
    })
  }

  return records
}

function buildPolarSeries(
  activeRecords: EstateYearRecord[],
  agregasi: RainfallAggregationMode,
): RainfallMonthlyPoint[] {
  const series: RainfallMonthlyPoint[] = []

  for (let month = 1; month <= 12; month++) {
    const estateMonthCh: number[] = []
    const estateMonthRainyDays: number[] = []
    let maxDailyMm = 0
    let peakEstateName: string | null = null

    for (const record of activeRecords) {
      const monthObs = record.observationsByMonth.get(month) ?? []
      let validCount = 0
      let monthSum = 0
      let monthRainy = 0

      for (const obs of monthObs) {
        if (obs.rainfallMm === null) continue
        validCount++
        monthSum += obs.rainfallMm
        if (obs.isRainyDay) monthRainy++
        if (obs.rainfallMm > maxDailyMm) {
          maxDailyMm = obs.rainfallMm
          peakEstateName = record.estateName
        }
      }

      if (validCount > 0) {
        estateMonthCh.push(monthSum)
        estateMonthRainyDays.push(monthRainy)
      }
    }

    const reportingEstateCount = estateMonthCh.length
    let rainfallMm = 0
    let rainyDays = 0

    if (reportingEstateCount > 0) {
      if (agregasi === 'max') {
        rainfallMm = round2(Math.max(...estateMonthCh))
        rainyDays = round2(Math.max(...estateMonthRainyDays))
      } else {
        const sumCh = estateMonthCh.reduce((acc, v) => acc + v, 0)
        const sumRainy = estateMonthRainyDays.reduce((acc, v) => acc + v, 0)
        rainfallMm = round2(sumCh / reportingEstateCount)
        rainyDays = round2(sumRainy / reportingEstateCount)
      }
    }

    const intensityMmPerDay = rainyDays > 0 ? round2(rainfallMm / rainyDays) : null

    series.push({
      month,
      monthLabel: INDONESIAN_MONTH_LABELS[month - 1]!,
      rainfallMm,
      rainyDays,
      intensityMmPerDay,
      maxDailyMm: round2(maxDailyMm),
      peakEstateName: maxDailyMm > 0 ? peakEstateName : null,
      reportingEstateCount,
      monthClass: classifyMonthRainfall(rainfallMm),
    })
  }

  return series
}

function buildHighlights(monthlySeries: RainfallMonthlyPoint[]): RainfallDashboardPayload['highlights'] {
  const observed = monthlySeries.filter((point) => point.reportingEstateCount > 0)

  let peakWetMonth: RainfallDashboardPayload['highlights']['peakWetMonth'] = null
  for (const point of observed) {
    if (!peakWetMonth || point.rainfallMm > peakWetMonth.rainfallMm) {
      peakWetMonth = {
        month: point.month,
        monthLabel: point.monthLabel,
        rainfallMm: point.rainfallMm,
        rainyDays: point.rainyDays,
      }
    }
  }

  const above150 = observed.filter((point) => point.maxDailyMm > 150)
  if (above150.length > 0) {
    return {
      peakWetMonth,
      extremeMonths: {
        thresholdMm: 150,
        months: above150.map((point) => ({
          month: point.month,
          monthLabel: point.monthLabel,
          maxDailyMm: point.maxDailyMm,
          estateName: point.peakEstateName,
        })),
        labelList: above150.map((point) => point.monthLabel).join(', '),
      },
    }
  }

  const above100 = observed.filter((point) => point.maxDailyMm > 100)
  if (above100.length > 0) {
    return {
      peakWetMonth,
      extremeMonths: {
        thresholdMm: 100,
        months: above100.map((point) => ({
          month: point.month,
          monthLabel: point.monthLabel,
          maxDailyMm: point.maxDailyMm,
          estateName: point.peakEstateName,
        })),
        labelList: above100.map((point) => point.monthLabel).join(', '),
      },
    }
  }

  return {
    peakWetMonth,
    extremeMonths: {
      thresholdMm: null,
      months: [],
      labelList: 'Tidak ada',
    },
  }
}

function buildAlerts(estateSummaries: RainfallEstateSummary[]): RainfallAlertItem[] {
  const alerts = buildRainfallMonthlyAlerts(estateSummaries)

  for (const estate of estateSummaries) {
    if (estate.maxDailyMm > 150) {
      alerts.push({
        id: `EXTREME|${estate.estateCode}|${estate.year}`,
        severity: 'EXTREME',
        estateCode: estate.estateCode,
        estateName: estate.estateName,
        year: estate.year,
        title: 'Hujan Ekstrem (>150 mm/hari)',
        detail: `Puncak harian ${estate.maxDailyMm} mm pada ${estate.maxDailyDateIso ?? estate.year}.`,
        metricValue: estate.maxDailyMm,
      })
    }
  }

  const severityOrder: Record<RainfallAlertItem['severity'], number> = {
    EXTREME: 0,
    WET: 1,
    DRY: 2,
  }

  return alerts.sort((a, b) => {
    const diff = severityOrder[a.severity] - severityOrder[b.severity]
    if (diff !== 0) return diff
    return b.metricValue - a.metricValue
  })
}

function buildDailyBuckets(
  records: EstateYearRecord[],
  bulanAwal: number,
  bulanAkhir: number,
): Record<string, RainfallDailyMonthBucket> {
  const buckets: Record<string, RainfallDailyMonthBucket> = {}

  for (const record of records) {
    for (let month = bulanAwal; month <= bulanAkhir; month++) {
      const monthObs = record.observationsByMonth.get(month) ?? []
      const obsByDay = new Map<number, RainfallDailyObservation>()
      for (const obs of monthObs) {
        obsByDay.set(obs.day, obs)
      }

      const calendarDaysCount = daysInCalendarMonth(record.year, month)
      const mm = String(month).padStart(2, '0')
      const days: RainfallDailyBucketDay[] = []
      let totalRainfallMm = 0
      let rainyDays = 0
      let validDaysCount = 0
      let maxDailyMm = 0
      let maxDailyDay: number | null = null

      for (let day = 1; day <= calendarDaysCount; day++) {
        const obs = obsByDay.get(day)
        const dd = String(day).padStart(2, '0')
        const dateIso = `${record.year}-${mm}-${dd}`

        if (obs) {
          days.push({
            day,
            dateIso: obs.dateIso,
            rainfallMm: obs.rainfallMm,
            isRainyDay: obs.isRainyDay,
            bmkgCategory: obs.bmkgCategory,
            rawStatus: obs.rawStatus,
          })
          if (obs.rainfallMm !== null) {
            validDaysCount++
            totalRainfallMm += obs.rainfallMm
            if (obs.isRainyDay) rainyDays++
            if (obs.rainfallMm > maxDailyMm) {
              maxDailyMm = obs.rainfallMm
              maxDailyDay = day
            }
          }
        } else {
          days.push({
            day,
            dateIso,
            rainfallMm: null,
            isRainyDay: null,
            bmkgCategory: null,
            rawStatus: 'blank',
          })
        }
      }

      if (validDaysCount === 0) continue

      const { maxWetStreak, maxDryStreak } = computeStreaks(days)
      const key = `${record.estateCode}|${record.year}|${month}`

      buckets[key] = {
        estateCode: record.estateCode,
        estateName: record.estateName,
        year: record.year,
        month,
        totalRainfallMm: round2(totalRainfallMm),
        rainyDays,
        validDaysCount,
        calendarDaysCount,
        maxDailyMm: round2(maxDailyMm),
        maxDailyDay: maxDailyMm > 0 ? maxDailyDay : null,
        maxWetStreak,
        maxDryStreak,
        days,
      }
    }
  }

  return buckets
}

function sortEstateSummariesDeterministically(list: RainfallEstateSummary[]): RainfallEstateSummary[] {
  const statusBucket = (status: RainfallReportingStatus): number => {
    if (status === 'full' || status === 'partial') return 0
    if (status === 'all-zero') return 1
    return 2
  }

  return [...list].sort((a, b) => {
    const bucketA = statusBucket(a.reportingStatus)
    const bucketB = statusBucket(b.reportingStatus)
    if (bucketA !== bucketB) return bucketA - bucketB

    if (bucketA === 0 && b.totalRainfallMm !== a.totalRainfallMm) {
      return b.totalRainfallMm - a.totalRainfallMm
    }

    const codeCmp = a.estateCode.localeCompare(b.estateCode)
    return codeCmp !== 0 ? codeCmp : a.year - b.year
  })
}

export function computeRainfallDashboard(input: RainfallCalculationInput): RainfallCalculationOutput {
  const query = input.query ?? {}
  const bulanAwal = query.bulanAwal ?? 1
  const bulanAkhir = query.bulanAkhir ?? 12
  const agregasi: RainfallAggregationMode = query.agregasi ?? 'avg'
  const selectedYear = query.tahun ?? null
  const selectedEstate = query.kebun?.trim() || null

  const yearsLoaded = Array.from(new Set(input.yearsLoaded)).sort((a, b) => a - b)
  const scopedYears = selectedYear !== null
    ? yearsLoaded.filter((year) => year === selectedYear)
    : yearsLoaded

  const estateMap = new Map<string, { estateCode: string; estateName: string }>()
  for (const estate of input.estates) {
    if (!estateMap.has(estate.estateCode)) {
      estateMap.set(estate.estateCode, { estateCode: estate.estateCode, estateName: estate.estateName })
    }
  }
  for (const obs of input.observations) {
    if (!estateMap.has(obs.estateCode)) {
      estateMap.set(obs.estateCode, { estateCode: obs.estateCode, estateName: obs.estateName })
    }
  }
  const availableEstates = Array.from(estateMap.values()).sort((a, b) =>
    a.estateCode.localeCompare(b.estateCode),
  )

  const yearScopedObservations = selectedYear !== null
    ? input.observations.filter((obs) => obs.year === selectedYear)
    : input.observations

  const allRecords = buildEstateYearRecords(
    yearScopedObservations,
    availableEstates,
    scopedYears,
    bulanAwal,
    bulanAkhir,
  )

  const activeRegionalRecords = allRecords.filter(
    (record) => record.isActiveYear && record.summary.daysReported > 0,
  )

  const activeFilteredRecords = selectedEstate
    ? activeRegionalRecords.filter((record) => matchesEstateFilter(record, selectedEstate))
    : activeRegionalRecords

  // All estate-year records matching tahun & kebun (including all-zero & blank) for Ranking & Matrix filtering
  const allFilteredRecords = selectedEstate
    ? allRecords.filter((record) => matchesEstateFilter(record, selectedEstate))
    : allRecords

  const activePolarRecords = allRecords.filter(
    (record) => record.isActiveYear && matchesEstateFilter(record, selectedEstate),
  )

  const polarSeries = buildPolarSeries(activePolarRecords, agregasi)
  const monthlySeries = polarSeries.filter(
    (point) => point.month >= bulanAwal && point.month <= bulanAkhir,
  )

  const observedMonthly = monthlySeries.filter((point) => point.reportingEstateCount > 0)
  let bulanBasah = 0
  let bulanLembap = 0
  let bulanKering = 0
  for (const point of observedMonthly) {
    if (point.monthClass === 'basah') bulanBasah++
    else if (point.monthClass === 'lembap') bulanLembap++
    else bulanKering++
  }
  const schmidtQ = bulanBasah > 0 ? round1((bulanKering / bulanBasah) * 100) : null
  const { climateType, climateLabel } = classifySchmidtFerguson(schmidtQ)
  const climateMonthly: RainfallDashboardPayload['climateMonthly'] = {
    bulanBasah,
    bulanLembap,
    bulanKering,
    totalObservedMonths: observedMonthly.length,
    schmidtQ,
    climateType,
    climateLabel,
  }

  const bmkgCounts: Record<RainfallBmkgCategory, number> = {
    kering: 0,
    ringan: 0,
    sedang: 0,
    lebat: 0,
    sangat_lebat: 0,
    ekstrem: 0,
  }
  let totalValidDays = 0
  let totalObservedRainyDays = 0
  let maxDailyMm = 0
  let maxDailyEstate: string | null = null
  let maxDailyDateIso: string | null = null
  let maxDailyBmkg: RainfallBmkgCategory | null = null

  for (const record of activeFilteredRecords) {
    for (let month = bulanAwal; month <= bulanAkhir; month++) {
      const monthObs = record.observationsByMonth.get(month) ?? []
      for (const obs of monthObs) {
        if (obs.rainfallMm === null) continue
        totalValidDays++
        if (obs.isRainyDay) totalObservedRainyDays++
        const category = obs.bmkgCategory ?? classifyDailyBmkg(obs.rainfallMm)
        bmkgCounts[category]++
        if (maxDailyDateIso === null || obs.rainfallMm > maxDailyMm) {
          maxDailyMm = obs.rainfallMm
          maxDailyEstate = record.estateName
          maxDailyDateIso = obs.dateIso
          maxDailyBmkg = category
        }
      }
    }
  }

  const climateDailyBmkg: RainfallDashboardPayload['climateDailyBmkg'] = {
    totalValidDays,
    categories: BMKG_CATEGORY_META.map(({ category, label }) => ({
      category,
      label,
      days: bmkgCounts[category],
      percentage: totalValidDays > 0 ? round1((bmkgCounts[category] / totalValidDays) * 100) : 0,
    })),
  }

  const quadrantEstates = sortEstateSummariesDeterministically(
    activeRegionalRecords.map((r) => r.summary),
  )
  const activeFilteredSummaries = sortEstateSummariesDeterministically(
    activeFilteredRecords.map((r) => r.summary),
  )
  const estateSummaries = sortEstateSummariesDeterministically(
    allFilteredRecords.map((r) => r.summary),
  )

  const totalOrAvgRainfallMm =
    agregasi === 'max'
      ? activeFilteredSummaries.length > 0
        ? round2(Math.max(...activeFilteredSummaries.map((e) => e.totalRainfallMm)))
        : 0
      : round2(monthlySeries.reduce((acc, p) => acc + p.rainfallMm, 0))

  const rainyDays =
    agregasi === 'max'
      ? activeFilteredSummaries.length > 0
        ? round2(Math.max(...activeFilteredSummaries.map((e) => e.totalRainyDays)))
        : 0
      : round2(monthlySeries.reduce((acc, p) => acc + p.rainyDays, 0))

  const rainyDaySharePct =
    totalValidDays > 0 ? round1((totalObservedRainyDays / totalValidDays) * 100) : 0
  const intensityMmPerDay = rainyDays > 0 ? round2(totalOrAvgRainfallMm / rainyDays) : null

  const reportingEstateCodes = new Set(activeFilteredSummaries.map((e) => e.estateCode))
  const totalEstatesCount = selectedEstate
    ? availableEstates.filter((e) => matchesEstateFilter(e, selectedEstate)).length
    : availableEstates.length

  const highlights = buildHighlights(monthlySeries)
  const alerts = buildAlerts(activeFilteredSummaries)
  const dailyBuckets = buildDailyBuckets(activeFilteredRecords, bulanAwal, bulanAkhir)

  const source = input.source ?? {
    id: 'google-sheets' as const,
    label: 'Google Sheets Curah Hujan Regional 5',
    connectionStatus: 'available' as const,
  }

  const qualityDiagnostics: RainfallQualityDiagnostics = input.qualityDiagnostics ?? {
    dashNormalizedCount: 0,
    invalidDateSkippedCount: 0,
    invalidValueCount: 0,
    warnings: [],
  }

  return {
    data: {
      source: {
        ...source,
        yearsLoaded: scopedYears,
        sheetNames: input.sheetNames,
      },
      kpi: {
        totalOrAvgRainfallMm,
        rainyDays,
        rainyDaySharePct,
        intensityMmPerDay,
        maxDailyMm: round2(maxDailyMm),
        maxDailyEstate,
        maxDailyDateIso,
        maxDailyBmkg,
        climateType,
        climateLabel,
        schmidtQ,
        reportingEstatesCount: reportingEstateCodes.size,
        totalEstatesCount,
      },
      highlights,
      alerts,
      monthlySeries,
      polarSeries,
      climateMonthly,
      climateMonthlyDistribution: summarizeClimateMonthlyDistribution(estateSummaries),
      climateDailyBmkg,
      quadrantEstates,
      estateSummaries,
      dailyBuckets,
    },
    meta: {
      generatedAt: new Date().toISOString(),
      availableYears: input.availableYears ? [...input.availableYears].sort((a, b) => a - b) : yearsLoaded,
      availableEstates,
      appliedFilters: {
        tahun: selectedYear,
        bulanAwal,
        bulanAkhir,
        kebun: selectedEstate,
        agregasi,
      },
      qualityDiagnostics,
    },
  }
}
