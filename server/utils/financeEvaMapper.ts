/**
 * DFARM Finance - EVA Laba Rugi Semantic Mapper
 *
 * Implements pure, deterministic transformations from raw EVA Google Sheets grids:
 * - 'FORMAT EVA OKT' (or 'FORMAT EVA'): Executive multi-commodity snapshot (Gross Profit, Operating Profit, PBT)
 * - 'REAL SD': Raw SAP actual ledger per estate (Net Sales REAL from Account AA)
 * - 'RKAP': Monthly REKAP budgets for sales and profit, plus estate detail
 * - Commodity detail sheets ('KARET', 'TEH', etc.): Optional 12-month stacked statements
 *
 * Enforces:
 * 1. Unit normalization to Full IDR.
 * 2. Isolates Regional 5 / PTPN I REGIONAL 5 from general estate summation.
 * 3. Preserves null vs zero vs dash semantics.
 */

import type { FinanceCommodity, FinanceDataStatus } from '../../shared/api/finance.ts'
import { parseLm13Number, isFinanceFormulaError, resolveEstateInfo, getLm13Cell, getLm13CellString } from './financeLm13Mapper.ts'

// EVA's estate IDs come from REAL SD blocks. Several differ from LM13 IDs;
// keep this source-specific mapping out of the Cash Cost estate master.
const EVA_ESTATE_IDENTITIES: Record<string, { code: string; name: string }> = {
  KEND: { code: '7K09', name: 'Kendeng Lembu' },
  KDL: { code: '7K09', name: 'Kendeng Lembu' },
  'KENDENG LEMBU': { code: '7K09', name: 'Kendeng Lembu' },
  KENDENGLEMBU: { code: '7K09', name: 'Kendeng Lembu' },
  PCA: { code: '7K14', name: 'Pancur Angkrek' },
  'PANCUR ANGKREK': { code: '7K14', name: 'Pancur Angkrek' },
  'KALISAT JAMPIT': { code: '7K16', name: 'Kalisat Jampit' },
  WRI: { code: '7K28', name: 'Wonosari' },
  WONOSARI: { code: '7K28', name: 'Wonosari' },
  PSR: { code: '7K30', name: 'Pancursari' },
  PANCURSARI: { code: '7K30', name: 'Pancursari' },
  BNT: { code: '7K32', name: 'Bantaran' },
  BANTARAN: { code: '7K32', name: 'Bantaran' },
}

export function resolveEvaEstateInfo(rawName: string): ReturnType<typeof resolveEstateInfo> {
  const normalized = rawName.toUpperCase().replace(/^KEBUN\s+/, '').replace(/\s+/g, ' ').trim()
  const verified = EVA_ESTATE_IDENTITIES[normalized]
  return verified ? { ...verified, isRegionalConsolidated: false, isSpecialAllocation: false }
    : resolveEstateInfo(rawName)
}

function verifiedEvaDetailCode(rawCode: string, rawName: string): string | null {
  const named = EVA_ESTATE_IDENTITIES[rawName.toUpperCase().replace(/^KEBUN\s+/, '').replace(/\s+/g, ' ').trim()]
  if (/^7K\d{2}$/i.test(rawCode)) return named && named.code !== rawCode.toUpperCase() ? null : rawCode.toUpperCase()
  const alias = EVA_ESTATE_IDENTITIES[rawCode.toUpperCase().trim()]
  // The detail heading may contain a source-specific suffix. A verified code
  // alias is authoritative unless the heading names a different known estate.
  return alias && (!named || named.code === alias.code) ? alias.code : null
}

export interface EvaSnapshotRecord {
  estateCode: string
  estateName: string
  commodity?: FinanceCommodity
  isRegionalConsolidated: boolean
  luasTmHa: number | null
  real: {
    grossProfit: number | null
    operatingProfit: number | null
    profitBeforeTax: number | null
  }
  rkap: {
    grossProfit: number | null
    operatingProfit: number | null
    profitBeforeTax: number | null
  }
  status: FinanceDataStatus
}

export interface EvaFormatOkResult {
  sheetName: string
  reportingMonth: string
  records: EvaSnapshotRecord[]
  regionalConsolidated: EvaSnapshotRecord | null
  commodityTotals: Record<string, EvaSnapshotRecord>
}

export interface EvaMonthlySalesRecord {
  estateCode: string
  estateName: string
  accountCode: string
  description: string
  // Monthly Net Sales for Jan=1..Dec=12 in Full IDR
  monthlySales: Record<number, number | null>
  annualTotal?: number | null
  isRegionalConsolidated: boolean
}

export interface EvaRealSdResult {
  sheetName: string
  accountRecords: EvaMonthlySalesRecord[]
  // Consolidated monthly net sales (sum of non-regional estates or regional column)
  monthlyNetSalesReal: Record<number, number | null>
  isCommodityCumulativeLayout?: boolean
}

export interface EvaRkapResult {
  sheetName: string
  accountRecords: EvaMonthlySalesRecord[]
  monthlyNetSalesRkap: Record<number, number | null>
  annualNetSalesRkap: number | null
  monthlyNetSalesByCommodity?: Map<FinanceCommodity, Record<number, number | null>>
  monthlyNetSalesByEstateCommodity?: Map<FinanceCommodity, Map<string, Record<number, number | null>>>
  monthlyHppByCommodity?: Map<FinanceCommodity, Record<number, number | null>>
  monthlyHppByEstateCommodity?: Map<FinanceCommodity, Map<string, Record<number, number | null>>>
  monthlyOperatingProfitByCommodity?: Map<FinanceCommodity, Record<number, number | null>>
  monthlyGrossProfitByCommodity?: Map<FinanceCommodity, Record<number, number | null>>
  /** Monthly Gross Profit plans from labeled estate sections, keyed by normalized estate name. */
  monthlyGrossProfitByEstateCommodity?: Map<FinanceCommodity, Map<string, Record<number, number | null>>>
  /** Standalone monthly Operating Profit plans from labeled estate sections. */
  monthlyOperatingProfitByEstateCommodity?: Map<FinanceCommodity, Map<string, Record<number, number | null>>>
  monthlyProfitBeforeTaxByCommodity?: Map<FinanceCommodity, Record<number, number | null>>
  /** Monthly Profit Before Tax plans from labeled estate sections. */
  monthlyProfitBeforeTaxByEstateCommodity?: Map<FinanceCommodity, Map<string, Record<number, number | null>>>
  /** Raw labeled estate rows before commodity REKAP reconciliation; matrix keeps observed amounts visible. */
  matrixEstatePlans?: Partial<Record<'netSales' | 'hpp' | 'grossProfit' | 'operatingProfit' | 'profitBeforeTax',
    Map<FinanceCommodity, Map<string, Record<number, number | null>>>>>
  /** False means the estate-row sum and commodity REKAP disagree for that month. */
  matrixRekapMatches?: Partial<Record<'netSales' | 'hpp' | 'grossProfit' | 'operatingProfit' | 'profitBeforeTax',
    Map<FinanceCommodity, Record<number, boolean>>>>
  /** Explicit estate membership written in a grouped RKAP section heading. */
  matrixReportingGroups?: Map<FinanceCommodity, Map<string, { label: string; estateCodes: string[] }>>
}

export interface EvaDetailMetrics {
  netSales: { real: number | null; rkap: number | null }
  grossProfit: { real: number | null; rkap: number | null }
  operatingProfit: { real: number | null; rkap: number | null }
  profitBeforeTax: { real: number | null; rkap: number | null }
}

export interface EvaDetailEstateRecord {
  estateCode: string
  estateName: string
  isRegionalConsolidated: boolean
  cumulative: Record<number, EvaDetailMetrics>
  monthly: Record<number, EvaDetailMetrics>
  waterfallAccounts?: Record<number, Partial<Record<EvaWaterfallAccountId, { real: number | null; rkap: number | null }>>>
}

export type EvaWaterfallAccountId = 'sales' | 'cogs' | 'gross-profit' | 'selling-expense'
  | 'admin-expense' | 'other-operating-expense' | 'operating-profit' | 'other-income'
  | 'finance-expense' | 'profit-before-tax' | 'depreciation' | 'ebitda'

const EVA_WATERFALL_ROWS: Array<[EvaWaterfallAccountId, number, RegExp]> = [
  ['sales', 7, /PENJUALAN\s+BERSIH/i],
  ['cogs', 8, /BEBAN\s+POKOK\s+PENJUALAN/i],
  ['gross-profit', 9, /LABA\s+KOTOR/i],
  ['selling-expense', 10, /BEBAN\s+PEMASARAN.*PENJUALAN/i],
  ['admin-expense', 11, /BEBAN\s+UMUM.*ADMINISTRASI/i],
  ['other-operating-expense', 12, /BEBAN\s+OPERASI\s+LAINNYA/i],
  ['operating-profit', 13, /LABA\s+OPERASI/i],
  ['other-income', 14, /PENDAPATAN\s+(?:DI\s+)?LUAR\s+USAHA/i],
  ['finance-expense', 15, /BEBAN\s+KEUANGAN/i],
  ['profit-before-tax', 16, /LABA\s+SEBELUM\s+(?:PPH|PAJAK)/i],
  ['depreciation', 17, /PENYUSUTAN.*AMORTISASI/i],
  ['ebitda', 18, /^EBITDA\b/i],
]

