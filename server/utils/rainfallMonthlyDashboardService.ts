import type {
  RainfallDashboardMeta,
  RainfallDashboardPayload,
  RainfallDashboardQuery,
  RainfallEstateSummary,
  RainfallMonthlyPoint,
} from '../../shared/api/rainfall.ts'
import type { RainfallMonthlyObservation } from '../../shared/api/rainfallV2.ts'
import { buildRainfallMonthlyAlerts } from '../../shared/rainfall/alerts.ts'
import { INDONESIAN_MONTH_LABELS } from '../../shared/rainfall/mapper.ts'
import { classifyMonthRainfall, classifyReportingStatus, classifySchmidtFerguson, summarizeClimateMonthlyDistribution } from '../../shared/rainfall/calculator.ts'

const round2 = (value: number) => Math.round(value * 100) / 100
const round1 = (value: number) => Math.round(value * 10) / 10

export interface RainfallMonthlyDashboardResult {
  data: RainfallDashboardPayload
  meta: RainfallDashboardMeta
}

export interface RainfallMonthlyDashboardOptions {
  sourceLabel?: string
  sheetNames?: string[]
}

/** Builds display data from actual monthly facts without inventing daily rows. */
export function computeRainfallMonthlyDashboard(
  observations: RainfallMonthlyObservation[],
  query: RainfallDashboardQuery,
  options: RainfallMonthlyDashboardOptions = {},
): RainfallMonthlyDashboardResult {
  const start = query.bulanAwal ?? 1
  const end = query.bulanAkhir ?? 12
  const selected = observations.filter((item) =>
    (!query.tahun || item.year === query.tahun)
    && (!query.kebun || item.estateCode === query.kebun || item.estateName.toLowerCase() === query.kebun.toLowerCase()),
  )
  const estates = Array.from(new Map(observations.map((item) => [item.estateCode, { estateCode: item.estateCode, estateName: item.estateName }])).values())
    .sort((a, b) => a.estateCode.localeCompare(b.estateCode))
  const years = Array.from(new Set(selected.map((item) => item.year))).sort((a, b) => a - b)
  const summaries: RainfallEstateSummary[] = []

  for (const estate of estates) {
    for (const year of years) {
      const estateFacts = selected.filter((item) => item.estateCode === estate.estateCode && item.year === year)
      const monthlyTotals: Array<number | null> = Array.from({ length: 12 }, () => null)
      let totalRainfallMm = 0
      let totalRainyDays = 0
      let monthsReported = 0
      let bulanBasah = 0
      let bulanLembap = 0
      let bulanKering = 0
      for (let month = start; month <= end; month++) {
        const fact = estateFacts.find((item) => item.month === month)
        if (!fact || fact.rainfallMm === null) continue
        monthlyTotals[month - 1] = fact.rainfallMm
        totalRainfallMm += fact.rainfallMm
        monthsReported++
        if (fact.rainyDays !== null) totalRainyDays += fact.rainyDays
        const monthClass = classifyMonthRainfall(fact.rainfallMm)
        if (monthClass === 'basah') bulanBasah++
        else if (monthClass === 'lembap') bulanLembap++
        else bulanKering++
      }
      const schmidtQ = bulanBasah > 0 ? round1((bulanKering / bulanBasah) * 100) : null
      const climate = classifySchmidtFerguson(schmidtQ)
      summaries.push({
        estateCode: estate.estateCode,
        estateName: estate.estateName,
        year,
        totalRainfallMm: round2(totalRainfallMm),
        totalRainyDays: round2(totalRainyDays),
        intensityMmPerDay: totalRainyDays > 0 ? round2(totalRainfallMm / totalRainyDays) : null,
        maxDailyMm: 0,
        maxDailyDateIso: null,
        maxDailyBmkg: null,
        bulanBasah,
        bulanLembap,
        bulanKering,
        schmidtQ,
        climateType: climate.climateType,
        climateLabel: climate.climateLabel,
        monthsReported,
        // This count represents monthly observations; there are no daily records.
        daysReported: monthsReported,
        reportingStatus: classifyReportingStatus({ monthsReported, daysReported: monthsReported, totalRainfallMm }),
        monthlyTotals,
      })
    }
  }

  const activeSummaries = summaries.filter((item) => item.monthsReported > 0)
  const monthlySeries: RainfallMonthlyPoint[] = Array.from({ length: 12 }, (_, index) => {
    const month = index + 1
    const facts = selected.filter((item) => item.month === month && item.rainfallMm !== null)
    const rainfallValues = facts.map((item) => item.rainfallMm as number)
    const rainyValues = facts.filter((item) => item.rainyDays !== null).map((item) => item.rainyDays as number)
    const rainfallMm = rainfallValues.length
      ? query.agregasi === 'max' ? Math.max(...rainfallValues) : rainfallValues.reduce((sum, value) => sum + value, 0) / rainfallValues.length
      : 0
    const rainyDays = rainyValues.length
      ? query.agregasi === 'max' ? Math.max(...rainyValues) : rainyValues.reduce((sum, value) => sum + value, 0) / rainyValues.length
      : 0
    return {
      month,
      monthLabel: INDONESIAN_MONTH_LABELS[index]!,
      rainfallMm: round2(rainfallMm),
      rainyDays: round2(rainyDays),
      intensityMmPerDay: rainyDays > 0 ? round2(rainfallMm / rainyDays) : null,
      maxDailyMm: 0,
      peakEstateName: null,
      reportingEstateCount: rainfallValues.length,
      monthClass: classifyMonthRainfall(rainfallMm),
    }
  })
  const scopedSeries = monthlySeries.filter((item) => item.month >= start && item.month <= end)
  const observedSeries = scopedSeries.filter((item) => item.reportingEstateCount > 0)
  const bulanBasah = observedSeries.filter((item) => item.monthClass === 'basah').length
  const bulanLembap = observedSeries.filter((item) => item.monthClass === 'lembap').length
  const bulanKering = observedSeries.filter((item) => item.monthClass === 'kering').length
  const schmidtQ = bulanBasah > 0 ? round1((bulanKering / bulanBasah) * 100) : null
  const climate = classifySchmidtFerguson(schmidtQ)
  const totalOrAvgRainfallMm = round2(scopedSeries.reduce((sum, item) => sum + item.rainfallMm, 0))
  const rainyDays = round2(scopedSeries.reduce((sum, item) => sum + item.rainyDays, 0))
  const peakWetMonth = observedSeries.reduce<RainfallDashboardPayload['highlights']['peakWetMonth']>((peak, item) => !peak || item.rainfallMm > peak.rainfallMm ? { month: item.month, monthLabel: item.monthLabel, rainfallMm: item.rainfallMm, rainyDays: item.rainyDays } : peak, null)

  return {
    data: {
      source: {
        id: 'google-sheets',
        label: options.sourceLabel ?? 'Google Sheets Curah Hujan Regional 5',
        connectionStatus: 'available',
        yearsLoaded: years,
        sheetNames: options.sheetNames ?? years.map((year) => `Tahun ${year}`),
      },
      kpi: { totalOrAvgRainfallMm, rainyDays, rainyDaySharePct: 0, intensityMmPerDay: rainyDays > 0 ? round2(totalOrAvgRainfallMm / rainyDays) : null, maxDailyMm: 0, maxDailyEstate: null, maxDailyDateIso: null, maxDailyBmkg: null, climateType: climate.climateType, climateLabel: climate.climateLabel, schmidtQ, reportingEstatesCount: new Set(activeSummaries.map((item) => item.estateCode)).size, totalEstatesCount: estates.length },
      highlights: { peakWetMonth, extremeMonths: { thresholdMm: null, months: [], labelList: 'Analitik harian tidak tersedia untuk data bulanan.' } },
      alerts: buildRainfallMonthlyAlerts(activeSummaries),
      monthlySeries: scopedSeries,
      polarSeries: monthlySeries,
      climateMonthly: { bulanBasah, bulanLembap, bulanKering, totalObservedMonths: observedSeries.length, schmidtQ, climateType: climate.climateType, climateLabel: climate.climateLabel },
      climateMonthlyDistribution: summarizeClimateMonthlyDistribution(activeSummaries),
      climateDailyBmkg: { totalValidDays: 0, categories: [] },
      quadrantEstates: activeSummaries,
      estateSummaries: activeSummaries,
      dailyBuckets: {},
    },
    meta: {
      generatedAt: new Date().toISOString(),
      availableYears: [2020, 2021, 2022, 2023],
      availableEstates: estates,
      appliedFilters: { tahun: query.tahun ?? null, bulanAwal: start, bulanAkhir: end, kebun: query.kebun ?? null, agregasi: query.agregasi ?? 'avg' },
      qualityDiagnostics: { dashNormalizedCount: 0, invalidDateSkippedCount: 0, invalidValueCount: 0, warnings: [] },
    },
  }
}
