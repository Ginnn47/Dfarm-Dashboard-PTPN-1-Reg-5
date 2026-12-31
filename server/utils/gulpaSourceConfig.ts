import { ProductionApiError } from './productionApiError.ts'

export interface GulpaSourceRange {
  sheetName: string
  range: string
}

// Keep exact tab names including leading spaces on MAR and APRIL in the source workbook.
export const GULPA_DAILY_MONTH_SHEETS: readonly { month: number; sheetName: string }[] = [
  { month: 1, sheetName: 'Prod Harian Jan 2026 (isian Keb' },
  { month: 2, sheetName: 'Prod Harian FEB 2026 (isian Keb' },
  { month: 3, sheetName: ' Prod Harian MAR 2026 (isian Ke' },
  { month: 4, sheetName: ' Prod Harian APRIL 2026 (isian ' },
  { month: 5, sheetName: 'Prod Harian MEI 2026 (isian Keb' },
  { month: 6, sheetName: 'Prod Harian JUN 2026 (isian Keb' },
  { month: 7, sheetName: 'Prod Harian JUL 2026 (isian Keb' },
  { month: 8, sheetName: 'Prod Harian AGS 2026 (isian Keb' },
  { month: 9, sheetName: 'Prod Harian SEP 2026 (isian Keb)' },
  { month: 10, sheetName: 'Prod Harian OKT 2026 (isian Keb)' },
  { month: 11, sheetName: 'Prod Harian NOV 2026 (isian Keb)' },
  { month: 12, sheetName: 'Prod Harian DES 2026 (isian Keb)' },
]

export const GULPA_RKAP_SHEET = 'RKAP 2026'
export const GULPA_PROFILE_SHEET = 'DES 2026 (Isi Luas & pop)'

export const DEFAULT_GULPA_SHEETS: GulpaSourceRange[] = [
  { sheetName: GULPA_RKAP_SHEET, range: 'A1:P32' },
  ...GULPA_DAILY_MONTH_SHEETS.map(({ sheetName }) => ({ sheetName, range: 'A1:AO46' })),
  { sheetName: GULPA_PROFILE_SHEET, range: 'A1:AE30' },
]

export interface GulpaRuntimeConfig {
  accessToken?: string
  gulpa2026SpreadsheetId?: string
  gulpa2026SheetsJson?: string | GulpaSourceRange[]
}

export function getGulpaSourceConfig(config: GulpaRuntimeConfig = {}) {
  const spreadsheetId = config.gulpa2026SpreadsheetId?.trim()
  const fail = (message: string): never => {
    throw new ProductionApiError('SOURCE_NOT_CONFIGURED', message, { statusCode: 503 })
  }
  if (!spreadsheetId || !/^[A-Za-z0-9_-]{10,}$/.test(spreadsheetId)) {
    fail('Spreadsheet Gula Kelapa belum dikonfigurasi di server (NUXT_GOOGLE_SHEETS_GULPA2026_SPREADSHEET_ID).')
  }
  let ranges: unknown = config.gulpa2026SheetsJson || DEFAULT_GULPA_SHEETS
  if (typeof ranges === 'string') {
    try { ranges = JSON.parse(ranges) } catch { fail('JSON sumber Gula Kelapa tidak valid.') }
  }
  if (!Array.isArray(ranges) || ranges.length === 0) {
    return fail('Daftar sheet Gula Kelapa harus berupa array JSON yang tidak kosong.')
  }
  const seen = new Set<string>()
  const sources = ranges.map((entry) => {
    // Preserve intentional leading/trailing spaces on workbook tab names when quoting A1 ranges.
    const sheetName = typeof entry?.sheetName === 'string' ? entry.sheetName : ''
    const range = typeof entry?.range === 'string' ? entry.range.trim() : ''
    if (!sheetName.trim() || seen.has(sheetName) || !/^A1:[A-Z]{1,3}[1-9][0-9]*$/.test(range)) {
      return fail('Nama sheet, range, atau duplikasi konfigurasi Gula Kelapa tidak valid.')
    }
    seen.add(sheetName)
    return { sheetName, spreadsheetId: spreadsheetId!, range: `'${sheetName.replace(/'/g, "''")}'!${range}` }
  })
  return { sources, accessToken: config.accessToken?.trim() || undefined }
}