function waterfallRow(grid: unknown[][], blockStart: number, offset: number, matcher: RegExp): number | null {
  const label = (index: number) => [0, 1, 2].map((column) => getLm13CellString(grid[index], column)).join(' ').trim()
  const expected = blockStart + offset
  if (matcher.test(label(expected))) return expected
  const matches = Array.from({ length: 20 }, (_, index) => blockStart + index)
    .filter((index) => index < grid.length && matcher.test(label(index)))
  return matches.length === 1 ? matches[0]! : null
}

export interface EvaDetailResult {
  sheetName: string
  commodity: FinanceCommodity
  records: EvaDetailEstateRecord[]
  cumulativeTotals: Record<number, EvaDetailMetrics>
  monthlyTotals: Record<number, EvaDetailMetrics>
}

export interface EvaOperatingRkapAudit {
  values: Map<string, number> | null
  reason: 'verified' | 'missing-plan' | 'invalid-header' | 'invalid-estate' | 'invalid-value' | 'detail-mismatch' | 'total-mismatch'
}

/**
 * Accept an estate RKAP from a snapshot period only when its independent
 * commodity REKAP agrees with the detailed cumulative statement. A copied
 * month title is deliberately not used as a period identifier.
 */
export function auditEvaOperatingRkap(
  grid: unknown[][],
  detail: EvaDetailResult | undefined,
  monthlyPlan: Record<number, number | null> | undefined,
  month: number,
): EvaOperatingRkapAudit {
  const fail = (reason: Exclude<EvaOperatingRkapAudit['reason'], 'verified'>): EvaOperatingRkapAudit => ({ values: null, reason })
  if (!detail || !monthlyPlan || month < 1 || month > 12) return fail('missing-plan')
  let planYtd = 0
  for (let current = 1; current <= month; current++) {
    const value = monthlyPlan[current]
    if (value === null || value === undefined || !Number.isFinite(value)) return fail('missing-plan')
    planYtd += value
  }

  const start = (month - 1) * 20
  const row = grid[start + 13]
  const label = [0, 1, 2].map((column) => getLm13CellString(row, column))
    .find((value) => /LABA\s+OPERASI/i.test(value))
  if (!label || !/^LABA\s+OPERASI$/i.test(label)) return fail('invalid-header')

  const width = Math.max(grid[start + 2]?.length ?? 0, grid[start + 3]?.length ?? 0,
    grid[start + 4]?.length ?? 0, row?.length ?? 0)
  const values = new Map<string, number>()
  const parsedRecords = detail.records.filter((record) => !record.isRegionalConsolidated)
  const parsedByName = new Map(parsedRecords.map((record) => [record.estateName.toUpperCase().replace(/[^A-Z0-9]/g, ''), record]))
  if (parsedByName.size !== parsedRecords.length) return fail('invalid-estate')

  let total = 0
  for (let column = 3; column + 1 < width; column += 4) {
    const name = getLm13CellString(grid[start + 2], column)
    const code = getLm13CellString(grid[start + 3], column)
    const raw = getLm13Cell(row, column + 1)
    if (!name && !code && (raw === null || raw === '')) continue
    if (/REGIONAL\s*5/i.test(name) || code === '7K*') continue
    const key = name.toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (!name || !/^7K\d{2}$/i.test(code) || values.has(key) || !parsedByName.has(key)) return fail('invalid-estate')
    if (getLm13CellString(grid[start + 4], column + 1).toUpperCase() !== 'RKAP') return fail('invalid-header')
    const parsed = parseLm13Number(raw)
    if (parsed.value === null || !Number.isFinite(parsed.value)) return fail('invalid-value')
    // Detail and REKAP both use Rp 000; reconciliation verifies the unit.
    const rupiah = Math.round(parsed.value * 1_000)
    if (parsedByName.get(key)?.cumulative[month]?.operatingProfit.rkap !== rupiah) return fail('detail-mismatch')
    values.set(key, rupiah)
    total += rupiah
  }
  if (!values.size || values.size !== parsedByName.size) return fail('invalid-estate')
  // Each source cell is expressed in Rp 000; allow at most Rp 1,000 per
  // estate for independently rounded source totals.
  if (Math.abs(total - planYtd) > values.size * 1_000) return fail('total-mismatch')
  return { values, reason: 'verified' }
}

export interface EvaDataset {
  snapshot?: EvaFormatOkResult
  realSd?: EvaRealSdResult
  rkap?: EvaRkapResult
  estateGrossProfitRkapByCommodity?: Map<FinanceCommodity, Map<string, Record<number, number | null>>>
  estateNetSalesRkapByCommodity?: Map<FinanceCommodity, Map<string, Record<number, number | null>>>
  estateHppRkapByCommodity?: Map<FinanceCommodity, Map<string, Record<number, number | null>>>
  estateOperatingProfitRkapByCommodity?: Map<FinanceCommodity, Map<string, Record<number, number | null>>>
  estateProfitBeforeTaxRkapByCommodity?: Map<FinanceCommodity, Map<string, Record<number, number | null>>>
  monthlySalesByEstate: Map<string, { real: Record<number, number | null>; rkap: Record<number, number | null> }>
  detailByCommodity: Map<FinanceCommodity, EvaDetailResult>
  statementReal?: EvaStatementObservation[]
  statementRkap?: EvaStatementObservation[]
}

export interface EvaStatementObservation {
  commodity: FinanceCommodity
  estateCode?: string
  estateName?: string
  accountId: string
  amount: number | null
  state: 'available' | 'missing' | 'error' | 'partial'
  source: string
  cell: string
}

const STATEMENT_REAL_ROWS: Array<[string, number, RegExp | null]> = [
  ['aa-export', 4, /EKSPOR/i], ['aa-local', 5, /LOKAL/i], ['aa-biological', 6, /ASET BIOLOGIS/i],
  ['aa', 7, /PENJUALAN BERSIH/i],
  ['bb-opening', 9, /PERSEDIAAN AWAL/i], ['bb-production', 10, /BIAYA PRODUKSI/i],
  ['bb-gi', 11, /GI COST CENTER/i], ['bb-lag', 12, /BIAYA TERTINGGAL/i],
  ['bb-variance', 13, /PRODUCTION VARIANCE/i], ['bb-other', 14, /LAIN/i],
  ['bb-closing', 15, /PERSEDIAAN AKHIR/i], ['bb', 16, /BEBAN POKOK PENJUALAN/i],
  ['dd', 18, null], ['dd-estate', 20, /BEBAN UMUM DAN ADMINISTRASI/i],
  ['dd-office', 21, /BEBAN UMUM DAN ADMINISTRASI/i],
  ['cc', 22, /BEBAN PEMASARAN DAN PENJUALAN/i], ['gg', 23, /BEBAN KEUANGAN/i],
  ['ee', 25, null], ['ee-income', 27, /PENDAPATAN DI LUAR USAHA/i],
  ['ee-expense', 28, /BEBAN OPERASI LAINNYA/i],
  ['ff', 30, null], ['ff-income', 32, /PENDAPATAN DI LUAR USAHA/i],
  ['ff-expense', 33, /BEBAN OPERASI LAINNYA/i],
  ['pbt', 36, /LABA SEBELUM PAJAK/i], ['hh', 37, /DEPRESIASI.*AMORTISASI/i],
]
const STATEMENT_REAL_CODES: Record<string, string> = { aa: 'AA', bb: 'BB', cc: 'CC', dd: 'DD', ee: 'EE', ff: 'FF', gg: 'GG', hh: 'HH' }

/** July is the verified cumulative REAL SD column in each commodity group. */
export function parseEvaStatementReal(grid: unknown[][]): EvaStatementObservation[] {
  const result: EvaStatementObservation[] = []
  const columns: Array<[FinanceCommodity, number]> = [
    ['karet', 11], ['teh', 26], ['robusta', 41], ['arabika', 56], ['edelweis', 71], ['bulk', 86],
  ]
  for (let start = 0; start < grid.length; start++) {
    const estateCode = getLm13CellString(grid[start], 2)
    if (!/^7K\d{2}$/.test(estateCode)) continue
    for (const [commodity, column] of columns) {
      if (parseLm13Number(getLm13Cell(grid[start + 1], column)).value !== 7) continue
      for (const [accountId, offset, label] of STATEMENT_REAL_ROWS) {
        const rowIndex = start + offset
        const sourceCode = STATEMENT_REAL_CODES[accountId]
        const valid = (!sourceCode || getLm13CellString(grid[rowIndex], 2).toUpperCase() === sourceCode)
          && (!label || label.test(getLm13CellString(grid[rowIndex], 3)))
        const raw = getLm13Cell(grid[rowIndex], column)
        const parsed = parseLm13Number(raw)
        result.push({ commodity, estateCode, accountId,
          amount: valid && parsed.value !== null ? Math.round(parsed.value * 1_000) : null,
          state: !valid ? 'error' : parsed.value !== null ? 'available' : parsed.isError ? 'error' : 'missing',
          source: 'REAL SD', cell: realSdCellAudit(raw, rowIndex, column, null).cell })
      }
    }
  }
  return result
}

function statementRkapAccount(label: string, detail: string): string | null {
  if (/^PENJUALAN BERSIH$/.test(label)) return 'aa'
  if (/^BEBAN POKOK PENJUALAN$/.test(label)) return 'bb'
  if (/^PERSEDIAAN AWAL$/.test(label)) return 'bb-opening'
  if (/^BIAYA PRODUKSI$/.test(label)) return 'bb-production'
  if (/^BEBAN PENYUSUTAN DAN AMORTISASI$/.test(label)) return 'bb-depreciation'
  if (/^PERSEDIAAN AKHIR$/.test(label)) return 'bb-closing'
  if (/^LABA KOTOR$/.test(label)) return 'gross'
  if (/^BEBAN PEMASARAN DAN PENJUALAN$/.test(label)) return 'cc'
  if (/^BEBAN UMUM DAN ADMINISTRASI$/.test(label)) return /KANREG|KANDIR/i.test(detail) ? 'dd-office' : 'dd-estate'
  if (/LABA.*USAHA|LABA OPERASIONAL|^LABA OPERASI$/.test(label)) return 'operating'
  if (/LABA.*SEBELUM (?:PAJAK|PPH)/.test(label)) return 'pbt'
  if (/^BEBAN KEUANGAN$/.test(label)) return 'gg'
  return null
}

