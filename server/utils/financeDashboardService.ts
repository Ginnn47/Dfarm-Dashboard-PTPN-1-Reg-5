/**
 * DFARM Finance --- Server Dashboard Service
 *
 * Orchestrates multi-workbook ingestion from Google Sheets for:
 * 1. EVA LABA RUGI (FORMAT EVA OKT, REAL SD, RKAP)
 * 2. LM13 BIAYA PRODUKSI (6 approved commodity sheets)
 *
 * Guarantees:
 * - Atomic reads and pure semantic parsing
 * - Sanitized errors preventing credential/ID leakage
 * - Distinct handling of Summary and Cash Cost sections
 * - Returns canonical envelopes adhering to shared/api/finance.ts
 */

import type {
  FinanceCommodity,
  FinancePeriodBasis,
  FinanceComparisonMode,
  FinanceDataStatus,
  FinanceSummaryData,
  FinanceCashCostData,
  FinanceSummaryResponse,
  FinanceCashCostResponse,
  FinanceDashboardErrorResponse,
  FinanceEstateCashCostItem,
  FinanceEstateFinancialStripItem,
  FinanceCommodityCashCostItem,
  FinanceCommoditySummaryItem,
  FinanceMonthlyTrendItem,
  FinanceBudgetCoverage,
  FinanceMonthlyComparison,
  FinanceMetricComparison,
  FinancePeriodMeta,
  FinanceProfitComposition,
  FinanceEstateMonthlyPoint,
  FinanceSummaryFinancialRatios,
  FinanceCashCostAbsorption,
  FinanceFinancialRatio,
  FinanceProfitLossComparisonValue,
  FinanceProfitLossMetricId,
  FinanceProfitLossWaterfallStep,
  FinanceProfitLossExpenseSummary,
  FinanceProfitLossRow,
  FinanceProfitabilityMatrixItem,
  FinanceSheetDiagnostic,
  FinanceSourceDiagnostics,
} from '../../shared/api/finance.ts'
import { FINANCE_COMMODITY_LIST, FINANCE_MAX_CUTOFF_MONTH } from '../../shared/api/finance.ts'
import {
  createGoogleSheetsReader,
  type GoogleSheetsAccessTokenProvider,
  type GoogleSheetsValuesResponse,
  type GoogleSheetsReaderOptions,
} from './googleSheetsReader.ts'
import { ProductionApiError } from './productionApiError.ts'
import {
  getFinanceGoogleSourceConfig,
  type FinanceGoogleSourceConfig,
} from './financeSourceConfig.ts'
import {
  parseLm13Sheet,
  type Lm13EstateMonthRecord,
  type Lm13CostBreakdown,
} from './financeLm13Mapper.ts'
import {
  combineEvaData,
  normalizeMonthName,
  parseEvaFormatOkSheet,
  auditEvaOperatingRkap,
  parseEvaProfitDetailCutoffs,
  parseEvaProfitRealSdCutoffs,
  parseEvaProfitSnapshotCutoffs,
  grossProfitCutoffStatus,
  evaRkapEstateIdentity,
  resolveEvaEstateInfo,
  type EvaProfitCutoff,
  type EvaDataset,
  type EvaRkapResult,
  type EvaFormatOkResult,
  type EvaOperatingRkapAudit,
  type EvaDetailMetrics,
  type EvaDetailEstateRecord,
  type EvaWaterfallAccountId,
} from './financeEvaMapper.ts'
import { buildJulyStatementTree } from './financeStatementService.ts'

const WATERFALL_ACCOUNTS: Array<{ id: EvaWaterfallAccountId; label: string; type: FinanceProfitLossWaterfallStep['type'] }> = [
  { id: 'sales', label: 'Penjualan Bersih', type: 'start' },
  { id: 'cogs', label: 'Beban Pokok Penjualan', type: 'deduction' },
  { id: 'gross-profit', label: 'Laba Kotor', type: 'subtotal' },
  { id: 'selling-expense', label: 'Beban Pemasaran dan Penjualan', type: 'deduction' },
  { id: 'admin-expense', label: 'Beban Umum dan Administrasi', type: 'deduction' },
  { id: 'other-operating-expense', label: 'Beban Operasi Lainnya', type: 'deduction' },
  { id: 'operating-profit', label: 'Laba Operasi', type: 'subtotal' },
  { id: 'other-income', label: 'Pendapatan di Luar Usaha', type: 'adjustment' },
  { id: 'finance-expense', label: 'Beban Keuangan', type: 'deduction' },
  { id: 'profit-before-tax', label: 'Laba Sebelum PPh', type: 'subtotal' },
  { id: 'depreciation', label: 'Penyusutan dan Amortisasi', type: 'deduction' },
  { id: 'ebitda', label: 'EBITDA (Laba Operasional)', type: 'total' },
]
import {
  aggregateBreakdowns,
  buildFinancialRatio,
  buildCashCostAbsorption,
  type FinanceRatioObservation,
  type FinanceRatioRkapReference,
  buildHierarchicalCostBreakdown,
  buildMetricComparison,
  buildProfitLossObservedComparison,
  calculateWeightedRate,
  calculateRatioPercent,
  buildCashCostMonthlySeries,
  aggregateProfitCutoff,
  buildFinanceProfitLossData,
} from './financeCalculationService.ts'

export interface FinanceQueryParams {
  period: number // 1..12
  /** Optional inclusive analysis window; period remains the selected cut-off. */
  rangeStart?: number
  rangeEnd?: number
  commodity: FinanceCommodity | 'all'
  estate?: string
  basis: FinancePeriodBasis
  comparison: FinanceComparisonMode
  source?: string
}

function financeAnalysisWindow(params: FinanceQueryParams) {
  return { start: params.rangeStart ?? 1, end: params.rangeEnd ?? params.period, cutoff: params.period }
}

function difference(current: number | null, previous: number | null, startsInJanuary: boolean): number | null {
  return current === null || !Number.isFinite(current) ? null
    : startsInJanuary ? current
      : previous === null || !Number.isFinite(previous) ? null : current - previous
}

/** LM13 exposes native monthly flows; require every month to preserve missing versus zero. */
function rangeCostBreakdown(current: Lm13CostBreakdown, months: Lm13CostBreakdown[], expectedMonths: number): Lm13CostBreakdown {
  const result = structuredClone(current)
  const sum = (values: Array<number | null>) => months.length === expectedMonths && values.every((value) => value !== null && Number.isFinite(value))
    ? values.reduce<number>((total, value) => total + value!, 0) : null
  for (const key of ['wetProductionKg', 'dryProductionKg', 'cashCost', 'totalProductionCost'] as const) {
    result[key] = sum(months.map((month) => month[key]))
  }
  for (const group of ['plantCost', 'processingCost', 'depreciationCost'] as const) {
    for (const key of Object.keys(current[group]) as Array<keyof Lm13CostBreakdown[typeof group]>) {
      result[group][key] = sum(months.map((month) => month[group][key]))
    }
  }
  // Area is a stock at the end cut-off; unit rates and yields must be recomputed from range amounts.
  result.rendemenPct = null
  result.protasKgHa = null
  for (const key of Object.keys(result.ratesPerKg) as Array<keyof Lm13CostBreakdown['ratesPerKg']>) result.ratesPerKg[key] = null
  result.status = months.length === expectedMonths && months.every((month) => month.status === 'complete') ? 'complete' : 'partial'
  return result
}

function withFinanceCostRange(ingested: IngestedFinanceData, start: number, end: number): IngestedFinanceData {
  if (start === 1) return ingested
  const key = (record: Lm13EstateMonthRecord) => `${record.commodity}|${record.estateName.toUpperCase().replace(/[^A-Z0-9]/g, '')}|${record.isRegionalConsolidated}|${record.isSpecialAllocation}`
  const history = new Map<string, Lm13EstateMonthRecord[]>()
  for (const record of ingested.lm13Records.filter((record) => record.month >= start && record.month <= end)) {
    const records = history.get(key(record)) ?? []
    records.push(record)
    history.set(key(record), records)
  }
  return { ...ingested, lm13Records: ingested.lm13Records.map((record) => {
    if (record.month !== end) return record
    const months = history.get(key(record)) ?? []
    return { ...record, cumulative: {
      real: rangeCostBreakdown(record.cumulative.real, months.map((month) => month.monthly.real), end - start + 1),
      rkap: rangeCostBreakdown(record.cumulative.rkap, months.map((month) => month.monthly.rkap), end - start + 1),
    } }
  }) }
}

export interface FinanceServiceOptions {
  config: FinanceGoogleSourceConfig
  accessTokenProvider: GoogleSheetsAccessTokenProvider
  readerOptionsOverride?: Partial<GoogleSheetsReaderOptions>
  mockReader?: FinanceMockReader
}

/** Test-only sheet adapter; production reads use GoogleSheetsReader.readValues(). */
export interface FinanceMockReader {
  readSheetValues(spreadsheetId: string, range: string): Promise<GoogleSheetsValuesResponse>
}

export function parseFinanceQuery(query: Record<string, unknown>): FinanceQueryParams {
  let period = FINANCE_MAX_CUTOFF_MONTH
  if (query.period !== undefined && query.period !== null && query.period !== '') {
    const p = Number(query.period)
    if (/^\d+$/.test(String(query.period)) && Number.isInteger(p) && p >= 1 && p <= FINANCE_MAX_CUTOFF_MONTH) {
      period = p
    } else {
      throw new ProductionApiError('INVALID_QUERY', `Parameter period harus berupa angka bulan antara 1 dan ${FINANCE_MAX_CUTOFF_MONTH}.`, { statusCode: 400 })
    }
  }

  const readRangeMonth = (key: 'rangeStart' | 'rangeEnd', fallback: number) => {
    if (query[key] === undefined || query[key] === null || query[key] === '') return fallback
    const raw = String(query[key])
    const value = Number(raw)
    if (!/^\d+$/.test(raw) || !Number.isInteger(value) || value < 1 || value > FINANCE_MAX_CUTOFF_MONTH) {
      throw new ProductionApiError('INVALID_QUERY', `${key} harus berupa bulan 1–${FINANCE_MAX_CUTOFF_MONTH}.`, { statusCode: 400 })
    }
    return value
  }
  const rangeStart = readRangeMonth('rangeStart', 1)
  const rangeEnd = readRangeMonth('rangeEnd', period)
  if (rangeStart > rangeEnd || rangeEnd > period) {
    throw new ProductionApiError('INVALID_QUERY', 'Rentang analisis harus berada di dalam periode cut-off.', { statusCode: 400 })
  }

  let commodity: FinanceCommodity | 'all' = 'all'
  if (query.commodity !== undefined && query.commodity !== null && query.commodity !== '') {
    const c = String(query.commodity).toLowerCase().trim()
    if (c === 'all') {
      commodity = 'all'
    } else if (['karet', 'teh', 'arabika', 'robusta', 'edelweis', 'bulk'].includes(c)) {
      commodity = c as FinanceCommodity
    } else {
      throw new ProductionApiError('INVALID_QUERY', `Parameter commodity tidak valid: ${c}. Pilih salah satu dari: all, karet, teh, arabika, robusta, edelweis, bulk.`, { statusCode: 400 })
    }
  }

  let basis: FinancePeriodBasis = 'cumulative'
  if (query.basis !== undefined && query.basis !== null && query.basis !== '') {
    const b = String(query.basis).toLowerCase().trim()
    if (b === 'monthly' || b === 'cumulative') {
      basis = b
    } else {
      throw new ProductionApiError('INVALID_QUERY', 'Parameter basis harus bernilai "monthly" atau "cumulative".', { statusCode: 400 })
    }
  }

  let comparison: FinanceComparisonMode = 'rkap'
  if (query.comparison !== undefined && query.comparison !== null && query.comparison !== '') {
    const cmp = String(query.comparison).toLowerCase().trim()
    if (cmp === 'rkap' || cmp === 'none') {
      comparison = cmp
    } else {
      throw new ProductionApiError('INVALID_QUERY', 'Parameter comparison harus bernilai "rkap" atau "none".', { statusCode: 400 })
    }
  }

  const source = typeof query.source === 'string' ? query.source.trim() : undefined
  const estate = query.estate == null || query.estate === '' ? 'ALL' : String(query.estate).trim().toUpperCase()
  if (estate !== 'ALL' && !/^[A-Z0-9]{2,12}$/.test(estate)) {
    throw new ProductionApiError('INVALID_QUERY', 'Parameter estate harus berisi kode kebun yang valid.', { statusCode: 400 })
  }

  return {
    period,
    ...(query.rangeStart !== undefined || query.rangeEnd !== undefined ? { rangeStart, rangeEnd } : {}),
    commodity,
    estate: estate === 'ALL' ? 'all' : estate,
    basis,
    comparison,
    source,
  }
}

export function formatFinanceErrorResponse(error: unknown, id: string): FinanceDashboardErrorResponse {
  const apiError = error instanceof ProductionApiError
    ? error
    : new ProductionApiError('INTERNAL_ERROR', 'Terjadi kesalahan internal pada layanan Finance Dashboard.', { statusCode: 500 })

  const rawCause = apiError.cause instanceof Error ? apiError.cause.message : (apiError.cause ? String(apiError.cause) : '')
  if (rawCause) {
    console.error(`[Finance API Error] Code: ${apiError.code}, Cause: ${rawCause}`)
  }

  return {
    apiVersion: 'v1',
    requestId: id,
    error: {
      code: apiError.code,
      message: apiError.message,
      retryable: apiError.retryable,
      details: (apiError.details as any) || null,
    },
  }
}

export interface IngestedFinanceData {
  lm13Records: Lm13EstateMonthRecord[]
  evaData: EvaDataset
  evaReadError?: string
  evaSnapshots?: Partial<Record<number, EvaFormatOkResult>>
  evaProfitCutoffs?: EvaProfitCutoff[]
  diagnostics?: FinanceSourceDiagnostics
  evaRealSdCutoffs?: EvaProfitCutoff[]
  evaGrossProfitCutoffs?: EvaProfitCutoff[]
  evaDetailProfitCutoffs?: EvaProfitCutoff[]
  operatingRkapAudit?: Partial<Record<number, Map<FinanceCommodity, EvaOperatingRkapAudit>>>
  retrievedAt: string
}

function financeEstateOptions(records: Lm13EstateMonthRecord[]): FinanceSummaryData['estateOptions'] {
  const options = new Map<string, FinanceSummaryData['estateOptions'][number]>()
  for (const record of records) {
    if (record.isRegionalConsolidated || record.isSpecialAllocation || !record.estateCode) continue
    const option = options.get(record.estateCode) ?? {
      estateCode: record.estateCode, estateName: record.estateName, commodities: [],
    }
    if (!option.commodities.includes(record.commodity)) option.commodities.push(record.commodity)
    options.set(record.estateCode, option)
  }
  return [...options.values()].sort((a, b) => a.estateName.localeCompare(b.estateName, 'id'))
}

/** Narrow canonical records before aggregation; never reuse regional/commodity totals for one estate. */
function scopeFinanceEstate(data: IngestedFinanceData, estate: string | undefined): IngestedFinanceData {
  if (!estate || estate === 'all') return data
  const selected = data.lm13Records.filter((record) => record.estateCode === estate
    && !record.isRegionalConsolidated && !record.isSpecialAllocation)
  if (!selected.length) throw new ProductionApiError('INVALID_QUERY', 'Kode kebun tidak ditemukan pada data Finance.', { statusCode: 400 })
  const identities = new Set(selected.map((record) => `${record.commodity}|${estateIdentity(record.estateName)}`))
  const allowed = (commodity: FinanceCommodity, name: string) => identities.has(`${commodity}|${estateIdentity(name)}`)
    || selected.some((record) => record.commodity === commodity
      && resolveEvaEstateInfo(record.estateName).code === resolveEvaEstateInfo(name).code)
  const detailByCommodity = new Map<FinanceCommodity, NonNullable<EvaDataset['detailByCommodity']> extends Map<FinanceCommodity, infer T> ? T : never>()
  for (const [commodity, detail] of data.evaData.detailByCommodity) {
    const records = detail.records.filter((record) => !record.isRegionalConsolidated && allowed(commodity, record.estateName))
    const totals = (bucket: 'monthly' | 'cumulative'): Record<number, EvaDetailMetrics> => {
      const result: Record<number, EvaDetailMetrics> = {}
      for (let month = 1; month <= 12; month++) {
        const sum = (metric: keyof EvaDetailMetrics, side: 'real' | 'rkap') => {
          const values = records.map((record) => record[bucket][month]?.[metric][side] ?? null)
          return values.length && values.every((value): value is number => value !== null && Number.isFinite(value))
            ? values.reduce((total, value) => total + value, 0) : null
        }
        result[month] = {
          netSales: { real: sum('netSales', 'real'), rkap: sum('netSales', 'rkap') },
          grossProfit: { real: sum('grossProfit', 'real'), rkap: sum('grossProfit', 'rkap') },
          operatingProfit: { real: sum('operatingProfit', 'real'), rkap: sum('operatingProfit', 'rkap') },
          profitBeforeTax: { real: sum('profitBeforeTax', 'real'), rkap: sum('profitBeforeTax', 'rkap') },
        }
      }
      return result
    }
    detailByCommodity.set(commodity, { ...detail, records, monthlyTotals: totals('monthly'), cumulativeTotals: totals('cumulative') })
  }
  const estateGrossProfitRkapByCommodity = new Map<FinanceCommodity, Map<string, Record<number, number | null>>>()
  for (const [commodity, plans] of data.evaData.estateGrossProfitRkapByCommodity ?? []) {
    estateGrossProfitRkapByCommodity.set(commodity,
      new Map([...plans].filter(([name]) => allowed(commodity, name))))
  }
  const estateNetSalesRkapByCommodity = new Map<FinanceCommodity, Map<string, Record<number, number | null>>>()
  for (const [commodity, plans] of data.evaData.estateNetSalesRkapByCommodity ?? []) {
    estateNetSalesRkapByCommodity.set(commodity,
      new Map([...plans].filter(([name]) => allowed(commodity, name))))
  }
  const estateHppRkapByCommodity = new Map<FinanceCommodity, Map<string, Record<number, number | null>>>()
  for (const [commodity, plans] of data.evaData.estateHppRkapByCommodity ?? []) {
    estateHppRkapByCommodity.set(commodity,
      new Map([...plans].filter(([name]) => allowed(commodity, name))))
  }
  const estateOperatingProfitRkapByCommodity = new Map<FinanceCommodity, Map<string, Record<number, number | null>>>()
  for (const [commodity, plans] of data.evaData.estateOperatingProfitRkapByCommodity ?? []) {
    estateOperatingProfitRkapByCommodity.set(commodity,
      new Map([...plans].filter(([name]) => allowed(commodity, name))))
  }
  const estateProfitBeforeTaxRkapByCommodity = new Map<FinanceCommodity, Map<string, Record<number, number | null>>>()
  for (const [commodity, plans] of data.evaData.estateProfitBeforeTaxRkapByCommodity ?? []) {
    estateProfitBeforeTaxRkapByCommodity.set(commodity,
      new Map([...plans].filter(([name]) => allowed(commodity, name))))
  }
  const scopeSnapshot = (snapshot: NonNullable<IngestedFinanceData['evaData']['snapshot']>) => {
    const records = snapshot.records.filter((record) => !record.isRegionalConsolidated
      && record.commodity && allowed(record.commodity, record.estateName))
    const commodityTotals: typeof snapshot.commodityTotals = {}
    const duplicateCommodities = new Set<FinanceCommodity>()
    for (const record of records) {
      if (!record.commodity) continue
      // A second row for one estate-commodity is ambiguous; leave its summary unavailable.
      if (commodityTotals[record.commodity]) {
        duplicateCommodities.add(record.commodity)
        delete commodityTotals[record.commodity]
      } else if (!duplicateCommodities.has(record.commodity)) commodityTotals[record.commodity] = record
    }
    return { ...snapshot, records, regionalConsolidated: null, commodityTotals }
  }
  return {
    ...data,
    lm13Records: selected,
    evaData: { ...data.evaData, snapshot: data.evaData.snapshot ? scopeSnapshot(data.evaData.snapshot) : undefined,
      realSd: undefined, rkap: undefined,
      monthlySalesByEstate: new Map(), detailByCommodity, estateGrossProfitRkapByCommodity,
      estateNetSalesRkapByCommodity, estateHppRkapByCommodity,
      estateOperatingProfitRkapByCommodity,
      estateProfitBeforeTaxRkapByCommodity },
    evaSnapshots: data.evaSnapshots && Object.fromEntries(Object.entries(data.evaSnapshots)
      .map(([month, snapshot]) => [month, snapshot ? scopeSnapshot(snapshot) : undefined])),
    operatingRkapAudit: undefined,
    evaProfitCutoffs: data.evaProfitCutoffs?.map((cutoff) => {
      const records = cutoff.records.filter((record) => allowed(cutoff.commodity, record.estateName))
      return { ...cutoff, records, status: records.length ? cutoff.status : 'unavailable' as const }
    }),
    evaRealSdCutoffs: data.evaRealSdCutoffs?.map((cutoff) => {
      const records = cutoff.records.filter((record) => allowed(cutoff.commodity, record.estateName))
      return { ...cutoff, records, status: records.length ? cutoff.status : 'unavailable' as const }
    }),
    evaGrossProfitCutoffs: data.evaGrossProfitCutoffs?.map((cutoff) => {
      const records = cutoff.records.filter((record) => allowed(cutoff.commodity, record.estateName))
      const sourceStatus = grossProfitCutoffStatus(cutoff)
      return { ...cutoff, records, grossProfitStatus: !records.length ? 'unavailable' as const
        : records.some((record) => record.grossProfit === null) ? 'partial' as const : sourceStatus }
    }),
    evaDetailProfitCutoffs: data.evaDetailProfitCutoffs?.map((cutoff) => ({
      ...cutoff, records: cutoff.records.filter((record) => allowed(cutoff.commodity, record.estateName)),
    })),
  }
}

