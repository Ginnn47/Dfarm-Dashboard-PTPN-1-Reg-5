export type RainfallBmkgCategory =
  | 'kering'
  | 'ringan'
  | 'sedang'
  | 'lebat'
  | 'sangat_lebat'
  | 'ekstrem'

export type RainfallSchmidtFergusonType =
  | 'A'
  | 'B'
  | 'C'
  | 'D'
  | 'E'
  | 'F'
  | 'G'
  | 'H'
  | 'N/A'

export type RainfallMonthClassification = 'kering' | 'lembap' | 'basah'

export type RainfallRawCellStatus =
  | 'valid'
  | 'dash'
  | 'blank'
  | 'invalid-date'
  | 'invalid-value'

export type RainfallReportingStatus = 'full' | 'partial' | 'all-zero' | 'blank'

export type RainfallAggregationMode = 'avg' | 'max'

export interface RainfallDashboardQuery {
  tahun?: number
  bulanAwal?: number
  bulanAkhir?: number
  kebun?: string
  agregasi?: RainfallAggregationMode
}

export interface RainfallDailyObservation {
  year: number
  month: number
  day: number
  dateIso: string
  estateCode: string
  estateName: string
  rainfallMm: number | null
  isRainyDay: boolean | null
  bmkgCategory: RainfallBmkgCategory | null
  rawStatus: RainfallRawCellStatus
}

export interface RainfallMonthlyPoint {
  month: number
  monthLabel: string
  rainfallMm: number
  rainyDays: number
  intensityMmPerDay: number | null
  maxDailyMm: number
  peakEstateName: string | null
  reportingEstateCount: number
  monthClass: RainfallMonthClassification
}

export interface RainfallEstateSummary {
  estateCode: string
  estateName: string
  year: number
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
  monthlyTotals: Array<number | null>
}

export interface RainfallAlertItem {
  id: string
  severity: 'EXTREME' | 'WET' | 'DRY'
  estateCode: string
  estateName: string
  year: number
  dateIso?: string
  title: string
  detail: string
  metricValue: number
}

export interface RainfallDailyBucketDay {
  day: number
  dateIso: string
  rainfallMm: number | null
  isRainyDay: boolean | null
  bmkgCategory: RainfallBmkgCategory | null
  rawStatus: RainfallRawCellStatus
}

export interface RainfallDailyMonthBucket {
  estateCode: string
  estateName: string
  year: number
  month: number
  totalRainfallMm: number
  rainyDays: number
  validDaysCount: number
  calendarDaysCount: number
  maxDailyMm: number
  maxDailyDay: number | null
  maxWetStreak: number
  maxDryStreak: number
  days: RainfallDailyBucketDay[]
}

export interface RainfallQualityDiagnostics {
  dashNormalizedCount: number
  invalidDateSkippedCount: number
  invalidValueCount: number
  warnings: string[]
}

export interface RainfallDashboardPayload {
  source: {
    id: 'google-sheets' | 'development'
    label: string
    connectionStatus: 'available' | 'error'
    yearsLoaded: number[]
    sheetNames: string[]
  }
  kpi: {
    totalOrAvgRainfallMm: number
    rainyDays: number
    rainyDaySharePct: number
    intensityMmPerDay: number | null
    maxDailyMm: number
    maxDailyEstate: string | null
    maxDailyDateIso: string | null
    maxDailyBmkg: RainfallBmkgCategory | null
    climateType: RainfallSchmidtFergusonType
    climateLabel: string
    schmidtQ: number | null
    reportingEstatesCount: number
    totalEstatesCount: number
  }
  highlights: {
    peakWetMonth: {
      month: number
      monthLabel: string
      rainfallMm: number
      rainyDays: number
    } | null
    extremeMonths: {
      thresholdMm: 150 | 100 | null
      months: Array<{
        month: number
        monthLabel: string
        maxDailyMm: number
        estateName: string | null
      }>
      labelList: string
    }
  }
  alerts: RainfallAlertItem[]
  monthlySeries: RainfallMonthlyPoint[]
  polarSeries: RainfallMonthlyPoint[]
  climateMonthly: {
    bulanBasah: number
    bulanLembap: number
    bulanKering: number
    totalObservedMonths: number
    schmidtQ: number | null
    climateType: RainfallSchmidtFergusonType
    climateLabel: string
  }
  climateMonthlyDistribution: RainfallClimateMonthlyDistribution
  climateDailyBmkg: {
    totalValidDays: number
    categories: Array<{
      category: RainfallBmkgCategory
      label: string
      days: number
      percentage: number
    }>
  }
  quadrantEstates: RainfallEstateSummary[]
  estateSummaries: RainfallEstateSummary[]
  dailyBuckets: Record<string, RainfallDailyMonthBucket>
}

export interface RainfallClimateDistributionBucket {
  year?: number
  month?: number
  basah: number
  lembap: number
  kering: number
  totalObserved: number
  basahPercent: number
  lembapPercent: number
  keringPercent: number
}

export interface RainfallClimateMonthlyDistribution {
  byYear: RainfallClimateDistributionBucket[]
  byMonth: RainfallClimateDistributionBucket[]
}

export interface RainfallDashboardMeta {
  generatedAt: string
  availableYears: number[]
  availableEstates: Array<{
    estateCode: string
    estateName: string
  }>
  appliedFilters: {
    tahun: number | null
    bulanAwal: number
    bulanAkhir: number
    kebun: string | null
    agregasi: RainfallAggregationMode
  }
  qualityDiagnostics: RainfallQualityDiagnostics
}

export interface RainfallDashboardSuccess {
  apiVersion: 'v1'
  requestId: string
  data: RainfallDashboardPayload
  meta: RainfallDashboardMeta
}

export interface RainfallDashboardErrorResponse {
  apiVersion: 'v1'
  requestId: string
  error: {
    code: string
    message: string
    retryable: boolean
    details: {
      issueCount?: number
      issues?: Array<{
        sourceRow: number | null
        field: string | null
        code: string
        message: string
      }>
    } | null
  }
}
