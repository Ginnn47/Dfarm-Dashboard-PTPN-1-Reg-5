import type {
  RainfallAggregationMode,
  RainfallDashboardErrorResponse,
  RainfallDashboardQuery,
  RainfallDashboardSuccess,
  RainfallQualityDiagnostics,
} from '../../shared/api/rainfall.ts'
import { createGoogleSheetsReader, type GoogleSheetsAccessTokenProvider } from './googleSheetsReader.ts'
import { ProductionApiError } from './productionApiError.ts'
import { computeRainfallDashboard } from './rainfallCalculationService.ts'
import { mapRainfallSheet, type RainfallSheetCell } from './rainfallMapper.ts'
import type { RainfallGoogleSheetConfig } from './rainfallSourceConfig.ts'

export interface RainfallDashboardServiceConfig {
  sources: RainfallGoogleSheetConfig[]
  accessTokenProvider: GoogleSheetsAccessTokenProvider
  configuredYears?: number[]
  fetchImpl?: typeof fetch
  timeoutMs?: number
  maxRetries?: number
  retryDelayMs?: number
}

function singleQueryValue(value: unknown): string | undefined {
  if (typeof value === 'string') return value.trim()
  if (Array.isArray(value) && value.length === 1 && typeof value[0] === 'string') {
    return value[0].trim()
  }
  return undefined
}

function parseStrictInteger(value: unknown, field: string): number | undefined {
  const text = singleQueryValue(value)
  if (text === undefined || text === '') return undefined
  if (!/^-?\d+$/.test(text)) {
    throw new ProductionApiError(
      'INVALID_QUERY',
      `Parameter ${field} harus berupa bilangan bulat.`,
      { statusCode: 400 },
    )
  }
  const parsed = Number(text)
  if (!Number.isSafeInteger(parsed)) {
    throw new ProductionApiError(
      'INVALID_QUERY',
      `Parameter ${field} tidak valid.`,
      { statusCode: 400 },
    )
  }
  return parsed
}

export function parseRainfallQuery(rawQuery: Record<string, unknown>): RainfallDashboardQuery {
  const source = singleQueryValue(rawQuery.source)
  if (source !== 'google-sheets') {
    throw new ProductionApiError(
      'INVALID_QUERY',
      'Parameter source wajib bernilai google-sheets.',
      { statusCode: 400 },
    )
  }

  const tahun = parseStrictInteger(rawQuery.tahun, 'tahun')
  if (tahun !== undefined && (tahun < 2000 || tahun > 2100)) {
    throw new ProductionApiError(
      'INVALID_QUERY',
      'Parameter tahun harus berupa tahun 4 digit antara 2000 dan 2100.',
      { statusCode: 400 },
    )
  }

  const bulanAwal = parseStrictInteger(rawQuery.bulanAwal, 'bulanAwal')
  const bulanAkhir = parseStrictInteger(rawQuery.bulanAkhir, 'bulanAkhir')

  if (bulanAwal !== undefined && (bulanAwal < 1 || bulanAwal > 12)) {
    throw new ProductionApiError(
      'INVALID_QUERY',
      'Parameter bulanAwal harus berada di antara 1 dan 12.',
      { statusCode: 400 },
    )
  }

  if (bulanAkhir !== undefined && (bulanAkhir < 1 || bulanAkhir > 12)) {
    throw new ProductionApiError(
      'INVALID_QUERY',
      'Parameter bulanAkhir harus berada di antara 1 dan 12.',
      { statusCode: 400 },
    )
  }

  const effectiveStart = bulanAwal ?? 1
  const effectiveEnd = bulanAkhir ?? 12
  if (effectiveStart > effectiveEnd) {
    throw new ProductionApiError(
      'INVALID_QUERY',
      'Parameter bulanAwal harus lebih kecil atau sama dengan bulanAkhir.',
      { statusCode: 400 },
    )
  }

  const rawAgregasi = singleQueryValue(rawQuery.agregasi)
  let agregasi: RainfallAggregationMode = 'avg'
  if (rawAgregasi !== undefined && rawAgregasi !== '') {
    if (rawAgregasi !== 'avg' && rawAgregasi !== 'max') {
      throw new ProductionApiError(
        'INVALID_QUERY',
        'Parameter agregasi hanya boleh bernilai avg atau max.',
        { statusCode: 400 },
      )
    }
    agregasi = rawAgregasi
  }

  const rawKebun = singleQueryValue(rawQuery.kebun)
  const kebun = rawKebun && rawKebun.length > 0 ? rawKebun : undefined

  return {
    tahun,
    bulanAwal,
    bulanAkhir,
    kebun,
    agregasi,
  }
}

