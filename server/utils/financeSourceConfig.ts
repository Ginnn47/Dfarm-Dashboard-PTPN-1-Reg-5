/**
 * Finance Google Sheets Source Configuration & Range Validator
 *
 * Implements server-side configuration, schema boundaries, and range validation
 * for the two approved Finance Google Sheets workbooks:
 *
 * A. EVA LABA RUGI:
 *    - 'REAL SD' (Net Sales REAL)
 *    - 'RKAP' (Net Sales RKAP)
 *    - 'FORMAT EVA' (Gross Profit, Operating Profit, Profit Before Tax)
 *    - Optional commodity detail sheets ('KARET', 'TEH', 'KOPI ROB', 'KOPI ARB', 'KK EDL', 'KK BLK')
 *
 * B. LM13 BIAYA PRODUKSI:
 *    Strictly the six core commodity sheets (all Rakyat sheets excluded):
 *    - 'LM 13 KRT'
 *    - 'LM 13 TEH'
 *    - 'LM 13 ARB'
 *    - 'LM 13 ROB'
 *    - 'LM 13 EDEL'
 *    - 'LM 13 BULK'
 *
 * Enforces strict credential isolation, safe error messages, and zero secrets leakage.
 */

import { ProductionApiError } from './productionApiError.ts'

export type FinanceWorkbookKey = 'eva' | 'lm13'

export interface FinanceSingleSheetConfig {
  workbook: FinanceWorkbookKey
  sheetName: string
  range: string
  qualifiedRange: string
  isPrimaryMapping?: boolean
}

export interface FinanceGoogleSourceConfig {
  accessToken?: string
  evaSpreadsheetId: string
  lm13SpreadsheetId: string
  evaSheets: FinanceSingleSheetConfig[]
  lm13Sheets: FinanceSingleSheetConfig[]
  allSources: FinanceSingleSheetConfig[]
}

export interface FinanceGoogleSheetRangeOverride {
  sheetName: string
  range: string
}

export interface FinanceGoogleSheetsRuntimeConfig {
  accessToken?: string
  financeEvaSpreadsheetId?: string
  financeEvaSheetsJson?: string | FinanceGoogleSheetRangeOverride[]
  financeLm13SpreadsheetId?: string
  financeLm13SheetsJson?: string | FinanceGoogleSheetRangeOverride[]
  googleSheets?: {
    accessToken?: string
    financeEvaSpreadsheetId?: string
    financeEvaSheetsJson?: string | FinanceGoogleSheetRangeOverride[]
    financeLm13SpreadsheetId?: string
    financeLm13SheetsJson?: string | FinanceGoogleSheetRangeOverride[]
  }
}

/**
 * Approved default sheets and ranges for LM13 (6 core commodity sheets)
 * All Rakyat sheets ('LM13 ARB RAKYAT', 'LM13 ROB RAKYAT') and control sheets ('CEK', 'Sheet4') are excluded.
 */
export const APPROVED_FINANCE_LM13_SHEETS: Record<string, { sheetName: string; defaultRange: string }> = {
  krt: { sheetName: 'LM 13 KRT', defaultRange: 'A1:CX485' },
  teh: { sheetName: 'LM 13 TEH', defaultRange: 'A1:X485' },
  arb: { sheetName: 'LM 13 ARB', defaultRange: 'A1:Z485' },
  rob: { sheetName: 'LM 13 ROB', defaultRange: 'A1:AO485' },
  edel: { sheetName: 'LM 13 EDEL', defaultRange: 'A1:Q485' },
  bulk: { sheetName: 'LM 13 BULK', defaultRange: 'A1:R485' },
}

export const APPROVED_LM13_SHEET_NAMES = Object.values(APPROVED_FINANCE_LM13_SHEETS).map((s) => s.sheetName)

/**
 * Approved default sheets and ranges for EVA LABA RUGI
 * Core agreed mappings:
 * - REAL SD: Net Sales REAL
 * - RKAP: Net Sales RKAP
 * - FORMAT EVA: Gross Profit, Operating Profit, Profit Before Tax
 */