// In-memory cache for recent ingestion
let cachedData: IngestedFinanceData | null = null
let cacheTimestamp = 0
const CACHE_TTL_MS = 60 * 1000 // 1 minute

export function clearFinanceCache(): void {
  cachedData = null
  cacheTimestamp = 0
}

/**
 * Reads all required LM13 and EVA sheets atomically
 */
export async function ingestFinanceSheets(options: FinanceServiceOptions): Promise<IngestedFinanceData> {
  const now = Date.now()
  if (cachedData && now - cacheTimestamp < CACHE_TTL_MS && !options.mockReader) {
    return cachedData
  }

  const { config, accessTokenProvider, readerOptionsOverride, mockReader } = options

  async function readSheet(spreadsheetId: string, qualifiedRange: string): Promise<GoogleSheetsValuesResponse> {
    if (mockReader) {
      return mockReader.readSheetValues(spreadsheetId, qualifiedRange)
    }

    const reader = createGoogleSheetsReader({
      config: { spreadsheetId, range: qualifiedRange },
      accessTokenProvider,
      timeoutMs: 15000,
      maxRetries: 1,
      ...readerOptionsOverride,
    })

    return reader.readValues()
  }

  // 1. Read LM13 sheets
  const lm13Entries = await Promise.all(config.lm13Sheets.map(async (sheet) => {
    try {
      const raw = await readSheet(config.lm13SpreadsheetId, sheet.qualifiedRange)
      return [sheet.sheetName, raw.values || []] as const
    } catch (err: any) {
      throw err instanceof ProductionApiError
        ? err
        : new ProductionApiError('SOURCE_UNAVAILABLE', `Gagal membaca sheet LM13 "${sheet.sheetName}" dari Google Sheets.`, {
            statusCode: 502,
            retryable: true,
            cause: err,
          })
    }
  }))
  const lm13Grids = Object.fromEntries(lm13Entries) as Record<string, unknown[][]>

  // 2. Read EVA sheets
  const evaResults = await Promise.allSettled(config.evaSheets.map(async (sheet) => {
    const raw = await readSheet(config.evaSpreadsheetId, sheet.qualifiedRange)
    return [sheet.sheetName, raw.values || []] as const
  }))
  const failedEvaSheets = config.evaSheets.filter((_, index) => evaResults[index]?.status === 'rejected')
    .map(sheet => sheet.sheetName)
  const evaEntries = evaResults.flatMap(result => result.status === 'fulfilled' ? [result.value] : [])
  const evaReadError = failedEvaSheets.length
    ? evaEntries.length
      ? `EVA: tab gagal dibaca: ${failedEvaSheets.join(', ')}. Tab lain tetap digunakan.`
      : `Sumber EVA tidak tersedia. Tab gagal dibaca: ${failedEvaSheets.join(', ')}.`
    : undefined
  const evaGrids = Object.fromEntries(evaEntries) as Record<string, unknown[][]>

  // 3. Parse LM13 sheets
  const allLm13Records: Lm13EstateMonthRecord[] = []
  for (const [sheetName, grid] of Object.entries(lm13Grids)) {
    const parseResult = parseLm13Sheet(sheetName, grid)
    allLm13Records.push(...parseResult.records)
  }

  // 4. Parse EVA sheets
  const evaSnapshotSheetNames = ['FORMAT EVA', 'FORMAT EVA SEPT', 'FORMAT EVA OKT', 'FORMAT EVA NOV', 'FORMAT EVA DES'] as const
  const latestFormatEvaGrid =
    evaGrids['FORMAT EVA DES'] ||
    evaGrids['FORMAT EVA OKT'] ||
    evaGrids['FORMAT EVA SEPT'] ||
    evaGrids['FORMAT EVA']
  const evaData = combineEvaData(
    latestFormatEvaGrid,
    evaGrids['REAL SD'],
    evaGrids['RKAP'],
    Object.fromEntries(Object.entries(evaGrids).filter(([sheetName]) => ![...evaSnapshotSheetNames, 'REAL SD', 'RKAP'].includes(sheetName)))
  )
  const evaSnapshots: Partial<Record<number, EvaFormatOkResult>> = {}
  for (const sheetName of evaSnapshotSheetNames) {
    if (sheetName === 'FORMAT EVA NOV') continue
    const grid = evaGrids[sheetName]
    if (!grid) continue
    const snapshot = parseEvaFormatOkSheet(grid, sheetName)
    const month = normalizeMonthName(snapshot.reportingMonth)
    if (month > 0) evaSnapshots[month] = snapshot
  }

  // The detail tabs are reliable through July. Their August blocks contain
  // formula errors or incomplete values, so use the dated August snapshot.
  // Keep each cut-off on one source instead of mixing estate rows across tabs.
  const detailProfitCutoffs = Object.entries(evaGrids)
    .filter(([sheetName]) => ![...evaSnapshotSheetNames, 'REAL SD', 'RKAP'].includes(sheetName))
    .flatMap(([sheetName, grid]) => parseEvaProfitDetailCutoffs(grid, sheetName))
  const realSdProfitCutoffs = evaGrids['REAL SD']
    ? parseEvaProfitRealSdCutoffs(evaGrids['REAL SD'], detailProfitCutoffs) : []
  const realSdMonths = new Set<number>()
  for (let month = 1; month <= 7; month++) {
    const detail = detailProfitCutoffs.filter((item) => item.month === month)
    const ledger = realSdProfitCutoffs.filter((item) => item.month === month)
    if (detail.length !== 6 || ledger.length !== 6
      || detail.some((item) => item.status !== 'complete')
      || ledger.some((item) => item.status !== 'complete')) continue
    const sum = (records: EvaProfitCutoff['records'], key: 'grossProfit' | 'profitBeforeTax') =>
      records.reduce((total, record) => total + (record[key] ?? 0), 0)
    if (detail.some((item) => {
      const source = ledger.find((candidate) => candidate.commodity === item.commodity)!
      return Math.abs(sum(item.records, 'grossProfit') - sum(source.records, 'grossProfit')) > 10
        || Math.abs(sum(item.records, 'profitBeforeTax') - sum(source.records, 'profitBeforeTax')) > 10
    })) realSdMonths.add(month)
  }
  for (const cutoff of realSdProfitCutoffs) {
    if (!realSdMonths.has(cutoff.month)) continue
    cutoff.warnings = [...(cutoff.warnings ?? []), 'REAL SD digunakan karena total bulan ini berbeda dari tab detail.']
  }
  const snapshotProfitCutoffs = evaSnapshotSheetNames
    .flatMap((sheetName) => evaGrids[sheetName]
      ? parseEvaProfitSnapshotCutoffs(evaGrids[sheetName], sheetName, evaGrids['FORMAT EVA SEPT']) : [])
  const evaProfitCutoffs = [
    ...detailProfitCutoffs.filter((cutoff) => cutoff.month <= 7 && !realSdMonths.has(cutoff.month)),
    ...realSdProfitCutoffs.filter((cutoff) => realSdMonths.has(cutoff.month)),
    ...snapshotProfitCutoffs,
  ]
  const evaGrossProfitCutoffs = [
    ...Array.from({ length: 7 }, (_, index) => index + 1).flatMap((month) =>
      FINANCE_COMMODITY_LIST.flatMap(({ id }) => {
        const ledger = realSdProfitCutoffs.find((item) => item.month === month && item.commodity === id)
        const detail = detailProfitCutoffs.find((item) => item.month === month && item.commodity === id)
        const selected = grossProfitCutoffStatus(ledger) === 'complete' ? ledger : detail && grossProfitCutoffStatus(detail) === 'complete'
          ? { ...detail, grossProfitWarnings: ['REAL SD tidak lengkap; Laba Kotor memakai tab detail komoditas.'] } : ledger ?? detail
        return selected ? [selected] : []
      })),
    ...snapshotProfitCutoffs,
  ]
  for (const selected of evaGrossProfitCutoffs) {
    if (selected.sourceSheet !== 'REAL SD' && selected.month !== 8) continue
    const detail = detailProfitCutoffs.find((item) => item.month === selected.month && item.commodity === selected.commodity)
    if (!detail || grossProfitCutoffStatus(detail) !== 'complete' || grossProfitCutoffStatus(selected) !== 'complete') continue
    const differenceCount = grossProfitDifferenceCount(selected, detail)
    if (differenceCount > 0) selected.grossProfitWarnings = [
      ...(selected.grossProfitWarnings ?? []),
      `Laba Kotor REAL berbeda pada ${differenceCount} kebun antara ${selected.sourceSheet} dan ${detail.sourceSheet}.`,
    ]
  }
  const operatingRkapAudit: NonNullable<IngestedFinanceData['operatingRkapAudit']> = {}
  for (const month of [8, 9, 10, 11, 12]) {
    if (!evaSnapshots[month]) continue
    const audits = new Map<FinanceCommodity, EvaOperatingRkapAudit>()
    for (const { id } of FINANCE_COMMODITY_LIST) {
      const detail = evaData.detailByCommodity.get(id)
      audits.set(id, auditEvaOperatingRkap(
        evaGrids[detail?.sheetName ?? ''] ?? [],
        detail,
        evaData.rkap?.monthlyOperatingProfitByCommodity?.get(id),
        month,
      ))
    }
    operatingRkapAudit[month] = audits
  }
  for (const cutoff of snapshotProfitCutoffs.filter((item) => item.month === 8 && item.status === 'complete')) {
    const detail = detailProfitCutoffs.find((item) => item.month === 8 && item.commodity === cutoff.commodity)
    if (!detail) continue
    if (detail.status !== 'complete') {
      cutoff.warnings = ['FORMAT EVA dipakai karena detail Agustus tidak lengkap atau berbeda.']
      continue
    }
    const sum = (records: EvaProfitCutoff['records'], key: 'grossProfit' | 'profitBeforeTax') =>
      records.reduce((total, record) => total + (record[key] ?? 0), 0)
    if (Math.abs(sum(cutoff.records, 'grossProfit') - sum(detail.records, 'grossProfit')) > 1_000
      || Math.abs(sum(cutoff.records, 'profitBeforeTax') - sum(detail.records, 'profitBeforeTax')) > 1_000) {
      cutoff.warnings = ['FORMAT EVA dipakai karena detail Agustus tidak lengkap atau berbeda.']
    }
  }

  const extractRangeEndRow = (range: string): number | null => {
    const match = /:([A-Za-z]+)([1-9][0-9]*)$/.exec(range.trim())
    return match ? parseInt(match[2]!, 10) : null
  }

  const sheetDiagnostics: FinanceSheetDiagnostic[] = []
  const warnings: string[] = []
  const truncationRiskSheets: string[] = []

  let lm13RowsRead = 0
  let lm13SheetsRead = 0
  for (const sheet of config.lm13Sheets) {
    const grid = lm13Grids[sheet.sheetName] || []
    const rowsRead = grid.length
    lm13RowsRead += rowsRead
    if (rowsRead > 0) lm13SheetsRead++
    const endRow = extractRangeEndRow(sheet.range)
    const truncationRisk = endRow !== null && rowsRead >= endRow
    if (truncationRisk) {
      truncationRiskSheets.push(`LM13 · ${sheet.sheetName}`)
      warnings.push(`Sheet LM13 "${sheet.sheetName}" membaca ${rowsRead} baris (mencapai batas range ${sheet.range}); risiko terpotong.`)
    }
    sheetDiagnostics.push({
      workbook: 'lm13',
      sheetName: sheet.sheetName,
      range: sheet.range,
      rowsRead,
      status: rowsRead > 0 ? 'ok' : 'empty',
      truncationRisk,
    })
  }

  let evaRowsRead = 0
  let evaSheetsRead = 0
  for (let i = 0; i < config.evaSheets.length; i++) {
    const sheet = config.evaSheets[i]!
    const res = evaResults[i]
    const failed = !res || res.status === 'rejected'
    const grid = !failed ? (evaGrids[sheet.sheetName] || []) : []
    const rowsRead = grid.length
    evaRowsRead += rowsRead
    if (!failed && rowsRead > 0) evaSheetsRead++
    const endRow = extractRangeEndRow(sheet.range)
    const truncationRisk = !failed && sheet.sheetName !== 'FORMAT EVA NOV' && endRow !== null && rowsRead >= endRow
    if (truncationRisk) {
      truncationRiskSheets.push(`EVA · ${sheet.sheetName}`)
      warnings.push(`Sheet EVA "${sheet.sheetName}" membaca ${rowsRead} baris (mencapai batas range ${sheet.range}); risiko terpotong.`)
    }
    sheetDiagnostics.push({
      workbook: 'eva',
      sheetName: sheet.sheetName,
      range: sheet.range,
      rowsRead,
      status: failed ? 'failed' : rowsRead > 0 ? 'ok' : 'empty',
      truncationRisk,
    })
  }

  if (evaReadError) {
    warnings.unshift(evaReadError)
  }
  warnings.push(...snapshotProfitCutoffs.filter(cutoff => cutoff.month === 11)
    .flatMap(cutoff => cutoff.warnings ?? []))
  if (evaGrids['FORMAT EVA NOV'] && !snapshotProfitCutoffs.some(cutoff => cutoff.month === 11)) {
    warnings.push('EVA November · format header tidak dikenali.')
  }

  const commoditiesDetected = Array.from(new Set(allLm13Records.map((r) => r.commodity)))
  const estatesDetected = new Set(
    allLm13Records.filter((r) => !r.isRegionalConsolidated && !r.isSpecialAllocation).map((r) => r.estateName)
  ).size

  const diagnostics: FinanceSourceDiagnostics = {
    totalRowsRead: lm13RowsRead + evaRowsRead,
    evaRowsRead,
    lm13RowsRead,
    evaSheetsRead,
    evaSheetsConfigured: config.evaSheets.length,
    lm13SheetsRead,
    lm13SheetsConfigured: config.lm13Sheets.length,
    lm13RecordCount: allLm13Records.length,
    commoditiesDetected,
    estatesDetected,
    evaStatus: evaReadError ? 'degraded' : 'ok',
    evaReadError: evaReadError ?? null,
    truncationRiskSheets,
    warnings,
    sheets: sheetDiagnostics,
  }

  const result: IngestedFinanceData = {
    lm13Records: allLm13Records,
    evaData,
    evaReadError,
    evaSnapshots,
    evaProfitCutoffs,
    evaRealSdCutoffs: realSdProfitCutoffs,
    evaGrossProfitCutoffs,
    evaDetailProfitCutoffs: detailProfitCutoffs,
    operatingRkapAudit,
    diagnostics,
    retrievedAt: new Date().toISOString(),
  }

  if (!mockReader) {
    cachedData = result
    cacheTimestamp = now
  }

  return result
}

const MONTH_NAMES = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

export function detectFinanceMonthCompleteness(ingested?: IngestedFinanceData) {
  const completeMonths: number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9]
  const partialMonths: number[] = [10]
  const unavailableMonths: number[] = []

  if (!ingested) {
    return {
      availableMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      completeMonths,
      partialMonths,
      unavailableMonths: [11, 12],
    }
  }

  for (const month of [11, 12]) {
    const lm13Commodities = new Set<FinanceCommodity>()
    for (const record of ingested.lm13Records) {
      if (record.month !== month || record.isRegionalConsolidated) continue
      const mReal = record.monthly.real
      const hasMonthlyReal =
        (mReal.cashCost !== null && mReal.cashCost !== 0) ||
        (mReal.totalProductionCost !== null && mReal.totalProductionCost !== 0) ||
        (mReal.dryProductionKg !== null && mReal.dryProductionKg !== 0)
      if (hasMonthlyReal) {
        lm13Commodities.add(record.commodity)
      }
    }

    const hasEvaSnapshot = Boolean(ingested.evaSnapshots?.[month])
    const hasEvaCutoff = Boolean(
      ingested.evaProfitCutoffs?.some((c) => c.month === month && (c.status === 'complete' || c.status === 'partial')) ||
      ingested.evaGrossProfitCutoffs?.some((c) => c.month === month && (c.status === 'complete' || c.status === 'partial'))
    )
    const hasEvaRealSd = Boolean(
      ingested.evaData.realSd?.records?.some((r) => {
        const val = r.monthlySales?.[month]
        return val !== null && val !== undefined && Number.isFinite(val) && val !== 0
      })
    )

    if (lm13Commodities.size > 0 || hasEvaSnapshot || hasEvaCutoff || hasEvaRealSd) {
      if (lm13Commodities.size === FINANCE_COMMODITY_LIST.length && hasEvaSnapshot) {
        completeMonths.push(month)
      } else {
        partialMonths.push(month)
      }
    } else {
      unavailableMonths.push(month)
    }
  }

  const availableMonths = [...completeMonths, ...partialMonths].sort((a, b) => a - b)
  return {
    availableMonths,
    completeMonths: completeMonths.sort((a, b) => a - b),
    partialMonths: partialMonths.sort((a, b) => a - b),
    unavailableMonths: unavailableMonths.sort((a, b) => a - b),
  }
}

export function buildPeriodMeta(
  period: number,
  basis: FinancePeriodBasis,
  commodity: FinanceCommodity | 'all',
  estate: string = 'all',
  ingested?: IngestedFinanceData
): FinancePeriodMeta {
  const completeness = detectFinanceMonthCompleteness(ingested)
  const dataStatus: FinanceDataStatus = completeness.completeMonths.includes(period)
    ? 'complete'
    : completeness.partialMonths.includes(period)
      ? 'partial'
      : 'unavailable'

  return {
    year: 2026,
    month: period,
    monthName: MONTH_NAMES[period - 1] || 'Tidak diketahui',
    periodBasis: basis,
    comparisonMode: 'rkap',
    selectedCommodity: commodity,
    selectedEstate: estate,
    dataStatus,
    completeness,
  }
}

function getEvaDetailMetrics(
  evaData: EvaDataset,
  month: number,
  commodity: FinanceCommodity | 'all',
  basis: FinancePeriodBasis
) {
  const result = {
    netSales: { real: null as number | null, rkap: null as number | null },
    grossProfit: { real: null as number | null, rkap: null as number | null },
    operatingProfit: { real: null as number | null, rkap: null as number | null },
    profitBeforeTax: { real: null as number | null, rkap: null as number | null },
  }
  const details = commodity === 'all'
    ? [...evaData.detailByCommodity.values()]
    : [evaData.detailByCommodity.get(commodity)].filter(Boolean)
  const bucket = basis === 'cumulative' ? 'cumulativeTotals' : 'monthlyTotals'

  for (const detail of details) {
    const metrics = detail![bucket][month]
    if (!metrics) continue
    for (const key of ['netSales', 'grossProfit', 'operatingProfit', 'profitBeforeTax'] as const) {
      if (metrics[key].real !== null) result[key].real = (result[key].real ?? 0) + metrics[key].real
      if (metrics[key].rkap !== null) result[key].rkap = (result[key].rkap ?? 0) + metrics[key].rkap
    }
  }
  return result
}