/** REKAP rows are monthly Rp 000, summed once for January through July. */
export function parseEvaStatementRkap(grid: unknown[][]): EvaStatementObservation[] {
  const result: EvaStatementObservation[] = []
  let commodity: FinanceCommodity | null = null
  let estateName = ''
  for (let index = 0; index < grid.length; index++) {
    const row = grid[index]
    const section = getLm13CellString(row, 2)
    if (/LABA\s*\(RUGI\)\s*KOMODITI/i.test(section)) {
      commodity = evaCommodityFromSheetName(section)
      estateName = getLm13CellString(grid[index + 1], 2)
    }
    if (!commodity) continue
    const isRekap = getLm13CellString(row, 1).toUpperCase() === 'REKAP'
    const label = (getLm13CellString(row, 5) || getLm13CellString(row, 4)).toUpperCase()
    const accountId = statementRkapAccount(label, getLm13CellString(row, 3))
    if (!accountId) continue
    let amount = 0; let observed = 0; let errors = 0
    for (let column = 6; column <= 12; column++) {
      const parsed = parseLm13Number(getLm13Cell(row, column))
      if (parsed.value !== null) { amount += Math.round(parsed.value * 1_000); observed++ }
      else if (parsed.isError) errors++
    }
    result.push({ commodity, ...(isRekap ? {} : { estateName }), accountId, amount: observed ? amount : null,
      state: errors ? 'error' : observed === 7 ? 'available' : observed ? 'partial' : 'missing',
      source: isRekap ? 'RKAP REKAP' : 'RKAP kebun', cell: `G${index + 1}:M${index + 1}` })
  }
  return result
}

/** A verified REAL profit observation at one cumulative reporting cut-off. */
export interface EvaProfitEstateValue {
  estateCode: string
  estateName: string
  grossProfit: number | null // Full IDR
  netSales?: number | null
  hpp?: number | null
  hppSourceSigned?: number | null
  operatingProfit?: number | null
  profitBeforeTax: number | null // Full IDR
  areaHa: number | null
  /** Raw REAL SD account cells, kept independently from accounting reconciliation. */
  sourceCells?: Partial<Record<'netSales' | 'hpp' | 'operatingProfit' | 'profitBeforeTax', {
    cell: string
    raw: string | number | null
    normalized: number | null
    unit: 'RP_000'
    state: 'VALID_NONZERO' | 'VALID_ZERO' | 'MISSING_CELL' | 'SOURCE_ERROR'
    reconciliation?: 'VERIFIED' | 'FAILED' | 'UNRESOLVED'
  }>>
}

export interface EvaProfitCutoff {
  month: number
  commodity: FinanceCommodity
  sourceSheet: string
  status: FinanceDataStatus
  /** Validity of Gross Profit alone; status retains the original combined P&L validation. */
  grossProfitStatus?: FinanceDataStatus
  regionalReal?: Pick<EvaProfitEstateValue, 'grossProfit' | 'profitBeforeTax'>
  records: EvaProfitEstateValue[]
  warnings?: string[]
  grossProfitWarnings?: string[]
}

export function grossProfitCutoffStatus(cutoff: EvaProfitCutoff | null | undefined): FinanceDataStatus {
  return cutoff?.grossProfitStatus ?? cutoff?.status ?? 'unavailable'
}

const PROFIT_COMMODITIES: FinanceCommodity[] = ['karet', 'teh', 'robusta', 'arabika', 'edelweis', 'bulk']

function realSdCellAudit(raw: unknown, rowIndex: number, columnIndex: number, normalized: number | null) {
  const parsed = parseLm13Number(raw)
  let column = columnIndex + 1
  let letters = ''
  while (column > 0) { column--; letters = String.fromCharCode(65 + column % 26) + letters; column = Math.floor(column / 26) }
  return {
    cell: `${letters}${rowIndex + 1}`,
    raw: typeof raw === 'number' || typeof raw === 'string' ? raw : null,
    normalized,
    unit: 'RP_000' as const,
    state: parsed.value === null ? parsed.isError ? 'SOURCE_ERROR' as const : 'MISSING_CELL' as const
      : parsed.value === 0 ? 'VALID_ZERO' as const : 'VALID_NONZERO' as const,
  }
}

function profitFromSource(value: unknown, multiplier: number): number | null {
  const parsed = parseLm13Number(value).value
  return parsed === null ? null : Math.round(parsed * multiplier)
}

/** Reads cumulative blocks by position and verified REAL columns; copied month headings are advisory. */
export function parseEvaProfitDetailCutoffs(grid: unknown[][], sheetName: string): EvaProfitCutoff[] {
  const commodity = evaCommodityFromSheetName(sheetName)
  if (!commodity) return []
  const cutoffs: EvaProfitCutoff[] = []
  let formulaErrorCutoff = false
  for (let month = 1; month <= 8; month++) {
    const start = (month - 1) * 20
    const grossHeader = /^LABA\s+KOTOR$/i.test(getLm13CellString(grid[start + 9], 2))
    const validBlock = !formulaErrorCutoff && grossHeader
      && /^LABA\s+SEBELUM\s+PPH$/i.test(getLm13CellString(grid[start + 16], 2))
    const records: EvaProfitEstateValue[] = []
    let partial = false
    let grossPartial = false
    let formulaError = false
    if (grossHeader) {
      const width = Math.max(grid[start + 2]?.length ?? 0, grid[start + 4]?.length ?? 0)
      const seen = new Set<string>()
      for (let col = 3; col < width; col += 4) {
        const name = getLm13CellString(grid[start + 2], col)
        const code = getLm13CellString(grid[start + 3], col)
        const realLabel = getLm13CellString(grid[start + 4], col)
        if (!name && !code) continue
        if (/REGIONAL\s*5/i.test(name) || code === '7K*') continue
        const canonicalCode = verifiedEvaDetailCode(code, name)
        if (!canonicalCode || realLabel.toUpperCase() !== 'REAL' || seen.has(canonicalCode)) {
          partial = true
          grossPartial = true
          continue
        }
        seen.add(canonicalCode)
        // A broken REAL formula anywhere in this estate's statement invalidates
        // the cut-off and every later block on this commodity sheet.
        if (Array.from({ length: 20 }, (_, offset) => getLm13Cell(grid[start + offset], col))
          .some(isFinanceFormulaError)) formulaError = true
        // The commodity detail cells use Rp 000, as in the existing EVA detail mapper.
        const grossProfit = profitFromSource(getLm13Cell(grid[start + 9], col), 1_000)
        const profitBeforeTax = profitFromSource(getLm13Cell(grid[start + 16], col), 1_000)
        if (grossProfit === null) grossPartial = true
        if (grossProfit === null || profitBeforeTax === null) partial = true
        records.push({ estateCode: canonicalCode, estateName: name, grossProfit, profitBeforeTax, areaHa: null })
      }
    }
    if (formulaError) formulaErrorCutoff = true
    cutoffs.push({
      month, commodity, sourceSheet: sheetName, records,
      status: !validBlock || formulaError || !records.length ? 'unavailable' : partial ? 'partial' : 'complete',
      grossProfitStatus: !grossHeader || !records.length ? 'unavailable' : grossPartial ? 'partial' : 'complete',
      warnings: formulaError ? [`Rumus REAL pada blok ${month} di ${sheetName} bermasalah; periode berikutnya tidak digunakan.`] : undefined,
      grossProfitWarnings: grossPartial ? [`Laba Kotor REAL pada blok ${month} di ${sheetName} belum lengkap.`] : [],
    })
  }
  return cutoffs
}