export const APPROVED_FINANCE_EVA_PRIMARY_SHEETS: Record<string, { sheetName: string; defaultRange: string }> = {
  formatEva: { sheetName: 'FORMAT EVA', defaultRange: 'A1:I95' },
  formatEvaSept: { sheetName: 'FORMAT EVA SEPT', defaultRange: 'A1:I95' },
  formatEvaOkt: { sheetName: 'FORMAT EVA OKT', defaultRange: 'A1:I95' },
  formatEvaNov: { sheetName: 'FORMAT EVA NOV', defaultRange: 'A1:G63' },
  // The live ledger has 22 estate blocks through row 859; profit rows are
  // below the first 100 rows previously fetched for Net Sales alone.
  realSd: { sheetName: 'REAL SD', defaultRange: 'A1:DL1000' },
  // The six commodity REKAP sections extend to row 3138; G:R hold monthly plans.
  rkap: { sheetName: 'RKAP', defaultRange: 'A1:S3138' },
}

export const APPROVED_FINANCE_EVA_DETAIL_SHEETS: Record<string, { sheetName: string; defaultRange: string }> = {
  karet: { sheetName: 'KARET', defaultRange: 'A1:BP245' },
  teh: { sheetName: 'TEH', defaultRange: 'A1:Y245' },
  kopiRob: { sheetName: 'KOPI ROB', defaultRange: 'A1:AG245' },
  kopiArb: { sheetName: 'KOPI ARB', defaultRange: 'A1:U245' },
  kkEdl: { sheetName: 'KK EDL', defaultRange: 'A1:U245' },
  kkBlk: { sheetName: 'KK BLK', defaultRange: 'A1:M245' },
}

export function isValidFinanceSpreadsheetId(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (trimmed.length < 10) return false
  if (trimmed.includes('/') || /^https?:\/\//i.test(trimmed)) return false
  if (
    trimmed.toUpperCase().includes('MASUKKAN') ||
    trimmed.toUpperCase().includes('PLACEHOLDER') ||
    trimmed.toUpperCase().includes('YOUR_')
  ) {
    return false
  }
  return /^[A-Za-z0-9_-]+$/.test(trimmed)
}

export function qualifyFinanceRange(sheetName: string, range: string): string {
  const escapedSheetName = sheetName.replace(/'/g, "''")
  return "'" + escapedSheetName + "'!" + range
}

function parseA1Range(rangeStr: string): { startCol: string; startRow: number; endCol: string; endRow: number } {
  const trimmed = rangeStr.trim()

  if (trimmed.includes('!') || trimmed.includes('=') || trimmed.includes('/') || /^https?:\/\//i.test(trimmed)) {
    throw new ProductionApiError(
      'SOURCE_NOT_CONFIGURED',
      'Range A1 tidak valid: referensi cross-sheet, formula, atau URL dilarang.',
      { statusCode: 503 }
    )
  }

  const match = /^([A-Za-z]{1,3})([1-9][0-9]*):([A-Za-z]{1,3})([1-9][0-9]*)$/.exec(trimmed)
  if (!match) {
    throw new ProductionApiError(
      'SOURCE_NOT_CONFIGURED',
      'Format range A1 tidak valid atau tidak menggunakan notasi tabel tertutup dua koordinat (misal A1:CX485).',
      { statusCode: 503 }
    )
  }

  const startCol = match[1]!.toUpperCase()
  const startRow = parseInt(match[2]!, 10)
  const endCol = match[3]!.toUpperCase()
  const endRow = parseInt(match[4]!, 10)

  if (startCol !== 'A' || startRow !== 1) {
    throw new ProductionApiError(
      'SOURCE_NOT_CONFIGURED',
      'Range A1 wajib dimulai dari A1.',
      { statusCode: 503 }
    )
  }

  return { startCol, startRow, endCol, endRow }
}

function parseRawOverrides(raw: unknown): FinanceGoogleSheetRangeOverride[] {
  if (!raw) return []

  let parsed: unknown = raw
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return []
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      throw new ProductionApiError(
        'SOURCE_NOT_CONFIGURED',
        'Konfigurasi override sheets Finance bukan format JSON yang valid.',
        { statusCode: 503 }
      )
    }
  }

  if (!Array.isArray(parsed)) {
    throw new ProductionApiError(
      'SOURCE_NOT_CONFIGURED',
      'Format konfigurasi override sheets Finance wajib berupa array JSON.',
      { statusCode: 503 }
    )
  }

  const result: FinanceGoogleSheetRangeOverride[] = []
  const seenSheets = new Set<string>()

  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue
    const candidate = item as Record<string, unknown>
    const sheetName = typeof candidate.sheetName === 'string' ? candidate.sheetName.trim().replace(/^'|'$/g, '') : ''
    const range = typeof candidate.range === 'string' ? candidate.range.trim() : ''

    if (!sheetName || !range) continue
    if (seenSheets.has(sheetName)) continue

    parseA1Range(range)
    seenSheets.add(sheetName)
    result.push({ sheetName, range })
  }

  return result
}