/** Match each estate and commodity to its own EVA profit record on the server. */
function buildEstateFinancialStrip(
  ingested: IngestedFinanceData,
  period: number,
  commodity: FinanceCommodity | 'all',
  basis: FinancePeriodBasis,
): FinanceEstateFinancialStripItem[] {
  const nameKey = (name: string) => name.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const selected = ingested.lm13Records.filter((record) => record.month === period
    && !record.isRegionalConsolidated && !record.isSpecialAllocation
    && (commodity === 'all' || record.commodity === commodity))
  const snapshot = basis === 'cumulative'
    ? ingested.evaSnapshots?.[period]
      ?? (normalizeMonthName(ingested.evaData.snapshot?.reportingMonth || '') === period
        ? ingested.evaData.snapshot : undefined)
    : undefined
  const comparison = (real: number | null, rkap: number | null, validBudget: boolean) => {
    const result = buildMetricComparison(real, rkap)
    if (!validBudget || rkap === null || rkap <= 0 || real === null) result.achievementPercent = null
    return result
  }

  return selected.map((record) => {
    const cost = basis === 'cumulative' ? record.cumulative : record.monthly
    const detail = ingested.evaData.detailByCommodity.get(record.commodity)
    const detailMatches = detail?.records.filter((estate) => !estate.isRegionalConsolidated
      && nameKey(estate.estateName) === nameKey(record.estateName)) ?? []
    let profit: { real: number | null; rkap: number | null } = { real: null, rkap: null }
    if (period <= 7 && detailMatches.length === 1) {
      const values = (basis === 'cumulative' ? detailMatches[0]!.cumulative : detailMatches[0]!.monthly)[period]
      profit = values?.operatingProfit ?? profit
    } else {
      const snapshotMatches = snapshot?.records.filter((estate) => !estate.isRegionalConsolidated
        && estate.commodity === record.commodity
        && nameKey(estate.estateName) === nameKey(record.estateName)) ?? []
      if (snapshotMatches.length === 1) profit = {
        real: snapshotMatches[0]!.real.operatingProfit,
        rkap: snapshotMatches[0]!.rkap.operatingProfit
          ?? ingested.operatingRkapAudit?.[period]?.get(record.commodity)?.values?.get(nameKey(record.estateName))
          ?? null,
      }
    }
    return {
      estateCode: record.estateCode,
      estateName: record.estateName,
      commodities: [record.commodity],
      cashCost: comparison(cost.real.cashCost, cost.rkap.cashCost, cost.rkap.cashCost !== null && cost.rkap.cashCost > 0),
      operatingProfit: comparison(profit.real, profit.rkap, profit.rkap !== null && profit.rkap > 0),
    }
  })
}

function getRkapPlanMetric(
  plans: Map<FinanceCommodity, Record<number, number | null>> | undefined,
  month: number,
  commodity: FinanceCommodity | 'all',
  basis: FinancePeriodBasis,
): number | null {
  if (!plans?.size) return null
  const selectedPlans = commodity === 'all'
    ? [...plans.values()]
    : [plans.get(commodity)].filter((values): values is Record<number, number | null> => Boolean(values))
  if (!selectedPlans.length) return null
  let result: number | null = null
  for (let currentMonth = basis === 'monthly' ? month : 1; currentMonth <= month; currentMonth++) {
    let monthly: number | null = null
    for (const values of selectedPlans) {
      const value = values[currentMonth]
      if (value !== null && value !== undefined) monthly = (monthly ?? 0) + value
    }
    if (monthly === null) return null
    result = (result ?? 0) + monthly
  }
  return result
}

/** Sums observed monthly budgets without treating missing observations as zero. */
export function getProfitRkapYtd(
  plans: Map<FinanceCommodity, Record<number, number | null>> | undefined,
  month: number,
  commodity: FinanceCommodity | 'all',
  expectedCommodities: FinanceCommodity[] = FINANCE_COMMODITY_LIST.map((item) => item.id),
): { value: number | null; status: FinanceDataStatus; coverage: FinanceBudgetCoverage } {
  const selected = commodity === 'all' ? expectedCommodities : [commodity]
  let sum = 0
  let observed = 0
  const represented = new Set<FinanceCommodity>()
  for (const id of selected) {
    for (let m = 1; m <= month; m++) {
      const value = plans?.get(id)?.[m]
      if (value === null || value === undefined || !Number.isFinite(value)) continue
      observed++
      sum += value
      represented.add(id)
    }
  }
  const expected = selected.length * month
  return {
    value: observed ? sum : null,
    status: observed === expected ? 'complete' : observed ? 'partial' : 'unavailable',
    coverage: {
      observed,
      expected,
      commoditiesObserved: represented.size,
      commoditiesExpected: selected.length,
    },
  }
}

/** Reconstructs REAL only for commodity-month cells present in partial RKAP. */
export function getMatchedProfitRealYtd(
  plans: Map<FinanceCommodity, Record<number, number | null>> | undefined,
  cutoffs: EvaProfitCutoff[],
  month: number,
  commodity: FinanceCommodity | 'all',
  metric: 'grossProfit' | 'profitBeforeTax',
  expectedCommodities: FinanceCommodity[] = FINANCE_COMMODITY_LIST.map((item) => item.id),
  estateScoped = false,
): number | null {
  const selected = commodity === 'all' ? expectedCommodities : [commodity]
  const cumulative = (id: FinanceCommodity, m: number): number | null => {
    const cutoff = cutoffs.find((item) => item.commodity === id && item.month === m)
    if (!estateScoped && cutoff?.regionalReal) return cutoff.regionalReal[metric]
    if (!cutoff || (metric === 'grossProfit' ? grossProfitCutoffStatus(cutoff) : cutoff.status) !== 'complete' || !cutoff.records.length) return null
    if (cutoff.records.some((record) => record[metric] === null || !Number.isFinite(record[metric]))) return null
    return cutoff.records.reduce((sum, record) => sum + record[metric]!, 0)
  }
  let matched = 0
  let observed = 0
  for (const id of selected) {
    for (let m = 1; m <= month; m++) {
      const budget = plans?.get(id)?.[m]
      if (budget === null || budget === undefined || !Number.isFinite(budget)) continue
      const current = cumulative(id, m)
      const previous = m === 1 ? 0 : cumulative(id, m - 1)
      if (current === null || previous === null) return null
      matched += current - previous
      observed++
    }
  }
  return observed ? matched : null
}

export function buildFinanceMonthlyComparison(
  real: number | null,
  rkap: number | null,
  direction: 'profit' | 'cost',
  rkapStatus: FinanceDataStatus = 'complete',
  matchedReal: number | null = null,
): FinanceMonthlyComparison {
  const basis = rkapStatus === 'partial' ? 'matched' : 'full'
  const comparableReal = basis === 'matched' ? matchedReal : real
  if (comparableReal === null || rkap === null || !Number.isFinite(comparableReal) || !Number.isFinite(rkap)) {
    return { matchedReal: basis === 'matched' ? matchedReal : null, variance: null, achievementPercent: null, favorability: 'unavailable', basis: 'unavailable' }
  }
  const variance = comparableReal - rkap
  return {
    matchedReal: basis === 'matched' ? matchedReal : null,
    variance,
    achievementPercent: rkap > 0 ? comparableReal / rkap * 100 : null,
    favorability: variance === 0 ? 'neutral' : (direction === 'profit' ? variance > 0 : variance < 0) ? 'favorable' : 'unfavorable',
    basis,
  }
}

/**
 * Builds the canonical FinanceSummaryData
 */
const estateIdentity = (name: string) => name.toUpperCase().replace(/[^A-Z0-9]/g, '')

function grossProfitDifferenceCount(left: EvaProfitCutoff, right: EvaProfitCutoff): number {
  const leftByName = new Map(left.records.map((record) => [estateIdentity(record.estateName), record.grossProfit]))
  const rightByName = new Map(right.records.map((record) => [estateIdentity(record.estateName), record.grossProfit]))
  const names = new Set([...leftByName.keys(), ...rightByName.keys()])
  return [...names].filter((name) => {
    const actual = leftByName.get(name)
    const comparison = rightByName.get(name)
    return actual === undefined || comparison === undefined || actual === null || comparison === null
      || Math.abs(actual - comparison) > 1_000
  }).length
}

function compatibleProfitCutoffs(current: EvaProfitCutoff, previous: EvaProfitCutoff): boolean {
  if (current.sourceSheet === previous.sourceSheet) return true
  if (!current.sourceSheet.startsWith('FORMAT EVA') || !previous.sourceSheet.startsWith('FORMAT EVA')) return false
  const currentNames = current.records.map((record) => estateIdentity(record.estateName))
  const previousNames = previous.records.map((record) => estateIdentity(record.estateName))
  return currentNames.length > 0 && currentNames.length === previousNames.length
    && new Set(currentNames).size === currentNames.length
    && new Set(previousNames).size === previousNames.length
    && currentNames.every((name) => previousNames.includes(name))
}

function grossProfitTransitionNote(
  ingested: IngestedFinanceData, commodity: FinanceCommodity, estateName: string,
  current: EvaProfitCutoff, previous: EvaProfitCutoff,
): string | null {
  if (current.sourceSheet === previous.sourceSheet
    || current.sourceSheet.startsWith('FORMAT EVA') && previous.sourceSheet.startsWith('FORMAT EVA')) return null
  const identity = estateIdentity(estateName)
  const comparable = (selected: EvaProfitCutoff, month: number): boolean => {
    const detail = ingested.evaDetailProfitCutoffs?.find((item) => item.month === month && item.commodity === commodity)
    if (!detail) return false
    const sourceRow = selected.records.filter((row) => estateIdentity(row.estateName) === identity)
    const detailRow = detail!.records.filter((row) => estateIdentity(row.estateName) === identity)
    return sourceRow.length === 1 && detailRow.length === 1
      && sourceRow[0]!.grossProfit !== null && detailRow[0]!.grossProfit !== null
      && Math.abs(sourceRow[0]!.grossProfit - detailRow[0]!.grossProfit) <= (selected.sourceSheet === 'FORMAT EVA' ? 1_000 : 0)
  }
  return comparable(previous, previous.month) && comparable(current, current.month) ? null
    : 'Indikatif: selisih YTD melintasi sumber REAL; kemungkinan mencakup penyesuaian periode sebelumnya.'
}

function grossProfitEstateDifferenceNote(
  ingested: IngestedFinanceData, commodity: FinanceCommodity, estateName: string, cutoff: EvaProfitCutoff,
): string | null {
  if (cutoff.sourceSheet !== 'REAL SD' && cutoff.sourceSheet !== 'FORMAT EVA') return null
  const detail = ingested.evaDetailProfitCutoffs?.find((item) => item.month === cutoff.month && item.commodity === commodity)
  if (!detail) return null
  const name = estateIdentity(estateName)
  const selected = cutoff.records.filter((record) => estateIdentity(record.estateName) === name)
  const compared = detail!.records.filter((record) => estateIdentity(record.estateName) === name)
  if (selected.length !== 1) return null
  if (!compared.length) return `${cutoff.sourceSheet} memuat kebun ini, tetapi tab detail komoditas tidak.`
  if (compared.length !== 1 || selected[0]!.grossProfit === null || compared[0]!.grossProfit === null) return null
  return Math.abs(selected[0]!.grossProfit - compared[0]!.grossProfit) > 1_000
    ? `Laba Kotor kebun ini berbeda antara ${cutoff.sourceSheet} dan tab detail; angka mengikuti ${cutoff.sourceSheet}.` : null
}

function profitEstateMonthlyTrend(
  ingested: IngestedFinanceData, commodity: FinanceCommodity, estateName: string, period: number,
): FinanceEstateMonthlyPoint[] {
  const cutoffs = ingested.evaGrossProfitCutoffs ?? ingested.evaProfitCutoffs ?? []
  const detail = ingested.evaData.detailByCommodity.get(commodity)
  const identity = estateIdentity(estateName)
  const planMatches = detail?.records.filter((record) => estateIdentity(record.estateName) === identity) ?? []
  const estatePlans = ingested.evaData.estateGrossProfitRkapByCommodity?.get(commodity)
  const sourcePlan = estatePlans?.get(evaRkapEstateIdentity(estateName))
  return Array.from({ length: period }, (_, index) => {
    const month = index + 1
    const current = cutoffs.find((item) => item.month === month && item.commodity === commodity)
    const previous = month > 1 ? cutoffs.find((item) => item.month === month - 1 && item.commodity === commodity) : null
    const matches = current?.records.filter((record) => estateIdentity(record.estateName) === identity) ?? []
    const previousMatches = previous?.records.filter((record) => estateIdentity(record.estateName) === identity) ?? []
    const canUseReal = grossProfitCutoffStatus(current) === 'complete' && matches.length === 1
      && (month === 1 || grossProfitCutoffStatus(previous) === 'complete' && previousMatches.length === 1)
    const cumulative = matches[0]?.grossProfit
    const previousCumulative = previousMatches[0]?.grossProfit
    const real = canUseReal && cumulative !== null && cumulative !== undefined
      && (month === 1 || previousCumulative !== null && previousCumulative !== undefined)
      ? month === 1 ? cumulative : cumulative - previousCumulative! : null
    const plan = estatePlans ? sourcePlan?.[month] ?? null
      : planMatches.length === 1 ? planMatches[0]?.monthly[month]?.grossProfit.rkap ?? null : null
    const realNote = real === null || !current ? null
      : month > 1 && previous ? grossProfitTransitionNote(ingested, commodity, estateName, current, previous)
        ?? grossProfitEstateDifferenceNote(ingested, commodity, estateName, current)
        : grossProfitEstateDifferenceNote(ingested, commodity, estateName, current)
    return {
      month, real, rkap: plan,
      realStatus: real !== null ? realNote ? 'partial' : 'complete'
        : current ? 'partial' : 'unavailable',
      rkapStatus: plan !== null ? 'complete' : 'unavailable',
      realSource: current?.sourceSheet ?? null,
      rkapSource: plan !== null ? estatePlans ? 'RKAP' : detail?.sheetName ?? null : null,
      realNote,
    }
  })
}

function cashCostEstateMonthlyTrend(
  records: Lm13EstateMonthRecord[], selected: Lm13EstateMonthRecord, period: number,
): FinanceEstateMonthlyPoint[] {
  const identity = estateIdentity(selected.estateName)
  return Array.from({ length: period }, (_, index) => {
    const month = index + 1
    const matches = records.filter((record) => record.month === month && record.commodity === selected.commodity
      && estateIdentity(record.estateName) === identity
      && record.isSpecialAllocation === selected.isSpecialAllocation && !record.isRegionalConsolidated)
    const record = matches.length === 1 ? matches[0] : null
    const real = record?.monthly.real.cashCost ?? null
    const rkap = record?.monthly.rkap.cashCost ?? null
    return {
      month, real, rkap,
      realStatus: real !== null ? record!.monthly.real.status : matches.length ? 'partial' : 'unavailable',
      rkapStatus: rkap !== null ? record!.monthly.rkap.status : matches.length ? 'partial' : 'unavailable',
      realSource: record ? 'LM 13 Biaya Produksi' : null,
      rkapSource: record ? 'LM 13 Biaya Produksi' : null,
    }
  })
}

function buildProfitComposition(
  ingested: IngestedFinanceData,
  period: number,
  selectedCommodity: FinanceCommodity | 'all',
  eligibleCommodities?: FinanceCommodity[],
  estateScoped = false,
): FinanceProfitComposition {
  const definitions = FINANCE_COMMODITY_LIST.filter((item) => (selectedCommodity === 'all' || item.id === selectedCommodity)
    && (!eligibleCommodities || eligibleCommodities.includes(item.id)))
  const cutoffs = ingested.evaGrossProfitCutoffs ?? ingested.evaProfitCutoffs ?? []
  const sourceSheets = new Set<string>()
  const sourceWarnings = new Set<string>()
  const commodities = definitions.map((definition) => {
    const cutoff = cutoffs.find((item) => item.month === period && item.commodity === definition.id)
    if (cutoff) {
      sourceSheets.add(cutoff.sourceSheet)
      for (const warning of cutoff.grossProfitWarnings ?? cutoff.warnings ?? []) sourceWarnings.add(warning)
    }
    const seen = new Set<string>()
    let duplicate = false
    const detail = cutoff && !cutoff.sourceSheet.startsWith('FORMAT EVA')
      ? ingested.evaData.detailByCommodity.get(definition.id) : undefined
    const estatePlans = ingested.evaData.estateGrossProfitRkapByCommodity?.get(definition.id)
    const estates = (cutoff?.records ?? []).map((record) => {
      const key = record.estateName.toUpperCase().replace(/[^A-Z0-9]/g, '')
      if (seen.has(key)) duplicate = true
      seen.add(key)
      const sourcePlan = estatePlans?.get(evaRkapEstateIdentity(record.estateName))
      const planValues = sourcePlan && Array.from({ length: period }, (_, index) => sourcePlan[index + 1])
      const observedPlan = planValues?.filter((value): value is number => value !== null && value !== undefined && Number.isFinite(value)) ?? []
      const rkap = estatePlans ? observedPlan.length ? observedPlan.reduce((sum, value) => sum + value, 0) : null
        : detail?.records.find((item) => item.estateCode === record.estateCode)
          ?.cumulative[period]?.grossProfit.rkap ?? null
      const rkapStatus: FinanceDataStatus = estatePlans
        ? observedPlan.length === period ? 'complete' : observedPlan.length ? 'partial' : 'unavailable'
        : rkap !== null ? 'complete' : 'unavailable'
      return {
        estateCode: record.estateCode, estateName: record.estateName, real: record.grossProfit,
        rkap, rkapStatus, rkapCoverage: { observed: estatePlans ? observedPlan.length : rkap !== null ? period : 0, expected: period },
        achievementPercent: rkapStatus === 'complete' ? buildMetricComparison(record.grossProfit, rkap).achievementPercent : null,
        monthlyTrend: profitEstateMonthlyTrend(ingested, definition.id, record.estateName, period),
      }
    })
    const estatesComplete = grossProfitCutoffStatus(cutoff) === 'complete' && estates.length > 0 && !duplicate
      && estates.every((estate) => estate.real !== null && Number.isFinite(estate.real))
    const real = !estateScoped && cutoff?.regionalReal
      ? cutoff.regionalReal.grossProfit
      : estatesComplete ? estates.reduce((sum, estate) => sum + estate.real!, 0) : null
    const complete = real !== null
    // Only detail statements have an independently labeled cumulative RKAP Gross Profit.
    const estateRkap = (estatePlans || detail) && estates.length && estates.every((estate) => estate.rkap !== null && Number.isFinite(estate.rkap))
      ? estates.reduce((sum, estate) => sum + estate.rkap!, 0) : null
    const sourceRkap = detail?.cumulativeTotals[period]?.grossProfit.rkap ?? null
    const detailRkap = estatePlans ? estateRkap : estateRkap !== null && estateRkap === sourceRkap ? estateRkap : null
    const comparison = buildMetricComparison(real, detailRkap)
    const rkapStatus: FinanceDataStatus = !(!estateScoped && cutoff?.regionalReal) && !duplicate && detailRkap !== null
      && estates.every((estate) => estate.rkapStatus === 'complete')
      ? 'complete' : estates.some((estate) => estate.rkap !== null) ? 'partial' : 'unavailable'
    return {
      commodity: definition.id, commodityName: definition.name, real,
      rkap: detailRkap, rkapStatus,
      achievementPercent: rkapStatus === 'complete' ? comparison.achievementPercent : null,
      status: (complete ? 'complete' : cutoff ? 'partial' : 'unavailable') as FinanceDataStatus,
      estates,
    }
  })
  const complete = commodities.length > 0 && commodities.every((item) => item.status === 'complete')
  return {
    month: period,
    status: complete ? 'complete' : commodities.some((item) => item.real !== null) ? 'partial' : 'unavailable',
    totalReal: complete ? commodities.reduce((sum, item) => sum + item.real!, 0) : null,
    sourceSheets: [...sourceSheets], sourceWarnings: [...sourceWarnings], commodities,
  }
}

