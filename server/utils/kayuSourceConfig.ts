import { KAYU_SPECIES } from '../../shared/api/kayu.ts'
import { ProductionApiError } from './productionApiError.ts'

export interface KayuSourceRange {
  sheetName: string
  range: string
}

export const DEFAULT_KAYU_SHEETS: KayuSourceRange[] = [
  ...KAYU_SPECIES.map(sheetName => ({ sheetName, range: 'A1:HM367' })),
  { sheetName: 'RKAP', range: 'A1:HM367' },
  { sheetName: 'RKO', range: 'A1:HM367' },
  { sheetName: 'Rekapitulasi', range: 'A1:HM367' },
  { sheetName: 'LHP', range: 'A1:R42' },
  { sheetName: 'Rekap Bulanan', range: 'A1:O28' },
  { sheetName: 'Mutu', range: 'A1:BA31' },
]

export interface KayuRuntimeConfig {
  accessToken?: string
  kayu2026SpreadsheetId?: string
  kayu2026SheetsJson?: string | KayuSourceRange[]
}

export function getKayuSourceConfig(config: KayuRuntimeConfig = {}) {
  const spreadsheetId = config.kayu2026SpreadsheetId?.trim()
  const fail = (message: string): never => {
    throw new ProductionApiError('SOURCE_NOT_CONFIGURED', message, { statusCode: 503 })
  }
  if (!spreadsheetId || !/^[A-Za-z0-9_-]{10,}$/.test(spreadsheetId)) fail('Spreadsheet Kayu belum dikonfigurasi di server.')
  let ranges: unknown = config.kayu2026SheetsJson || DEFAULT_KAYU_SHEETS
  if (typeof ranges === 'string') {
    try { ranges = JSON.parse(ranges) } catch { fail('JSON sumber Kayu tidak valid.') }
  }
  if (!Array.isArray(ranges)) return fail('Daftar sheet Kayu harus berupa array JSON.')
  const required = new Set(DEFAULT_KAYU_SHEETS.map(sheet => sheet.sheetName))
  const seen = new Set<string>()
  const sources = ranges.map((entry) => {
    const sheetName = typeof entry?.sheetName === 'string' ? entry.sheetName.trim() : ''
    const range = typeof entry?.range === 'string' ? entry.range.trim() : ''
    if (!required.has(sheetName) || seen.has(sheetName) || !/^A1:[A-Z]{1,3}[1-9][0-9]*$/.test(range)) {
      return fail('Nama sheet, range atau duplikasi konfigurasi Kayu tidak valid.')
    }
    seen.add(sheetName)
    return { sheetName, spreadsheetId: spreadsheetId!, range: `'${sheetName.replace(/'/g, "''")}'!${range}` }
  })
  if (seen.size !== required.size) fail('Konfigurasi Kayu harus mencakup semua tab input, target, dan rekap yang diperlukan.')
  return { sources, accessToken: config.accessToken?.trim() || undefined }
}
