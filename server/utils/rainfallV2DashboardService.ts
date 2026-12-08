import type { RainfallDashboardQuery, RainfallEstateSummary } from '../../shared/api/rainfall.ts'
import type {
  RainfallDashboardV2Success,
  RainfallDailyDashboardV2,
  RainfallHistoricalDiagnostics,
  RainfallMonthlyDashboardV2,
  RainfallMonthlyObservation,
} from '../../shared/api/rainfallV2.ts'
import { buildRainfallDailyExtremeAlerts, sortRainfallDashboardAlerts } from '../../shared/rainfall/alerts.ts'
import { createGoogleSheetsReader, type GoogleSheetsAccessTokenProvider } from './googleSheetsReader.ts'
import { mapRainfallHistoricalSheet } from './rainfallHistoricalMapper.ts'
import type { RainfallSheetCell } from './rainfallMapper.ts'
import type { RainfallHistoricalSource } from './rainfallHistoricalSourceConfig.ts'
import { readRainfallDashboard } from './rainfallDashboardService.ts'
import { computeRainfallMonthlyDashboard } from './rainfallMonthlyDashboardService.ts'
import type { RainfallGoogleSheetConfig } from './rainfallSourceConfig.ts'

export interface RainfallV2ServiceConfig {
  historicalSources: RainfallHistoricalSource[]
  dailySources: RainfallGoogleSheetConfig[]
  accessTokenProvider: GoogleSheetsAccessTokenProvider
  fetchImpl?: typeof fetch
  refreshSource?: boolean
}

const SOURCE_CACHE_MS = 5 * 60_000
const sourceCache = new Map<string, { response: Response; expiresAt: number }>()
const sourceInFlight = new Map<string, Promise<Response>>()

/** Reuses successful raw Sheets reads for short-lived filter changes on the server. */
const cachedRainfallFetch: typeof fetch = async (input, init) => {
  const key = String(input)
  const cached = sourceCache.get(key)
  if (cached && cached.expiresAt > Date.now()) return cached.response.clone()
  const pending = sourceInFlight.get(key) ?? (async () => {
    const response = await globalThis.fetch(input, init)
    if (response.ok) sourceCache.set(key, { response: response.clone(), expiresAt: Date.now() + SOURCE_CACHE_MS })
    return response
  })()
  sourceInFlight.set(key, pending)
  try {
    return (await pending).clone()
  } finally {
    if (sourceInFlight.get(key) === pending) sourceInFlight.delete(key)
  }
}

const V2_YEARS = [2020, 2021, 2022, 2023, 2024, 2025]

function emptyDiagnostics(): RainfallHistoricalDiagnostics {
  return {
    dashNormalizedCount: 0,
    invalidDateSkippedCount: 0,
    invalidValueCount: 0,
    warnings: [],
    anomalyCount: 0,
    skippedStructuralRows: 0,
  }
}

function mergeDiagnostics(target: RainfallHistoricalDiagnostics, source: RainfallHistoricalDiagnostics) {
  target.dashNormalizedCount += source.dashNormalizedCount
  target.invalidDateSkippedCount += source.invalidDateSkippedCount
  target.invalidValueCount += source.invalidValueCount
  target.anomalyCount += source.anomalyCount
  target.skippedStructuralRows += source.skippedStructuralRows
  target.warnings.push(...source.warnings)
}

/** Converts each true daily bucket once into a month fact for mixed monthly views. */
function rollupDailyBuckets(
  buckets: Awaited<ReturnType<typeof readRainfallDashboard>>['data']['dailyBuckets'],
): RainfallMonthlyObservation[] {
  return Object.values(buckets).map((bucket) => ({
    granularity: 'monthly',
    year: bucket.year,
    month: bucket.month,
    estateCode: bucket.estateCode,
    estateName: bucket.estateName,
    rainfallMm: bucket.totalRainfallMm,
    rainyDays: bucket.rainyDays,
    rainfallStatus: bucket.totalRainfallMm === 0 ? 'zero' : 'valid',
    rainyDaysStatus: bucket.rainyDays === 0 ? 'zero' : 'valid',
    provenance: { source: 'rainfall-daily-rollup', sheetName: `Daily ${bucket.year}` },
  }))
}