/** REAL SD stores cumulative Rp 000 by estate, in six 12-column commodity blocks. */
export function parseEvaProfitRealSdCutoffs(grid: unknown[][], detailCutoffs: EvaProfitCutoff[]): EvaProfitCutoff[] {
  const blocks = grid.map((row, start) => ({ row, start }))
    .filter(({ row }) => /^7K\d{2}$/.test(getLm13CellString(row, 2)))
  const byCode = new Map<string, (typeof blocks)[number]>()
  const duplicateCodes = new Set<string>()
  for (const block of blocks) {
    const code = getLm13CellString(block.row, 2)
    if (byCode.has(code)) duplicateCodes.add(code)
    else byCode.set(code, block)
  }
  for (const code of duplicateCodes) byCode.delete(code)
  const columns: Array<[FinanceCommodity, number, RegExp]> = [
    ['karet', 5, /KARET/i], ['teh', 20, /TEH/i],
    ['robusta', 35, /ROBUSTA/i], ['arabika', 50, /ARABIKA/i],
    ['edelweis', 65, /EDEL/i], ['bulk', 80, /BULK/i],
  ]
  // A source estate can have a nonzero correction in one cutoff and an explicit
  // zero in later cutoffs. Keep those later zero snapshots so the monthly
  // difference is observable instead of treating the estate as absent.
  const activeSourceCodes = new Map<FinanceCommodity, Set<string>>()
  for (const [commodity, firstColumn] of columns) {
    const active = new Set<string>()
    for (const block of blocks) {
      const code = getLm13CellString(block.row, 2)
      if (duplicateCodes.has(code)) continue
      if (Array.from({ length: 7 }, (_, index) => firstColumn + index).some((col) =>
        [7, 16, 36].some((offset) => {
          const value = parseLm13Number(getLm13Cell(grid[block.start + offset], col)).value
          return value !== null && value !== 0
        }))) active.add(code)
    }
    activeSourceCodes.set(commodity, active)
  }
  const cutoffs: EvaProfitCutoff[] = []

  for (let month = 1; month <= 7; month++) {
    for (const [commodity, firstColumn, heading] of columns) {
      const expected = detailCutoffs.find((item) => item.month === month && item.commodity === commodity)
      // Estate identity comes from the detail headers, not from the validity of
      // that month's unrelated P&L formulas.
      const knownRecords = [...new Map(detailCutoffs.filter((item) => item.commodity === commodity)
        .flatMap((item) => item.records).map((record) => [record.estateCode, record])).values()]
      const col = firstColumn + month - 1
      const records: EvaProfitEstateValue[] = []
      const usedCodes = new Set<string>()
      const extraNames: string[] = []
      let incomplete = !expected || expected.status !== 'complete' || !blocks.length
      let grossIncomplete = !knownRecords.length || !blocks.length

      function readBlock(block: { row: unknown[]; start: number }, name: string, detailGrossProfit: number | null = null): EvaProfitEstateValue {
        const { start } = block
        const invalidGrossLayout = !heading.test(getLm13CellString(grid[start + 2], col))
          || parseLm13Number(getLm13Cell(grid[start + 1], col)).value !== month
          || !/PENJUALAN\s+BERSIH/i.test(getLm13CellString(grid[start + 7], 3))
          || !/BEBAN\s+POKOK\s+PENJUALAN/i.test(getLm13CellString(grid[start + 16], 3))
        if (invalidGrossLayout) { incomplete = true; grossIncomplete = true }
        if (!/LABA\s+SEBELUM\s+PAJAK/i.test(getLm13CellString(grid[start + 36], 3))) incomplete = true
        const salesRaw = getLm13Cell(grid[start + 7], col)
        const cogsRaw = getLm13Cell(grid[start + 16], col)
        const sales = invalidGrossLayout ? null : parseLm13Number(salesRaw).value
        const cogs = invalidGrossLayout ? null : parseLm13Number(cogsRaw).value
        const pbtRaw = getLm13Cell(grid[start + 36], col)
        const pbt = parseLm13Number(pbtRaw).value
        const operatingRows = Array.from({ length: 19 }, (_, index) => start + 17 + index)
          .filter((rowIndex) => /^(?:LABA\s+(?:(?:\(RUGI\)\s*)?(?:OPERASI|OPERASIONAL|USAHA))|L\/?R\s+USAHA)/i.test(getLm13CellString(grid[rowIndex], 3)))
        const operating = !invalidGrossLayout && operatingRows.length === 1
          ? parseLm13Number(getLm13Cell(grid[operatingRows[0]!], col)).value : null
        const hpp = cogs === null ? null : Math.abs(cogs)
        const netSales = sales === null ? null : Math.round(sales * 1_000)
        const hppAmount = hpp === null ? null : Math.round(hpp * 1_000)
        const hppAudit = realSdCellAudit(cogsRaw, start + 16, col, hppAmount)
        const reconciliation = detailGrossProfit === null || netSales === null || hppAmount === null ? 'UNRESOLVED'
          : Math.abs(netSales - hppAmount - detailGrossProfit) <= 1_000 ? 'VERIFIED' : 'FAILED'
        if (sales === null || cogs === null) { incomplete = true; grossIncomplete = true }
        if (pbt === null) incomplete = true
        return {
          estateCode: getLm13CellString(block.row, 2), estateName: name,
          netSales,
          hpp: hppAmount,
          hppSourceSigned: cogs === null ? null : Math.round(cogs * 1_000),
          operatingProfit: operating === null ? null : Math.round(operating * 1_000),
          grossProfit: sales === null || hpp === null ? null : Math.round((sales - hpp) * 1_000),
          profitBeforeTax: pbt === null ? null : Math.round(pbt * 1_000), areaHa: null,
          sourceCells: {
            netSales: realSdCellAudit(salesRaw, start + 7, col, netSales),
            hpp: { ...hppAudit, reconciliation },
            profitBeforeTax: realSdCellAudit(pbtRaw, start + 36, col, pbt === null ? null : Math.round(pbt * 1_000)),
            ...(operatingRows.length === 1 ? { operatingProfit: realSdCellAudit(
              getLm13Cell(grid[operatingRows[0]!], col), operatingRows[0]!, col,
              operating === null ? null : Math.round(operating * 1_000)) } : {}),
          },
        }
      }

      for (const record of knownRecords) {
        const block = byCode.get(record.estateCode)
        if (!block || usedCodes.has(record.estateCode)) { incomplete = true; grossIncomplete = true; continue }
        usedCodes.add(record.estateCode)
        const matchingDetailGross = expected?.records.find((item) => item.estateCode === record.estateCode)?.grossProfit ?? null
        records.push(readBlock(block, record.estateName, matchingDetailGross))
      }
      // Preserve nonzero REAL SD allocations absent from commodity detail tabs.
      for (const block of blocks) {
        const code = getLm13CellString(block.row, 2)
        if (usedCodes.has(code) || duplicateCodes.has(code)) continue
        if (!activeSourceCodes.get(commodity)?.has(code)) continue
        const sales = parseLm13Number(getLm13Cell(grid[block.start + 7], col)).value
        const cogs = parseLm13Number(getLm13Cell(grid[block.start + 16], col)).value
        const pbt = parseLm13Number(getLm13Cell(grid[block.start + 36], col)).value
        if (sales === null && cogs === null && pbt === null) continue
        const record = readBlock(block, getLm13CellString(block.row, 1).replace(/^Kebun\s+/i, ''))
        records.push(record)
        extraNames.push(record.estateName)
      }
      cutoffs.push({
        month, commodity, sourceSheet: 'REAL SD', records,
        status: !records.length ? 'unavailable' : incomplete ? 'partial' : 'complete',
        grossProfitStatus: !records.length ? 'unavailable' : grossIncomplete ? 'partial' : 'complete',
        warnings: extraNames.length
          ? [`REAL SD memuat alokasi tambahan ${[...new Set(extraNames)].join(', ')} yang tidak ada di detail ${commodity}.`]
          : undefined,
        grossProfitWarnings: extraNames.length
          ? [`REAL SD memuat alokasi tambahan ${[...new Set(extraNames)].join(', ')} yang tidak ada di detail ${commodity}.`]
          : [],
      })
    }
  }
  return cutoffs
}

function snapshotCommodity(heading: string): FinanceCommodity | null {
  if (!/LABA\s+RUGI\s+KOMODITI/i.test(heading)) return null
  if (/RAKYAT|ANEKA\s+KAYU/i.test(heading)) return null
  if (/KOMODITI\s+KARET\b/i.test(heading)) return 'karet'
  if (/KOMODITI\s+TEH\b/i.test(heading)) return 'teh'
  if (/KOMODITI\s+KOPI\s+ROBUSTA\b/i.test(heading)) return 'robusta'
  if (/KOMODITI\s+KOPI\s+ARABIKA\b/i.test(heading)) return 'arabika'
  return evaCommodityFromSheetName(heading)
}

