export type {
  RainfallAggregationMode,
  RainfallAlertItem,
  RainfallBmkgCategory,
  RainfallDailyBucketDay,
  RainfallDailyMonthBucket,
  RainfallDailyObservation,
  RainfallDashboardErrorResponse,
  RainfallDashboardMeta,
  RainfallDashboardPayload,
  RainfallDashboardQuery,
  RainfallDashboardSuccess,
  RainfallEstateSummary,
  RainfallMonthClassification,
  RainfallMonthlyPoint,
  RainfallQualityDiagnostics,
  RainfallRawCellStatus,
  RainfallReportingStatus,
  RainfallSchmidtFergusonType,
} from '../../../shared/api/rainfall.ts'

import type {
  RainfallDailyObservation,
  RainfallQualityDiagnostics,
} from '../../../shared/api/rainfall.ts'

export type RainfallImportMode = 'merge' | 'replace'

export interface RainfallWorkbookParseSummary {
  totalEstatesDetected: number
  activeEstatesCount: number
  partialEstatesCount: number
  blankEstatesCount: number
  validObservationsCount: number
  dashNormalizedCount: number
  invalidDateSkippedCount: number
  totalRainfallMm: number
}

export interface RainfallWorkbookParseResult {
  isValid: boolean
  validationErrors: string[]
  reportingYear: number
  sheetName: string
  fileName: string
  estates: Array<{ estateCode: string; estateName: string }>
  observations: RainfallDailyObservation[]
  qualityDiagnostics: RainfallQualityDiagnostics
  summary: RainfallWorkbookParseSummary
}

export interface RainfallLocalDataset {
  schemaVersion: '1.0'
  metadata: {
    source: 'development-baseline' | 'excel-upload'
    label: string
    fileNames: string[]
    updatedAt: string
  }
  yearsLoaded: number[]
  sheetNames: string[]
  estates: Array<{ estateCode: string; estateName: string }>
  observations: RainfallDailyObservation[]
  qualityDiagnostics: RainfallQualityDiagnostics
}