function uniqueMonthlyFacts(observations: RainfallMonthlyObservation[]): RainfallMonthlyObservation[] {
  const facts = new Map<string, RainfallMonthlyObservation>()
  for (const observation of observations) {
    const key = `${observation.estateCode}|${observation.year}|${observation.month}`
    if (facts.has(key)) throw new Error(`Duplikasi fakta bulanan Rainfall: ${key}`)
    facts.set(key, observation)
  }
  return [...facts.values()]
}

function stripDailyFields(summary: RainfallEstateSummary) {
  const { maxDailyMm: _maxDailyMm, maxDailyDateIso: _maxDailyDateIso, maxDailyBmkg: _maxDailyBmkg, ...monthly } = summary
  return monthly
}

function toMonthlyContract(calculated: ReturnType<typeof computeRainfallMonthlyDashboard>): RainfallMonthlyDashboardV2 {
  const { data } = calculated
  const activeSummaries = data.estateSummaries.filter((item) => item.monthsReported > 0)
  // A regional/multi-year scope has many valid climate types; do not flatten it into a false single type.
  const hasSingleEstateYear = activeSummaries.length === 1
  const climateType = hasSingleEstateYear ? data.kpi.climateType : null
  const climateLabel = hasSingleEstateYear ? data.kpi.climateLabel : null

  return {
    source: {
      id: 'google-sheets',
      label: data.source.label,
      yearsLoaded: data.source.yearsLoaded,
      sheetNames: data.source.sheetNames,
    },
    kpi: {
      totalOrAvgRainfallMm: data.kpi.totalOrAvgRainfallMm,
      rainyDays: data.kpi.rainyDays,
      intensityMmPerDay: data.kpi.intensityMmPerDay,
      climateType,
      climateLabel,
      schmidtQ: hasSingleEstateYear ? data.kpi.schmidtQ : null,
      reportingEstatesCount: data.kpi.reportingEstatesCount,
      totalEstatesCount: data.kpi.totalEstatesCount,
    },
    monthlySeries: data.monthlySeries,
    polarSeries: data.polarSeries,
    climateMonthly: {
      ...data.climateMonthly,
      climateType,
      climateLabel,
      schmidtQ: hasSingleEstateYear ? data.climateMonthly.schmidtQ : null,
    },
    climateMonthlyDistribution: data.climateMonthlyDistribution,
    estateSummaries: data.estateSummaries.map(stripDailyFields),
    quadrantEstates: data.quadrantEstates.map(stripDailyFields),
    alerts: sortRainfallDashboardAlerts(data.alerts),
    highlights: { peakWetMonth: data.highlights.peakWetMonth },
  }
}

function unavailableDaily(): RainfallDailyDashboardV2 {
  return {
    availability: 'unavailable',
    coverageYears: [],
    message: 'Detail harian tidak tersedia untuk sumber historis bulanan.',
    buckets: {},
    alerts: [],
    climateDailyBmkg: null,
    peak: null,
    estatePeaks: [],
  }
}

