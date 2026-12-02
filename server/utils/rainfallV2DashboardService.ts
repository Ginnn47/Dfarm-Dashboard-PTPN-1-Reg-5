import type { RainfallDashboardQuery, RainfallMonthlyPoint } from '../../shared/api/rainfall.ts'
import type { RainfallDashboardV2Success, RainfallHistoricalDiagnostics, RainfallMonthlyObservation } from '../../shared/api/rainfallV2.ts'
import { createGoogleSheetsReader, type GoogleSheetsAccessTokenProvider } from './googleSheetsReader.ts'
import { mapRainfallHistoricalSheet } from './rainfallHistoricalMapper.ts'
import type { RainfallSheetCell } from './rainfallMapper.ts'
import type { RainfallHistoricalSource } from './rainfallHistoricalSourceConfig.ts'
import { readRainfallDashboard } from './rainfallDashboardService.ts'
import type { RainfallGoogleSheetConfig } from './rainfallSourceConfig.ts'

export interface RainfallV2ServiceConfig {
  historicalSources: RainfallHistoricalSource[]
  dailySources: RainfallGoogleSheetConfig[]
  accessTokenProvider: GoogleSheetsAccessTokenProvider
  fetchImpl?: typeof fetch
}

function emptyDiagnostics(): RainfallHistoricalDiagnostics {
  return { dashNormalizedCount: 0, invalidDateSkippedCount: 0, invalidValueCount: 0, warnings: [], anomalyCount: 0, skippedStructuralRows: 0 }
}

function historicalMonthlySeries(observations: RainfallMonthlyObservation[], query: RainfallDashboardQuery): RainfallMonthlyPoint[] {
  const selected = observations.filter((item) =>
    (!query.tahun || item.year === query.tahun)
    && (!query.kebun || item.estateCode === query.kebun || item.estateName.toLowerCase() === query.kebun.toLowerCase())
    && item.month >= (query.bulanAwal ?? 1) && item.month <= (query.bulanAkhir ?? 12),
  )
  return Array.from({ length: 12 }, (_, index) => {
    const month = index + 1
    const items = selected.filter((item) => item.month === month && item.rainfallMm !== null)
    const rainfallMm = items.length ? items.reduce((sum, item) => sum + (item.rainfallMm ?? 0), 0) / items.length : 0
    const hh = items.filter((item) => item.rainyDays !== null)
    const rainyDays = hh.length ? hh.reduce((sum, item) => sum + (item.rainyDays ?? 0), 0) / hh.length : 0
    return { month, monthLabel: ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'][index]!, rainfallMm: Math.round(rainfallMm * 100) / 100, rainyDays: Math.round(rainyDays * 100) / 100, intensityMmPerDay: rainyDays > 0 ? Math.round((rainfallMm / rainyDays) * 100) / 100 : null, maxDailyMm: 0, peakEstateName: null, reportingEstateCount: items.length, monthClass: rainfallMm < 60 ? 'kering' : rainfallMm <= 100 ? 'lembap' : 'basah' }
  })
}

export async function readRainfallDashboardV2(config: RainfallV2ServiceConfig, query: RainfallDashboardQuery): Promise<RainfallDashboardV2Success> {
  const diagnostics = emptyDiagnostics()
  const mapped = await Promise.all(config.historicalSources.map(async (source) => {
    const response = await createGoogleSheetsReader({ config: { spreadsheetId: source.spreadsheetId, range: source.range }, accessTokenProvider: config.accessTokenProvider, fetchImpl: config.fetchImpl }).readValues()
    return mapRainfallHistoricalSheet({ reportingYear: source.reportingYear, sheetName: source.sheetName, values: response.values as RainfallSheetCell[][] })
  }))
  const historicalObservations = mapped.flatMap((item) => item.observations)
  for (const item of mapped) {
    diagnostics.dashNormalizedCount += item.qualityDiagnostics.dashNormalizedCount
    diagnostics.invalidValueCount += item.qualityDiagnostics.invalidValueCount
    diagnostics.anomalyCount += item.qualityDiagnostics.anomalyCount
    diagnostics.skippedStructuralRows += item.qualityDiagnostics.skippedStructuralRows
    diagnostics.warnings.push(...item.qualityDiagnostics.warnings)
  }
  const isHistoricalYear = query.tahun !== undefined && query.tahun <= 2023
  const dailyQuery = isHistoricalYear ? { ...query, tahun: undefined } : query
  const daily = await readRainfallDashboard({ sources: config.dailySources, configuredYears: [2024, 2025], accessTokenProvider: config.accessTokenProvider, fetchImpl: config.fetchImpl }, dailyQuery)
  const historicalSeries = historicalMonthlySeries(historicalObservations, query)
  const dailySeries = daily.data.monthlySeries
  const monthlySeries = query.tahun && query.tahun >= 2024
    ? dailySeries
    : isHistoricalYear
      ? historicalSeries
      : historicalSeries.map((point, index) => {
          const dailyPoint = dailySeries[index]!
          const total = point.reportingEstateCount + dailyPoint.reportingEstateCount
          if (!total) return point
          const rainfallMm = Math.round(((point.rainfallMm * point.reportingEstateCount + dailyPoint.rainfallMm * dailyPoint.reportingEstateCount) / total) * 100) / 100
          const rainyDays = Math.round(((point.rainyDays * point.reportingEstateCount + dailyPoint.rainyDays * dailyPoint.reportingEstateCount) / total) * 100) / 100
          return { ...point, rainfallMm, rainyDays, intensityMmPerDay: rainyDays ? Math.round((rainfallMm / rainyDays) * 100) / 100 : null, reportingEstateCount: total }
        })
  const coverage = [2020, 2021, 2022, 2023].map((year) => {
    const months = new Set(historicalObservations.filter((item) => item.year === year && item.rainfallMm !== null).map((item) => item.month))
    return { year, monthsReported: months.size, missingMonths: Array.from({ length: 12 }, (_, index) => index + 1).filter((month) => !months.has(month)) }
  })
  const dailyAvailable = !isHistoricalYear
  return { apiVersion: 'v2', data: { monthlySeries, historicalObservations, dailyBuckets: dailyAvailable ? daily.data.dailyBuckets : {}, dailyAnalytics: { available: dailyAvailable, coverageYears: [2024, 2025], message: dailyAvailable ? 'Analitik harian hanya mencakup sumber daily 2024–2025.' : 'Detail harian tidak tersedia untuk data historis bulanan.' } }, meta: { generatedAt: new Date().toISOString(), availableYears: [2020, 2021, 2022, 2023, 2024, 2025], appliedFilters: query, historicalCoverage: coverage, qualityDiagnostics: diagnostics } }
}
