import type {
  RainfallAlertItem,
  RainfallBmkgCategory,
  RainfallDailyMonthBucket,
  RainfallDashboardMeta,
  RainfallClimateMonthlyDistribution,
  RainfallEstateSummary,
  RainfallMonthlyPoint,
  RainfallQualityDiagnostics,
  RainfallSchmidtFergusonType,
} from './rainfall.ts'

export type RainfallHistoricalCellStatus = 'valid' | 'zero' | 'blank' | 'dash-unclassified' | 'excel-error' | 'invalid'

export interface RainfallHistoricalProvenance {
  source: 'rainfall-historical'
  sheetName: string
  row: number
  rainfallColumn: number
  rainyDaysColumn: number
  rawEstateName: string
  rawRainfall: string
  rawRainyDays: string
}

export interface RainfallDailyRollupProvenance {
  source: 'rainfall-daily-rollup'
  sheetName: string
}

export interface RainfallMonthlyObservation {
  granularity: 'monthly'
  year: number
  month: number
  estateCode: string
  estateName: string
  rainfallMm: number | null
  rainyDays: number | null
  rainfallStatus: RainfallHistoricalCellStatus
  rainyDaysStatus: RainfallHistoricalCellStatus
  provenance: RainfallHistoricalProvenance | RainfallDailyRollupProvenance
}

export interface RainfallHistoricalDiagnostics extends RainfallQualityDiagnostics {
  anomalyCount: number
  skippedStructuralRows: number
}

export type RainfallMonthlyEstateSummary = Omit<
  RainfallEstateSummary,
  'maxDailyMm' | 'maxDailyDateIso' | 'maxDailyBmkg'
>

export interface RainfallMonthlyDashboardV2 {
  source: {
    id: 'google-sheets'
    label: string
    yearsLoaded: number[]
    sheetNames: string[]
  }
  kpi: {
    totalOrAvgRainfallMm: number
    rainyDays: number
    intensityMmPerDay: number | null
    climateType: RainfallSchmidtFergusonType | null
    climateLabel: string | null
    schmidtQ: number | null
    reportingEstatesCount: number
    totalEstatesCount: number
  }
  monthlySeries: RainfallMonthlyPoint[]
  polarSeries: RainfallMonthlyPoint[]
  climateMonthly: {
    bulanBasah: number
    bulanLembap: number
    bulanKering: number
    totalObservedMonths: number
    schmidtQ: number | null
    climateType: RainfallSchmidtFergusonType | null
    climateLabel: string | null
  }
  climateMonthlyDistribution: RainfallClimateMonthlyDistribution
  estateSummaries: RainfallMonthlyEstateSummary[]
  quadrantEstates: RainfallMonthlyEstateSummary[]
  alerts: RainfallAlertItem[]
  highlights: {
    peakWetMonth: {
      month: number
      monthLabel: string
      rainfallMm: number
      rainyDays: number
    } | null
  }
}

export type RainfallDailyAvailability = 'available' | 'partial' | 'unavailable'

export interface RainfallDailyDashboardV2 {
  availability: RainfallDailyAvailability
  coverageYears: number[]
  message: string | null
  buckets: Record<string, RainfallDailyMonthBucket>
  alerts: RainfallAlertItem[]
  climateDailyBmkg: {
    totalValidDays: number
    categories: Array<{ category: RainfallBmkgCategory; label: string; days: number; percentage: number }>
  } | null
  peak: {
    maxDailyMm: number
    estateName: string | null
    dateIso: string | null
    bmkgCategory: RainfallBmkgCategory | null
  } | null
  estatePeaks: Array<{
    estateCode: string
    year: number
    maxDailyMm: number
    maxDailyDateIso: string | null
    maxDailyBmkg: RainfallBmkgCategory | null
  }>
}

export interface RainfallDashboardV2Success {
  apiVersion: 'v2'
  data: {
    monthly: RainfallMonthlyDashboardV2
    daily: RainfallDailyDashboardV2
  }
  meta: {
    generatedAt: string
    availableYears: number[]
    availableEstates: Array<{ estateCode: string; estateName: string }>
    appliedFilters: RainfallDashboardMeta['appliedFilters']
    historicalCoverage: Array<{ year: number; monthsReported: number; missingMonths: number[] }>
    qualityDiagnostics: RainfallHistoricalDiagnostics
  }
}
