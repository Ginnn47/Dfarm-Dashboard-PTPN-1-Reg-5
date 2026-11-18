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
  monthlyOperatingProfitByCommodity?: Map<FinanceCommodity, Record<number, number | null>>
  monthlyGrossProfitByCommodity?: Map<FinanceCommodity, Record<number, number | null>>
  monthlyProfitBeforeTaxByCommodity?: Map<FinanceCommodity, Record<number, number | null>>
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
  monthlySalesByEstate: Map<string, { real: Record<number, number | null>; rkap: Record<number, number | null> }>
  detailByCommodity: Map<FinanceCommodity, EvaDetailResult>
}

/** A verified REAL profit observation at one cumulative reporting cut-off. */
export interface EvaProfitEstateValue {
  estateCode: string
  estateName: string
  grossProfit: number | null // Full IDR
  profitBeforeTax: number | null // Full IDR
  areaHa: number | null
}

export interface EvaProfitCutoff {
  month: number
  commodity: FinanceCommodity
  sourceSheet: string
  status: FinanceDataStatus
  records: EvaProfitEstateValue[]
  warnings?: string[]
}

const PROFIT_COMMODITIES: FinanceCommodity[] = ['karet', 'teh', 'robusta', 'arabika', 'edelweis', 'bulk']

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
    const validBlock = !formulaErrorCutoff
      && /^LABA\s+KOTOR$/i.test(getLm13CellString(grid[start + 9], 2))
      && /^LABA\s+SEBELUM\s+PPH$/i.test(getLm13CellString(grid[start + 16], 2))
    const records: EvaProfitEstateValue[] = []
    let partial = false
    let formulaError = false
    if (validBlock) {
      const width = Math.max(grid[start + 2]?.length ?? 0, grid[start + 4]?.length ?? 0)
      const seen = new Set<string>()
      for (let col = 3; col < width; col += 4) {
        const name = getLm13CellString(grid[start + 2], col)
        const code = getLm13CellString(grid[start + 3], col)
        const realLabel = getLm13CellString(grid[start + 4], col)
        if (!name && !code) continue
        if (/REGIONAL\s*5/i.test(name) || code === '7K*') continue
        if (!/^7K\d{2}$/i.test(code) || realLabel.toUpperCase() !== 'REAL' || seen.has(code)) {
          partial = true
          continue
        }
        seen.add(code)
        // A broken REAL formula anywhere in this estate's statement invalidates
        // the cut-off and every later block on this commodity sheet.
        if (Array.from({ length: 20 }, (_, offset) => getLm13Cell(grid[start + offset], col))
          .some(isFinanceFormulaError)) formulaError = true
        // The commodity detail cells use Rp 000, as in the existing EVA detail mapper.
        const grossProfit = profitFromSource(getLm13Cell(grid[start + 9], col), 1_000)
        const profitBeforeTax = profitFromSource(getLm13Cell(grid[start + 16], col), 1_000)
        if (grossProfit === null || profitBeforeTax === null) partial = true
        records.push({ estateCode: code, estateName: name, grossProfit, profitBeforeTax, areaHa: null })
      }
    }
    if (formulaError) formulaErrorCutoff = true
    cutoffs.push({
      month, commodity, sourceSheet: sheetName, records: formulaError ? [] : records,
      status: !validBlock || formulaError || !records.length ? 'unavailable' : partial ? 'partial' : 'complete',
      warnings: formulaError ? [`Rumus REAL pada blok ${month} di ${sheetName} bermasalah; periode berikutnya tidak digunakan.`] : undefined,
    })
  }
  return cutoffs
}