export function buildFinanceSummaryData(
  ingested: IngestedFinanceData,
  params: FinanceQueryParams
): FinanceSummaryData {
  const estateOptions = financeEstateOptions(ingested.lm13Records)
  ingested = scopeFinanceEstate(ingested, params.estate)
  // Keep source allocation records available to the parser, but never count
  // them as estates or include them in dashboard Cash Cost calculations.
  const lm13Records = ingested.lm13Records.filter((record) => !record.isSpecialAllocation)
  const { evaData } = ingested
  const { period, commodity, basis } = params
  const estateScoped = Boolean(params.estate && params.estate !== 'all')
  const profitCommodities = estateScoped
    ? [...new Set(lm13Records.filter((record) => !record.isSpecialAllocation).map((record) => record.commodity))]
    : FINANCE_COMMODITY_LIST.map((item) => item.id)
  const scopedProfitPlans = (plans: EvaDataset['estateGrossProfitRkapByCommodity']) => {
    const result = new Map<FinanceCommodity, Record<number, number | null>>()
    for (const id of profitCommodities) {
      const estatePlans = plans?.get(id)
      // More than one matching estate plan is ambiguous; never sum it silently.
      if (estatePlans?.size === 1) result.set(id, [...estatePlans.values()][0]!)
    }
    return result
  }
  const grossProfitPlans = estateScoped
    ? scopedProfitPlans(evaData.estateGrossProfitRkapByCommodity)
    : evaData.rkap?.monthlyGrossProfitByCommodity
  const profitBeforeTaxPlans = estateScoped
    ? scopedProfitPlans(evaData.estateProfitBeforeTaxRkapByCommodity)
    : evaData.rkap?.monthlyProfitBeforeTaxByCommodity

  // Filter LM13 records for the target period
  const matchingRecords = lm13Records.filter((r) => {
    if (r.month !== period) return false
    if (r.isRegionalConsolidated) return false
    if (commodity !== 'all' && r.commodity !== commodity) return false
    return true
  })

  const breakdowns = matchingRecords.map((r) => (basis === 'cumulative' ? r.cumulative : r.monthly))
  const lm13Totals = aggregateBreakdowns(breakdowns)

  // EVA commodity statements are the period-aware source for both the
  // contribution chart and the Summary Net Sales KPI.
  const detailKpis = getEvaDetailMetrics(evaData, period, commodity, basis)
  const hasCommodityDetails = evaData.detailByCommodity.size > 0
  const salesPlans = evaData.rkap?.monthlyNetSalesByCommodity
  const operatingPlans = evaData.rkap?.monthlyOperatingProfitByCommodity
  let netSalesReal: number | null = null
  let netSalesRkap: number | null = null

  if (hasCommodityDetails) {
    netSalesReal = detailKpis.netSales.real
    netSalesRkap = salesPlans?.size
      ? getRkapPlanMetric(salesPlans, period, commodity, basis)
      : detailKpis.netSales.rkap
  } else if (basis === 'cumulative') {
    // Sum months 1..period
    for (let m = 1; m <= period; m++) {
      const realM = evaData.realSd?.monthlyNetSalesReal[m]
      const rkapM = evaData.rkap?.monthlyNetSalesRkap[m]
      if (realM !== null && realM !== undefined) netSalesReal = (netSalesReal || 0) + realM
      if (rkapM !== null && rkapM !== undefined) netSalesRkap = (netSalesRkap || 0) + rkapM
    }
  } else {
    netSalesReal = evaData.realSd?.monthlyNetSalesReal[period] ?? null
    netSalesRkap = evaData.rkap?.monthlyNetSalesRkap[period] ?? null
  }

  // Detail sheets provide period-aware P&L; snapshot remains the fallback.
  // A snapshot can only supply a KPI for its own reporting month.
  const snap = basis === 'cumulative'
    ? ingested.evaSnapshots?.[period]
      ?? (normalizeMonthName(evaData.snapshot?.reportingMonth || '') === period ? evaData.snapshot : undefined)
    : undefined
  const estateSnapshotMetric = (metric: 'grossProfit' | 'operatingProfit' | 'profitBeforeTax', side: 'real' | 'rkap') => {
    if (!params.estate || params.estate === 'all' || !snap) return null
    const expected = new Set(matchingRecords.map((record) => record.commodity))
    const records = snap.records.filter((record) => record.commodity && expected.has(record.commodity))
    if (!expected.size || records.length !== expected.size
      || new Set(records.map((record) => record.commodity)).size !== expected.size) return null
    const values = records.map((record) => record[side][metric])
    return values.every((value): value is number => value !== null && Number.isFinite(value))
      ? values.reduce((sum, value) => sum + value, 0) : null
  }
  const operatingRealAt = (month: number, selectedCommodity: FinanceCommodity | 'all'): number | null => {
    if (month <= 7) return getEvaDetailMetrics(evaData, month, selectedCommodity, 'cumulative').operatingProfit.real
    const snapshot = ingested.evaSnapshots?.[month]
      ?? (normalizeMonthName(evaData.snapshot?.reportingMonth || '') === month ? evaData.snapshot : undefined)
    if (!snapshot) return null
    if (!estateScoped && selectedCommodity === 'all') return snapshot.regionalConsolidated?.real.operatingProfit ?? null
    const expected = lm13Records.filter((record) => record.month === month
      && !record.isRegionalConsolidated && !record.isSpecialAllocation
      && (selectedCommodity === 'all' || record.commodity === selectedCommodity))
    if (!expected.length) return null
    let total = 0
    for (const record of expected) {
      const matches = snapshot.records.filter((item) => !item.isRegionalConsolidated
        && item.commodity === record.commodity
        && estateIdentity(item.estateName) === estateIdentity(record.estateName))
      if (matches.length !== 1 || matches[0]!.real.operatingProfit === null) return null
      total += matches[0]!.real.operatingProfit!
    }
    return total
  }
  const cutoffGross = basis === 'cumulative' && period >= 8
    ? aggregateProfitCutoff(ingested.evaProfitCutoffs ?? [], lm13Records, period, commodity,
      ingested.evaGrossProfitCutoffs ?? [], profitCommodities, estateScoped).grossProfitReal : null
  const grossPlan = basis === 'cumulative' && period >= 8
    ? getProfitRkapYtd(grossProfitPlans, period, commodity, profitCommodities) : null
  // Detail blocks after July are incomplete. The dated EVA snapshot cut-off is
  // authoritative for Gross Profit and must not be shadowed by a stale zero.
  const grossReal = basis === 'cumulative' && period >= 8
    ? cutoffGross ?? (estateScoped ? estateSnapshotMetric('grossProfit', 'real') : null)
    : detailKpis.grossProfit.real ?? estateSnapshotMetric('grossProfit', 'real')
      ?? snap?.regionalConsolidated?.real.grossProfit ?? null
  const grossRkap = basis === 'cumulative' && period >= 8
    ? grossPlan?.status === 'complete' ? grossPlan.value : null
    : detailKpis.grossProfit.rkap ?? snap?.regionalConsolidated?.rkap.grossProfit ?? null
  const opReal = basis === 'cumulative' && period >= 8 ? operatingRealAt(period, commodity)
    : detailKpis.operatingProfit.real ?? estateSnapshotMetric('operatingProfit', 'real')
      ?? snap?.regionalConsolidated?.real.operatingProfit ?? null
  const opRkap = operatingPlans?.size
    ? getRkapPlanMetric(operatingPlans, period, commodity, basis)
    : detailKpis.operatingProfit.rkap ?? snap?.regionalConsolidated?.rkap.operatingProfit ?? null
  const pbtCutoffs = ingested.evaProfitCutoffs ?? []
  const pbtAt = (month: number) => aggregateProfitCutoff(
    pbtCutoffs, lm13Records, month, commodity, ingested.evaGrossProfitCutoffs ?? pbtCutoffs,
    profitCommodities, estateScoped,
  ).profitBeforeTaxReal
  const pbtReal = pbtCutoffs.length
    ? basis === 'monthly' && period > 1 ? difference(pbtAt(period), pbtAt(period - 1), false) : pbtAt(period)
    : detailKpis.profitBeforeTax.real ?? estateSnapshotMetric('profitBeforeTax', 'real')
      ?? (commodity === 'all' && !estateScoped ? snap?.regionalConsolidated?.real.profitBeforeTax : null) ?? null
  const pbtPlan = getProfitRkapYtd(profitBeforeTaxPlans, period, commodity, profitCommodities)
  const previousPbtPlan = basis === 'monthly' && period > 1
    ? getProfitRkapYtd(profitBeforeTaxPlans, period - 1, commodity, profitCommodities) : null
  const pbtRkap = profitBeforeTaxPlans?.size
    ? pbtPlan.status === 'complete' && (!previousPbtPlan || previousPbtPlan.status === 'complete')
      ? basis === 'monthly' && previousPbtPlan ? pbtPlan.value! - previousPbtPlan.value! : pbtPlan.value
      : null
    : detailKpis.profitBeforeTax.rkap
      ?? (commodity === 'all' && !estateScoped ? snap?.regionalConsolidated?.rkap.profitBeforeTax : null) ?? null

  const cashCostTotalReal = lm13Totals.cashCostReal
  const cashCostTotalRkap = lm13Totals.cashCostRkap
  const hppTotalReal = lm13Totals.totalProductionCostReal
  const hppTotalRkap = lm13Totals.totalProductionCostRkap
  const dryProdReal = lm13Totals.dryProductionReal
  const dryProdRkap = lm13Totals.dryProductionRkap

  const kpi = {
    netSales: buildMetricComparison(netSalesReal, netSalesRkap),
    grossProfit: buildMetricComparison(grossReal, grossRkap),
    operatingProfit: buildMetricComparison(opReal, opRkap),
    profitBeforeTax: buildMetricComparison(pbtReal, pbtRkap),
    cashCostTotal: buildMetricComparison(cashCostTotalReal, cashCostTotalRkap),
    hppTotal: buildMetricComparison(hppTotalReal, hppTotalRkap),
    dryProductionKg: buildMetricComparison(dryProdReal, dryProdRkap),
    cashCostPerKg: buildMetricComparison(
      calculateWeightedRate(cashCostTotalReal, dryProdReal),
      calculateWeightedRate(cashCostTotalRkap, dryProdRkap)
    ),
  }

  // Compare estate and commodity scopes before dividing monetary totals. The
  // Summary KPIs above can be partial independently, so they are not safe ratio
  // inputs when one source covers fewer estates than the other.
  const financialRatiosAt = (ratioPeriod: number): FinanceSummaryFinancialRatios => {
  const period = ratioPeriod
  const ratioRecords = lm13Records.filter((record) => record.month === period && !record.isRegionalConsolidated
    && (commodity === 'all' || record.commodity === commodity))
  const ratioCommodities = commodity === 'all'
    ? params.estate && params.estate !== 'all'
      ? [...new Set(lm13Records.map((record) => record.commodity))]
      : FINANCE_COMMODITY_LIST.map(({ id }) => id)
    : [commodity]
  const ratioBucket = basis === 'cumulative' ? 'cumulative' : 'monthly'
  const costRatioRows: FinanceRatioObservation[] = []
  const grossRatioRows: FinanceRatioObservation[] = []
  const operatingRatioRows: FinanceRatioObservation[] = []
  const costRkapReference: FinanceRatioRkapReference[] = []
  const grossRkapReference: FinanceRatioRkapReference[] = []
  const operatingRkapReference: FinanceRatioRkapReference[] = []
  for (const id of ratioCommodities) {
    const detail = evaData.detailByCommodity.get(id)
    const eligibleEstate = (name: string) => !/RAKYAT|ANEKA\s+KAYU/i.test(name)
    const evaEstates = (detail?.records ?? []).filter((row) => !row.isRegionalConsolidated && eligibleEstate(row.estateName))
    const costEstates = ratioRecords.filter((row) => row.commodity === id && !row.isSpecialAllocation && eligibleEstate(row.estateName))
    const evaByName = new Map<string, typeof evaEstates>()
    const costByName = new Map<string, typeof costEstates>()
    for (const row of evaEstates) {
      const key = estateIdentity(row.estateName)
      evaByName.set(key, [...(evaByName.get(key) ?? []), row])
    }
    for (const row of costEstates) {
      const key = estateIdentity(row.estateName)
      costByName.set(key, [...(costByName.get(key) ?? []), row])
    }

    const salesPlan = getRkapPlanMetric(evaData.rkap?.monthlyNetSalesByCommodity, period, id, basis)
    const grossPlan = getRkapPlanMetric(evaData.rkap?.monthlyGrossProfitByCommodity, period, id, basis)
    const operatingPlan = getRkapPlanMetric(evaData.rkap?.monthlyOperatingProfitByCommodity, period, id, basis)
    const cashPlan = costEstates.length && costEstates.every((row) => row[ratioBucket].rkap.cashCost !== null)
      ? costEstates.reduce((sum, row) => sum + row[ratioBucket].rkap.cashCost!, 0) : null
    costRkapReference.push({ commodity: id, numerator: cashPlan, denominator: salesPlan })
    grossRkapReference.push({ commodity: id, numerator: grossPlan, denominator: salesPlan })
    operatingRkapReference.push({ commodity: id, numerator: operatingPlan, denominator: salesPlan })
    const verifiedPlan = (metric: 'netSales' | 'grossProfit' | 'operatingProfit', plan: number | null) => {
      if (plan === null) return true // A labeled detail RKAP remains independently usable.
      const values = evaEstates.map((row) => row[ratioBucket][period]?.[metric].rkap ?? null)
      return values.length > 0 && values.every((value): value is number => value !== null && Number.isFinite(value))
        && Math.abs(values.reduce((sum, value) => sum + value, 0) - plan) <= values.length * 1_000
    }
    const salesRkapVerified = verifiedPlan('netSales', salesPlan)
    const grossRkapVerified = verifiedPlan('grossProfit', grossPlan)
    const operatingRkapVerified = verifiedPlan('operatingProfit', operatingPlan)
    const grossCutoffs = ingested.evaGrossProfitCutoffs ?? ingested.evaProfitCutoffs
    const cutoff = grossCutoffs?.find((item) => item.month === period && item.commodity === id)
    const previousCutoff = grossCutoffs?.find((item) => item.month === period - 1 && item.commodity === id)
    const grossFromCutoff = (name: string): number | null | undefined => {
      if (!cutoff) return undefined // Synthetic or older sources may only carry the detail statement.
      if (grossProfitCutoffStatus(cutoff) !== 'complete') return null
      const matches = cutoff.records.filter((row) => estateIdentity(row.estateName) === name)
      if (matches.length !== 1 || matches[0]!.grossProfit === null) return null
      if (basis === 'cumulative' || period === 1) return matches[0]!.grossProfit
      if (!previousCutoff || grossProfitCutoffStatus(previousCutoff) !== 'complete') return null
      const previousMatches = previousCutoff.records.filter((row) => estateIdentity(row.estateName) === name)
      return previousMatches.length === 1 && previousMatches[0]!.grossProfit !== null
        ? matches[0]!.grossProfit - previousMatches[0]!.grossProfit! : null
    }

    const keys = new Set([...evaByName.keys(), ...costByName.keys()])
    for (const key of keys) {
      const eva = evaByName.get(key)?.length === 1 ? evaByName.get(key)![0] : null
      const lm13 = costByName.get(key)?.length === 1 ? costByName.get(key)![0] : null
      const income = eva?.[ratioBucket][period]
      const cost = lm13?.[ratioBucket]
      const salesReal = income?.netSales.real ?? null
      const salesRkap = salesRkapVerified ? income?.netSales.rkap ?? null : null
      costRatioRows.push({
        commodity: id, estateKey: key,
        realNumerator: cost?.real.cashCost ?? null, realDenominator: salesReal,
        rkapNumerator: cost?.rkap.cashCost ?? null, rkapDenominator: salesRkap,
      })
      if (evaByName.has(key)) {
        const cutoffGross = grossFromCutoff(key)
        grossRatioRows.push({
          commodity: id, estateKey: key,
          realNumerator: cutoffGross === undefined ? income?.grossProfit.real ?? null : cutoffGross,
          realDenominator: salesReal,
          rkapNumerator: grossRkapVerified ? income?.grossProfit.rkap ?? null : null,
          rkapDenominator: salesRkap,
        })
        operatingRatioRows.push({
          commodity: id, estateKey: key,
          realNumerator: income?.operatingProfit.real ?? null,
          realDenominator: salesReal,
          rkapNumerator: operatingRkapVerified ? income?.operatingProfit.rkap ?? null : null,
          rkapDenominator: salesRkap,
        })
      }
    }
  }
  return {
    cashCostAbsorption: buildCashCostAbsorption(ratioRecords, basis, ratioCommodities),
    cashCostRevenue: buildFinancialRatio(costRatioRows, ratioCommodities, 'lower', costRkapReference),
    grossProfitMargin: buildFinancialRatio(grossRatioRows, ratioCommodities, 'higher', grossRkapReference),
    operatingProfitMargin: buildFinancialRatio(operatingRatioRows, ratioCommodities, 'higher', operatingRkapReference),
  }
  }

  // Each gauge searches the already ingested year independently. A valid REAL
  // reading wins over an older reading that merely has a better RKAP comparison.
  const ratioByMonth = new Map<number, FinanceSummaryFinancialRatios>()
  const ratiosFor = (month: number) => {
    let ratios = ratioByMonth.get(month)
    if (!ratios) { ratios = financialRatiosAt(month); ratioByMonth.set(month, ratios) }
    return ratios
  }
  type GaugeKey = 'cashCostAbsorption' | 'cashCostRevenue' | 'grossProfitMargin'
  const invalidReason = (key: GaugeKey, metric: FinanceCashCostAbsorption | FinanceFinancialRatio): string => {
    if (key === 'cashCostAbsorption') {
      const cost = metric as FinanceCashCostAbsorption
      if (cost.coverage.matchedCommodities < cost.coverage.expectedCommodities)
        return `cakupan komoditas Cash Cost LM13 ${cost.coverage.matchedCommodities}/${cost.coverage.expectedCommodities}`
      return cost.coverage.expectedPairs === 0 ? 'observasi Cash Cost LM13 tidak tersedia'
        : 'pasangan Cash Cost REAL dan RKAP LM13 yang valid tidak tersedia'
    }
    const ratio = metric as FinanceFinancialRatio
    if (ratio.realDenominator === null) return 'Net Sales REAL EVA tidak tersedia pada cakupan yang cocok'
    if (ratio.realDenominator <= 0) return 'Net Sales REAL EVA tidak positif'
    if (ratio.realNumerator === null) return key === 'cashCostRevenue'
      ? 'Cash Cost REAL LM13 tidak tersedia pada cakupan yang cocok'
      : 'Laba Kotor REAL EVA tidak tersedia pada cakupan yang cocok'
    if (ratio.coverage.realCommodities < ratio.coverage.expectedCommodities)
      return `cakupan komoditas REAL ${ratio.coverage.realCommodities}/${ratio.coverage.expectedCommodities}`
    return 'pasangan pembilang dan Net Sales REAL tidak valid'
  }
  const latest = <K extends GaugeKey>(key: K): FinanceSummaryFinancialRatios[K] => {
    const skipped: string[] = []
    for (let month = period; month >= 1; month--) {
      const candidate = ratiosFor(month)[key]
      const coversCommodities = key === 'cashCostAbsorption'
        ? (candidate as FinanceCashCostAbsorption).coverage.matchedCommodities === (candidate as FinanceCashCostAbsorption).coverage.expectedCommodities
        : (candidate as FinanceFinancialRatio).coverage.realCommodities === (candidate as FinanceFinancialRatio).coverage.expectedCommodities
      if (candidate.real === null || !Number.isFinite(candidate.real) || !coversCommodities) {
        skipped.push(`${MONTH_NAMES[month - 1]}: ${invalidReason(key, candidate)}`)
        continue
      }
      const isFallback = month !== period
      const isPartial = key === 'cashCostAbsorption'
        ? (candidate as FinanceCashCostAbsorption).status === 'partial'
        : (candidate as FinanceFinancialRatio).realStatus === 'partial'
      const provenance = {
        period: { requestedYear: 2026, requestedMonth: period, effectiveYear: 2026, effectiveMonth: month, basis },
        availability: {
          status: isFallback ? 'fallback' as const : isPartial ? 'partial' as const : 'current' as const,
          isFallback,
          isPartial,
          reason: isFallback ? skipped.join('; ') : isPartial ? 'Cakupan REAL parsial pada periode terpilih.' : null,
        },
      }
      if (key === 'cashCostAbsorption') return { ...candidate, ...provenance } as FinanceSummaryFinancialRatios[K]
      const ratio = candidate as FinanceFinancialRatio
      // A budget from another scope is not a usable comparison, even though
      // the REAL ratio itself remains valid.
      return { ...ratio, ...(ratio.deltaPp === null ? {
        rkap: null, rkapNumerator: null, rkapDenominator: null, rkapStatus: 'unavailable' as const,
      } : {}), ...provenance } as FinanceSummaryFinancialRatios[K]
    }
    const unavailable = ratiosFor(period)[key]
    const provenance = {
      period: { requestedYear: 2026, requestedMonth: period, effectiveYear: null, effectiveMonth: null, basis },
      availability: { status: 'unavailable' as const, isFallback: false, isPartial: false, reason: skipped.join('; ') },
    }
    if (key === 'cashCostAbsorption') return {
      ...unavailable, real: null, deltaPp: null, cashCostReal: null, cashCostRkap: null,
      budgetVariance: null, status: 'unavailable', budgetStatus: 'unavailable', ...provenance,
    } as FinanceSummaryFinancialRatios[K]
    return {
      ...unavailable, real: null, rkap: null, deltaPp: null,
      realNumerator: null, realDenominator: null, rkapNumerator: null, rkapDenominator: null,
      realStatus: 'unavailable', rkapStatus: 'unavailable', comparisonStatus: 'unavailable', favorability: 'unavailable',
      ...provenance,
    } as FinanceSummaryFinancialRatios[K]
  }
  const financialRatios: FinanceSummaryFinancialRatios = {
    cashCostAbsorption: latest('cashCostAbsorption'),
    cashCostRevenue: latest('cashCostRevenue'),
    grossProfitMargin: latest('grossProfitMargin'),
    // Retained in the existing API contract, but not displayed or given a
    // historical fallback by the three-gauge panel.
    operatingProfitMargin: ratiosFor(period).operatingProfitMargin,
  }

  // Commodity summary items
  const commodityItems: FinanceCommoditySummaryItem[] = []
  for (const c of FINANCE_COMMODITY_LIST) {
    const cRecords = lm13Records.filter((r) => {
      if (r.month !== period) return false
      if (r.isRegionalConsolidated) return false
      return r.commodity === c.id
    })

    const cBreakdowns = cRecords.map((r) => (basis === 'cumulative' ? r.cumulative : r.monthly))
    const cTotals = aggregateBreakdowns(cBreakdowns)

    const cDryReal = cTotals.dryProductionReal
    const cDryRkap = cTotals.dryProductionRkap
    const cCashReal = cTotals.cashCostReal
    const cCashRkap = cTotals.cashCostRkap

    // EVA detail sheets contain period-aware commodity P&L.
    const cSnap = snap?.commodityTotals[c.id]
    const cGrossCutoff = basis === 'cumulative' && period >= 8
      ? aggregateProfitCutoff(ingested.evaProfitCutoffs ?? [], lm13Records, period, c.id,
        ingested.evaGrossProfitCutoffs ?? [], [c.id], estateScoped).grossProfitReal : null
    const cGrossPlan = basis === 'cumulative' && period >= 8
      ? getProfitRkapYtd(grossProfitPlans, period, c.id) : null
    const cDetail = evaData.detailByCommodity.get(c.id)
    const cDetailMetrics = cDetail?.[basis === 'cumulative' ? 'cumulativeTotals' : 'monthlyTotals'][period]
    const cDetailBucket = basis === 'cumulative' ? 'cumulative' : 'monthly'
    const estateNetSales = (cDetail?.records || [])
      .filter((record) => !record.isRegionalConsolidated)
      .flatMap((record) => {
        const metrics = record[cDetailBucket][period]
        if (!metrics) return []
        const netSales = buildMetricComparison(metrics.netSales.real, metrics.netSales.rkap)
        if (netSales.real === null && netSales.rkap === null) return []
        return [{
          commodity: c.id,
          estateCode: record.estateCode,
          estateName: record.estateName,
          netSales,
        }]
      })

    commodityItems.push({
      commodity: c.id,
      commodityName: c.name,
      netSales: buildMetricComparison(
        cDetailMetrics?.netSales.real ?? null,
        salesPlans?.size ? getRkapPlanMetric(salesPlans, period, c.id, basis) : cDetailMetrics?.netSales.rkap ?? null,
      ),
      estates: estateNetSales,
      grossProfit: buildMetricComparison(
        basis === 'cumulative' && period >= 8
          ? cGrossCutoff : cDetailMetrics?.grossProfit.real ?? cSnap?.real.grossProfit ?? null,
        basis === 'cumulative' && period >= 8
          ? cGrossPlan?.status === 'complete' ? cGrossPlan.value : null
          : cDetailMetrics?.grossProfit.rkap ?? cSnap?.rkap.grossProfit ?? null),
      operatingProfit: buildMetricComparison(
        basis === 'cumulative' && period >= 8
          ? operatingRealAt(period, c.id) : cDetailMetrics?.operatingProfit.real ?? cSnap?.real.operatingProfit ?? null,
        operatingPlans?.size ? getRkapPlanMetric(operatingPlans, period, c.id, basis) : cDetailMetrics?.operatingProfit.rkap ?? cSnap?.rkap.operatingProfit ?? null,
      ),
      cashCostTotal: buildMetricComparison(cCashReal, cCashRkap),
      dryProductionKg: buildMetricComparison(cDryReal, cDryRkap),
      cashCostPerKg: buildMetricComparison(calculateWeightedRate(cCashReal, cDryReal), calculateWeightedRate(cCashRkap, cDryRkap)),
      status: cCashReal !== null ? 'complete' : 'unavailable',
    })
  }

  // Monthly trends (12 months)
  const monthAbbrs = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nop', 'Des']
  const monthlyTrends: FinanceMonthlyTrendItem[] = []

  for (let m = 1; m <= 12; m++) {
    const mRecords = lm13Records.filter((r) => {
      if (r.month !== m) return false
      if (r.isRegionalConsolidated) return false
      if (commodity !== 'all' && r.commodity !== commodity) return false
      return true
    })
    // Monthly Performance is always a period-by-period view, independent of the KPI basis filter.
    const mBreakdowns = mRecords.map((r) => r.monthly)
    const mTotals = aggregateBreakdowns(mBreakdowns)

    const detailM = getEvaDetailMetrics(evaData, m, commodity, 'monthly')
    const salesM = hasCommodityDetails
      ? detailM.netSales.real
      : evaData.realSd?.monthlyNetSalesReal[m] ?? null
    const salesRkapM = salesPlans?.size
      ? getRkapPlanMetric(salesPlans, m, commodity, 'monthly')
      : detailM.netSales.rkap
    const operatingM = m >= 8
      ? difference(operatingRealAt(m, commodity), operatingRealAt(m - 1, commodity), false)
      : detailM.operatingProfit.real
    const operatingRkapM = operatingPlans?.size
      ? getRkapPlanMetric(operatingPlans, m, commodity, 'monthly')
      : detailM.operatingProfit.rkap
    const cashM = mTotals.cashCostReal
    const cashRkapM = mTotals.cashCostRkap
    const hppM = mTotals.totalProductionCostReal
    const hppRkapM = mTotals.totalProductionCostRkap
    const dryM = mTotals.dryProductionReal
    const dryRkapM = mTotals.dryProductionRkap
    const rateM = calculateWeightedRate(cashM, dryM)
    const rateRkapM = calculateWeightedRate(cashRkapM, dryRkapM)
    const grossProfitRkap = getProfitRkapYtd(grossProfitPlans, m, commodity, profitCommodities)
    const profitBeforeTaxRkap = getProfitRkapYtd(profitBeforeTaxPlans, m, commodity, profitCommodities)
    const profitReal = aggregateProfitCutoff(ingested.evaProfitCutoffs ?? [], lm13Records, m, commodity,
      ingested.evaGrossProfitCutoffs ?? ingested.evaProfitCutoffs ?? [], profitCommodities, estateScoped)
    const grossMatchedReal = grossProfitRkap.status === 'partial'
      ? getMatchedProfitRealYtd(grossProfitPlans, ingested.evaGrossProfitCutoffs ?? ingested.evaProfitCutoffs ?? [], m, commodity, 'grossProfit', profitCommodities, estateScoped) : null
    const taxMatchedReal = profitBeforeTaxRkap.status === 'partial'
      ? getMatchedProfitRealYtd(profitBeforeTaxPlans, ingested.evaProfitCutoffs ?? [], m, commodity, 'profitBeforeTax', profitCommodities, estateScoped) : null

    monthlyTrends.push({
      month: m,
      monthName: monthAbbrs[m - 1] || 'N/A',
      ...profitReal,
      grossProfitRkap: grossProfitRkap.value,
      grossProfitRkapStatus: grossProfitRkap.status,
      grossProfitRkapCoverage: grossProfitRkap.coverage,
      grossProfitComparison: buildFinanceMonthlyComparison(profitReal.grossProfitReal, grossProfitRkap.value, 'profit', grossProfitRkap.status, grossMatchedReal),
      profitBeforeTaxRkap: profitBeforeTaxRkap.value,
      profitBeforeTaxRkapStatus: profitBeforeTaxRkap.status,
      profitBeforeTaxRkapCoverage: profitBeforeTaxRkap.coverage,
      profitBeforeTaxComparison: buildFinanceMonthlyComparison(profitReal.profitBeforeTaxReal, profitBeforeTaxRkap.value, 'profit', profitBeforeTaxRkap.status, taxMatchedReal),
      profitRkapSourceSheet: evaData.rkap || grossProfitPlans?.size || profitBeforeTaxPlans?.size ? 'RKAP' : null,
      netSales: salesM,
      netSalesRkap: salesRkapM,
      operatingProfit: operatingM,
      operatingProfitRkap: operatingRkapM,
      cashCostTotal: cashM,
      cashCostRkap: cashRkapM,
      cashCostComparison: buildFinanceMonthlyComparison(cashM, cashRkapM, 'cost'),
      cashCostPerKgRkap: rateRkapM,
      cashCostPerKgComparison: buildFinanceMonthlyComparison(rateM, rateRkapM, 'cost'),
      hppTotal: hppM,
      hppTotalRkap: hppRkapM,
      dryProductionKg: dryM,
      dryProductionRkap: dryRkapM,
      cashCostPerKg: rateM,
      status: cashM !== null || salesM !== null ? (m === 10 ? 'partial' : 'complete') : 'unavailable',
    })
  }

  // Regional 5 stays as reported by the sheet. Its Arabica Cash Cost can
  // differ from the estate sum because the special allocation is excluded.
  // Regional Benchmark (Regional 5)
  const reg5Records = lm13Records.filter((r) => r.month === period && r.isRegionalConsolidated)
  const reg5Breakdowns = reg5Records.map((r) => (basis === 'cumulative' ? r.cumulative : r.monthly))
  const reg5Totals = aggregateBreakdowns(reg5Breakdowns)

  const regionalBenchmark = params.estate && params.estate !== 'all' ? null : {
    estateCode: 'REG5' as const,
    estateName: 'PTPN I REGIONAL 5' as const,
    netSales: buildMetricComparison(netSalesReal, netSalesRkap),
    grossProfit: buildMetricComparison(grossReal, grossRkap),
    operatingProfit: buildMetricComparison(opReal, opRkap),
    cashCostTotal: buildMetricComparison(reg5Totals.cashCostReal, reg5Totals.cashCostRkap),
  }

  const sourceWarnings = [
    ...(ingested.evaReadError ? [ingested.evaReadError] : []),
    ...(period === 11 ? ingested.diagnostics.warnings.filter(warning => warning.startsWith('EVA November ·')) : []),
    ...(params.estate && params.estate !== 'all' ? ['RKAP komoditas dan snapshot regional tidak digunakan untuk filter kebun.'] : []),
  ]
  const profitComposition = buildProfitComposition(ingested, period, commodity,
    estateScoped ? [...new Set(lm13Records.map((record) => record.commodity))] : undefined, estateScoped)
  const estateFinancialStrip = buildEstateFinancialStrip(ingested, period, commodity, basis)

  return {
    estateOptions,
    kpi,
    sourceWarnings,
    commodities: commodityItems,
    estateFinancialStrip,
    monthlyTrends,
    financialRatios,
    profitComposition,
    profitLoss: buildFinanceProfitLossData({ kpi, commodities: commodityItems, estateFinancialStrip, monthlyTrends, profitComposition, sourceWarnings,
      matrixContext: { cutoffs: ingested.evaProfitCutoffs ?? [], commodityPlans: profitBeforeTaxPlans,
        estatePlans: evaData.estateProfitBeforeTaxRkapByCommodity, period, startMonth: 1, basis, estateScoped,
        selectedCommodity: commodity } }),
    regionalBenchmark,
  }
}