export function parseEvaProfitSnapshotCutoffs(
  grid: unknown[][], sheetName: string, septemberGrid?: unknown[][],
): EvaProfitCutoff[] {
  const isNovember = sheetName === 'FORMAT EVA NOV'
  const expectedMonth = isNovember ? 11 : sheetName === 'FORMAT EVA' ? 8 : sheetName === 'FORMAT EVA SEPT' ? 9 : sheetName === 'FORMAT EVA OKT' ? 10 : 0
  const pbtColumn = isNovember ? 4 : 5
  const unitPattern = expectedMonth === 8 ? /RP\.?\s*0{3}\b/i : /RP\.?\s*JUTA/i
  const multiplier = expectedMonth === 8 ? 1_000 : 1_000_000
  if (!expectedMonth || normalizeMonthName(getLm13CellString(grid[0], 0)) !== expectedMonth
    || !unitPattern.test(getLm13CellString(grid[2], 3))
    || !/LUAS\s*TM/i.test(getLm13CellString(grid[2], 2))
    || !/KOTOR/i.test(getLm13CellString(grid[3], 3))) return []

  const byCommodity = new Map<FinanceCommodity, EvaProfitEstateValue[]>()
  const seen = new Set<string>()
  const partial = new Set<FinanceCommodity>()
  const grossPartial = new Set<FinanceCommodity>()
  const subtotals = new Map<FinanceCommodity, unknown[]>()
  let commodity: FinanceCommodity | null = null
  for (let rowIndex = 0; rowIndex < grid.length; rowIndex++) {
    const row = grid[rowIndex] || []
    const first = getLm13CellString(row, 0)
    if (/LABA\s+RUGI\s+KOMODITI/i.test(first)) {
      const candidate = snapshotCommodity(first)
      const unitHeader = getLm13CellString(grid[rowIndex + 1], 3)
      const areaHeader = getLm13CellString(grid[rowIndex + 1], 2)
      const grossHeader = getLm13CellString(grid[rowIndex + 2], 3)
      const pbtHeader = getLm13CellString(grid[rowIndex + 2], pbtColumn)
      commodity = candidate && unitPattern.test(unitHeader)
        && /LUAS\s*TM/i.test(areaHeader) && /KOTOR/i.test(grossHeader) ? candidate : null
      if (commodity && !/SEBELUM\s+PAJAK/i.test(pbtHeader)) {
        if (isNovember) commodity = null
        else partial.add(commodity)
      }
      continue
    }
    if (isNovember && commodity && /^REGIONAL\s*5$/i.test(first)) {
      subtotals.set(commodity, row)
      commodity = null
      continue
    }
    if (!commodity || !/^\d+$/.test(first)) continue
    const name = getLm13CellString(row, 1)
    if (!name || /REGIONAL\s*5|RAKYAT/i.test(name)) continue
    const estate = resolveEvaEstateInfo(name)
    const key = `${commodity}|${name.trim().toUpperCase()}`
    if (seen.has(key)) {
      partial.add(commodity)
      if (isNovember) grossPartial.add(commodity)
      continue
    }
    seen.add(key)
    const area = parseLm13Number(getLm13Cell(row, 2)).value
    const grossProfit = profitFromSource(getLm13Cell(row, 3), multiplier)
    const profitBeforeTax = profitFromSource(getLm13Cell(row, pbtColumn), multiplier)
    if (grossProfit === null) grossPartial.add(commodity)
    if ((!isNovember && grossProfit === null) || profitBeforeTax === null) partial.add(commodity)
    const list = byCommodity.get(commodity) ?? []
    list.push({ estateCode: estate.code, estateName: name, grossProfit, profitBeforeTax, areaHa: area !== null && area > 0 ? area : null })
    byCommodity.set(commodity, list)
  }
  const baseline = isNovember && septemberGrid ? parseEvaProfitSnapshotCutoffs(septemberGrid, 'FORMAT EVA SEPT') : []
  return PROFIT_COMMODITIES.map((commodity) => {
    const records = byCommodity.get(commodity) ?? []
    if (isNovember) {
      const expected = baseline.find(item => item.commodity === commodity)?.records ?? []
      const identities = (rows: EvaProfitEstateValue[]) => rows.map(row => row.estateName.trim().toUpperCase()).sort().join('|')
      const coverageOk = expected.length > 0 && identities(expected) === identities(records)
      const subtotal = subtotals.get(commodity)
      const regionalReal = {
        grossProfit: profitFromSource(getLm13Cell(subtotal, 3), multiplier),
        profitBeforeTax: profitFromSource(getLm13Cell(subtotal, pbtColumn), multiplier),
      }
      const hasAdjustment = (['grossProfit', 'profitBeforeTax'] as const).some(metric => {
        const total = regionalReal[metric]
        return coverageOk && total !== null && records.every(record => record[metric] !== null)
          && Math.abs(records.reduce((sum, record) => sum + record[metric]!, 0) - total) > Math.ceil((records.length + 1) / 2)
      })
      const grossOk = coverageOk && !grossPartial.has(commodity)
      const pbtOk = coverageOk && !partial.has(commodity)
      const warnings = [
        ...(!coverageOk ? [`EVA November · ${commodity}: cakupan kebun belum cocok dengan September.`] : []),
        ...(regionalReal.grossProfit === null || regionalReal.profitBeforeTax === null
          ? [`EVA November · ${commodity}: subtotal Regional 5 belum lengkap.`] : []),
        ...(hasAdjustment ? [`EVA November · ${commodity}: subtotal Regional 5 mencakup penyesuaian di luar baris kebun.`] : []),
      ]
      return {
        month: expectedMonth, commodity, sourceSheet: sheetName,
        regionalReal,
        records: records.map(record => ({
          ...record,
          grossProfit: grossOk ? record.grossProfit : null,
          profitBeforeTax: pbtOk ? record.profitBeforeTax : null,
        })),
        status: pbtOk ? 'complete' : records.length ? 'partial' : 'unavailable',
        grossProfitStatus: grossOk ? 'complete' : records.length ? 'partial' : 'unavailable',
        warnings, grossProfitWarnings: warnings,
      }
    }
    return {
      month: expectedMonth, commodity, sourceSheet: sheetName, records,
      status: !records.length ? 'unavailable' : partial.has(commodity) ? 'partial' : 'complete',
      grossProfitStatus: !records.length ? 'unavailable' : grossPartial.has(commodity) ? 'partial' : 'complete',
      grossProfitWarnings: [],
    }
  })
}

function emptyEvaDetailMetrics(): EvaDetailMetrics {
  return {
    netSales: { real: null, rkap: null },
    grossProfit: { real: null, rkap: null },
    operatingProfit: { real: null, rkap: null },
    profitBeforeTax: { real: null, rkap: null },
  }
}

function toFullIdr(value: unknown): number | null {
  const parsed = parseLm13Number(value)
  return parsed.value === null ? null : Math.round(parsed.value * 1000)
}

function addMetricValue(current: number | null, next: number | null): number | null {
  if (next === null) return current
  return (current ?? 0) + next
}

function addEvaDetailMetrics(target: EvaDetailMetrics, source: EvaDetailMetrics): void {
  for (const key of ['netSales', 'grossProfit', 'operatingProfit', 'profitBeforeTax'] as const) {
    target[key].real = addMetricValue(target[key].real, source[key].real)
    target[key].rkap = addMetricValue(target[key].rkap, source[key].rkap)
  }
}

function subtractMetricMetrics(current: EvaDetailMetrics, previous: EvaDetailMetrics | undefined): EvaDetailMetrics {
  if (!previous) return current
  const result = emptyEvaDetailMetrics()
  for (const key of ['netSales', 'grossProfit', 'operatingProfit', 'profitBeforeTax'] as const) {
    result[key].real = current[key].real === null || previous[key].real === null
      ? null
      : current[key].real - previous[key].real
    result[key].rkap = current[key].rkap === null || previous[key].rkap === null
      ? null
      : current[key].rkap - previous[key].rkap
  }
  return result
}

function evaCommodityFromSheetName(sheetName: string): FinanceCommodity | null {
  const upper = sheetName.toUpperCase()
  if (upper === 'KARET' || upper.endsWith(' KARET')) return 'karet'
  if (upper === 'TEH' || upper.endsWith(' TEH')) return 'teh'
  if (upper.includes('KOPI ROB')) return 'robusta'
  if (upper.includes('KOPI ARB') || upper.includes('KOPI ARABIKA')) return 'arabika'
  if (upper.includes('KK EDL') || upper.includes('KAKAO EDEL')) return 'edelweis'
  if (upper.includes('KK BLK') || upper.includes('KAKAO BULK')) return 'bulk'
  return null
}

export function evaRkapEstateIdentity(name: string): string {
  // The Teh plan explicitly combines GGB and BNT into the Wonosari estate.
  const normalized = name.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return normalized === 'WONOSARIGGBBNT' ? 'WONOSARI' : normalized
}

function findDetailEstateName(grid: unknown[][], startColumn: number): string {
  for (const rowIndex of [2, 1, 3, 0]) {
    const value = getLm13CellString(grid[rowIndex], startColumn)
    if (value && !/^(REAL|RKAP|%|DELTA|SELISIH)$/i.test(value.trim())) return value
  }
  return ''
}

/** Parses a 12-block EVA commodity sheet (values are cumulative s.d. bulan). */
export function parseEvaDetailSheet(grid: unknown[][], sheetName: string): EvaDetailResult | null {
  const commodity = evaCommodityFromSheetName(sheetName)
  if (!commodity || !grid?.length) return null

  const records: EvaDetailEstateRecord[] = []
  // Google Sheets omits trailing empty cells per row, so the first row may be
  // much narrower than the estate rows below it.
  const gridWidth = grid.reduce((width, row) => Math.max(width, Array.isArray(row) ? row.length : 0), 0)
  for (let startColumn = 3; startColumn + 1 < gridWidth; startColumn += 4) {
    const estateRaw = findDetailEstateName(grid, startColumn)
    if (!estateRaw) continue
    const estateInfo = resolveEvaEstateInfo(estateRaw)
    const cumulative: Record<number, EvaDetailMetrics> = {}
    const monthly: Record<number, EvaDetailMetrics> = {}
    const waterfallAccounts: NonNullable<EvaDetailEstateRecord['waterfallAccounts']> = {}

    for (let month = 1; month <= 12; month++) {
      const blockStart = (month - 1) * 20
      const rows = {
        netSales: waterfallRow(grid, blockStart, 7, /PENJUALAN\s+BERSIH/i),
        grossProfit: waterfallRow(grid, blockStart, 9, /LABA\s+KOTOR/i),
        operatingProfit: waterfallRow(grid, blockStart, 13, /LABA\s+OPERASI/i),
        profitBeforeTax: waterfallRow(grid, blockStart, 16, /LABA\s+SEBELUM\s+(PPH|PAJAK)/i),
      }
      const values = emptyEvaDetailMetrics()
      waterfallAccounts[month] = Object.fromEntries(EVA_WATERFALL_ROWS.map(([id, offset, matcher]) => {
        const index = waterfallRow(grid, blockStart, offset, matcher)
        const sourceRow = index === null ? [] : grid[index] || []
        const real = index === null ? null : toFullIdr(sourceRow[startColumn])
        const rkap = index === null ? null : toFullIdr(sourceRow[startColumn + 1])
        return [id, { real, rkap }]
      }))
      for (const key of Object.keys(rows) as Array<keyof typeof rows>) {
        const row = rows[key] === null ? [] : grid[rows[key]] || []
        values[key].real = toFullIdr(row[startColumn])
        values[key].rkap = toFullIdr(row[startColumn + 1])
      }
      const previous = cumulative[month - 1]
      const monthlyValues = subtractMetricMetrics(values, previous)
      // Net Sales RKAP in the detail statement is already a monthly plan,
      // confirmed against the RKAP REKAP row. Other P&L rows are cumulative.
      monthlyValues.netSales.rkap = values.netSales.rkap
      if (month > 1) {
        values.netSales.rkap = values.netSales.rkap === null || previous?.netSales.rkap == null
          ? null
          : previous.netSales.rkap + values.netSales.rkap
      }
      cumulative[month] = values
      monthly[month] = monthlyValues
    }

    records.push({
      estateCode: estateInfo.code,
      estateName: estateInfo.name,
      isRegionalConsolidated: estateInfo.isRegionalConsolidated,
      cumulative,
      monthly,
      waterfallAccounts,
    })
  }

  const cumulativeTotals: Record<number, EvaDetailMetrics> = {}
  const monthlyTotals: Record<number, EvaDetailMetrics> = {}
  for (let month = 1; month <= 12; month++) {
    cumulativeTotals[month] = emptyEvaDetailMetrics()
    monthlyTotals[month] = emptyEvaDetailMetrics()
    const cumulativeTotal = cumulativeTotals[month]!
    const monthlyTotal = monthlyTotals[month]!
    for (const record of records) {
      if (record.isRegionalConsolidated) continue
      const cumulativeMetrics = record.cumulative[month]
      const monthlyMetrics = record.monthly[month]
      if (!cumulativeMetrics || !monthlyMetrics) continue
      addEvaDetailMetrics(cumulativeTotal, cumulativeMetrics)
      addEvaDetailMetrics(monthlyTotal, monthlyMetrics)
    }
  }

  return { sheetName, commodity, records, cumulativeTotals, monthlyTotals }
}

