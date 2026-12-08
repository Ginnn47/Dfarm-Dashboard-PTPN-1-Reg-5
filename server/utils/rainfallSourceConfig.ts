import { ProductionApiError } from './productionApiError.ts'

export interface RainfallGoogleSheetRangeConfig {
  sheetName: string
  range: string
}

export interface RainfallGoogleSheetConfig {
  reportingYear: number
  spreadsheetId: string
  sheetName: string
  range: string
}

export interface RainfallGoogleSheetsRuntimeConfig {
  accessToken?: string
  rainfall2024SpreadsheetId?: string
  rainfall2024SheetsJson?: string | RainfallGoogleSheetRangeConfig[]
  rainfall2025SpreadsheetId?: string
  rainfall2025SheetsJson?: string | RainfallGoogleSheetRangeConfig[]
  rainfall2026SpreadsheetId?: string
  rainfall2026SheetsJson?: string | RainfallGoogleSheetRangeConfig[]
}

export interface RainfallGoogleSourceConfig {
  accessToken?: string
  sources: RainfallGoogleSheetConfig[]
  configuredYears: number[]
}

export interface RainfallSourceConfigOptions {
  tahun?: number
  /** Limits the configured years for an additive consumer without changing v1 defaults. */
  years?: number[]
  env?: Record<string, string | undefined>
}

export const SUPPORTED_RAINFALL_YEARS = [2024, 2025, 2026] as const

export function defaultRainfallSheetRanges(year: number): RainfallGoogleSheetRangeConfig[] {
  return [{ sheetName: `Curah Hujan ${year}`, range: 'A1:CG403' }]
}

function trimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function qualifyRange(sheetName: string, range: string): string {
  const escapedSheetName = sheetName.replace(/'/g, "''")
  return `'${escapedSheetName}'!${range}`
}

export function isValidRainfallSpreadsheetId(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (trimmed.length < 10) return false
  if (trimmed.includes('/') || /^https?:\/\//i.test(trimmed)) return false
  const upper = trimmed.toUpperCase()
  if (
    upper.includes('MASUKKAN')
    || upper.includes('PLACEHOLDER')
    || upper.includes('YOUR_')
    || upper.includes('EXAMPLE')
  ) {
    return false
  }
  return /^[A-Za-z0-9_-]{10,}$/.test(trimmed)
}

function isValidSheetName(value: string): boolean {
  return value.length > 0 && !/[!\u0000-\u001F]/.test(value)
}

function isValidA1Range(value: string): boolean {
  const cell = '[A-Za-z]{1,3}[1-9][0-9]*'
  return new RegExp(`^${cell}(?::${cell})?$`).test(value)
}

function isTableRange(value: string): boolean {
  return value.includes(':')
}

function validateSheetRanges(parsed: unknown, year: number): RainfallGoogleSheetRangeConfig[] {
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new ProductionApiError(
      'SOURCE_NOT_CONFIGURED',
      `Daftar sheet Curah Hujan ${year} tidak boleh kosong.`,
      { statusCode: 503 },
    )
  }

  const ranges = parsed.map((entry): RainfallGoogleSheetRangeConfig => {
    const candidate = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {}
    return {
      sheetName: typeof candidate.sheetName === 'string' ? candidate.sheetName.trim() : '',
      range: trimmedString(candidate.range),
    }
  })

  const seen = new Set<string>()
  for (const source of ranges) {
    const key = `${source.sheetName}\u0000${source.range}`
    if (
      !isValidSheetName(source.sheetName)
      || !isValidA1Range(source.range)
      || !isTableRange(source.range)
      || seen.has(key)
    ) {
      throw new ProductionApiError(
        'SOURCE_NOT_CONFIGURED',
        `Daftar sheet Curah Hujan ${year} tidak valid, menggunakan range sel tunggal, atau memiliki duplikasi.`,
        { statusCode: 503 },
      )
    }
    seen.add(key)
  }

  return ranges
}

function parseSheetRanges(value: unknown, year: number): RainfallGoogleSheetRangeConfig[] {
  if (Array.isArray(value)) {
    return validateSheetRanges(value, year)
  }

  const raw = trimmedString(value)
  if (!raw) {
    return defaultRainfallSheetRanges(year)
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new ProductionApiError(
      'SOURCE_NOT_CONFIGURED',
      `Daftar sheet Curah Hujan ${year} bukan JSON yang valid.`,
      { statusCode: 503 },
    )
  }

  return validateSheetRanges(parsed, year)
}

function resolveYearRawConfig(
  config: RainfallGoogleSheetsRuntimeConfig,
  env: Record<string, string | undefined>,
  year: (typeof SUPPORTED_RAINFALL_YEARS)[number],
): { spreadsheetId: string; rawSheetsJson: string | RainfallGoogleSheetRangeConfig[] | undefined } {
  const idKey = `rainfall${year}SpreadsheetId` as const
  const sheetsKey = `rainfall${year}SheetsJson` as const
  const envIdKey = `NUXT_GOOGLE_SHEETS_RAINFALL${year}_SPREADSHEET_ID`
  const envSheetsKey = `NUXT_GOOGLE_SHEETS_RAINFALL${year}_SHEETS_JSON`

  const spreadsheetId = trimmedString(config[idKey]) || trimmedString(env[envIdKey])
  const configSheets = config[sheetsKey]
  const rawSheetsJson =
    Array.isArray(configSheets) || trimmedString(configSheets)
      ? configSheets
      : env[envSheetsKey]

  return { spreadsheetId, rawSheetsJson }
}

export function getRainfallGoogleSourceConfig(
  runtimeConfig: RainfallGoogleSheetsRuntimeConfig | undefined,
  options: RainfallSourceConfigOptions = {},
): RainfallGoogleSourceConfig {
  const config = runtimeConfig || {}
  const env = options.env ?? (typeof process !== 'undefined' ? process.env : {})
  const accessToken = trimmedString(config.accessToken)

  const allSources: RainfallGoogleSheetConfig[] = []
  const configuredYears: number[] = []

  const requestedYears = options.years ?? [...SUPPORTED_RAINFALL_YEARS]
  for (const year of requestedYears) {
    if (!SUPPORTED_RAINFALL_YEARS.includes(year as (typeof SUPPORTED_RAINFALL_YEARS)[number])) continue
    const supportedYear = year as (typeof SUPPORTED_RAINFALL_YEARS)[number]
    const { spreadsheetId, rawSheetsJson } = resolveYearRawConfig(config, env, supportedYear)
    if (!spreadsheetId) continue

    if (!isValidRainfallSpreadsheetId(spreadsheetId)) {
      throw new ProductionApiError(
        'SOURCE_NOT_CONFIGURED',
        `Spreadsheet ID Google Sheets Curah Hujan ${year} tidak valid.`,
        { statusCode: 503 },
      )
    }

    const sheets = parseSheetRanges(rawSheetsJson, year)
    configuredYears.push(year)
    for (const sheet of sheets) {
      allSources.push({
        reportingYear: year,
        spreadsheetId,
        sheetName: sheet.sheetName,
        range: qualifyRange(sheet.sheetName, sheet.range),
      })
    }
  }

  if (allSources.length === 0) {
    throw new ProductionApiError(
      'SOURCE_NOT_CONFIGURED',
      'Sumber Google Sheets Curah Hujan belum dikonfigurasi di server.',
      { statusCode: 503 },
    )
  }

  if (options.tahun !== undefined) {
    const filteredSources = allSources.filter((source) => source.reportingYear === options.tahun)
    if (filteredSources.length === 0) {
      throw new ProductionApiError(
        'SOURCE_NOT_CONFIGURED',
        `Sumber Google Sheets Curah Hujan untuk tahun ${options.tahun} belum dikonfigurasi di server.`,
        { statusCode: 503 },
      )
    }
    return {
      accessToken: accessToken || undefined,
      sources: filteredSources,
      configuredYears,
    }
  }

  return {
    accessToken: accessToken || undefined,
    sources: allSources,
    configuredYears,
  }
}