/**
 * Builds the canonical FinanceCashCostData
 */
export function buildFinanceCashCostData(
  ingested: IngestedFinanceData,
  params: FinanceQueryParams
): FinanceCashCostData {
  ingested = scopeFinanceEstate(ingested, params.estate)
  const lm13Records = ingested.lm13Records.filter((record) => !record.isSpecialAllocation)
  const { period, commodity, basis } = params

  // 1. Filter records for target month and commodity
  // Separate general estates from regional 5
  const nonRegionalRecords = lm13Records.filter((r) => {
    if (r.month !== period) return false
    if (r.isRegionalConsolidated) return false
    if (commodity !== 'all' && r.commodity !== commodity) return false
    return true
  })

  const regionalRecord = lm13Records.find((r) => {
    if (r.month !== period) return false
    if (!r.isRegionalConsolidated) return false
    if (commodity !== 'all' && r.commodity !== commodity) return false
    return true
  })

  // Aggregate totals across all relevant non-regional estates
  const breakdowns = nonRegionalRecords.map((r) => (basis === 'cumulative' ? r.cumulative : r.monthly))
  const totals = aggregateBreakdowns(breakdowns)

  // 2. Build KPI
  const dryProdReal = totals.dryProductionReal
  const dryProdRkap = totals.dryProductionRkap
  const cashCostReal = totals.cashCostReal
  const cashCostRkap = totals.cashCostRkap
  const hppReal = totals.totalProductionCostReal
  const hppRkap = totals.totalProductionCostRkap

  const kpi = {
    totalCashCost: buildMetricComparison(cashCostReal, cashCostRkap),
    cashCostPerKg: buildMetricComparison(calculateWeightedRate(cashCostReal, dryProdReal), calculateWeightedRate(cashCostRkap, dryProdRkap)),
    totalHpp: buildMetricComparison(hppReal, hppRkap),
    hppPerKg: buildMetricComparison(calculateWeightedRate(hppReal, dryProdReal), calculateWeightedRate(hppRkap, dryProdRkap)),
    dryProductionKg: buildMetricComparison(dryProdReal, dryProdRkap),
  }

  // 3. Build Cost Hierarchy
  const costHierarchy = buildHierarchicalCostBreakdown(totals, period === 10 ? 'partial' : 'complete')

  // 4. Commodity Breakdown (6 commodities)
  const commodities: FinanceCommodityCashCostItem[] = []
  for (const c of FINANCE_COMMODITY_LIST) {
    const cRecords = lm13Records.filter((r) => {
      if (r.month !== period) return false
      if (r.isRegionalConsolidated) return false
      return r.commodity === c.id
    })

    const cBreakdowns = cRecords.map((r) => (basis === 'cumulative' ? r.cumulative : r.monthly))
    const cTotals = aggregateBreakdowns(cBreakdowns)

    const cDryReal = cTotals.dryProductionReal
    const cDryRkap = cTotals.dryProductionRkap
    const cCashReal = cTotals.cashCostReal
    const cCashRkap = cTotals.cashCostRkap
    const cHppReal = cTotals.totalProductionCostReal
    const cHppRkap = cTotals.totalProductionCostRkap

    commodities.push({
      commodity: c.id,
      commodityName: c.name,
      dryProductionKg: buildMetricComparison(cDryReal, cDryRkap),
      plantCost: buildMetricComparison(cTotals.plantSubtotalReal, cTotals.plantSubtotalRkap),
      processingCost: buildMetricComparison(cTotals.procSubtotalReal, cTotals.procSubtotalRkap),
      cashCostTotal: buildMetricComparison(cCashReal, cCashRkap),
      cashCostPerKg: buildMetricComparison(calculateWeightedRate(cCashReal, cDryReal), calculateWeightedRate(cCashRkap, cDryRkap)),
      depreciationCost: buildMetricComparison(cTotals.depSubtotalReal, cTotals.depSubtotalRkap),
      hppTotal: buildMetricComparison(cHppReal, cHppRkap),
      hppPerKg: buildMetricComparison(calculateWeightedRate(cHppReal, cDryReal), calculateWeightedRate(cHppRkap, cDryRkap)),
      status: cCashReal !== null ? 'complete' : 'unavailable',
    })
  }

  // 5. Estate Breakdown
  const estates: FinanceEstateCashCostItem[] = []
  for (const rec of nonRegionalRecords) {
    const b = basis === 'cumulative' ? rec.cumulative : rec.monthly
    const r = b.real
    const k = b.rkap

    estates.push({
      estateCode: rec.estateCode,
      estateName: rec.estateName,
      commodity: rec.commodity,
      arealHa: { real: r.arealHa, rkap: k.arealHa },
      dryProductionKg: buildMetricComparison(r.dryProductionKg, k.dryProductionKg),
      plantCost: buildMetricComparison(r.plantCost.subtotal, k.plantCost.subtotal),
      processingCost: buildMetricComparison(r.processingCost.subtotal, k.processingCost.subtotal),
      cashCostTotal: buildMetricComparison(r.cashCost, k.cashCost),
      costHierarchy: buildHierarchicalCostBreakdown(aggregateBreakdowns([b]), r.status),
      monthlyTrend: cashCostEstateMonthlyTrend(lm13Records, rec, period),
      cashCostPerKg: buildMetricComparison(calculateWeightedRate(r.cashCost, r.dryProductionKg), calculateWeightedRate(k.cashCost, k.dryProductionKg)),
      depreciationCost: buildMetricComparison(r.depreciationCost.subtotal, k.depreciationCost.subtotal),
      hppTotal: buildMetricComparison(r.totalProductionCost, k.totalProductionCost),
      hppPerKg: buildMetricComparison(calculateWeightedRate(r.totalProductionCost, r.dryProductionKg), calculateWeightedRate(k.totalProductionCost, k.dryProductionKg)),
      isSpecialAllocation: rec.isSpecialAllocation,
      isRegionalConsolidated: false,
      status: r.status,
    })
  }

  // 6. Regional Consolidation Benchmark (isolated). Preserve the raw sheet
  // value even when it includes the excluded Arabica allocation.
  let regionalConsolidation: FinanceEstateCashCostItem | null = null
  if (regionalRecord) {
    const b = basis === 'cumulative' ? regionalRecord.cumulative : regionalRecord.monthly
    const r = b.real
    const k = b.rkap
    regionalConsolidation = {
      estateCode: regionalRecord.estateCode,
      estateName: regionalRecord.estateName,
      commodity: regionalRecord.commodity,
      arealHa: { real: r.arealHa, rkap: k.arealHa },
      dryProductionKg: buildMetricComparison(r.dryProductionKg, k.dryProductionKg),
      plantCost: buildMetricComparison(r.plantCost.subtotal, k.plantCost.subtotal),
      processingCost: buildMetricComparison(r.processingCost.subtotal, k.processingCost.subtotal),
      cashCostTotal: buildMetricComparison(r.cashCost, k.cashCost),
      costHierarchy: buildHierarchicalCostBreakdown(aggregateBreakdowns([b]), r.status),
      monthlyTrend: [],
      cashCostPerKg: buildMetricComparison(calculateWeightedRate(r.cashCost, r.dryProductionKg), calculateWeightedRate(k.cashCost, k.dryProductionKg)),
      depreciationCost: buildMetricComparison(r.depreciationCost.subtotal, k.depreciationCost.subtotal),
      hppTotal: buildMetricComparison(r.totalProductionCost, k.totalProductionCost),
      hppPerKg: buildMetricComparison(calculateWeightedRate(r.totalProductionCost, r.dryProductionKg), calculateWeightedRate(k.totalProductionCost, k.dryProductionKg)),
      isSpecialAllocation: false,
      isRegionalConsolidated: true,
      status: r.status,
    }
  }

  // 7. Monthly Series (12 months)
  const monthlySeries = buildCashCostMonthlySeries(lm13Records, commodity, basis)
  // This visual reports actual monthly flows even when the page KPI basis is YTD.
  // The selected period is a horizon, never a cumulative value to sum into bars.
  const compositionSeries = Array.from({ length: period }, (_, index) => {
    const month = index + 1
    const monthRecords = lm13Records.filter((record) =>
      record.month === month && !record.isRegionalConsolidated
      && (commodity === 'all' || record.commodity === commodity))
    const monthTotals = aggregateBreakdowns(monthRecords.map((record) => record.monthly))
    return { month, hierarchy: buildHierarchicalCostBreakdown(monthTotals) }
  })

  return {
    kpi,
    costHierarchy,
    commodities,
    estates,
    monthlySeries,
    compositionSeries,
    regionalConsolidation,
  }
}

function rangeComparison(current: FinanceMetricComparison, previous: FinanceMetricComparison) {
  return buildMetricComparison(
    difference(current.real, previous.real, false),
    difference(current.rkap, previous.rkap, false),
  )
}

function cashCostRangeSourceWarnings(
  ingested: IngestedFinanceData, params: FinanceQueryParams,
  ranged: { totalCashCost: FinanceMetricComparison; totalHpp: FinanceMetricComparison; dryProductionKg: FinanceMetricComparison },
): string[] {
  const { start, end } = financeAnalysisWindow(params)
  if (start === 1) return []
  const records = scopeFinanceEstate(ingested, params.estate).lm13Records.filter((record) =>
    !record.isRegionalConsolidated && !record.isSpecialAllocation
    && (params.commodity === 'all' || record.commodity === params.commodity))
  const at = (month: number) => records.filter((record) => record.month === month)
  const prior = at(start - 1)
  const current = at(end)
  if (!prior.length || !current.length) return []
  const identity = (record: Lm13EstateMonthRecord) => `${record.commodity}|${estateIdentity(record.estateName)}`
  const priorIdentities = new Set(prior.map(identity))
  if (prior.length !== current.length || current.some((record) => !priorIdentities.has(identity(record)))) {
    return ['Cakupan kebun LM13 pada batas rentang berbeda; penjumlahan bulanan tidak dapat direkonsiliasi dengan selisih YTD sumber.']
  }
  const sum = (items: Lm13EstateMonthRecord[], side: 'real' | 'rkap', field: 'cashCost' | 'totalProductionCost' | 'dryProductionKg') => {
    const values = items.map((record) => record.cumulative[side][field])
    return values.every((value): value is number => value !== null && Number.isFinite(value))
      ? values.reduce((total, value) => total + value, 0) : null
  }
  const warnings: string[] = []
  for (const [label, field, metric, unit] of [
    ['Cash Cost', 'cashCost', ranged.totalCashCost, 'Rp'],
    ['HPP', 'totalProductionCost', ranged.totalHpp, 'Rp'],
    ['Produksi Kering', 'dryProductionKg', ranged.dryProductionKg, 'kg'],
  ] as const) {
    for (const side of ['real', 'rkap'] as const) {
      const ending = sum(current, side, field)
      const starting = sum(prior, side, field)
      const monthlyTotal = metric[side]
      if (ending === null || starting === null || monthlyTotal === null) continue
      const gap = monthlyTotal - (ending - starting)
      if (Math.abs(gap) <= 1) continue
      warnings.push(`LM13 ${label} ${side.toUpperCase()}: jumlah bulanan rentang berbeda ${unit}${new Intl.NumberFormat('id-ID').format(Math.abs(gap))} dari selisih YTD sumber. Angka rentang memakai nilai bulanan.`)
    }
  }
  return warnings
}