/**
 * Normalizes month names to month index 1..12
 */
export function normalizeMonthName(name: string): number {
  const clean = name.toLowerCase().trim()
  if (clean.includes('jan')) return 1
  if (clean.includes('feb')) return 2
  if (clean.includes('mar')) return 3
  if (clean.includes('apr')) return 4
  if (clean.includes('mei') || clean.includes('may')) return 5
  if (clean.includes('jun')) return 6
  if (clean.includes('jul')) return 7
  if (clean.includes('agu') || clean.includes('aug')) return 8
  if (clean.includes('sep')) return 9
  if (clean.includes('okt') || clean.includes('oct')) return 10
  if (clean.includes('nop') || clean.includes('nov')) return 11
  if (clean.includes('des') || clean.includes('dec')) return 12
  return 0 // Unknown reporting month must not be treated as September.
}

/**
 * Parses 'FORMAT EVA OKT' or 'FORMAT EVA' executive snapshot sheet
 *
 * Typical layout:
 * Row 1: Month Name (e.g. 'September')
 * Row 4: Header (D: L/R Kotor, E: L/R Operasional, F: L/R sebelum Pajak, G: L/R Kotor, H: L/R Operasional, I: L/R sebelum Pajak)
 * Row 5+: Detail rows with Estate or Commodity names
 */
export function parseEvaFormatOkSheet(grid: unknown[][], sheetName = 'FORMAT EVA OKT'): EvaFormatOkResult {
  if (!grid || grid.length < 5) {
    return {
      sheetName,
      reportingMonth: '',
      records: [],
      regionalConsolidated: null,
      commodityTotals: {},
    }
  }

  // Row 1 or 2 contains reporting month
  const row1Str = getLm13CellString(grid[0], 0) || getLm13CellString(grid[0], 1)
  const reportingMonth = row1Str || ''

  const records: EvaSnapshotRecord[] = []
  let regionalConsolidated: EvaSnapshotRecord | null = null
  const commodityTotals: Record<string, EvaSnapshotRecord> = {}

  const firstSectionTitle = getLm13CellString(grid[1], 0) || getLm13CellString(grid[1], 1)
  let currentCommodity: FinanceCommodity | undefined = snapshotCommodity(firstSectionTitle) ?? undefined
  let excludedSection = /LABA\s+RUGI\s+KOMODITI/i.test(firstSectionTitle) && !currentCommodity

  // Inspect headers around row 3 and 4 to locate metric columns
  // Default expected: D=3, E=4, F=5 (Real) and G=6, H=7, I=8 (RKAP)
  let colGrossReal = 3
  let colOpReal = 4
  let colPbtReal = 5
  let colGrossRkap = 6
  let colOpRkap = 7
  let colPbtRkap = 8

  const subHeaderRow = grid[3] || []
  // The live FORMAT EVA tab labels G:I as per-hectare figures, not RKAP.
  const hasPerHaColumns = grid.slice(0, 4).some((row) =>
    String(row?.[6] || '').toUpperCase().includes('PER HA'))
  for (let c = 0; c < subHeaderRow.length; c++) {
    const txt = String(subHeaderRow[c] || '').toUpperCase()
    if (txt.includes('KOTOR') && c < 6) colGrossReal = c
    if (txt.includes('OPERASIONAL') && c < 6) colOpReal = c
    if (txt.includes('PAJAK') && c < 6) colPbtReal = c
    if (txt.includes('KOTOR') && c >= 6) colGrossRkap = c
    if (txt.includes('OPERASIONAL') && c >= 6) colOpRkap = c
    if (txt.includes('PAJAK') && c >= 6) colPbtRkap = c
  }
  // August FORMAT EVA declares Rp 000; September and October declare Rp Juta.
  // Read the declared unit instead of applying the latter scale to every tab.
  const realUnitHeader = getLm13CellString(grid[2], colGrossReal)
  const realMultiplier = /RP\.?\s*0{3}\b/i.test(realUnitHeader) ? 1_000 : 1_000_000

  // Scan rows 4 onwards
  for (let r = 4; r < grid.length; r++) {
    const row = grid[r]
    if (!row || row.length === 0) continue

    const colA = getLm13CellString(row, 0)
    const colB = getLm13CellString(row, 1)
    const label = colB || colA
    if (!label) continue

    const upperLabel = label.toUpperCase().trim()

    // Snapshot sections are titled "Laba Rugi Komoditi ... per Kebun".
    // Reset the scope on every title so excluded or unknown sections cannot
    // inherit the preceding commodity.
    const sectionTitle = [colA, colB].find((value) => /LABA\s+RUGI\s+KOMODITI/i.test(value))
    if (sectionTitle) {
      currentCommodity = snapshotCommodity(sectionTitle) ?? undefined
      excludedSection = !currentCommodity
      continue
    }
    if (/RAKYAT|ANEKA\s+KAYU/i.test(upperLabel)) {
      currentCommodity = undefined
      excludedSection = true
      continue
    }

    // Detect commodity category header (e.g. KARET, TEH, KOPI ARABIKA, etc.)
    if (upperLabel === 'KARET') { currentCommodity = 'karet'; excludedSection = false; continue }
    if (upperLabel === 'TEH') { currentCommodity = 'teh'; excludedSection = false; continue }
    if (upperLabel.includes('ARABIKA')) { currentCommodity = 'arabika'; excludedSection = false; continue }
    if (upperLabel.includes('ROBUSTA')) { currentCommodity = 'robusta'; excludedSection = false; continue }
    if (upperLabel.includes('EDEL')) { currentCommodity = 'edelweis'; excludedSection = false; continue }
    if (upperLabel.includes('BULK')) { currentCommodity = 'bulk'; excludedSection = false; continue }
    if (excludedSection) continue

    // Normalize using the unit declared above the REAL columns.
    function parseProfit(colIdx: number): number | null {
      const p = parseLm13Number(getLm13Cell(row, colIdx))
      if (p.value === null) return null
      return Math.round(p.value * realMultiplier)
    }

    const luasTm = parseLm13Number(getLm13Cell(row, 2)).value
    const grossReal = parseProfit(colGrossReal)
    const opReal = parseProfit(colOpReal)
    const pbtReal = parseProfit(colPbtReal)

    const grossRkap = hasPerHaColumns ? null : parseProfit(colGrossRkap)
    const opRkap = hasPerHaColumns ? null : parseProfit(colOpRkap)
    const pbtRkap = hasPerHaColumns ? null : parseProfit(colPbtRkap)

    const estateInfo = resolveEvaEstateInfo(label)
    const record: EvaSnapshotRecord = {
      estateCode: estateInfo.code,
      estateName: estateInfo.name,
      commodity: currentCommodity,
      isRegionalConsolidated: estateInfo.isRegionalConsolidated,
      luasTmHa: luasTm,
      real: {
        grossProfit: grossReal,
        operatingProfit: opReal,
        profitBeforeTax: pbtReal,
      },
      rkap: {
        grossProfit: grossRkap,
        operatingProfit: opRkap,
        profitBeforeTax: pbtRkap,
      },
      status: grossReal !== null || opReal !== null ? 'complete' : 'unavailable',
    }

    if (estateInfo.isRegionalConsolidated) {
      regionalConsolidated = record
    } else if (upperLabel.startsWith('TOTAL') || upperLabel.startsWith('JUMLAH')) {
      const commKey = currentCommodity || 'all'
      commodityTotals[commKey] = record
    } else {
      records.push(record)
    }
  }

  return {
    sheetName,
    reportingMonth,
    records,
    regionalConsolidated,
    commodityTotals,
  }
}