export function formatRainfallErrorResponse(
  error: unknown,
  requestId: string,
): RainfallDashboardErrorResponse {
  if (!(error instanceof ProductionApiError) || error.code === 'INTERNAL_ERROR') {
    console.error(`[Curah Hujan API] Request ${requestId} failed`, error)
  }
  const apiError =
    error instanceof ProductionApiError
      ? error
      : new ProductionApiError(
          'INTERNAL_ERROR',
          'Terjadi kesalahan internal pada layanan Curah Hujan.',
          { statusCode: 500 },
        )

  return {
    apiVersion: 'v1',
    requestId,
    error: {
      code: apiError.code,
      message: apiError.message,
      retryable: apiError.retryable,
      details: apiError.details,
    },
  }
}

export async function readRainfallDashboard(
  config: RainfallDashboardServiceConfig,
  query: RainfallDashboardQuery = {},
): Promise<RainfallDashboardSuccess> {
  if (!config.sources || config.sources.length === 0) {
    throw new ProductionApiError(
      'SOURCE_NOT_CONFIGURED',
      'Sumber Google Sheets Curah Hujan belum dikonfigurasi di server.',
      { statusCode: 503 },
    )
  }

  const sheetReads = await Promise.all(
    config.sources.map(async (source) => {
      const reader = createGoogleSheetsReader({
        config: { spreadsheetId: source.spreadsheetId, range: source.range },
        accessTokenProvider: config.accessTokenProvider,
        fetchImpl: config.fetchImpl,
        timeoutMs: config.timeoutMs,
        maxRetries: config.maxRetries,
        retryDelayMs: config.retryDelayMs,
      })
      const response = await reader.readValues()
      return {
        reportingYear: source.reportingYear,
        sheetName: source.sheetName,
        values: response.values as RainfallSheetCell[][],
      }
    }),
  )

  const mappedSheets = sheetReads.map((sheet) => mapRainfallSheet(sheet))

  const observations = mappedSheets.flatMap((result) => result.observations)
  const estateMap = new Map<string, { estateCode: string; estateName: string }>()
  for (const result of mappedSheets) {
    for (const estate of result.estates) {
      if (!estateMap.has(estate.estateCode)) {
        estateMap.set(estate.estateCode, estate)
      }
    }
  }

  const yearsLoaded = Array.from(new Set(mappedSheets.map((result) => result.reportingYear))).sort((a, b) => a - b)
  const sheetNames = mappedSheets.map((result) => result.sheetName)

  const qualityDiagnostics: RainfallQualityDiagnostics = {
    dashNormalizedCount: mappedSheets.reduce((sum, r) => sum + r.qualityDiagnostics.dashNormalizedCount, 0),
    invalidDateSkippedCount: mappedSheets.reduce((sum, r) => sum + r.qualityDiagnostics.invalidDateSkippedCount, 0),
    invalidValueCount: mappedSheets.reduce((sum, r) => sum + r.qualityDiagnostics.invalidValueCount, 0),
    warnings: mappedSheets.flatMap((r) => r.qualityDiagnostics.warnings).slice(0, 100),
  }

  const computed = computeRainfallDashboard({
    observations,
    estates: Array.from(estateMap.values()),
    yearsLoaded,
    availableYears: config.configuredYears ?? yearsLoaded,
    sheetNames,
    source: {
      id: 'google-sheets',
      label: 'Google Sheets Curah Hujan Regional 5',
      connectionStatus: 'available',
    },
    query,
    qualityDiagnostics,
  })

  return {
    apiVersion: 'v1',
    requestId: '',
    data: computed.data,
    meta: computed.meta,
  }
}