function rangeProfitComposition(current: FinanceProfitComposition, previous: FinanceProfitComposition, start: number): FinanceProfitComposition {
  const sourceSheets = [...new Set([...previous.sourceSheets, ...current.sourceSheets])]
  const sourceWarnings = [...new Set([...previous.sourceWarnings, ...current.sourceWarnings,
    ...(previous.sourceSheets.join('|') !== current.sourceSheets.join('|')
      ? ['Selisih Laba Kotor melintasi sumber periode berbeda; nilai rentang bersifat indikatif.'] : [])])]
  const commodities = current.commodities.map((item) => {
    const prior = previous.commodities.find((candidate) => candidate.commodity === item.commodity)
    const priorEstates = new Map(prior?.estates.map((estate) => [evaRkapEstateIdentity(estate.estateName), estate]) ?? [])
    const estates = item.estates.map((estate) => {
      const before = priorEstates.get(evaRkapEstateIdentity(estate.estateName))
      const real = difference(estate.real, before?.real ?? null, false)
      const rkap = estate.rkapStatus === 'complete' && before?.rkapStatus === 'complete'
        ? difference(estate.rkap, before.rkap, false) : null
      return { ...estate, real, rkap, rkapStatus: rkap === null ? 'unavailable' as const : 'complete' as const,
        achievementPercent: buildMetricComparison(real, rkap).achievementPercent,
        monthlyTrend: estate.monthlyTrend.filter((point) => point.month >= start),
      }
    })
    const regionalNovember = current.month === 11 || previous.month === 11
    const real = item.status === 'complete' && prior?.status === 'complete'
      ? regionalNovember ? difference(item.real, prior.real, false)
        : estates.length && estates.every(estate => estate.real !== null) ? estates.reduce((sum, estate) => sum + estate.real!, 0) : null
      : null
    const complete = real !== null
    const rkap = estates.length > 0 && estates.every((estate) => estate.rkapStatus === 'complete')
      ? estates.reduce((sum, estate) => sum + estate.rkap!, 0) : null
    return { ...item, real, rkap, rkapStatus: rkap === null ? 'unavailable' as const : 'complete' as const,
      achievementPercent: buildMetricComparison(real, rkap).achievementPercent,
      status: complete ? 'complete' as const : item.status === 'unavailable' ? 'unavailable' as const : 'partial' as const,
      estates }
  })
  const complete = commodities.length > 0 && commodities.every((item) => item.status === 'complete')
  return { ...current, status: complete ? 'complete' : commodities.some((item) => item.real !== null) ? 'partial' : 'unavailable',
    totalReal: complete ? commodities.reduce((sum, item) => sum + item.real!, 0) : null,
    sourceSheets, sourceWarnings, commodities }
}

function buildFinanceSummaryForRange(ingested: IngestedFinanceData, params: FinanceQueryParams): FinanceSummaryData {
  const { start, end } = financeAnalysisWindow(params)
  const effective = { ...params, period: end, basis: 'cumulative' as const }
  const rangedIngested = withFinanceCostRange(ingested, start, end)
  const result = buildFinanceSummaryData(rangedIngested, effective)
  const profitLossSourceMonths = result.monthlyTrends
  result.monthlyTrends = result.monthlyTrends.filter((point) => point.month >= start && point.month <= end)
  if (start === 1) return result

  const previous = buildFinanceSummaryData(ingested, { ...effective, period: start - 1 })
  for (const key of ['netSales', 'grossProfit', 'operatingProfit', 'profitBeforeTax'] as const) {
    result.kpi[key] = rangeComparison(result.kpi[key], previous.kpi[key])
  }
  result.profitComposition = rangeProfitComposition(result.profitComposition, previous.profitComposition, start)
  if (result.profitComposition.totalReal !== null) {
    result.kpi.grossProfit = buildMetricComparison(result.profitComposition.totalReal,
      result.profitComposition.commodities.every((item) => item.rkap !== null)
        ? result.profitComposition.commodities.reduce((sum, item) => sum + item.rkap!, 0) : null)
  }
  result.commodities = result.commodities.map((item) => {
    const before = previous.commodities.find((candidate) => candidate.commodity === item.commodity)
    if (!before) return item
    const beforeEstates = new Map(before.estates.map((estate) => [evaRkapEstateIdentity(estate.estateName), estate]))
    const profit = result.profitComposition.commodities.find((candidate) => candidate.commodity === item.commodity)
    return { ...item,
      netSales: rangeComparison(item.netSales, before.netSales),
      grossProfit: profit?.real !== null && profit?.real !== undefined
        ? buildMetricComparison(profit.real, profit.rkap) : rangeComparison(item.grossProfit, before.grossProfit),
      operatingProfit: rangeComparison(item.operatingProfit, before.operatingProfit),
      estates: item.estates.map((estate) => {
        const beforeEstate = beforeEstates.get(evaRkapEstateIdentity(estate.estateName))
        return { ...estate, netSales: beforeEstate ? rangeComparison(estate.netSales, beforeEstate.netSales)
          : buildMetricComparison(null, null) }
      }),
    }
  })
  if (result.regionalBenchmark && previous.regionalBenchmark) {
    for (const key of ['netSales', 'grossProfit', 'operatingProfit'] as const) {
      result.regionalBenchmark[key] = rangeComparison(result.regionalBenchmark[key], previous.regionalBenchmark[key])
    }
  }
  const expected = effective.commodity === 'all'
    ? result.profitComposition.commodities.map((item) => item.commodity) : [effective.commodity]
  const observations = (numerator: 'cashCostTotal' | 'grossProfit' | 'operatingProfit') => result.commodities
    .filter((item) => expected.includes(item.commodity))
    .map((item) => ({ commodity: item.commodity, estateKey: item.commodity,
      realNumerator: item[numerator].real, realDenominator: item.netSales.real,
      rkapNumerator: item[numerator].rkap, rkapDenominator: item.netSales.rkap }))
  const ratioPeriod = { requestedYear: 2026, requestedMonth: params.period, effectiveYear: 2026,
    effectiveMonth: end, basis: 'cumulative' as const }
  const withPeriod = <T extends FinanceFinancialRatio | FinanceCashCostAbsorption>(ratio: T): T => {
    const isPartial = 'realStatus' in ratio
      ? ratio.realStatus === 'partial' || ratio.rkapStatus === 'partial'
      : ratio.status === 'partial'
    return { ...ratio, period: ratioPeriod, availability: {
      status: ratio.real === null ? 'unavailable' : isPartial ? 'partial' : 'current',
      isFallback: false, isPartial,
      reason: isPartial ? 'Cakupan komoditas atau kebun pada rentang ini belum lengkap.' : null,
    } } as T
  }
  const costRecords = scopeFinanceEstate(rangedIngested, params.estate).lm13Records.filter((record) =>
    record.month === end && !record.isSpecialAllocation && (effective.commodity === 'all' || record.commodity === effective.commodity))
  result.financialRatios = {
    cashCostAbsorption: withPeriod(buildCashCostAbsorption(costRecords, 'cumulative', expected)),
    cashCostRevenue: withPeriod(buildFinancialRatio(observations('cashCostTotal'), expected, 'lower')),
    grossProfitMargin: withPeriod(buildFinancialRatio(observations('grossProfit'), expected, 'higher')),
    operatingProfitMargin: withPeriod(buildFinancialRatio(observations('operatingProfit'), expected, 'higher')),
  }
  result.sourceWarnings = [...new Set([...result.sourceWarnings, ...result.profitComposition.sourceWarnings,
    ...cashCostRangeSourceWarnings(ingested, params, {
      totalCashCost: result.kpi.cashCostTotal, totalHpp: result.kpi.hppTotal,
      dryProductionKg: result.kpi.dryProductionKg,
    })])]
  const matrixSource = scopeFinanceEstate(ingested, params.estate)
  const matrixEstatePlans = matrixSource.evaData.estateProfitBeforeTaxRkapByCommodity
  const matrixCommodityPlans = params.estate && params.estate !== 'all'
    ? new Map([...(matrixEstatePlans ?? [])]
      .flatMap(([id, plans]) => plans.size === 1 ? [[id, [...plans.values()][0]!] as const] : []))
    : ingested.evaData.rkap?.monthlyProfitBeforeTaxByCommodity
  result.profitLoss = buildFinanceProfitLossData({
    kpi: result.kpi,
    commodities: result.commodities,
    estateFinancialStrip: result.estateFinancialStrip,
    monthlyTrends: profitLossSourceMonths,
    profitComposition: result.profitComposition,
    sourceWarnings: result.sourceWarnings,
    matrixContext: {
      cutoffs: matrixSource.evaProfitCutoffs ?? [],
      commodityPlans: matrixCommodityPlans,
      estatePlans: matrixEstatePlans,
      period: end, startMonth: start, basis: 'cumulative',
      estateScoped: Boolean(params.estate && params.estate !== 'all'),
      selectedCommodity: params.commodity,
    },
  })
  return result
}

function buildFinanceCashCostForRange(ingested: IngestedFinanceData, params: FinanceQueryParams): FinanceCashCostData {
  const { start, end } = financeAnalysisWindow(params)
  const effective = { ...params, period: end, basis: 'cumulative' as const }
  const result = buildFinanceCashCostData(withFinanceCostRange(ingested, start, end), effective)
  result.monthlySeries = buildCashCostMonthlySeries(
    scopeFinanceEstate(ingested, params.estate).lm13Records.filter((record) => !record.isSpecialAllocation),
    params.commodity, 'monthly').filter((point) => point.month >= start && point.month <= end)
  result.compositionSeries = result.compositionSeries.filter((point) => point.month >= start && point.month <= end)
  result.estates = result.estates.map((estate) => ({ ...estate,
    monthlyTrend: estate.monthlyTrend.filter((point) => point.month >= start && point.month <= end) }))
  result.sourceWarnings = cashCostRangeSourceWarnings(ingested, params, result.kpi)
  return result
}

/** Read the twelve official account rows from one July EVA detail population. */
export function buildJulyEvaWaterfall(scoped: IngestedFinanceData, ids: FinanceCommodity[]): FinanceProfitLossWaterfallStep[] {
  const pairs = new Map<string, EvaDetailEstateRecord>()
  const duplicates = new Set<string>()
  const missingCommodities = ids.filter((id) => !scoped.evaData.detailByCommodity.get(id)?.records.some((record) => !record.isRegionalConsolidated))
  for (const id of ids) {
    const detail = scoped.evaData.detailByCommodity.get(id)
    for (const record of detail?.records ?? []) {
      if (record.isRegionalConsolidated) continue
      const key = `${id}/${record.estateCode}`
      if (pairs.has(key)) duplicates.add(key)
      else pairs.set(key, record)
    }
  }
  const amount = (id: EvaWaterfallAccountId, side: 'real' | 'rkap') => {
    let total = 0
    let observed = 0
    let incomplete = 0
    let fallback = 0
    for (const [key, record] of pairs) {
      if (duplicates.has(key)) continue
      let value: number | null = null
      let pairIncomplete = false
      let pairFallback = false
      if (id === 'sales' && side === 'rkap') {
        const months = Array.from({ length: 7 }, (_, index) => record.waterfallAccounts?.[index + 1]?.sales?.rkap ?? null)
        const valid = months.filter((month): month is number => month !== null && Number.isFinite(month))
        if (valid.length) value = valid.reduce((sum, month) => sum + month, 0)
        pairIncomplete = valid.length < 7
      } else {
        const sourceValue = record.waterfallAccounts?.[7]?.[id]?.[side]
        if (sourceValue !== null && sourceValue !== undefined && Number.isFinite(sourceValue)) value = sourceValue
      }
      if (value === null) {
        const detail = record.cumulative?.[7]
        const account = (accountId: EvaWaterfallAccountId) => {
          const amount = record.waterfallAccounts?.[7]?.[accountId]?.[side]
          return amount !== null && amount !== undefined && Number.isFinite(amount) ? amount : null
        }
        const direct = id === 'sales' ? detail?.netSales?.[side]
          : id === 'gross-profit' ? detail?.grossProfit?.[side]
            : id === 'operating-profit' ? detail?.operatingProfit?.[side]
              : id === 'profit-before-tax' ? detail?.profitBeforeTax?.[side] : null
        if (direct !== null && direct !== undefined && Number.isFinite(direct)) value = direct
        else if (id === 'cogs' && detail?.netSales?.[side] != null && detail?.grossProfit?.[side] != null)
          value = detail.grossProfit[side]! - detail.netSales[side]!
        else if (['selling-expense', 'admin-expense', 'other-operating-expense'].includes(id)
          && detail?.grossProfit?.[side] != null && detail?.operatingProfit?.[side] != null) {
          const otherIds = (['selling-expense', 'admin-expense', 'other-operating-expense'] as EvaWaterfallAccountId[])
            .filter((candidate) => candidate !== id)
          const other = otherIds.map(account)
          if (other.every((part) => part !== null))
            value = detail.operatingProfit[side]! - detail.grossProfit[side]! - other.reduce<number>((sum, part) => sum + part!, 0)
        } else if (['other-income', 'finance-expense'].includes(id)
          && detail?.operatingProfit?.[side] != null && detail?.profitBeforeTax?.[side] != null) {
          const other = account(id === 'other-income' ? 'finance-expense' : 'other-income')
          if (other !== null) value = detail.profitBeforeTax[side]! - detail.operatingProfit[side]! - other
        } else if (id === 'depreciation' && account('ebitda') !== null && detail?.operatingProfit?.[side] != null)
          value = account('ebitda')! - detail.operatingProfit[side]!
        else if (id === 'ebitda' && detail?.operatingProfit?.[side] != null) {
          const depreciation = account('depreciation')
          if (depreciation !== null) value = detail.operatingProfit[side]! + depreciation
        }
        pairFallback = value !== null && Number.isFinite(value)
      }
      if (value === null || !Number.isFinite(value)) continue
      total += value
      observed++
      if (pairIncomplete) incomplete++
      if (pairFallback) fallback++
    }
    const status: FinanceDataStatus = observed === 0 ? 'unavailable'
      : observed === pairs.size && !missingCommodities.length && !duplicates.size && !incomplete && !fallback ? 'complete' : 'partial'
    return { value: observed ? total : null, status, observed, expected: pairs.size, fallback, incomplete }
  }
  const stages: FinanceProfitLossWaterfallStep[] = WATERFALL_ACCOUNTS.map(({ id, label, type }) => {
    const real = amount(id, 'real')
    const rkap = amount(id, 'rkap')
    // EVA expense cells can be signed debits or positive expense magnitudes.
    // Keep the source amount and give expense stages an explicit profit effect.
    const impact = (value: number | null) => value === null ? null
      : type === 'deduction' ? -Math.abs(value) : value
    const realImpact = impact(real.value)
    const rkapImpact = impact(rkap.value)
    const status: FinanceDataStatus = real.status === 'complete' && rkap.status === 'complete' ? 'complete'
      : real.status === 'unavailable' && rkap.status === 'unavailable' ? 'unavailable' : 'partial'
    return { id, label, type, real: realImpact, rkap: rkapImpact,
      realSourceValue: real.value, rkapSourceValue: rkap.value,
      realProfitImpact: type === 'deduction' || type === 'adjustment' ? realImpact : null,
      rkapProfitImpact: type === 'deduction' || type === 'adjustment' ? rkapImpact : null,
      status,
      realStatus: real.status, rkapStatus: rkap.status, source: 'EVA' as const,
      realOrigin: real.fallback ? 'fallback' as const : 'source' as const,
      rkapOrigin: rkap.fallback ? 'fallback' as const : 'source' as const,
      sourceRef: `Tab detail EVA · YTD Juli 2026 · ${real.observed}/${real.expected} REAL, ${rkap.observed}/${rkap.expected} RKAP`,
      note: real.fallback || rkap.fallback ? 'Sebagian nilai diturunkan dari akun EVA terkait; periksa cakupan dan rekonsiliasi.'
        : real.status === 'partial' || rkap.status === 'partial' ? 'Jumlah teramati; cakupan belum lengkap.' : undefined,
      reconciliation: 'unavailable' as const,
    }
  })
  const byId = new Map(stages.map((stage) => [stage.id, stage]))
  const formulaTerms = {
    'gross-profit': ['sales', 'cogs'],
    'operating-profit': ['gross-profit', 'selling-expense', 'admin-expense', 'other-operating-expense'],
    'profit-before-tax': ['operating-profit', 'other-income', 'finance-expense'],
  } as const satisfies Record<string, readonly EvaWaterfallAccountId[]>
  const verify = (side: 'real' | 'rkap', expected: EvaWaterfallAccountId, terms: EvaWaterfallAccountId[]) => {
    const total = byId.get(expected)
    const parts = terms.map((id) => byId.get(id))
    if (!total || total[`${side}Status`] !== 'complete' || parts.some((part) => !part || part[`${side}Status`] !== 'complete')) return 'unavailable' as const
    const actual = total[side]
    const sum = parts.reduce((value, part) => value + part![side]!, 0)
    return actual !== null && Math.abs(actual - sum) <= Math.max(1_000, parts.length * 1_000) ? 'verified' as const : 'unreconciled' as const
  }
  for (const side of ['real', 'rkap'] as const) {
    const gross = verify(side, 'gross-profit', [...formulaTerms['gross-profit']])
    const operating = verify(side, 'operating-profit', [...formulaTerms['operating-profit']])
    const pbt = verify(side, 'profit-before-tax', [...formulaTerms['profit-before-tax']])
    // Depreciation is a cost disclosure, not a PBT-to-EBITDA deduction.
    // EBITDA is validated against operating profit plus the add-back, but its
    // official source subtotal remains visually detached from that cost bar.
    const operatingStep = byId.get('operating-profit')!
    const depreciationStep = byId.get('depreciation')!
    const ebitdaStep = byId.get('ebitda')!
    const ebitda = operatingStep[`${side}Status`] !== 'complete'
      || depreciationStep[`${side}Status`] !== 'complete' || ebitdaStep[`${side}Status`] !== 'complete'
      ? 'unavailable' as const
      : Math.abs(ebitdaStep[side]! - (operatingStep[side]! + Math.abs(depreciationStep[`${side}SourceValue`]!))) <= 2_000
        ? 'verified' as const : 'unreconciled' as const
    for (const [id, result] of [
      ['cogs', gross], ['gross-profit', gross],
      ['selling-expense', operating], ['admin-expense', operating], ['other-operating-expense', operating], ['operating-profit', operating],
      ['other-income', pbt], ['finance-expense', pbt], ['profit-before-tax', pbt],
      ['depreciation', 'unavailable'], ['ebitda', ebitda],
    ] as const) byId.get(id)![`${side}Reconciliation`] = result
    byId.get('sales')![`${side}Reconciliation`] = byId.get('sales')![`${side}Status`] === 'complete' ? 'verified' : 'unavailable'
  }
  return stages.map((stage) => ({ ...stage, reconciliation: stage.realReconciliation,
    formulaTermIds: stage.id in formulaTerms
      ? [...formulaTerms[stage.id as keyof typeof formulaTerms]] : undefined,
    composition: stage.id === 'gross-profit' && (stage.realReconciliation === 'verified' || stage.rkapReconciliation === 'verified') ? ['Penjualan Bersih', 'Beban Pokok Penjualan']
      : stage.id === 'operating-profit' && (stage.realReconciliation === 'verified' || stage.rkapReconciliation === 'verified') ? ['Laba Kotor', 'Beban Pemasaran dan Penjualan', 'Beban Umum dan Administrasi', 'Beban Operasi Lainnya']
        : stage.id === 'profit-before-tax' && (stage.realReconciliation === 'verified' || stage.rkapReconciliation === 'verified') ? ['Laba Operasi', 'Pendapatan di Luar Usaha', 'Beban Keuangan'] : undefined,
  }))
}

/** Five non-overlapping EVA expense accounts. Depreciation is a disclosed
 * breakdown only: the source does not prove it is outside HPP/other expenses. */