/**
 * Parses a flat 'REAL SD' Account AA table when present.
 * The live workbook uses estate blocks with six commodity groups and
 * cumulative values. Those cells must not be mistaken for flat monthly rows;
 * the validated commodity detail sheets supply the current dashboard values.
 */
export function parseEvaRealSdSheet(grid: unknown[][]): EvaRealSdResult {
  const sheetName = 'REAL SD'
  if (!grid || grid.length < 2) {
    return { sheetName, accountRecords: [], monthlyNetSalesReal: {} }
  }
  if (grid.some((row) =>
    String(row?.[5] || '').trim().toUpperCase() === 'KARET' &&
    String(row?.[20] || '').trim().toUpperCase() === 'TEH')) {
    return { sheetName, accountRecords: [], monthlyNetSalesReal: {}, isCommodityCumulativeLayout: true }
  }

  const accountRecords: EvaMonthlySalesRecord[] = []
  const monthlyNetSalesReal: Record<number, number | null> = {}

  // Initialize monthly sums for months 1..12
  for (let m = 1; m <= 12; m++) {
    monthlyNetSalesReal[m] = null
  }

  // Check columns F:Q (indexes 5..16)
  for (let r = 1; r < grid.length; r++) {
    const row = grid[r]
    if (!row) continue

    const colA = getLm13CellString(row, 0)
    const colB = getLm13CellString(row, 1)
    const colC = getLm13CellString(row, 2)
    const colD = getLm13CellString(row, 3)

    // Check account code (e.g. AA)
    const accountCode = colC || colB || colA
    const isAccountAA = accountCode.toUpperCase().trim() === 'AA' || colD.toUpperCase().includes('PENJUALAN')

    if (!isAccountAA) continue

    const estateRaw = colA || colB || 'EST'
    const estateInfo = resolveEvaEstateInfo(estateRaw)

    const monthlySales: Record<number, number | null> = {}
    // Columns F..Q (indexes 5..16) = Jan..Dec
    for (let m = 1; m <= 12; m++) {
      const colIdx = 4 + m // Month 1 (Jan) is at index 5 (Col F)
      const parsed = parseLm13Number(getLm13Cell(row, colIdx))
      // Values in REAL SD are typically in Rp. 000 -> convert to Full IDR (* 1000)
      const valIdr = parsed.value !== null ? Math.round(parsed.value * 1000) : null
      monthlySales[m] = valIdr

      // Accumulate into non-regional total
      if (!estateInfo.isRegionalConsolidated && valIdr !== null) {
        monthlyNetSalesReal[m] = (monthlyNetSalesReal[m] || 0) + valIdr
      }
    }

    accountRecords.push({
      estateCode: estateInfo.code,
      estateName: estateInfo.name,
      accountCode: 'AA',
      description: 'Penjualan Bersih',
      monthlySales,
      isRegionalConsolidated: estateInfo.isRegionalConsolidated,
    })
  }

  return {
    sheetName,
    accountRecords,
    monthlyNetSalesReal,
  }
}

/**
 * Parses the RKAP sheet's monthly REKAP budgets and estate sales details.
 * Columns G:R represent months Jan..Dec, Column S represents annual value
 */
