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
  FinancePeriodMeta,
  FinanceProfitComposition,
  FinanceEstateMonthlyPoint,
  FinanceSummaryFinancialRatios,
  FinanceCashCostAbsorption,
  FinanceFinancialRatio,
} from '../../shared/api/finance.ts'
import { FINANCE_COMMODITY_LIST } from '../../shared/api/finance.ts'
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
  type EvaProfitCutoff,
  type EvaDataset,
  type EvaFormatOkResult,
  type EvaOperatingRkapAudit,
  type EvaDetailMetrics,
} from './financeEvaMapper.ts'
import {
  aggregateBreakdowns,
  buildFinancialRatio,
  buildCashCostAbsorption,
  type FinanceRatioObservation,
  type FinanceRatioRkapReference,
  buildHierarchicalCostBreakdown,
  buildMetricComparison,
  calculateWeightedRate,
  buildCashCostMonthlySeries,
  aggregateProfitCutoff,
} from './financeCalculationService.ts'

export interface FinanceQueryParams {
  period: number // 1..12
  commodity: FinanceCommodity | 'all'
  estate?: string
  basis: FinancePeriodBasis
  comparison: FinanceComparisonMode
  source?: string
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
  let period = 10 // Current EVA executive snapshot is October.
  if (query.period !== undefined && query.period !== null && query.period !== '') {
    const p = parseInt(String(query.period), 10)
    if (!isNaN(p) && p >= 1 && p <= 12) {
      period = p
    } else {
      throw new ProductionApiError('INVALID_QUERY', 'Parameter period harus berupa angka bulan antara 1 dan 12.', { statusCode: 400 })
    }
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
  const selected = data.lm13Records.filter((record) => record.estateCode === estate && !record.isRegionalConsolidated)
  if (!selected.length) throw new ProductionApiError('INVALID_QUERY', 'Kode kebun tidak ditemukan pada data Finance.', { statusCode: 400 })
  const identities = new Set(selected.map((record) => `${record.commodity}|${estateIdentity(record.estateName)}`))
  const allowed = (commodity: FinanceCommodity, name: string) => identities.has(`${commodity}|${estateIdentity(name)}`)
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
      monthlySalesByEstate: new Map(), detailByCommodity },
    evaSnapshots: data.evaSnapshots && Object.fromEntries(Object.entries(data.evaSnapshots)
      .map(([month, snapshot]) => [month, snapshot ? scopeSnapshot(snapshot) : undefined])),
    operatingRkapAudit: undefined,
    evaProfitCutoffs: data.evaProfitCutoffs?.map((cutoff) => {
      const records = cutoff.records.filter((record) => allowed(cutoff.commodity, record.estateName))
      return { ...cutoff, records, status: records.length ? cutoff.status : 'unavailable' as const }
    }),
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
  // Keep LM13 available, but discard an incomplete EVA workbook as a whole.
  const evaReadError = evaResults.some((result) => result.status === 'rejected')
    ? 'Sumber EVA tidak tersedia; rasio yang membutuhkan EVA belum dapat dihitung.' : undefined
  const evaEntries = evaReadError ? [] : evaResults.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])
  const evaGrids = Object.fromEntries(evaEntries) as Record<string, unknown[][]>

  // 3. Parse LM13 sheets
  const allLm13Records: Lm13EstateMonthRecord[] = []
  for (const [sheetName, grid] of Object.entries(lm13Grids)) {
    const parseResult = parseLm13Sheet(sheetName, grid)
    allLm13Records.push(...parseResult.records)
  }

  // 4. Parse EVA sheets
  const evaData = combineEvaData(
    evaGrids['FORMAT EVA OKT'] || evaGrids['FORMAT EVA'],
    evaGrids['REAL SD'],
    evaGrids['RKAP'],
    Object.fromEntries(Object.entries(evaGrids).filter(([sheetName]) => !['FORMAT EVA OKT', 'FORMAT EVA SEPT', 'FORMAT EVA', 'REAL SD', 'RKAP'].includes(sheetName)))
  )
  const evaSnapshots: Partial<Record<number, EvaFormatOkResult>> = {}
  for (const sheetName of ['FORMAT EVA', 'FORMAT EVA SEPT', 'FORMAT EVA OKT']) {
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
    .filter(([sheetName]) => !['FORMAT EVA', 'FORMAT EVA SEPT', 'FORMAT EVA OKT', 'REAL SD', 'RKAP'].includes(sheetName))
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
  const snapshotProfitCutoffs = ['FORMAT EVA', 'FORMAT EVA SEPT', 'FORMAT EVA OKT']
    .flatMap((sheetName) => evaGrids[sheetName]
      ? parseEvaProfitSnapshotCutoffs(evaGrids[sheetName], sheetName) : [])
  const evaProfitCutoffs = [
    ...detailProfitCutoffs.filter((cutoff) => cutoff.month <= 7 && !realSdMonths.has(cutoff.month)),
    ...realSdProfitCutoffs.filter((cutoff) => realSdMonths.has(cutoff.month)),
    ...snapshotProfitCutoffs,
  ]
  const operatingRkapAudit: NonNullable<IngestedFinanceData['operatingRkapAudit']> = {}
  for (const month of [8, 9, 10]) {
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

  const result: IngestedFinanceData = {
    lm13Records: allLm13Records,
    evaData,
    evaReadError,
    evaSnapshots,
    evaProfitCutoffs,
    operatingRkapAudit,
    retrievedAt: new Date().toISOString(),
  }

  if (!mockReader) {
    cachedData = result
    cacheTimestamp = now
  }

  return result
}

const MONTH_NAMES = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

export function buildPeriodMeta(period: number, basis: FinancePeriodBasis, commodity: FinanceCommodity | 'all', estate: string = 'all'): FinancePeriodMeta {
  return {
    year: 2026,
    month: period,
    monthName: MONTH_NAMES[period - 1] || 'Tidak diketahui',
    periodBasis: basis,
    comparisonMode: 'rkap',
    selectedCommodity: commodity,
    selectedEstate: estate,
    dataStatus: period === 10 ? 'partial' : period <= 9 ? 'complete' : 'unavailable',
    completeness: {
      availableMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      completeMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9],
      partialMonths: [10],
      unavailableMonths: [11, 12],
    },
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
): { value: number | null; status: FinanceDataStatus; coverage: FinanceBudgetCoverage } {
  const selected = commodity === 'all' ? FINANCE_COMMODITY_LIST.map((item) => item.id) : [commodity]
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
): number | null {
  const selected = commodity === 'all' ? FINANCE_COMMODITY_LIST.map((item) => item.id) : [commodity]
  const cumulative = (id: FinanceCommodity, m: number): number | null => {
    const cutoff = cutoffs.find((item) => item.commodity === id && item.month === m)
    if (!cutoff || cutoff.status !== 'complete' || !cutoff.records.length) return null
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

function profitEstateMonthlyTrend(
  ingested: IngestedFinanceData, commodity: FinanceCommodity, estateName: string, period: number,
): FinanceEstateMonthlyPoint[] {
  const cutoffs = ingested.evaProfitCutoffs ?? []
  const detail = ingested.evaData.detailByCommodity.get(commodity)
  const identity = estateIdentity(estateName)
  const planMatches = detail?.records.filter((record) => estateIdentity(record.estateName) === identity) ?? []
  return Array.from({ length: period }, (_, index) => {
    const month = index + 1
    const current = cutoffs.find((item) => item.month === month && item.commodity === commodity)
    const previous = month > 1 ? cutoffs.find((item) => item.month === month - 1 && item.commodity === commodity) : null
    const matches = current?.records.filter((record) => estateIdentity(record.estateName) === identity) ?? []
    const previousMatches = previous?.records.filter((record) => estateIdentity(record.estateName) === identity) ?? []
    const canUseReal = current?.status === 'complete' && matches.length === 1
      && (month === 1 || previous?.status === 'complete' && compatibleProfitCutoffs(current, previous) && previousMatches.length === 1)
    const cumulative = matches[0]?.grossProfit
    const previousCumulative = previousMatches[0]?.grossProfit
    const real = canUseReal && cumulative !== null && cumulative !== undefined
      && (month === 1 || previousCumulative !== null && previousCumulative !== undefined)
      ? month === 1 ? cumulative : cumulative - previousCumulative! : null
    const plan = planMatches.length === 1 ? planMatches[0]?.monthly[month]?.grossProfit.rkap ?? null : null
    return {
      month, real, rkap: plan,
      realStatus: real !== null ? current?.warnings?.length ? 'partial' : 'complete'
        : current ? 'partial' : 'unavailable',
      rkapStatus: plan !== null ? 'complete' : 'unavailable',
      realSource: current?.sourceSheet ?? null,
      rkapSource: plan !== null ? detail?.sheetName ?? null : null,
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
): FinanceProfitComposition {
  const definitions = FINANCE_COMMODITY_LIST.filter((item) => (selectedCommodity === 'all' || item.id === selectedCommodity)
    && (!eligibleCommodities || eligibleCommodities.includes(item.id)))
  const cutoffs = ingested.evaProfitCutoffs ?? []
  const sourceSheets = new Set<string>()
  const sourceWarnings = new Set<string>()
  const commodities = definitions.map((definition) => {
    const cutoff = cutoffs.find((item) => item.month === period && item.commodity === definition.id)
    if (cutoff) {
      sourceSheets.add(cutoff.sourceSheet)
      for (const warning of cutoff.warnings ?? []) sourceWarnings.add(warning)
    }
    const seen = new Set<string>()
    let duplicate = false
    const detail = cutoff && cutoff.sourceSheet !== 'REAL SD' && !cutoff.sourceSheet.startsWith('FORMAT EVA')
      ? ingested.evaData.detailByCommodity.get(definition.id) : undefined
    const estates = (cutoff?.records ?? []).map((record) => {
      const key = record.estateName.toUpperCase().replace(/[^A-Z0-9]/g, '')
      if (seen.has(key)) duplicate = true
      seen.add(key)
      const rkap = detail?.records.find((item) => item.estateCode === record.estateCode)
        ?.cumulative[period]?.grossProfit.rkap ?? null
      return {
        estateCode: record.estateCode, estateName: record.estateName, real: record.grossProfit,
        rkap, achievementPercent: buildMetricComparison(record.grossProfit, rkap).achievementPercent,
        monthlyTrend: profitEstateMonthlyTrend(ingested, definition.id, record.estateName, period),
      }
    })
    const complete = cutoff?.status === 'complete' && estates.length > 0 && !duplicate
      && estates.every((estate) => estate.real !== null && Number.isFinite(estate.real))
    const real = complete ? estates.reduce((sum, estate) => sum + estate.real!, 0) : null
    // Only detail statements have an independently labeled cumulative RKAP Gross Profit.
    const estateRkap = detail && estates.length && estates.every((estate) => estate.rkap !== null && Number.isFinite(estate.rkap))
      ? estates.reduce((sum, estate) => sum + estate.rkap!, 0) : null
    const sourceRkap = detail?.cumulativeTotals[period]?.grossProfit.rkap ?? null
    const detailRkap = estateRkap !== null && estateRkap === sourceRkap ? estateRkap : null
    const comparison = buildMetricComparison(real, detailRkap)
    return {
      commodity: definition.id, commodityName: definition.name, real,
      rkap: detailRkap, achievementPercent: comparison.achievementPercent,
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
  const { lm13Records, evaData } = ingested
  const { period, commodity, basis } = params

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
  const grossReal = detailKpis.grossProfit.real ?? estateSnapshotMetric('grossProfit', 'real')
    ?? snap?.regionalConsolidated?.real.grossProfit ?? null
  const grossRkap = detailKpis.grossProfit.rkap ?? snap?.regionalConsolidated?.rkap.grossProfit ?? null
  const opReal = detailKpis.operatingProfit.real ?? estateSnapshotMetric('operatingProfit', 'real')
    ?? snap?.regionalConsolidated?.real.operatingProfit ?? null
  const opRkap = operatingPlans?.size
    ? getRkapPlanMetric(operatingPlans, period, commodity, basis)
    : detailKpis.operatingProfit.rkap ?? snap?.regionalConsolidated?.rkap.operatingProfit ?? null
  const pbtReal = detailKpis.profitBeforeTax.real ?? estateSnapshotMetric('profitBeforeTax', 'real')
    ?? snap?.regionalConsolidated?.real.profitBeforeTax ?? null
  const pbtRkap = detailKpis.profitBeforeTax.rkap ?? snap?.regionalConsolidated?.rkap.profitBeforeTax ?? null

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
    const cutoff = ingested.evaProfitCutoffs?.find((item) => item.month === period && item.commodity === id)
    const previousCutoff = ingested.evaProfitCutoffs?.find((item) => item.month === period - 1 && item.commodity === id)
    const grossFromCutoff = (name: string): number | null | undefined => {
      if (!cutoff) return undefined // Synthetic or older sources may only carry the detail statement.
      if (cutoff.status !== 'complete') return null
      const matches = cutoff.records.filter((row) => estateIdentity(row.estateName) === name)
      if (matches.length !== 1 || matches[0]!.grossProfit === null) return null
      if (basis === 'cumulative' || period === 1) return matches[0]!.grossProfit
      if (!previousCutoff || previousCutoff.status !== 'complete' || !compatibleProfitCutoffs(cutoff, previousCutoff)) return null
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
      grossProfit: buildMetricComparison(cDetailMetrics?.grossProfit.real ?? cSnap?.real.grossProfit ?? null, cDetailMetrics?.grossProfit.rkap ?? cSnap?.rkap.grossProfit ?? null),
      operatingProfit: buildMetricComparison(
        cDetailMetrics?.operatingProfit.real ?? cSnap?.real.operatingProfit ?? null,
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
    const operatingM = detailM.operatingProfit.real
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
    const grossProfitRkap = getProfitRkapYtd(evaData.rkap?.monthlyGrossProfitByCommodity, m, commodity)
    const profitBeforeTaxRkap = getProfitRkapYtd(evaData.rkap?.monthlyProfitBeforeTaxByCommodity, m, commodity)
    const profitReal = aggregateProfitCutoff(ingested.evaProfitCutoffs ?? [], lm13Records, m, commodity)
    const grossMatchedReal = grossProfitRkap.status === 'partial'
      ? getMatchedProfitRealYtd(evaData.rkap?.monthlyGrossProfitByCommodity, ingested.evaProfitCutoffs ?? [], m, commodity, 'grossProfit') : null
    const taxMatchedReal = profitBeforeTaxRkap.status === 'partial'
      ? getMatchedProfitRealYtd(evaData.rkap?.monthlyProfitBeforeTaxByCommodity, ingested.evaProfitCutoffs ?? [], m, commodity, 'profitBeforeTax') : null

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
      profitRkapSourceSheet: evaData.rkap ? 'RKAP' : null,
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

  return {
    estateOptions,
    kpi,
    sourceWarnings: [
      ...(ingested.evaReadError ? [ingested.evaReadError] : []),
      ...(params.estate && params.estate !== 'all' ? ['RKAP komoditas dan snapshot regional tidak digunakan untuk filter kebun.'] : []),
    ],
    commodities: commodityItems,
    estateFinancialStrip: buildEstateFinancialStrip(ingested, period, commodity, basis),
    monthlyTrends,
    financialRatios,
    profitComposition: buildProfitComposition(ingested, period, commodity,
      params.estate && params.estate !== 'all' ? [...new Set(lm13Records.map((record) => record.commodity))] : undefined),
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
  const { lm13Records } = ingested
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

  // 6. Regional Consolidation Benchmark (isolated)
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

  return {
    kpi,
    costHierarchy,
    commodities,
    estates,
    monthlySeries,
    regionalConsolidation,
  }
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
  const summaryPayload = buildFinanceSummaryData(ingested, params)
  const periodMeta = buildPeriodMeta(params.period, params.basis, params.commodity, params.estate)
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
  const cashCostPayload = buildFinanceCashCostData(ingested, params)
  const periodMeta = buildPeriodMeta(params.period, params.basis, params.commodity, params.estate)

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
    },
  }
}