export function buildJulyExpenseStructure(steps: FinanceProfitLossWaterfallStep[]): {
  rows: FinanceProfitLossRow[]; summary: FinanceProfitLossExpenseSummary
} {
  const ids = ['cogs', 'selling-expense', 'admin-expense', 'other-operating-expense', 'finance-expense']
  const accounts = ids.map((id) => steps.find((step) => step.id === id))
  const amount = (step: FinanceProfitLossWaterfallStep | undefined, side: 'real' | 'rkap') =>
    step?.[side] === null || step?.[side] === undefined ? null : Math.abs(step[side]!)
  const total = (side: 'real' | 'rkap') => {
    const values = accounts.map((step) => amount(step, side))
    const observed = values.filter((value): value is number => value !== null)
    const status: FinanceDataStatus = observed.length === 0 ? 'unavailable'
      : observed.length === ids.length && accounts.every((step) => step?.[`${side}Status`] === 'complete')
        ? 'complete' : 'partial'
    return { value: observed.length ? observed.reduce((sum, value) => sum + value, 0) : null, status }
  }
  const real = total('real')
  const rkap = total('rkap')
  const rows: FinanceProfitLossRow[] = accounts.map((step, index) => {
    const realValue = amount(step, 'real')
    const rkapValue = amount(step, 'rkap')
    return {
      id: ids[index]!, label: step?.label ?? ids[index]!, group: index === 0 ? 'beban-pokok' : 'operasional',
      level: 1, source: 'EVA', metric: buildMetricComparison(realValue, rkapValue),
      contributionPercent: realValue !== null && real.value !== null && real.value > 0
        ? realValue / real.value * 100 : null,
      realContributionPercent: realValue !== null && real.value !== null && real.value > 0
        ? realValue / real.value * 100 : null,
      rkapContributionPercent: rkapValue !== null && rkap.value !== null && rkap.value > 0
        ? rkapValue / rkap.value * 100 : null,
      realStatus: step?.realStatus ?? 'unavailable', rkapStatus: step?.rkapStatus ?? 'unavailable',
      note: step?.realOrigin === 'fallback' || step?.rkapOrigin === 'fallback'
        ? 'Sebagian nilai diturunkan dari akun EVA terkait.' : undefined,
    }
  })
  const depreciation = steps.find((step) => step.id === 'depreciation')
  return { rows, summary: { real: real.value, rkap: rkap.value,
    realStatus: real.status, rkapStatus: rkap.status,
    depreciation: { real: amount(depreciation, 'real'), rkap: amount(depreciation, 'rkap') } } }
}

/** Estate × commodity observations from REAL SD and matched RKAP rows.
 * REAL values are cumulative REAL SD cutoffs. RKAP estate rows are standalone
 * monthly amounts, accumulated once for the July YTD comparison. */
export function buildJulyProfitabilityMatrix(
  scoped: IngestedFinanceData, ids: FinanceCommodity[], sourceRkap?: EvaRkapResult,
): FinanceProfitabilityMatrixItem[] {
  const rows: FinanceProfitabilityMatrixItem[] = []
  const monthList = Array.from({ length: 7 }, (_, index) => index + 1)
  const valid = (value: number | null | undefined): number | null =>
    value !== null && value !== undefined && Number.isFinite(value) ? value : null
  for (const commodity of ids) {
    const detail = scoped.evaData.detailByCommodity.get(commodity)
    const grossCutoff7 = scoped.evaGrossProfitCutoffs?.find((item) => item.commodity === commodity && item.month === 7)
    const hasGrossCutoffs = Boolean(scoped.evaGrossProfitCutoffs?.some((item) => item.commodity === commodity && item.month <= 7))
    const groups = new Map<string, { estateName: string; count: number; memberCodes: string[]; kind: 'estate' | 'group' }>()
    if (grossCutoff7) {
      for (const record of grossCutoff7.records) {
        if (!/^7K\d{2}$/.test(record.estateCode) || groups.has(record.estateCode)) continue
        groups.set(record.estateCode, {
          estateName: record.estateName, count: 1, memberCodes: [record.estateCode], kind: 'estate',
        })
      }
    } else {
      for (const record of detail?.records ?? []) {
        if (record.isRegionalConsolidated) continue
        const current = groups.get(record.estateCode)
        groups.set(record.estateCode, { estateName: record.estateName,
          count: (current?.count ?? 0) + 1, memberCodes: [record.estateCode], kind: 'estate' })
      }
      for (const cutoff of scoped.evaRealSdCutoffs ?? []) {
        if (cutoff.commodity !== commodity || cutoff.month > 7) continue
        for (const record of cutoff.records) {
          if (/^7K\d{2}$/.test(record.estateCode) && !groups.has(record.estateCode)) {
            groups.set(record.estateCode, { estateName: record.estateName,
              count: 1, memberCodes: [record.estateCode], kind: 'estate' })
          }
        }
      }
      // Group only when the RKAP heading explicitly names every member. This
      // retains the physical REAL SD rows while matching the plan's reporting grain.
      for (const [identity, reportingGroup] of sourceRkap?.matrixReportingGroups?.get(commodity) ?? []) {
        const parentCode = resolveEvaEstateInfo(identity).code
        if (!/^7K\d{2}$/.test(parentCode)
          || reportingGroup.estateCodes.some((code) => !groups.has(code))) continue
        for (const code of reportingGroup.estateCodes) groups.delete(code)
        groups.set(parentCode, { estateName: reportingGroup.label, count: 1,
          memberCodes: reportingGroup.estateCodes, kind: 'group' })
      }
    }
    const planMaps = {
      netSales: sourceRkap?.matrixEstatePlans?.netSales?.get(commodity)
        ?? scoped.evaData.estateNetSalesRkapByCommodity?.get(commodity),
      hpp: sourceRkap?.matrixEstatePlans?.hpp?.get(commodity)
        ?? scoped.evaData.estateHppRkapByCommodity?.get(commodity),
      grossProfit: sourceRkap?.matrixEstatePlans?.grossProfit?.get(commodity)
        ?? scoped.evaData.estateGrossProfitRkapByCommodity?.get(commodity),
      operatingProfit: sourceRkap?.matrixEstatePlans?.operatingProfit?.get(commodity)
        ?? scoped.evaData.estateOperatingProfitRkapByCommodity?.get(commodity),
      profitBeforeTax: sourceRkap?.matrixEstatePlans?.profitBeforeTax?.get(commodity)
        ?? scoped.evaData.estateProfitBeforeTaxRkapByCommodity?.get(commodity),
    }
    const rekapMatches = (metric: keyof typeof planMaps, month: number) =>
      sourceRkap?.matrixRekapMatches
        ? sourceRkap.matrixRekapMatches[metric]?.get(commodity)?.[month] === true : true
    for (const [estateCode, group] of groups) {
      const estateName = group.estateName
      const sourceRecordValue = (code: string, month: number,
        metric: 'netSales' | 'hpp' | 'grossProfit' | 'operatingProfit' | 'profitBeforeTax') => {
        const matches = scoped.evaRealSdCutoffs?.find((item) => item.commodity === commodity && item.month === month)
          ?.records.filter((record) => record.estateCode === code) ?? []
        if (matches.length > 1) return null
        const ledgerValue = matches.length === 1 ? valid(matches[0]?.[metric]) : null
        if (ledgerValue !== null) return ledgerValue
        const detailMatches = detail?.records.filter((record) => record.estateCode === code) ?? []
        if (metric === 'operatingProfit' && (matches.length === 1 || hasGrossCutoffs)) {
          // The live REAL SD estate blocks leave the operating subtotal label
          // blank. The matching commodity detail tab has the reported account
          // at the same YTD cutoff; use that account, never a fabricated bridge.
          return detailMatches.length === 1
            ? valid(detailMatches[0]?.cumulative[month]?.operatingProfit.real) : null
        }
        if (!hasGrossCutoffs) return null
        if (metric === 'grossProfit') {
          const grossMatches = scoped.evaGrossProfitCutoffs?.find((item) => item.commodity === commodity && item.month === month)
            ?.records.filter((record) => record.estateCode === code) ?? []
          const grossValue = grossMatches.length === 1 ? valid(grossMatches[0]?.grossProfit) : null
          if (grossValue !== null) return grossValue
          const detailCutoffMatches = scoped.evaDetailProfitCutoffs?.find((item) => item.commodity === commodity && item.month === month)
            ?.records.filter((record) => record.estateCode === code) ?? []
          return detailCutoffMatches.length === 1 ? valid(detailCutoffMatches[0]?.grossProfit) : null
        }
        if (metric === 'netSales') {
          return detailMatches.length === 1 ? valid(detailMatches[0]?.cumulative[month]?.netSales.real) : null
        }
        if (metric === 'hpp') {
          const cogs = detailMatches.length === 1 ? valid(detailMatches[0]?.waterfallAccounts?.[month]?.cogs?.real) : null
          return cogs === null ? null : Math.abs(cogs)
        }
        if (metric === 'profitBeforeTax') {
          const pbtMatches = scoped.evaGrossProfitCutoffs?.find((item) => item.commodity === commodity && item.month === month)
            ?.records.filter((record) => record.estateCode === code) ?? []
          const pbtValue = pbtMatches.length === 1 ? valid(pbtMatches[0]?.profitBeforeTax) : null
          if (pbtValue !== null) return pbtValue
          const detailCutoffMatches = scoped.evaDetailProfitCutoffs?.find((item) => item.commodity === commodity && item.month === month)
            ?.records.filter((record) => record.estateCode === code) ?? []
          const detailCutoffValue = detailCutoffMatches.length === 1 ? valid(detailCutoffMatches[0]?.profitBeforeTax) : null
          if (detailCutoffValue !== null) return detailCutoffValue
          return detailMatches.length === 1 ? valid(detailMatches[0]?.cumulative[month]?.profitBeforeTax.real) : null
        }
        return null
      }
      const sourceMetric = (month: number, metric: 'netSales' | 'hpp' | 'grossProfit' | 'operatingProfit' | 'profitBeforeTax') => {
        if (group.count !== 1) return { value: null, complete: false, observed: 0 }
        const values = group.memberCodes.map((code) => sourceRecordValue(code, month, metric))
        const observed = values.filter((value): value is number => value !== null)
        return { value: observed.length ? observed.reduce((sum, value) => sum + value, 0) : null,
          complete: observed.length === group.memberCodes.length, observed: observed.length }
      }
      const realYtd = (month: number, metric: 'netSales' | 'hpp' | 'grossProfit' | 'operatingProfit' | 'profitBeforeTax') =>
        sourceMetric(month, metric).value
      const plan = (metric: keyof typeof planMaps) => {
        const plans = planMaps[metric]
        if (!plans) return null
        if (group.kind === 'estate' && sourceRkap?.matrixReportingGroups?.get(commodity)
          ?.has(evaRkapEstateIdentity(estateName))) return null
        const direct = plans.get(evaRkapEstateIdentity(estateName))
        // A source alias can share the same canonical estate code while its
        // separately labeled RKAP row is zero. Prefer the exact source name.
        if (direct) return direct
        const matches = [...plans].filter(([name]) => resolveEvaEstateInfo(name).code === estateCode)
        if (matches.length > 1) return null
        return matches.length === 1 ? matches[0]![1] : null
      }
      const planMonth = (metric: keyof typeof planMaps, month: number) => valid(plan(metric)?.[month])
      const planYtd = (metric: keyof typeof planMaps, month: number) => {
        const amounts = monthList.slice(0, month).map((current) => planMonth(metric, current))
        return amounts.every((amount): amount is number => amount !== null)
          ? amounts.reduce((sum, amount) => sum + amount, 0) : null
      }
      const grossBudgetMatches = (month: number) => {
        const sales = planMonth('netSales', month)
        const hpp = planMonth('hpp', month)
        const gross = planMonth('grossProfit', month)
        if (sales === null || hpp === null || gross === null) return true
        const tolerance = Math.max(1_000, Math.abs(gross) * 1e-9)
        return Math.abs(sales - hpp - gross) <= tolerance
          || Math.abs(sales + hpp - gross) <= tolerance
      }
      const hppPlanExpense = (month: number) => {
        const sales = planMonth('netSales', month)
        const signed = planMonth('hpp', month)
        const gross = planMonth('grossProfit', month)
        if (sales === null || signed === null || gross === null) return null
        const tolerance = Math.max(1_000, Math.abs(gross) * 1e-9)
        const expenseError = Math.abs(sales - signed - gross)
        const debitError = Math.abs(sales + signed - gross)
        if (expenseError <= tolerance && expenseError <= debitError) return signed
        if (debitError <= tolerance && debitError < expenseError) return -signed
        return null
      }
      const monthlyReal = (metric: 'grossProfit' | 'operatingProfit', month: number) => {
        if (group.count !== 1) return { value: null, complete: false, observed: 0 }
        const deltas = group.memberCodes.map((code) => {
          const current = sourceRecordValue(code, month, metric)
          const previous = month === 1 ? 0 : sourceRecordValue(code, month - 1, metric)
          return current === null || previous === null ? null : current - previous
        }).filter((value): value is number => value !== null)
        return { value: deltas.length ? deltas.reduce((sum, value) => sum + value, 0) : null,
          complete: deltas.length === group.memberCodes.length, observed: deltas.length }
      }
      const trend = (metric: 'grossProfit' | 'operatingProfit') => monthList.map((month) => {
        const observed = sourceMetric(month, metric)
        return { month, value: observed.value, status: observed.complete ? 'complete' as const
          : observed.observed ? 'partial' as const : 'unavailable' as const }
      })
      const monthlyTrend = (metric: 'grossProfit' | 'operatingProfit') => monthList.map((month) => {
        const observed = monthlyReal(metric, month)
        const real = observed.value
        const rkap = planMonth(metric, month)
        const comparable = rekapMatches(metric, month)
          && (metric !== 'grossProfit' || grossBudgetMatches(month))
        return { month, comparison: buildProfitLossObservedComparison(real, rkap,
          observed.complete && rkap !== null && comparable, observed.complete && comparable),
          realStatus: observed.complete ? 'complete' as const : observed.observed ? 'partial' as const : 'unavailable' as const,
          rkapStatus: rkap !== null ? 'complete' as const : 'unavailable' as const,
          comparable: observed.complete && rkap !== null && comparable }
      })
      const grossYtdTrend = monthList.map((month) => {
        const observed = sourceMetric(month, 'grossProfit')
        const rkap = planYtd('grossProfit', month)
        const budgetMatches = monthList.slice(0, month).every((current) =>
          rekapMatches('grossProfit', current) && grossBudgetMatches(current))
        const comparable = observed.complete && rkap !== null && budgetMatches
        return { month, comparison: buildProfitLossObservedComparison(observed.value, rkap,
          comparable, observed.complete && budgetMatches),
        realStatus: observed.complete ? 'complete' as const : observed.observed ? 'partial' as const : 'unavailable' as const,
        rkapStatus: rkap !== null ? 'complete' as const : 'unavailable' as const,
        comparable }
      })
      const comparison = (metric: 'grossProfit' | 'operatingProfit' | 'profitBeforeTax') => {
        const real = realYtd(7, metric)
        const rkap = planYtd(metric, 7)
        const comparable = monthList.every((month) => rekapMatches(metric, month))
          && (metric !== 'grossProfit' || monthList.every(grossBudgetMatches))
        const complete = sourceMetric(7, metric).complete
        return buildProfitLossObservedComparison(real, rkap, complete && rkap !== null && comparable,
          complete && comparable)
      }
      const salesReal = realYtd(7, 'netSales')
      const hppReal = realYtd(7, 'hpp')
      const salesRkap = planYtd('netSales', 7)
      const sales = buildProfitLossObservedComparison(salesReal, salesRkap,
        sourceMetric(7, 'netSales').complete && salesRkap !== null && monthList.every((month) => rekapMatches('netSales', month)),
        sourceMetric(7, 'netSales').complete && monthList.every((month) => rekapMatches('netSales', month)))
      const gross = comparison('grossProfit')
      const operating = comparison('operatingProfit')
      const pbt = comparison('profitBeforeTax')
      const grossVerified = ['netSales', 'hpp', 'grossProfit'].every((metric) =>
        sourceMetric(7, metric as 'netSales' | 'hpp' | 'grossProfit').complete)
      const grossReconciliation = !grossVerified || salesReal === null || hppReal === null || gross.real === null
        ? 'unavailable' as const : Math.abs(salesReal - hppReal - gross.real) <= group.memberCodes.length * 1_000
          ? 'verified' as const : 'mismatch' as const
      const adjustmentComplete = sourceMetric(7, 'grossProfit').complete && sourceMetric(7, 'operatingProfit').complete
      const netOperatingAdjustmentReal = adjustmentComplete && gross.real !== null && operating.real !== null
        ? gross.real - operating.real : null
      const hppMonths = monthList.map(hppPlanExpense)
      const hppRkap = hppMonths.every((value): value is number => value !== null)
        ? hppMonths.reduce((sum, value) => sum + value!, 0) : null
      const hpp = buildProfitLossObservedComparison(hppReal, hppRkap,
        sourceMetric(7, 'hpp').complete && hppRkap !== null,
        sourceMetric(7, 'hpp').complete && monthList.every((month) => rekapMatches('hpp', month)))
      const coverage: FinanceDataStatus = ['netSales', 'hpp', 'grossProfit', 'operatingProfit'].every((metric) =>
        sourceMetric(7, metric as 'netSales' | 'hpp' | 'grossProfit' | 'operatingProfit').complete)
        ? 'complete' : [salesReal, hppReal, gross.real, operating.real].some((value) => value !== null) ? 'partial' : 'unavailable'
      const detailOperatingUsed = group.memberCodes.some((code) => {
        const ledger = scoped.evaRealSdCutoffs?.find((item) => item.commodity === commodity && item.month === 7)
          ?.records.find((record) => record.estateCode === code)
        return (ledger === undefined || ledger.operatingProfit == null) && detail?.records.some((record) =>
          record.estateCode === code && record.cumulative[7]?.operatingProfit.real != null)
      })
      const detailGrossUsed = hasGrossCutoffs && group.memberCodes.some((code) => {
        const ledger = scoped.evaRealSdCutoffs?.find((item) => item.commodity === commodity && item.month === 7)
          ?.records.find((record) => record.estateCode === code)
        return (ledger === undefined || ledger.grossProfit == null) && sourceRecordValue(code, 7, 'grossProfit') !== null
      })
      const hasRealSdJuly = group.memberCodes.some((code) => {
        const ledger = scoped.evaRealSdCutoffs?.find((item) => item.commodity === commodity && item.month === 7)
          ?.records.find((record) => record.estateCode === code)
        return ledger !== undefined && (ledger.netSales != null || ledger.hpp != null || ledger.grossProfit != null || ledger.operatingProfit != null || ledger.profitBeforeTax != null)
      })
      const realSource = detailOperatingUsed || detailGrossUsed
        ? (hasRealSdJuly ? 'REAL SD + EVA_DETAIL' : 'EVA_DETAIL')
        : 'REAL SD'
      const missingJulyAccounts = ([
        ['netSales', 'Penjualan Bersih'], ['hpp', 'HPP'],
        ['grossProfit', 'Laba Kotor'], ['operatingProfit', 'Laba Operasional'],
      ] as const).filter(([metric]) => !sourceMetric(7, metric).complete)
        .map(([, label]) => label)
      const notes = [
        ...(group.kind === 'group' ? [`RKAP kelompok ${group.estateName}; anggota REAL SD: ${group.memberCodes.join(', ')}.`] : []),
        ...(detailOperatingUsed
          ? ['Laba Operasional REAL berasal dari akun LABA OPERASI tab detail komoditas pada cut-off yang sama.'] : []),
        ...(detailGrossUsed
          ? ['Laba Kotor REAL berasal dari tab detail komoditas karena blok REAL SD belum lengkap.'] : []),
        ...(grossReconciliation === 'mismatch' ? ['Penjualan Bersih − HPP belum cocok dengan Laba Kotor sumber.'] : []),
        ...(coverage === 'partial' ? [`Akun Juli tanpa observasi lengkap: ${missingJulyAccounts.join(', ')}. Angka akun lain tetap ditampilkan.`] : []),
      ]
      const commodityName = FINANCE_COMMODITY_LIST.find((item) => item.id === commodity)?.name ?? commodity
      rows.push({ id: `estate-${commodity}-${estateCode}`, label: `${estateName} · ${commodityName}`,
        kind: 'estate', commodity, estateCode, estateName, commodityName,
        reportingEntity: { kind: group.kind, sourceEstateCodes: group.memberCodes, label: estateName,
          realSource,
          rkapSource: 'RKAP', coverage, grossReconciliation, notes },
        netSales: sales, hpp, grossProfit: gross, operatingProfit: operating, netOperatingAdjustmentReal,
        profitBeforeTax: pbt, marginReal: calculateRatioPercent(pbt.real, sales.real),
        grossMarginReal: sourceMetric(7, 'grossProfit').complete && sourceMetric(7, 'netSales').complete
          ? calculateRatioPercent(gross.real, sales.real) : null,
        operatingMarginReal: sourceMetric(7, 'operatingProfit').complete && sourceMetric(7, 'netSales').complete
          ? calculateRatioPercent(operating.real, sales.real) : null,
        grossProfitTrend: trend('grossProfit'), operatingProfitTrend: trend('operatingProfit'),
        grossProfitMonthlyTrend: monthlyTrend('grossProfit'),
        grossProfitYtdTrend: grossYtdTrend,
        operatingProfitMonthlyTrend: monthlyTrend('operatingProfit'),
        trend: monthList.map((month) => ({ month, value: realYtd(month, 'profitBeforeTax') })),
      })
    }
  }
  return rows.sort((a, b) => (a.estateName ?? '').localeCompare(b.estateName ?? '', 'id')
    || (a.commodityName ?? '').localeCompare(b.commodityName ?? '', 'id'))
}