export function getFinanceGoogleSourceConfig(
  runtimeConfig?: FinanceGoogleSheetsRuntimeConfig
): FinanceGoogleSourceConfig {
  const config = runtimeConfig || {}
  const googleConfig = (config as any).googleSheets || {}

  // Resolve static accessToken if configured
  const rawAccessToken =
    (typeof config.accessToken === 'string' ? config.accessToken.trim() : '') ||
    (typeof googleConfig.accessToken === 'string' ? googleConfig.accessToken.trim() : '') ||
    (typeof process !== 'undefined' && process.env.NUXT_GOOGLE_SHEETS_ACCESS_TOKEN
      ? process.env.NUXT_GOOGLE_SHEETS_ACCESS_TOKEN.trim()
      : '')

  // 1. Resolve EVA Spreadsheet ID
  const rawEvaSpreadsheetId =
    (typeof config.financeEvaSpreadsheetId === 'string' ? config.financeEvaSpreadsheetId.trim() : '') ||
    (typeof googleConfig.financeEvaSpreadsheetId === 'string' ? googleConfig.financeEvaSpreadsheetId.trim() : '') ||
    (typeof process !== 'undefined' && process.env.NUXT_GOOGLE_SHEETS_FINANCE_EVA_SPREADSHEET_ID
      ? process.env.NUXT_GOOGLE_SHEETS_FINANCE_EVA_SPREADSHEET_ID.trim()
      : '')

  if (!isValidFinanceSpreadsheetId(rawEvaSpreadsheetId)) {
    throw new ProductionApiError(
      'SOURCE_NOT_CONFIGURED',
      'Sumber Google Sheets Finance EVA Laba Rugi belum dikonfigurasi lengkap atau Spreadsheet ID tidak valid di server.',
      { statusCode: 503 }
    )
  }

  // 2. Resolve LM13 Spreadsheet ID
  const rawLm13SpreadsheetId =
    (typeof config.financeLm13SpreadsheetId === 'string' ? config.financeLm13SpreadsheetId.trim() : '') ||
    (typeof googleConfig.financeLm13SpreadsheetId === 'string' ? googleConfig.financeLm13SpreadsheetId.trim() : '') ||
    (typeof process !== 'undefined' && process.env.NUXT_GOOGLE_SHEETS_FINANCE_LM13_SPREADSHEET_ID
      ? process.env.NUXT_GOOGLE_SHEETS_FINANCE_LM13_SPREADSHEET_ID.trim()
      : '')

  if (!isValidFinanceSpreadsheetId(rawLm13SpreadsheetId)) {
    throw new ProductionApiError(
      'SOURCE_NOT_CONFIGURED',
      'Sumber Google Sheets Finance LM13 Biaya Produksi belum dikonfigurasi lengkap atau Spreadsheet ID tidak valid di server.',
      { statusCode: 503 }
    )
  }

  // 3. Resolve LM13 Sheets
  const rawLm13Overrides =
    config.financeLm13SheetsJson !== undefined &&
      (typeof config.financeLm13SheetsJson !== 'string' || config.financeLm13SheetsJson.trim() !== '')
      ? config.financeLm13SheetsJson
      : (googleConfig.financeLm13SheetsJson !== undefined &&
          (typeof googleConfig.financeLm13SheetsJson !== 'string' || googleConfig.financeLm13SheetsJson.trim() !== '')
          ? googleConfig.financeLm13SheetsJson
          : (typeof process !== 'undefined'
              ? process.env.NUXT_GOOGLE_SHEETS_FINANCE_LM13_SHEETS_JSON
              : undefined))

  const lm13Overrides = parseRawOverrides(rawLm13Overrides)
  const lm13OverrideMap = new Map(lm13Overrides.map((o) => [o.sheetName, o.range]))

  const lm13Sheets: FinanceSingleSheetConfig[] = []
  for (const approved of Object.values(APPROVED_FINANCE_LM13_SHEETS)) {
    const range = lm13OverrideMap.get(approved.sheetName) || approved.defaultRange
    parseA1Range(range)
    lm13Sheets.push({
      workbook: 'lm13',
      sheetName: approved.sheetName,
      range,
      qualifiedRange: qualifyFinanceRange(approved.sheetName, range),
      isPrimaryMapping: true,
    })
  }

  // 4. Resolve EVA Sheets
  const rawEvaOverrides =
    config.financeEvaSheetsJson !== undefined &&
      (typeof config.financeEvaSheetsJson !== 'string' || config.financeEvaSheetsJson.trim() !== '')
      ? config.financeEvaSheetsJson
      : (googleConfig.financeEvaSheetsJson !== undefined &&
          (typeof googleConfig.financeEvaSheetsJson !== 'string' || googleConfig.financeEvaSheetsJson.trim() !== '')
          ? googleConfig.financeEvaSheetsJson
          : (typeof process !== 'undefined'
              ? process.env.NUXT_GOOGLE_SHEETS_FINANCE_EVA_SHEETS_JSON
              : undefined))

  const evaOverrides = parseRawOverrides(rawEvaOverrides)
  const evaOverrideMap = new Map(evaOverrides.map((o) => [o.sheetName, o.range]))

  const evaSheets: FinanceSingleSheetConfig[] = []
  // The primary sheets are required by combineEvaData even when optional
  // commodity-detail sheets are supplied through the environment override.
  for (const approved of Object.values(APPROVED_FINANCE_EVA_PRIMARY_SHEETS)) {
    const range = approved.sheetName === 'FORMAT EVA NOV'
      ? approved.defaultRange
      : evaOverrideMap.get(approved.sheetName) || approved.defaultRange
    parseA1Range(range)
    evaSheets.push({
      workbook: 'eva',
      sheetName: approved.sheetName,
      range,
      qualifiedRange: qualifyFinanceRange(approved.sheetName, range),
      isPrimaryMapping: true,
    })
  }

  // Preserve configured detail sheets without allowing them to replace the
  // primary mapping inputs above.
  for (const o of evaOverrides) {
    if (Object.values(APPROVED_FINANCE_EVA_PRIMARY_SHEETS).some((sheet) => sheet.sheetName === o.sheetName)) continue
    evaSheets.push({
      workbook: 'eva',
      sheetName: o.sheetName,
      range: o.range,
      qualifiedRange: qualifyFinanceRange(o.sheetName, o.range),
      isPrimaryMapping: false,
    })
  }

  return {
    accessToken: rawAccessToken || undefined,
    evaSpreadsheetId: rawEvaSpreadsheetId,
    lm13SpreadsheetId: rawLm13SpreadsheetId,
    evaSheets,
    lm13Sheets,
    allSources: [...evaSheets, ...lm13Sheets],
  }
}