/** REAL SD stores cumulative Rp 000 by estate, in six 12-column commodity blocks. */
export function parseEvaProfitRealSdCutoffs(grid: unknown[][], detailCutoffs: EvaProfitCutoff[]): EvaProfitCutoff[] {
  const blocks = grid.map((row, start) => ({ row, start }))
    .filter(({ row }) => /^7K\d{2}$/.test(getLm13CellString(row, 2)))
  const byCode = new Map(blocks.map((block) => [getLm13CellString(block.row, 2), block]))
  const columns: Array<[FinanceCommodity, number, RegExp]> = [
    ['karet', 5, /KARET/i], ['teh', 20, /TEH/i],
    ['robusta', 35, /ROBUSTA/i], ['arabika', 50, /ARABIKA/i],
    ['edelweis', 65, /EDEL/i], ['bulk', 80, /BULK/i],
  ]
  const cutoffs: EvaProfitCutoff[] = []

  for (let month = 1; month <= 7; month++) {
    for (const [commodity, firstColumn, heading] of columns) {
      const expected = detailCutoffs.find((item) => item.month === month && item.commodity === commodity)
      const col = firstColumn + month - 1
      const records: EvaProfitEstateValue[] = []
      const usedCodes = new Set<string>()
      const extraNames: string[] = []
      let incomplete = !expected || expected.status !== 'complete' || !blocks.length

      function readBlock(block: { row: unknown[]; start: number }, name: string): EvaProfitEstateValue {
        const { start } = block
        if (!heading.test(getLm13CellString(grid[start + 2], col))
          || parseLm13Number(getLm13Cell(grid[start + 1], col)).value !== month
          || !/PENJUALAN\s+BERSIH/i.test(getLm13CellString(grid[start + 7], 3))
          || !/BEBAN\s+POKOK\s+PENJUALAN/i.test(getLm13CellString(grid[start + 16], 3))
          || !/LABA\s+SEBELUM\s+PAJAK/i.test(getLm13CellString(grid[start + 36], 3))) incomplete = true
        const sales = parseLm13Number(getLm13Cell(grid[start + 7], col)).value
        const cogs = parseLm13Number(getLm13Cell(grid[start + 16], col)).value
        const pbt = parseLm13Number(getLm13Cell(grid[start + 36], col)).value
        if (sales === null || cogs === null || pbt === null) incomplete = true
        return {
          estateCode: getLm13CellString(block.row, 2), estateName: name,
          grossProfit: sales === null || cogs === null ? null : Math.round((sales - cogs) * 1_000),
          profitBeforeTax: pbt === null ? null : Math.round(pbt * 1_000), areaHa: null,
        }
      }

      for (const record of expected?.records ?? []) {
        const block = byCode.get(record.estateCode)
        if (!block || usedCodes.has(record.estateCode)) { incomplete = true; continue }
        usedCodes.add(record.estateCode)
        records.push(readBlock(block, record.estateName))
      }
      // Preserve nonzero REAL SD allocations absent from commodity detail tabs.
      for (const block of blocks) {
        const code = getLm13CellString(block.row, 2)
        if (usedCodes.has(code)) continue
        const sales = parseLm13Number(getLm13Cell(grid[block.start + 7], col)).value
        const cogs = parseLm13Number(getLm13Cell(grid[block.start + 16], col)).value
        const pbt = parseLm13Number(getLm13Cell(grid[block.start + 36], col)).value
        if ((!sales && !cogs && !pbt) || (sales === null && cogs === null && pbt === null)) continue
        const record = readBlock(block, getLm13CellString(block.row, 1).replace(/^Kebun\s+/i, ''))
        records.push(record)
        extraNames.push(record.estateName)
      }
      cutoffs.push({
        month, commodity, sourceSheet: 'REAL SD', records,
        status: !records.length ? 'unavailable' : incomplete ? 'partial' : 'complete',
        warnings: extraNames.length
          ? [`REAL SD memuat alokasi tambahan ${[...new Set(extraNames)].join(', ')} yang tidak ada di detail ${commodity}.`]
          : undefined,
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

/** Snapshot D/F are REAL, using the unit declared in each section; C is matching TM area. */
export function parseEvaProfitSnapshotCutoffs(grid: unknown[][], sheetName: string): EvaProfitCutoff[] {
  const expectedMonth = sheetName === 'FORMAT EVA' ? 8 : sheetName === 'FORMAT EVA SEPT' ? 9 : sheetName === 'FORMAT EVA OKT' ? 10 : 0
  const unitPattern = expectedMonth === 8 ? /RP\.?\s*0{3}\b/i : /RP\.?\s*JUTA/i
  const multiplier = expectedMonth === 8 ? 1_000 : 1_000_000
  if (!expectedMonth || normalizeMonthName(getLm13CellString(grid[0], 0)) !== expectedMonth
    || !unitPattern.test(getLm13CellString(grid[2], 3))
    || !/LUAS\s*TM/i.test(getLm13CellString(grid[2], 2))
    || !/KOTOR/i.test(getLm13CellString(grid[3], 3))
    || !/SEBELUM\s+PAJAK/i.test(getLm13CellString(grid[3], 5))) return []

  const byCommodity = new Map<FinanceCommodity, EvaProfitEstateValue[]>()
  const seen = new Set<string>()
  const partial = new Set<FinanceCommodity>()
  let commodity: FinanceCommodity | null = null
  for (let rowIndex = 0; rowIndex < grid.length; rowIndex++) {
    const row = grid[rowIndex] || []
    const first = getLm13CellString(row, 0)
    if (/LABA\s+RUGI\s+KOMODITI/i.test(first)) {
      const candidate = snapshotCommodity(first)
      const unitHeader = getLm13CellString(grid[rowIndex + 1], 3)
      const areaHeader = getLm13CellString(grid[rowIndex + 1], 2)
      const grossHeader = getLm13CellString(grid[rowIndex + 2], 3)
      const pbtHeader = getLm13CellString(grid[rowIndex + 2], 5)
      commodity = candidate && unitPattern.test(unitHeader)
        && /LUAS\s*TM/i.test(areaHeader) && /KOTOR/i.test(grossHeader)
        && /SEBELUM\s+PAJAK/i.test(pbtHeader) ? candidate : null
      continue
    }
    if (!commodity || !/^\d+$/.test(first)) continue
    const name = getLm13CellString(row, 1)
    if (!name || /REGIONAL\s*5|RAKYAT/i.test(name)) continue
    const estate = resolveEstateInfo(name)
    const key = `${commodity}|${name.trim().toUpperCase()}`
    if (seen.has(key)) { partial.add(commodity); continue }
    seen.add(key)
    const area = parseLm13Number(getLm13Cell(row, 2)).value
    const grossProfit = profitFromSource(getLm13Cell(row, 3), multiplier)
    const profitBeforeTax = profitFromSource(getLm13Cell(row, 5), multiplier)
    if (grossProfit === null || profitBeforeTax === null) partial.add(commodity)
    const list = byCommodity.get(commodity) ?? []
    list.push({ estateCode: estate.code, estateName: name, grossProfit, profitBeforeTax, areaHa: area !== null && area > 0 ? area : null })
    byCommodity.set(commodity, list)
  }
  return PROFIT_COMMODITIES.map((commodity) => {
    const records = byCommodity.get(commodity) ?? []
    return {
      month: expectedMonth, commodity, sourceSheet: sheetName, records,
      status: !records.length ? 'unavailable' : partial.has(commodity) ? 'partial' : 'complete',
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

function detailMetricRow(grid: unknown[][], blockStart: number, offset: number, matcher: RegExp): number {
  const expected = blockStart + offset
  const expectedLabel = getLm13CellString(grid[expected], 0) || getLm13CellString(grid[expected], 1)
  if (matcher.test(expectedLabel.toUpperCase())) return expected

  for (let rowIndex = blockStart; rowIndex < Math.min(grid.length, blockStart + 20); rowIndex++) {
    const label = (getLm13CellString(grid[rowIndex], 0) || getLm13CellString(grid[rowIndex], 1)).toUpperCase()
    if (matcher.test(label)) return rowIndex
  }
  return expected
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
    const estateInfo = resolveEstateInfo(estateRaw)
    const cumulative: Record<number, EvaDetailMetrics> = {}
    const monthly: Record<number, EvaDetailMetrics> = {}

    for (let month = 1; month <= 12; month++) {
      const blockStart = (month - 1) * 20
      const rows = {
        netSales: detailMetricRow(grid, blockStart, 7, /PENJUALAN\s+BERSIH/),
        grossProfit: detailMetricRow(grid, blockStart, 9, /LABA\s+KOTOR/),
        operatingProfit: detailMetricRow(grid, blockStart, 13, /LABA\s+OPERASI/),
        profitBeforeTax: detailMetricRow(grid, blockStart, 16, /LABA\s+SEBELUM\s+(PPH|PAJAK)/),
      }
      const values = emptyEvaDetailMetrics()
      for (const key of Object.keys(rows) as Array<keyof typeof rows>) {
        const row = grid[rows[key]] || []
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

    // Parse metric cells (Unit in source: Rp Juta or Rp 000; stored in Full IDR: if val is in Juta multiply by 1e6)
    // We check scale: if val is e.g. 5,000, 5,000 juta = 5 miliar. If value < 100,000 it's likely Rp Juta
    function parseProfit(colIdx: number): number | null {
      const p = parseLm13Number(getLm13Cell(row, colIdx))
      if (p.value === null) return null
      // Convert Rp. Juta to Full IDR
      return Math.round(p.value * 1_000_000)
    }

    const luasTm = parseLm13Number(getLm13Cell(row, 2)).value
    const grossReal = parseProfit(colGrossReal)
    const opReal = parseProfit(colOpReal)
    const pbtReal = parseProfit(colPbtReal)

    const grossRkap = hasPerHaColumns ? null : parseProfit(colGrossRkap)
    const opRkap = hasPerHaColumns ? null : parseProfit(colOpRkap)
    const pbtRkap = hasPerHaColumns ? null : parseProfit(colPbtRkap)

    const estateInfo = resolveEstateInfo(label)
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
    const estateInfo = resolveEstateInfo(estateRaw)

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
    const monthlyOperatingProfitByCommodity = new Map<FinanceCommodity, Record<number, number | null>>()
    const monthlyGrossProfitByCommodity = new Map<FinanceCommodity, Record<number, number | null>>()
    const monthlyProfitBeforeTaxByCommodity = new Map<FinanceCommodity, Record<number, number | null>>()
    const monthlyBppByCommodity = new Map<FinanceCommodity, Record<number, number | null>>()
    const monthlyNetSalesRkap: Record<number, number | null> = {}
    let annualNetSalesRkap: number | null = null
    let currentCommodity: FinanceCommodity | null = null
    for (const row of grid) {
      const section = String(row?.[2] || '')
      if (/LABA\s*\(RUGI\)\s*KOMODITI/i.test(section)) {
        currentCommodity = evaCommodityFromSheetName(section)
      }
      if (!currentCommodity || String(row?.[1] || '').trim().toUpperCase() !== 'REKAP') continue
      const label = String(row?.[5] || row?.[4] || row?.[2] || '').trim().toUpperCase()
      let target: Map<FinanceCommodity, Record<number, number | null>> | null = null
      if (label === 'PENJUALAN BERSIH') target = monthlyNetSalesByCommodity
      else if (label === 'BEBAN POKOK PENJUALAN') target = monthlyBppByCommodity
      else if (/^LABA KOTOR$/.test(label)) target = monthlyGrossProfitByCommodity
      else if (/^LABA\s*\(RUGI\)\s*SEBELUM PAJAK$|^LABA SEBELUM PPH$/.test(label)) target = monthlyProfitBeforeTaxByCommodity
      else if (/LABA\s*\(RUGI\)\s*USAHA|LABA OPERASIONAL/.test(label)) target = monthlyOperatingProfitByCommodity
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
      monthlyOperatingProfitByCommodity,
      monthlyGrossProfitByCommodity,
      monthlyProfitBeforeTaxByCommodity,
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
    const estateInfo = resolveEstateInfo(estateRaw)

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
    monthlySalesByEstate,
    detailByCommodity,
  }
}