function toDailyContract(
  daily: Awaited<ReturnType<typeof readRainfallDashboard>> | null,
  query: RainfallDashboardQuery,
): RainfallDailyDashboardV2 {
  if (!daily) return unavailableDaily()
  const coverageYears = Array.from(new Set(Object.values(daily.data.dailyBuckets).map((bucket) => bucket.year))).sort()
  const allYears = query.tahun === undefined
  return {
    availability: allYears ? 'partial' : 'available',
    coverageYears,
    message: allYears
      ? 'Analitik harian pada tampilan semua tahun hanya mencakup sumber daily 2024-2025.'
      : null,
    buckets: daily.data.dailyBuckets,
    alerts: sortRainfallDashboardAlerts(buildRainfallDailyExtremeAlerts(daily.data.dailyBuckets)),
    climateDailyBmkg: daily.data.climateDailyBmkg,
    peak: {
      maxDailyMm: daily.data.kpi.maxDailyMm,
      estateName: daily.data.kpi.maxDailyEstate,
      dateIso: daily.data.kpi.maxDailyDateIso,
      bmkgCategory: daily.data.kpi.maxDailyBmkg,
    },
    estatePeaks: daily.data.estateSummaries
      .filter((summary) => summary.maxDailyDateIso !== null)
      .map((summary) => ({
        estateCode: summary.estateCode,
        year: summary.year,
        maxDailyMm: summary.maxDailyMm,
        maxDailyDateIso: summary.maxDailyDateIso,
        maxDailyBmkg: summary.maxDailyBmkg,
      })),
  }
}

export async function readRainfallDashboardV2(
  config: RainfallV2ServiceConfig,
  query: RainfallDashboardQuery,
): Promise<RainfallDashboardV2Success> {
  if (config.refreshSource && !config.fetchImpl) sourceCache.clear()
  const sourceFetch = config.fetchImpl ?? cachedRainfallFetch
  const historicalSources = query.tahun && query.tahun >= 2024
    ? []
    : query.tahun
      ? config.historicalSources.filter((source) => source.reportingYear === query.tahun)
      : config.historicalSources
  const dailySources = query.tahun && query.tahun <= 2023
    ? []
    : query.tahun
      ? config.dailySources.filter((source) => source.reportingYear === query.tahun)
      : config.dailySources

  const diagnostics = emptyDiagnostics()
  const mappedHistorical = await Promise.all(historicalSources.map(async (source) => {
    const response = await createGoogleSheetsReader({
      config: { spreadsheetId: source.spreadsheetId, range: source.range },
      accessTokenProvider: config.accessTokenProvider,
      fetchImpl: sourceFetch,
    }).readValues()
    return mapRainfallHistoricalSheet({
      reportingYear: source.reportingYear,
      sheetName: source.sheetName,
      values: response.values as RainfallSheetCell[][],
    })
  }))
  for (const mapped of mappedHistorical) mergeDiagnostics(diagnostics, mapped.qualityDiagnostics)

  const daily = dailySources.length === 0
    ? null
    : await readRainfallDashboard({
      sources: dailySources,
      configuredYears: Array.from(new Set(dailySources.map((source) => source.reportingYear))).sort(),
      accessTokenProvider: config.accessTokenProvider,
      fetchImpl: sourceFetch,
    }, query)

  const observations = uniqueMonthlyFacts([
    ...mappedHistorical.flatMap((mapped) => mapped.observations),
    ...(daily ? rollupDailyBuckets(daily.data.dailyBuckets) : []),
  ])
  const calculated = computeRainfallMonthlyDashboard(observations, query, {
    sourceLabel: 'Google Sheets Curah Hujan Regional 5',
    sheetNames: [...historicalSources.map((source) => source.sheetName), ...dailySources.map((source) => source.sheetName)],
  })
  const historicalCoverage = historicalSources.map((source) => {
    const months = new Set(observations
      .filter((item) => item.provenance.source === 'rainfall-historical' && item.year === source.reportingYear && item.rainfallMm !== null)
      .map((item) => item.month))
    return {
      year: source.reportingYear,
      monthsReported: months.size,
      missingMonths: Array.from({ length: 12 }, (_, index) => index + 1).filter((month) => !months.has(month)),
    }
  })

  return {
    apiVersion: 'v2',
    data: { monthly: toMonthlyContract(calculated), daily: toDailyContract(daily, query) },
    meta: {
      generatedAt: calculated.meta.generatedAt,
      availableYears: V2_YEARS,
      availableEstates: calculated.meta.availableEstates,
      appliedFilters: calculated.meta.appliedFilters,
      historicalCoverage,
      qualityDiagnostics: diagnostics,
    },
  }
}
