import { ProductionApiError } from './productionApiError.ts'
import { isValidRainfallSpreadsheetId, type RainfallGoogleSheetRangeConfig } from './rainfallSourceConfig.ts'

export interface RainfallHistoricalSource {
  reportingYear: number
  spreadsheetId: string
  sheetName: string
  range: string
}

export interface RainfallHistoricalRuntimeConfig {
  rainfallHistSpreadsheetId?: string
  rainfallHistSheetsJson?: string | RainfallGoogleSheetRangeConfig[]
}

const HISTORICAL_YEARS = [2020, 2021, 2022, 2023] as const

function text(value: unknown): string { return typeof value === 'string' ? value.trim() : '' }

export function getRainfallHistoricalSourceConfig(
  config: RainfallHistoricalRuntimeConfig | undefined,
  env?: Record<string, string | undefined>,
): RainfallHistoricalSource[] {
  const environment = env ?? ((globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {})
  const spreadsheetId = text(config?.rainfallHistSpreadsheetId) || text(environment.NUXT_GOOGLE_SHEETS_RAINFALLHIST_SPREADSHEET_ID)
  const raw = config?.rainfallHistSheetsJson ?? environment.NUXT_GOOGLE_SHEETS_RAINFALLHIST_SHEETS_JSON
  if (!isValidRainfallSpreadsheetId(spreadsheetId) || !raw) {
    throw new ProductionApiError('SOURCE_NOT_CONFIGURED', 'Sumber Google Sheets historis Curah Hujan belum dikonfigurasi di server.', { statusCode: 503 })
  }
  let entries: unknown
  try { entries = Array.isArray(raw) ? raw : JSON.parse(text(raw)) } catch {
    throw new ProductionApiError('SOURCE_NOT_CONFIGURED', 'Konfigurasi sheet historis Curah Hujan bukan JSON yang valid.', { statusCode: 503 })
  }
  if (!Array.isArray(entries) || entries.length !== HISTORICAL_YEARS.length) {
    throw new ProductionApiError('SOURCE_NOT_CONFIGURED', 'Konfigurasi historis harus memuat tepat sheet Tahun 2020 sampai Tahun 2023.', { statusCode: 503 })
  }
  const sources = entries.map((entry): RainfallHistoricalSource => {
    const item = entry && typeof entry === 'object' ? entry as Record<string, unknown> : {}
    const sheetName = text(item.sheetName)
    const match = /^Tahun (202[0-3])$/.exec(sheetName)
    const range = text(item.range)
    if (!match || !/^[A-Za-z]{1,3}[1-9][0-9]*:[A-Za-z]{1,3}[1-9][0-9]*$/.test(range)) {
      throw new ProductionApiError('SOURCE_NOT_CONFIGURED', 'Sheet atau range historis Curah Hujan tidak valid.', { statusCode: 503 })
    }
    return { reportingYear: Number(match[1]), spreadsheetId, sheetName, range: `'${sheetName.replace(/'/g, "''")}'!${range}` }
  }).sort((a, b) => a.reportingYear - b.reportingYear)
  if (sources.some((source, index) => source.reportingYear !== HISTORICAL_YEARS[index])) {
    throw new ProductionApiError('SOURCE_NOT_CONFIGURED', 'Sheet historis harus mencakup Tahun 2020, 2021, 2022, dan 2023 satu kali masing-masing.', { statusCode: 503 })
  }
  return sources
}