export function parseEvaRkapSheet(grid: unknown[][]): EvaRkapResult {
  const sheetName = 'RKAP'
  if (!grid || grid.length < 2) {
    return { sheetName, accountRecords: [], monthlyNetSalesRkap: {}, annualNetSalesRkap: null }
  }

  // The live workbook has six vertical commodity REKAP sections. Each row's
  // G:R cells are monthly plans; a dash is unavailable, whereas numeric 0 is 0.
  if (grid.some((row) => /LABA\s*\(RUGI\)\s*KOMODITI/i.test(String(row?.[2] || '')))) {
    const monthlyNetSalesByCommodity = new Map<FinanceCommodity, Record<number, number | null>>()
    const monthlyNetSalesByEstateCommodity = new Map<FinanceCommodity, Map<string, Record<number, number | null>>>()
    const monthlyOperatingProfitByCommodity = new Map<FinanceCommodity, Record<number, number | null>>()
    const monthlyGrossProfitByCommodity = new Map<FinanceCommodity, Record<number, number | null>>()
    const monthlyGrossProfitByEstateCommodity = new Map<FinanceCommodity, Map<string, Record<number, number | null>>>()
    const monthlyHppByEstateCommodity = new Map<FinanceCommodity, Map<string, Record<number, number | null>>>()
    const monthlyOperatingProfitByEstateCommodity = new Map<FinanceCommodity, Map<string, Record<number, number | null>>>()
    const monthlyProfitBeforeTaxByCommodity = new Map<FinanceCommodity, Record<number, number | null>>()
    const monthlyProfitBeforeTaxByEstateCommodity = new Map<FinanceCommodity, Map<string, Record<number, number | null>>>()
    const matrixReportingGroups = new Map<FinanceCommodity, Map<string, { label: string; estateCodes: string[] }>>()
    const duplicateEstateKeys = new Map<typeof monthlyGrossProfitByEstateCommodity, Map<FinanceCommodity, Set<string>>>()
    const monthlyBppByCommodity = new Map<FinanceCommodity, Record<number, number | null>>()
    const monthlyNetSalesRkap: Record<number, number | null> = {}
    let annualNetSalesRkap: number | null = null
    let currentCommodity: FinanceCommodity | null = null
    let currentEstate = ''
    for (let rowIndex = 0; rowIndex < grid.length; rowIndex++) {
      const row = grid[rowIndex]
      const section = String(row?.[2] || '')
      if (/LABA\s*\(RUGI\)\s*KOMODITI/i.test(section)) {
        currentCommodity = evaCommodityFromSheetName(section)
        currentEstate = getLm13CellString(grid[rowIndex + 1], 2)
        const grouped = /^(.+?)\s*\(([^)]+)\)\s*$/.exec(currentEstate)
        if (currentCommodity && grouped) {
          const names = [grouped[1]!, ...grouped[2]!.split('+').map((part) => part.trim())]
          const codes = names.map((name) => resolveEvaEstateInfo(name).code)
          if (names.length > 1 && codes.every((code) => /^7K\d{2}$/.test(code))
            && new Set(codes).size === codes.length) {
            const groups = matrixReportingGroups.get(currentCommodity) ?? new Map()
            groups.set(evaRkapEstateIdentity(currentEstate), { label: currentEstate, estateCodes: codes })
            matrixReportingGroups.set(currentCommodity, groups)
          }
        }
      }
      if (!currentCommodity) continue
      const label = String(row?.[5] || row?.[4] || row?.[2] || '').trim().toUpperCase()
      const isRekap = String(row?.[1] || '').trim().toUpperCase() === 'REKAP'
      const estatePlans = label === 'PENJUALAN BERSIH' ? monthlyNetSalesByEstateCommodity
        : label === 'BEBAN POKOK PENJUALAN' ? monthlyHppByEstateCommodity
        : label === 'LABA KOTOR' ? monthlyGrossProfitByEstateCommodity
        : /LABA\s*\(RUGI\)\s*USAHA|LABA OPERASIONAL|^LABA OPERASI$/.test(label) ? monthlyOperatingProfitByEstateCommodity
        : /^LABA\s*\(RUGI\)\s*SEBELUM PAJAK$|^LABA SEBELUM PPH$/.test(label)
          ? monthlyProfitBeforeTaxByEstateCommodity : null
      if (!isRekap && estatePlans && currentEstate && !/^KORPORAT$|^\.+$/.test(currentEstate.toUpperCase())) {
        const key = evaRkapEstateIdentity(currentEstate)
        const values: Record<number, number | null> = {}
        for (let month = 1; month <= 12; month++) {
          const parsed = parseLm13Number(row?.[5 + month])
          values[month] = parsed.value === null ? null : Math.round(parsed.value * 1_000)
        }
        const estates = estatePlans.get(currentCommodity) ?? new Map<string, Record<number, number | null>>()
        const duplicateByCommodity = duplicateEstateKeys.get(estatePlans) ?? new Map<FinanceCommodity, Set<string>>()
        const duplicates = duplicateByCommodity.get(currentCommodity) ?? new Set<string>()
        if (estates.has(key) || duplicates.has(key)) {
          estates.delete(key)
          duplicates.add(key)
        } else estates.set(key, values)
        estatePlans.set(currentCommodity, estates)
        duplicateByCommodity.set(currentCommodity, duplicates)
        duplicateEstateKeys.set(estatePlans, duplicateByCommodity)
      }
      if (!isRekap) continue
      let target: Map<FinanceCommodity, Record<number, number | null>> | null = null
      if (label === 'PENJUALAN BERSIH') target = monthlyNetSalesByCommodity
      else if (label === 'BEBAN POKOK PENJUALAN') target = monthlyBppByCommodity
      else if (/^LABA KOTOR$/.test(label)) target = monthlyGrossProfitByCommodity
      else if (/^LABA\s*\(RUGI\)\s*SEBELUM PAJAK$|^LABA SEBELUM PPH$/.test(label)) target = monthlyProfitBeforeTaxByCommodity
      else if (/LABA\s*\(RUGI\)\s*USAHA|LABA OPERASIONAL|^LABA OPERASI$/.test(label)) target = monthlyOperatingProfitByCommodity
      if (!target) continue
      const values: Record<number, number | null> = {}
      for (let month = 1; month <= 12; month++) {
        const parsed = parseLm13Number(row?.[5 + month])
        values[month] = parsed.value === null ? null : Math.round(parsed.value * 1000)
      }
      target.set(currentCommodity, values)
      if (target === monthlyNetSalesByCommodity) {
        const annual = parseLm13Number(row?.[18]).value
        annualNetSalesRkap = addMetricValue(annualNetSalesRkap, annual === null ? null : Math.round(annual * 1000))
      }
    }
    // The live REKAP stores BPP as a signed expense amount: gross profit is
    // sales minus BPP. Keep the labeled gross-profit cell whenever it exists.
    for (const [commodity, sales] of monthlyNetSalesByCommodity) {
      const bpp = monthlyBppByCommodity.get(commodity)
      if (!bpp) continue
      const gross = monthlyGrossProfitByCommodity.get(commodity) ?? {}
      for (let month = 1; month <= 12; month++) {
        if (gross[month] !== null && gross[month] !== undefined) continue
        const salesValue = sales[month]
        const bppValue = bpp[month]
        if (salesValue !== null && salesValue !== undefined && bppValue !== null && bppValue !== undefined) {
          gross[month] = salesValue - bppValue
        }
      }
      monthlyGrossProfitByCommodity.set(commodity, gross)
    }
    const clonePlans = (plans: Map<FinanceCommodity, Map<string, Record<number, number | null>>>) =>
      new Map([...plans].map(([commodity, estates]) => [commodity,
        new Map([...estates].map(([name, months]) => [name, { ...months }]))]))
    const matrixEstatePlans = {
      netSales: clonePlans(monthlyNetSalesByEstateCommodity),
      hpp: clonePlans(monthlyHppByEstateCommodity),
      grossProfit: clonePlans(monthlyGrossProfitByEstateCommodity),
      operatingProfit: clonePlans(monthlyOperatingProfitByEstateCommodity),
      profitBeforeTax: clonePlans(monthlyProfitBeforeTaxByEstateCommodity),
    }
    const matrixRekapMatches: NonNullable<EvaRkapResult['matrixRekapMatches']> = {}
    // The estate sections and REKAP are both monthly Rp 000. Validate each
    // month independently, allowing the source's per-estate rounding only.
    for (const [metric, estatePlans, commodityPlans] of [
      ['netSales', monthlyNetSalesByEstateCommodity, monthlyNetSalesByCommodity],
      ['hpp', monthlyHppByEstateCommodity, monthlyBppByCommodity],
      ['grossProfit', monthlyGrossProfitByEstateCommodity, monthlyGrossProfitByCommodity],
      ['operatingProfit', monthlyOperatingProfitByEstateCommodity, monthlyOperatingProfitByCommodity],
      ['profitBeforeTax', monthlyProfitBeforeTaxByEstateCommodity, monthlyProfitBeforeTaxByCommodity],
    ] as const) {
      const matches = new Map<FinanceCommodity, Record<number, boolean>>()
      matrixRekapMatches[metric] = matches
      for (const [commodity, estates] of estatePlans) {
        const rekap = commodityPlans.get(commodity)
        const months: Record<number, boolean> = {}
        matches.set(commodity, months)
        for (let month = 1; month <= 12; month++) {
          const values = [...estates.values()].map((plan) => plan[month]).filter((value): value is number => value !== null && Number.isFinite(value))
          const target = rekap?.[month]
          const matched = target !== null && target !== undefined && values.length > 0
            && Math.abs(values.reduce((sum, value) => sum + value, 0) - target) <= values.length * 1_000
          months[month] = matched
          if (matched) continue
          for (const plan of estates.values()) plan[month] = null
        }
      }
    }
    for (let month = 1; month <= 12; month++) {
      monthlyNetSalesRkap[month] = null
      for (const values of monthlyNetSalesByCommodity.values()) {
        monthlyNetSalesRkap[month] = addMetricValue(monthlyNetSalesRkap[month] ?? null, values[month] ?? null)
      }
    }
    return {
      sheetName,
      accountRecords: [],
      monthlyNetSalesRkap,
      annualNetSalesRkap,
      monthlyNetSalesByCommodity,
      monthlyNetSalesByEstateCommodity,
      monthlyHppByCommodity: monthlyBppByCommodity,
      monthlyHppByEstateCommodity,
      monthlyOperatingProfitByCommodity,
      monthlyGrossProfitByCommodity,
      monthlyGrossProfitByEstateCommodity,
      monthlyOperatingProfitByEstateCommodity,
      monthlyProfitBeforeTaxByCommodity,
      monthlyProfitBeforeTaxByEstateCommodity,
      matrixEstatePlans,
      matrixRekapMatches,
      matrixReportingGroups,
    }
  }

  const accountRecords: EvaMonthlySalesRecord[] = []
  const monthlyNetSalesRkap: Record<number, number | null> = {}
  let annualNetSalesRkap: number | null = null

  for (let m = 1; m <= 12; m++) {
    monthlyNetSalesRkap[m] = null
  }

  for (let r = 1; r < grid.length; r++) {
    const row = grid[r]
    if (!row) continue

    const colA = getLm13CellString(row, 0)
    const colB = getLm13CellString(row, 1)
    const colC = getLm13CellString(row, 2)
    const colD = getLm13CellString(row, 3)
    const colE = getLm13CellString(row, 4)
    const colF = getLm13CellString(row, 5) // Description column

    const desc = (colF || colE || colD || '').toUpperCase()
    const isSales = desc.includes('PENJUALAN') || colC.toUpperCase() === 'AA'

    if (!isSales) continue

    const estateRaw = colA || colB || 'EST'
    const estateInfo = resolveEvaEstateInfo(estateRaw)

    const monthlySales: Record<number, number | null> = {}
    // Columns G..R (indexes 6..17) = Jan..Dec
    for (let m = 1; m <= 12; m++) {
      const colIdx = 5 + m // Month 1 (Jan) is at index 6 (Col G)
      const parsed = parseLm13Number(getLm13Cell(row, colIdx))
      // Values in RKAP are in Rp. 000 -> convert to Full IDR (* 1000)
      const valIdr = parsed.value !== null ? Math.round(parsed.value * 1000) : null
      monthlySales[m] = valIdr

      if (!estateInfo.isRegionalConsolidated && valIdr !== null) {
        monthlyNetSalesRkap[m] = (monthlyNetSalesRkap[m] || 0) + valIdr
      }
    }

    // Col S (index 18) = Annual
    const parsedAnnual = parseLm13Number(getLm13Cell(row, 18))
    const annualIdr = parsedAnnual.value !== null ? Math.round(parsedAnnual.value * 1000) : null
    if (!estateInfo.isRegionalConsolidated && annualIdr !== null) {
      annualNetSalesRkap = (annualNetSalesRkap || 0) + annualIdr
    }

    accountRecords.push({
      estateCode: estateInfo.code,
      estateName: estateInfo.name,
      accountCode: 'AA',
      description: 'Penjualan Bersih RKAP',
      monthlySales,
      annualTotal: annualIdr,
      isRegionalConsolidated: estateInfo.isRegionalConsolidated,
    })
  }

  return {
    sheetName,
    accountRecords,
    monthlyNetSalesRkap,
    annualNetSalesRkap,
  }
}

/**
 * Combines parsed EVA sheets into canonical EVA dataset
 */
export function combineEvaData(
  snapshotGrid?: unknown[][],
  realSdGrid?: unknown[][],
  rkapGrid?: unknown[][],
  detailGrids: Record<string, unknown[][]> = {}
): EvaDataset {
  const snapshot = snapshotGrid ? parseEvaFormatOkSheet(snapshotGrid) : undefined
  const realSd = realSdGrid ? parseEvaRealSdSheet(realSdGrid) : undefined
  const rkap = rkapGrid ? parseEvaRkapSheet(rkapGrid) : undefined

  const monthlySalesByEstate = new Map<
    string,
    { real: Record<number, number | null>; rkap: Record<number, number | null> }
  >()
  const detailByCommodity = new Map<FinanceCommodity, EvaDetailResult>()

  for (const [sheetName, grid] of Object.entries(detailGrids)) {
    const detail = parseEvaDetailSheet(grid, sheetName)
    if (detail) detailByCommodity.set(detail.commodity, detail)
  }

  if (realSd) {
    for (const rec of realSd.accountRecords) {
      if (!monthlySalesByEstate.has(rec.estateCode)) {
        monthlySalesByEstate.set(rec.estateCode, { real: {}, rkap: {} })
      }
      monthlySalesByEstate.get(rec.estateCode)!.real = rec.monthlySales
    }
  }

  if (rkap) {
    for (const rec of rkap.accountRecords) {
      if (!monthlySalesByEstate.has(rec.estateCode)) {
        monthlySalesByEstate.set(rec.estateCode, { real: {}, rkap: {} })
      }
      monthlySalesByEstate.get(rec.estateCode)!.rkap = rec.monthlySales
    }
  }

  return {
    snapshot,
    realSd,
    rkap,
    estateGrossProfitRkapByCommodity: rkap?.monthlyGrossProfitByEstateCommodity,
    estateNetSalesRkapByCommodity: rkap?.monthlyNetSalesByEstateCommodity,
    estateHppRkapByCommodity: rkap?.monthlyHppByEstateCommodity,
    estateOperatingProfitRkapByCommodity: rkap?.monthlyOperatingProfitByEstateCommodity,
    estateProfitBeforeTaxRkapByCommodity: rkap?.monthlyProfitBeforeTaxByEstateCommodity,
    monthlySalesByEstate,
    detailByCommodity,
    statementReal: realSdGrid ? parseEvaStatementReal(realSdGrid) : undefined,
    statementRkap: rkapGrid ? parseEvaStatementRkap(rkapGrid) : undefined,
  }
}