/** Profit & Loss has its own verified July cut-off; Summary and Cash Cost retain the global window. */
export function buildJulyProfitLoss(ingested: IngestedFinanceData, params: FinanceQueryParams): FinanceSummaryData['profitLoss'] {
  const julyParams: FinanceQueryParams = { ...params, period: 7, basis: 'cumulative' }
  delete julyParams.rangeStart
  delete julyParams.rangeEnd
  const base = buildFinanceSummaryData(ingested, julyParams)
  const scoped = scopeFinanceEstate(ingested, params.estate)
  const period = buildPeriodMeta(7, 'cumulative', params.commodity, params.estate)
  period.analysisRange = { startMonth: 1, endMonth: 7, cutoffMonth: 7 }
  const source = scoped.evaRealSdCutoffs ?? []
  const ids = FINANCE_COMMODITY_LIST.map((item) => item.id)
    .filter((id) => params.commodity === 'all' || params.commodity === id)
  const planMap = {
    netSales: ingested.evaData.rkap?.monthlyNetSalesByCommodity,
    hpp: ingested.evaData.rkap?.monthlyHppByCommodity,
    grossProfit: ingested.evaData.rkap?.monthlyGrossProfitByCommodity,
    operatingProfit: ingested.evaData.rkap?.monthlyOperatingProfitByCommodity,
  } as const
  type LeadId = keyof typeof planMap
  const leadIds: LeadId[] = ['netSales', 'hpp', 'grossProfit', 'operatingProfit']
  const comparison = (real: number | null, rkap: number | null, complete = true, comparable = true): FinanceProfitLossComparisonValue => {
    return buildProfitLossObservedComparison(real, rkap, complete, comparable)
  }
  const observed = (month: number, metric: LeadId) => {
    let expected = 0
    let valid = 0
    let total = 0
    const warnings: string[] = []
    const contributors: string[] = []
    let scopeUnknown = false
    const accountingSource = metric === 'operatingProfit' && !source.some((cutoff) => cutoff.month === month
      && cutoff.records.some((record) => record.operatingProfit !== null && record.operatingProfit !== undefined))
      ? 'EVA_DETAIL' as const : 'REAL SD' as const
    for (const id of ids) {
      const detail = scoped.evaData.detailByCommodity.get(id)
      const cutoff = source.find((item) => item.month === month && item.commodity === id)
      const known = detail?.records.filter((item) => !item.isRegionalConsolidated) ?? []
      if (!known.length) { scopeUnknown = true; warnings.push(`${id}: identitas kebun tidak tersedia`); continue }
      for (const estate of known) {
        expected++
        const matches = cutoff?.records.filter((item) => item.estateCode === estate.estateCode) ?? []
        const row = matches.length === 1 ? matches[0] : null
        const value = accountingSource === 'EVA_DETAIL'
          ? estate.cumulative[month]?.operatingProfit.real ?? null : row?.[metric] ?? null
        if (value === null || !Number.isFinite(value)) {
          if (month === 7 && metric === 'hpp') warnings.push(`${id}/${estate.estateCode} (${estate.estateName}): HPP REAL SD Juli ${matches.length === 0 ? 'tidak memiliki pasangan kebun' : matches.length > 1 ? 'memiliki pasangan ganda' : 'tidak memiliki nilai akun valid'}.`)
          continue
        }
        if (metric === 'hpp' && row && row.netSales !== null && row.netSales !== undefined) {
          const independentGross = estate.cumulative[month]?.grossProfit.real
          if (independentGross !== null && independentGross !== undefined
            && Math.abs(row.netSales - value - independentGross) > 1_000) {
            warnings.push(`${id}/${estate.estateCode}: HPP REAL SD berbeda dari Laba Kotor tab detail`)
          }
          if (month === 7 && row.sourceCells?.hpp?.reconciliation === 'UNRESOLVED')
            warnings.push(`${id}/${estate.estateCode}: HPP ${row.sourceCells.hpp.cell} tersedia, tetapi rekonsiliasi Laba Kotor tab detail belum dapat dibuktikan.`)
        }
        valid++
        total += value
        contributors.push(`${id}/${estate.estateCode}`)
      }
    }
    return { value: valid > 0 ? total : null, complete: !scopeUnknown && expected > 0 && valid === expected,
      partial: valid > 0 && valid < expected ? total : null, expected, valid,
      cohortKey: contributors.sort().join('|'), source: accountingSource, warnings }
  }
  const budget = (month: number, metric: LeadId) => {
    const expected = ids.length * month
    if (params.estate && params.estate !== 'all') return { value: null, complete: false, observed: 0, expected, observedAmount: null, comparable: false }
    let sourceTotal = 0
    let observedCount = 0
    let comparable = true
    for (const id of ids) {
      const values = planMap[metric]?.get(id)
      const detail = ingested.evaData.detailByCommodity.get(id)
      const estates = detail?.records.filter((item) => !item.isRegionalConsolidated) ?? []
      for (let m = 1; m <= month; m++) {
        const value = values?.[m]
        if (value === null || value === undefined || !Number.isFinite(value)) continue
        observedCount++
        const normalized = metric === 'hpp' ? Math.abs(value) : value
        sourceTotal += normalized
        if (!estates.length) { comparable = false; continue }
        const observations = estates.map((estate) => {
          const row = estate.monthly[m]
          if (!row) return null
          if (metric === 'hpp') return row.netSales.rkap === null || row.grossProfit.rkap === null
            ? null : row.netSales.rkap - row.grossProfit.rkap
          return row[metric].rkap
        })
        if (observations.some((item) => item === null || !Number.isFinite(item))) { comparable = false; continue }
        if (Math.abs(observations.reduce<number>((sum, item) => sum + item!, 0) - normalized) > estates.length * 1_000) {
          comparable = false
          continue
        }
      }
    }
    return { value: observedCount ? sourceTotal : null,
      complete: expected > 0 && observedCount === expected && comparable,
      observed: observedCount, expected, observedAmount: observedCount ? sourceTotal : null, comparable }
  }
  const monthly = base.profitLoss.monthly.filter((row) => row.month <= 7).map((row) => {
    const coverage = Object.fromEntries(leadIds.map((id) => {
      const result = observed(row.month, id)
      return [id, { observed: result.valid, expected: result.expected,
        partialAmount: result.partial, source: result.source, cohortKey: result.cohortKey }]
    }))
    const budgetCoverage = Object.fromEntries(leadIds.map((id) => {
      const result = budget(row.month, id)
      return [id, { observed: result.observed, expected: result.expected,
        observedAmount: result.observedAmount, source: 'RKAP' as const, comparable: result.comparable }]
    }))
    const values = Object.fromEntries(leadIds.map((id) => {
      const real = observed(row.month, id)
      const plan = budget(row.month, id)
      const matched = real.complete && plan.complete
      // A partial cutoff still carries its observed REAL/RKAP amounts and
      // observed ratio. Coverage remains 'partial' and is reported separately.
      return [id, comparison(real.value, plan.value, matched)]
    })) as Record<LeadId, FinanceProfitLossComparisonValue>
    return { ...row, leadCoverage: coverage, leadBudgetCoverage: budgetCoverage,
      cumulativeValues: { ...row.cumulativeValues, ...values },
      summaryValues: { ...row.summaryValues, ...values } }
  })
  const july = monthly.find((row) => row.month === 7)
  const lead = (id: LeadId) => july?.summaryValues[id] ?? comparison(null, null)
  const row = (id: string, label: string, metric: FinanceProfitLossComparisonValue,
    group: 'pendapatan' | 'beban-pokok' | 'subtotal') => ({
      id, label, group, level: group === 'subtotal' ? 0 as const : 1 as const,
      metric, source: 'EVA' as const, contributionPercent: null,
    })
  const sales = row('net-sales', 'Penjualan Bersih', lead('netSales'), 'pendapatan')
  const hpp = row('hpp', 'Harga Pokok Penjualan (HPP)', lead('hpp'), 'beban-pokok')
  const gross = row('gross-profit', 'Laba Kotor', lead('grossProfit'), 'subtotal')
  const operating = row('operating-profit', 'Laba Operasional', lead('operatingProfit'), 'subtotal')
  const profit = base.profitLoss
  const operatingExpense = buildMetricComparison(
    !observed(7, 'grossProfit').complete || !observed(7, 'operatingProfit').complete
      || gross.metric.real === null || operating.metric.real === null
      ? null : gross.metric.real - operating.metric.real,
    !budget(7, 'grossProfit').complete || !budget(7, 'operatingProfit').complete
      || gross.metric.rkap === null || operating.metric.rkap === null
      ? null : gross.metric.rkap - operating.metric.rkap,
  )
  const operatingExpenseRow = { ...profit.expenseStructure.find((item) => item.id === 'operating-expense-bridge')!,
    metric: operatingExpense,
    note: 'Pengurang bersih turunan dari Laba Kotor REAL SD dan Laba Operasional tab detail pada pasangan kebun yang sama; bukan akun beban sumber.' }
  const pbtRow = profit.statement.find((item) => item.id === 'profit-before-tax')!
  const nonOperating = buildMetricComparison(
    operating.metric.status !== 'complete' || pbtRow.metric.real === null ? null : operating.metric.real! - pbtRow.metric.real,
    operating.metric.status !== 'complete' || pbtRow.metric.rkap === null ? null : operating.metric.rkap! - pbtRow.metric.rkap,
  )
  const nonOperatingRow = { ...profit.expenseStructure.find((item) => item.id === 'non-operating-bridge')!,
    metric: nonOperating }
  profit.effectivePeriod = period
  profit.monthly = monthly
  profit.comparison = [sales, hpp, gross, operating]
  profit.statement = [sales, hpp, gross, operatingExpenseRow, operating, nonOperatingRow, pbtRow]
  const statementPopulation = ids.flatMap((commodity) =>
    (scoped.evaData.detailByCommodity.get(commodity)?.records ?? [])
      .filter((estate) => !estate.isRegionalConsolidated)
      .map((estate) => ({ commodity, estateCode: estate.estateCode, estateName: estate.estateName })))
  profit.statementTree = buildJulyStatementTree(ingested.evaData, statementPopulation,
    !!params.estate && params.estate !== 'all',
    { netSales: lead('netSales'), hpp: lead('hpp'), grossProfit: lead('grossProfit'), operatingProfit: lead('operatingProfit') })
  profit.profitabilityMatrix = profit.profitabilityMatrix.map((item) => {
    if (!item.commodity) return item
    const known = scoped.evaData.detailByCommodity.get(item.commodity)?.records
      .filter((estate) => !estate.isRegionalConsolidated) ?? []
    const estateCode = item.kind === 'estate' ? item.id.split('-').at(-1) : null
    const expected = estateCode ? known.filter((estate) => estate.estateCode === estateCode) : known
    const cutoff = source.find((candidate) => candidate.month === 7 && candidate.commodity === item.commodity)
    const values = expected.map((estate) => {
      const matches = cutoff?.records.filter((record) => record.estateCode === estate.estateCode) ?? []
      return matches.length === 1 ? matches[0] : null
    })
    const salesValid = expected.length > 0 && values.every((value) => value?.netSales !== null && value?.netSales !== undefined)
    const operatingValid = expected.length > 0 && expected.every((estate) => estate.cumulative[7]?.operatingProfit.real !== null
      && estate.cumulative[7]?.operatingProfit.real !== undefined)
    const salesReal = salesValid ? values.reduce((total, value) => total + value!.netSales!, 0) : null
    const operatingReal = operatingValid ? expected.reduce((total, estate) => total + estate.cumulative[7]!.operatingProfit.real!, 0) : null
    return { ...item, netSales: comparison(salesReal, item.netSales.rkap, false),
      operatingProfit: comparison(operatingReal, item.operatingProfit.rkap, false),
      marginReal: calculateRatioPercent(item.profitBeforeTax.real, salesReal) }
  })
  profit.waterfall = buildJulyEvaWaterfall(scoped, ids)
  profit.profitabilityMatrix = buildJulyProfitabilityMatrix(scoped, ids, ingested.evaData.rkap)
  const summaryIdentities = new Set(buildProfitComposition(scoped, 7, params.commodity, ids).commodities
    .flatMap((item) => item.estates.map((estate) => `${item.commodity}/${estate.estateCode}`)))
  const presentationIdentities = new Set(profit.profitabilityMatrix
    .filter((item) => item.kind === 'estate' && item.commodity && item.estateCode)
    .map((item) => `${item.commodity}/${item.estateCode}`))
  const unmatchedSummary = [...summaryIdentities].filter((id) => !presentationIdentities.has(id))
  const unmatchedPresentation = [...presentationIdentities].filter((id) => !summaryIdentities.has(id))
  const sourceObservationCount = source.filter((cutoff) => cutoff.month === 7 && ids.includes(cutoff.commodity))
    .flatMap((cutoff) => cutoff.records.map((record) => `${cutoff.commodity}/${record.estateCode}`)).length
  profit.profitabilityIdentityAudit = { summaryCount: summaryIdentities.size,
    presentationCount: presentationIdentities.size, sourceObservationCount,
    unmatchedSummary, unmatchedPresentation }
  const matrixCoverageWarnings = ids.flatMap((id) => {
    const items = profit.profitabilityMatrix.filter((item) => item.commodity === id && item.kind === 'estate')
    if (!items.length) return [`Matriks ${id}: pasangan kebun-komoditas belum teridentifikasi.`]
    return (['grossProfit', 'operatingProfit'] as const).flatMap((metric) => {
      const real = items.filter((item) => item[metric]?.real != null).length
      const rkap = items.filter((item) => item[metric]?.rkap != null).length
      const comparable = items.filter((item) => item[metric]?.achievementPercent != null).length
      return real === items.length && rkap === items.length && comparable === items.length ? []
        : [`Matriks ${id} ${metric === 'grossProfit' ? 'Laba Kotor' : 'Laba Operasional'}: ${items.length} pasangan; ${real} REAL SD, ${rkap} RKAP, ${comparable} capaian sebanding. Angka yang tersedia tetap ditampilkan.`]
    })
  })
  const matrixRekapWarnings = ids.flatMap((id) => (['grossProfit', 'operatingProfit'] as const)
    .flatMap((metric) => {
      const months = Array.from({ length: 7 }, (_, index) => index + 1).filter((month) =>
        ingested.evaData.rkap?.matrixRekapMatches?.[metric]?.get(id)?.[month] === false)
      return months.length ? [`Matriks ${id} ${metric === 'grossProfit' ? 'Laba Kotor' : 'Laba Operasional'}: jumlah RKAP kebun tidak cocok dengan REKAP pada bulan ${months.join(', ')}. Nilai baris sumber tetap terlihat; persentase ditahan.`] : []
    }))
  const expense = buildJulyExpenseStructure(profit.waterfall)
  profit.expenseStructure = expense.rows
  profit.expenseSummary = expense.summary
  profit.sourceWarnings = [...new Set([...profit.sourceWarnings,
    ...(unmatchedSummary.length || unmatchedPresentation.length
      ? [`Identitas diagnosis belum sama dengan Summary Juli: ${unmatchedSummary.length} hanya di Summary, ${unmatchedPresentation.length} hanya di diagnosis; observasi sumber tetap dipertahankan.`] : []),
    ...matrixCoverageWarnings,
    ...matrixRekapWarnings,
    ...source.filter((cutoff) => cutoff.month === 7).flatMap((cutoff) => cutoff.warnings ?? []),
    ...leadIds.flatMap((id) => observed(7, id).warnings),
    ...leadIds.flatMap((id) => {
      const months = monthly.filter((row) => {
        const real = row.leadCoverage?.[id]
        const plan = row.leadBudgetCoverage?.[id]
        return Boolean(real?.expected && real.observed < real.expected)
          || Boolean(plan?.expected && (plan.observed < plan.expected || !plan.comparable))
      }).map((row) => row.monthName)
      return months.length ? [`${id}: cakupan REAL/RKAP parsial atau belum cocok pada ${months.join(', ')}; perbandingan menampilkan angka yang teramati.`] : []
    }),
    ...leadIds.filter((id) => !observed(7, id).complete).map((id) => {
      const coverage = observed(7, id)
      return `${id} ${coverage.source} Juli: ${coverage.valid}/${coverage.expected} pasangan kebun–komoditas valid; angka teramati ditampilkan sebagai parsial.`
    }),
    ...leadIds.filter((id) => !budget(7, id).complete).map((id) => {
      const coverage = budget(7, id)
      return `${id} RKAP Juli: ${coverage.observed}/${coverage.expected} bulan–komoditas tersedia; ${params.estate && params.estate !== 'all' ? 'target REKAP komoditas tidak dialokasikan ke kebun.' : coverage.comparable ? 'seri belum lengkap.' : 'cakupan REKAP dan detail kebun belum dapat direkonsiliasi.'}`
    }),
  ])]
  profit.status = leadIds.every((id) => observed(7, id).complete && budget(7, id).complete) ? 'complete'
    : leadIds.some((id) => lead(id).real !== null) ? 'partial' : 'unavailable'
  return profit
}

/**
 * Endpoint handler for Summary API
 */
export async function getFinanceSummaryDashboard(
  options: FinanceServiceOptions,
  params: FinanceQueryParams,
  requestId: string
): Promise<FinanceSummaryResponse> {
  const ingested = await ingestFinanceSheets(options)
  const range = params.rangeStart !== undefined || params.rangeEnd !== undefined
  const summaryPayload = range ? buildFinanceSummaryForRange(ingested, params) : buildFinanceSummaryData(ingested, params)
  summaryPayload.profitLoss = buildJulyProfitLoss(ingested, params)
  const periodMeta = buildPeriodMeta(range ? financeAnalysisWindow(params).end : params.period, params.basis, params.commodity, params.estate, ingested)
  if (range) periodMeta.analysisRange = { startMonth: financeAnalysisWindow(params).start,
    endMonth: financeAnalysisWindow(params).end, cutoffMonth: params.period }
  if (ingested.evaReadError) periodMeta.dataStatus = 'partial'

  return {
    apiVersion: 'v1',
    requestId,
    data: {
      source: {
        id: 'google-sheets',
        type: 'remote',
        selection: 'google-sheets',
        connectionStatus: 'available',
        freshness: {
          status: 'current',
          retrievedAt: ingested.retrievedAt,
          sourceUpdatedAt: null,
        },
      },
      payload: summaryPayload,
    },
    meta: {
      reportingPeriod: periodMeta,
      unit: {
        monetary: 'IDR',
        unitRate: 'RP_PER_KG',
        volume: 'KG',
        areal: 'HA',
      },
      generatedAt: new Date().toISOString(),
      diagnostics: ingested.diagnostics,
    },
  }
}

/**
 * Endpoint handler for Cash Cost API
 */
export async function getFinanceCashCostDashboard(
  options: FinanceServiceOptions,
  params: FinanceQueryParams,
  requestId: string
): Promise<FinanceCashCostResponse> {
  const ingested = await ingestFinanceSheets(options)
  const range = params.rangeStart !== undefined || params.rangeEnd !== undefined
  const cashCostPayload = range ? buildFinanceCashCostForRange(ingested, params) : buildFinanceCashCostData(ingested, params)
  const periodMeta = buildPeriodMeta(range ? financeAnalysisWindow(params).end : params.period, params.basis, params.commodity, params.estate, ingested)
  if (range) periodMeta.analysisRange = { startMonth: financeAnalysisWindow(params).start,
    endMonth: financeAnalysisWindow(params).end, cutoffMonth: params.period }

  return {
    apiVersion: 'v1',
    requestId,
    data: {
      source: {
        id: 'google-sheets',
        type: 'remote',
        selection: 'google-sheets',
        connectionStatus: 'available',
        freshness: {
          status: 'current',
          retrievedAt: ingested.retrievedAt,
          sourceUpdatedAt: null,
        },
      },
      payload: cashCostPayload,
    },
    meta: {
      reportingPeriod: periodMeta,
      unit: {
        monetary: 'IDR',
        unitRate: 'RP_PER_KG',
        volume: 'KG',
        areal: 'HA',
      },
      generatedAt: new Date().toISOString(),
      diagnostics: ingested.diagnostics,
    },
  }
}
