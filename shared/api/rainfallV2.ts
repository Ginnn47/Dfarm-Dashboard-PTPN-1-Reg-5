import type { RainfallDailyMonthBucket, RainfallDashboardQuery, RainfallMonthlyPoint, RainfallQualityDiagnostics } from './rainfall.ts'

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
  provenance: RainfallHistoricalProvenance
}

export interface RainfallHistoricalDiagnostics extends RainfallQualityDiagnostics {
  anomalyCount: number
  skippedStructuralRows: number
}

export interface RainfallDashboardV2Success {
  apiVersion: 'v2'
  data: {
    monthlySeries: RainfallMonthlyPoint[]
    historicalObservations: RainfallMonthlyObservation[]
    dailyBuckets: Record<string, RainfallDailyMonthBucket>
    dailyAnalytics: { available: boolean; coverageYears: number[]; message: string | null }
  }
  meta: {
    generatedAt: string
    availableYears: number[]
    appliedFilters: RainfallDashboardQuery
    historicalCoverage: Array<{ year: number; monthsReported: number; missingMonths: number[] }>
    qualityDiagnostics: RainfallHistoricalDiagnostics
  }
}
