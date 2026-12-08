/**
 * Canonical Finance API Data Contracts
 *
 * Adheres to DFARM architecture boundaries and mirrors the envelope
 * structure established in shared/api/production.ts and shared/api/onFarm.ts.
 *
 * Encapsulates multi-workbook ingestion from:
 * 1. EVA LABA RUGI 2026 (Income Statement, Net Sales, Gross Profit, Operating Profit, PBT)
 * 2. LM13 BIAYA PRODUKSI 2026 (Plant, Processing, Depreciation, Cash Cost, HPP, Volumes)
 *
 * Governed by Phase 2 Backend Specification:
 * - Strictly 6 core commodities: Karet, Teh, Arabika, Robusta, Edelweis, Bulk
 * - All Rakyat sheets strictly excluded
 * - Regional 5 isolated as a consolidated benchmark, never added into estate sums
 * - Robust separation of Monthly and Cumulative (SD) metrics
 * - Preserves null vs zero vs dash vs formula error semantics
 */

export const FINANCE_MAX_CUTOFF_MONTH = 11

export type FinanceCommodity = 'karet' | 'teh' | 'arabika' | 'robusta' | 'edelweis' | 'bulk'

export interface FinanceCommodityMeta {
  id: FinanceCommodity
  name: string
  sheetName: string
  unit: string
}

export const FINANCE_COMMODITY_LIST: FinanceCommodityMeta[] = [
  { id: 'karet', name: 'Karet', sheetName: 'LM 13 KRT', unit: 'Kg' },
  { id: 'teh', name: 'Teh', sheetName: 'LM 13 TEH', unit: 'Kg' },
  { id: 'arabika', name: 'Kopi Arabika', sheetName: 'LM 13 ARB', unit: 'Kg' },
  { id: 'robusta', name: 'Kopi Robusta', sheetName: 'LM 13 ROB', unit: 'Kg' },
  { id: 'edelweis', name: 'Kakao Edelweis', sheetName: 'LM 13 EDEL', unit: 'Kg' },
  { id: 'bulk', name: 'Kakao Bulk', sheetName: 'LM 13 BULK', unit: 'Kg' },
]

export type FinancePeriodBasis = 'monthly' | 'cumulative'
export type FinanceComparisonMode = 'rkap' | 'none'
export type FinanceDataStatus = 'complete' | 'partial' | 'unavailable' | 'invalid'
export type FinanceConnectionStatus = 'available' | 'not-connected' | 'loading' | 'error'

export interface FinanceFreshness {
  status: 'current' | 'stale' | 'unknown'
  retrievedAt: string | null
  sourceUpdatedAt: string | null
}

export interface FinanceSourceStatus {
  id: 'google-sheets'
  type: 'remote'
  selection: 'google-sheets'
  connectionStatus: FinanceConnectionStatus
  freshness: FinanceFreshness
}

export interface FinanceMetricComparison {
  real: number | null
  rkap: number | null
  variance: number | null
  achievementPercent: number | null
  status: FinanceDataStatus
}

export interface FinancePeriodMeta {
  year: number
  month: number
  monthName: string
  periodBasis: FinancePeriodBasis
  /** Selected analysis window; absent on older single-cutoff API requests. */
  analysisRange?: { startMonth: number; endMonth: number; cutoffMonth: number }
  comparisonMode: FinanceComparisonMode
  selectedCommodity: FinanceCommodity | 'all'
  selectedEstate?: string
  dataStatus: FinanceDataStatus
  completeness: {
    availableMonths: number[]
    completeMonths: number[]
    partialMonths: number[]
    unavailableMonths: number[]
  }
}

// =============================================================================
// SUMMARY DOMAIN CONTRACTS
// =============================================================================

export interface FinanceSummaryKpi {
  netSales: FinanceMetricComparison
  grossProfit: FinanceMetricComparison
  operatingProfit: FinanceMetricComparison
  profitBeforeTax: FinanceMetricComparison
  cashCostTotal: FinanceMetricComparison
  hppTotal: FinanceMetricComparison
  dryProductionKg: FinanceMetricComparison
  cashCostPerKg: FinanceMetricComparison
}

export interface FinanceCommoditySummaryItem {
  commodity: FinanceCommodity
  commodityName: string
  netSales: FinanceMetricComparison
  estates: FinanceCommodityEstateNetSalesItem[]
  grossProfit: FinanceMetricComparison
  operatingProfit: FinanceMetricComparison
  cashCostTotal: FinanceMetricComparison
  dryProductionKg: FinanceMetricComparison
  cashCostPerKg: FinanceMetricComparison
  status: FinanceDataStatus
}

export interface FinanceCommodityEstateNetSalesItem {
  commodity: FinanceCommodity
  estateCode: string
  estateName: string
  netSales: FinanceMetricComparison
}

export interface FinanceMonthlyTrendItem {
  month: number
  monthName: string
  /** Cumulative REAL EVA profit at this reporting cut-off, normalized to IDR. */
  grossProfitReal: number | null
  grossProfitStatus?: FinanceDataStatus
  grossProfitRkap: number | null
  grossProfitRkapStatus: FinanceDataStatus
  grossProfitRkapCoverage: FinanceBudgetCoverage
  grossProfitComparison: FinanceMonthlyComparison
  profitBeforeTaxReal: number | null
  profitBeforeTaxRkap: number | null
  profitBeforeTaxRkapStatus: FinanceDataStatus
  profitBeforeTaxRkapCoverage: FinanceBudgetCoverage
  profitBeforeTaxComparison: FinanceMonthlyComparison
  grossProfitPerHaReal: number | null // IDR/ha
  profitBeforeTaxPerHaReal: number | null // IDR/ha
  profitStatus: FinanceDataStatus
  profitPerHaStatus: FinanceDataStatus
  profitSourceSheets: string[]
  profitSourceWarnings: string[]
  profitRkapSourceSheet: 'RKAP' | null
  profitReportingBasis: 'cumulative'
  netSales: number | null
  netSalesRkap: number | null
  operatingProfit: number | null
  operatingProfitRkap: number | null
  cashCostTotal: number | null
  cashCostRkap: number | null
  cashCostComparison: FinanceMonthlyComparison
  cashCostPerKgRkap: number | null
  cashCostPerKgComparison: FinanceMonthlyComparison
  hppTotal: number | null
  hppTotalRkap: number | null
  dryProductionKg: number | null
  dryProductionRkap: number | null
  cashCostPerKg: number | null
  status: FinanceDataStatus
}

export interface FinanceBudgetCoverage {
  observed: number
  expected: number
  commoditiesObserved: number
  commoditiesExpected: number
}

export interface FinanceMonthlyComparison {
  /** Uses the same commodity-month observations as the displayed partial RKAP. */
  matchedReal: number | null
  variance: number | null
  achievementPercent: number | null
  favorability: 'favorable' | 'unfavorable' | 'neutral' | 'unavailable'
  basis: 'full' | 'matched' | 'unavailable'
}

export interface FinanceSummaryFinancialRatios {
  cashCostAbsorption: FinanceCashCostAbsorption
  cashCostRevenue: FinanceFinancialRatio
  grossProfitMargin: FinanceFinancialRatio
  operatingProfitMargin: FinanceFinancialRatio
}

/** Per-gauge provenance; the Summary reporting period remains the user's requested cut-off. */
export interface FinanceRatioPeriod {
  requestedYear: number
  requestedMonth: number
  effectiveYear: number | null
  effectiveMonth: number | null
  basis: FinancePeriodBasis
}

export interface FinanceRatioAvailability {
  status: 'current' | 'fallback' | 'partial' | 'unavailable'
  isFallback: boolean
  isPartial: boolean
  reason: string | null
}

/** Matched LM13 Cash Cost REAL and RKAP observations for the selected period and basis. */
export interface FinanceCashCostAbsorption {
  period?: FinanceRatioPeriod
  availability?: FinanceRatioAvailability
  real: number | null
  deltaPp: number | null
  cashCostReal: number | null
  cashCostRkap: number | null
  budgetVariance: number | null
  status: FinanceDataStatus
  budgetStatus: 'below' | 'equal' | 'above' | 'unavailable'
  coverage: {
    expectedPairs: number
    matchedPairs: number
    expectedCommodities: number
    matchedCommodities: number
  }
}

/** Percentages are ratios of matched monetary totals; deltaPp is REAL minus RKAP. */
export interface FinanceFinancialRatio {
  period?: FinanceRatioPeriod
  availability?: FinanceRatioAvailability
  real: number | null
  rkap: number | null
  deltaPp: number | null
  realStatus: FinanceDataStatus
  rkapStatus: FinanceDataStatus
  rkapScope: 'estate' | 'commodity'
  comparisonStatus: FinanceDataStatus
  favorability: 'favorable' | 'unfavorable' | 'neutral' | 'unavailable'
  realNumerator: number | null
  realDenominator: number | null
  rkapNumerator: number | null
  rkapDenominator: number | null
  coverage: {
    expectedPairs: number
    realPairs: number
    rkapPairs: number
    expectedCommodities: number
    realCommodities: number
    rkapCommodities: number
  }
}

/** Estate-level cumulative EVA Gross Profit, independently scoped from the KPI basis filter. */
export interface FinanceEstateMonthlyPoint {
  month: number
  real: number | null
  rkap: number | null
  realStatus: FinanceDataStatus
  rkapStatus: FinanceDataStatus
  realSource: string | null
  rkapSource: string | null
  realNote?: string | null
}

export interface FinanceProfitComposition {
  month: number
  status: FinanceDataStatus
  totalReal: number | null
  sourceSheets: string[]
  sourceWarnings: string[]
  commodities: Array<{
    commodity: FinanceCommodity
    commodityName: string
    real: number | null
    rkap: number | null
    rkapStatus: FinanceDataStatus
    achievementPercent: number | null
    status: FinanceDataStatus
    estates: Array<{
      estateCode: string
      estateName: string
      real: number | null
      rkap: number | null
      rkapStatus: FinanceDataStatus
      rkapCoverage: { observed: number; expected: number }
      achievementPercent: number | null
      monthlyTrend: FinanceEstateMonthlyPoint[]
    }>
  }>
}

export type FinanceProfitLossRowSource = 'EVA' | 'EVA_BRIDGE'

export interface FinanceProfitLossRow {
  id: string
  label: string
  group: 'pendapatan' | 'beban-pokok' | 'operasional' | 'non-operasional' | 'subtotal'
  level: 0 | 1
  metric: FinanceMetricComparison
  source: FinanceProfitLossRowSource
  contributionPercent: number | null
  /** Expense share for each reporting basis, calculated by the server. */
  realContributionPercent?: number | null
  rkapContributionPercent?: number | null
  realStatus?: FinanceDataStatus
  rkapStatus?: FinanceDataStatus
  note?: string
}

export interface FinanceStatementValue {
  amount: number | null
  status: 'available' | 'partial' | 'missing' | 'error' | 'unverified'
  observed: number
  expected: number
  source: string
  note?: string
}

export interface FinanceStatementNode {
  id: string
  parentId: string | null
  code: string
  label: string
  kind: 'account' | 'detail' | 'subtotal' | 'final'
  /** Expense ratios measure budget consumption; other ratios measure achievement. */
  comparisonKind?: 'expense' | 'result'
  level: 0 | 1
  real: FinanceStatementValue
  rkap: FinanceStatementValue
  variance: number | null
  achievementPercent: number | null
  comparisonNote?: string
  reconciliationNote?: string
}

export interface FinanceProfitLossExpenseSummary {
  real: number | null
  rkap: number | null
  realStatus: FinanceDataStatus
  rkapStatus: FinanceDataStatus
  /** Depreciation is disclosed separately because it may already be embedded in HPP. */
  depreciation: { real: number | null; rkap: number | null }
}

export interface FinanceProfitLossWaterfallStep {
  id: string
  label: string
  type: 'start' | 'deduction' | 'adjustment' | 'subtotal' | 'total'
  real: number | null
  rkap: number | null
  /** Original aggregate of the source cells, before account-specific presentation signs. */
  realSourceValue?: number | null
  rkapSourceValue?: number | null
  /** Signed effect on profit; subtotal/result stages have no movement effect. */
  realProfitImpact?: number | null
  rkapProfitImpact?: number | null
  status: FinanceDataStatus
  source: FinanceProfitLossRowSource
  note?: string
  /** Status per mode; a valid REAL stage does not imply an RKAP stage is available. */
  realStatus?: FinanceDataStatus
  rkapStatus?: FinanceDataStatus
  sourceRef?: string
  composition?: string[]
  /** Ordered account IDs used by the server to verify this reported subtotal. */
  formulaTermIds?: string[]
  reconciliation?: 'verified' | 'unreconciled' | 'unavailable'
  realReconciliation?: 'verified' | 'unreconciled' | 'unavailable'
  rkapReconciliation?: 'verified' | 'unreconciled' | 'unavailable'
  /** A fallback is derived from related EVA accounts, never a substituted zero. */
  realOrigin?: 'source' | 'fallback'
  rkapOrigin?: 'source' | 'fallback'
}

export interface FinanceProfitabilityMatrixItem {
  id: string
  label: string
  kind: 'commodity' | 'estate'
  commodity?: FinanceCommodity
  estateCode?: string
  estateName?: string
  commodityName?: string
  /** A reporting group keeps the underlying physical estate identities visible. */
  reportingEntity?: {
    kind: 'estate' | 'group'
    sourceEstateCodes: string[]
    label: string
    realSource: 'REAL SD' | 'REAL SD + EVA_DETAIL' | 'EVA_DETAIL'
    rkapSource: 'RKAP'
    coverage: FinanceDataStatus
    grossReconciliation: 'verified' | 'mismatch' | 'unavailable'
    notes: string[]
  }
  hpp?: FinanceMetricComparison
  netOperatingAdjustmentReal?: number | null
  /** July YTD estate-commodity comparison: REAL SD actuals and matched RKAP estate plans. */
  grossProfit?: FinanceMetricComparison
  grossMarginReal?: number | null
  operatingMarginReal?: number | null
  grossProfitTrend?: Array<{ month: number; value: number | null; status: FinanceDataStatus }>
  operatingProfitTrend?: Array<{ month: number; value: number | null; status: FinanceDataStatus }>
  /** Monthly REAL SD YTD differences against standalone RKAP months. */
  grossProfitMonthlyTrend?: Array<{ month: number; comparison: FinanceMetricComparison }>
  /** Cumulative Gross Profit at each January–July cutoff, with matched RKAP YTD. */
  grossProfitYtdTrend?: Array<{ month: number; comparison: FinanceMetricComparison;
    realStatus?: FinanceDataStatus; rkapStatus?: FinanceDataStatus; comparable?: boolean }>
  operatingProfitMonthlyTrend?: Array<{ month: number; comparison: FinanceMetricComparison;
    realStatus?: FinanceDataStatus; rkapStatus?: FinanceDataStatus; comparable?: boolean }>
  operatingProfit: FinanceMetricComparison
  profitBeforeTax: FinanceMetricComparison
  netSales: FinanceMetricComparison
  marginReal: number | null
  trend: Array<{ month: number; value: number | null }>
}

export type FinanceProfitLossMetricId = 'netSales' | 'hpp' | 'grossProfit' | 'operatingProfit' | 'profitBeforeTax'

export interface FinanceProfitLossComparisonValue extends FinanceMetricComparison {
  /** (REAL - RKAP) / RKAP * 100; null when the RKAP denominator is not positive. */
  variancePercent: number | null
}

export type FinanceProfitLossMetricValues = Record<Exclude<FinanceProfitLossMetricId, 'hpp'>, FinanceProfitLossComparisonValue>
  & { hpp?: FinanceProfitLossComparisonValue }

export interface FinanceProfitLossMonthlyMetric {
  month: number
  monthName: string
  /** Observed YTD amount may be partial; source identifies its accounting sheet. */
  leadCoverage?: Partial<Record<FinanceProfitLossMetricId, {
    observed: number; expected: number; partialAmount: number | null; source: 'REAL SD' | 'EVA_DETAIL'
    /** Canonical contributors; lets the chart break lines when the observed cohort changes. */
    cohortKey?: string
  }>>
  leadBudgetCoverage?: Partial<Record<FinanceProfitLossMetricId, {
    observed: number; expected: number; observedAmount: number | null; source: 'RKAP'; comparable: boolean
  }>>
  /** Coverage of the observed Gross Profit RKAP cut-off; partial amounts are display-only. */
  grossProfitRkapCoverage?: FinanceBudgetCoverage
  grossProfitRkapStatus?: FinanceDataStatus
  /** Monthly flows for the four outer comparison charts. */
  monthlyValues: FinanceProfitLossMetricValues
  /** Cumulative values from January through this reporting cut-off. */
  cumulativeValues: FinanceProfitLossMetricValues
  /** Values for the selected Finance basis/range through this cut-off. */
  summaryValues: FinanceProfitLossMetricValues
  /** Legacy source fields retained for existing API consumers. */
  netSales: FinanceMetricComparison
  grossProfit: FinanceMetricComparison
  operatingProfit: FinanceMetricComparison
  profitBeforeTax: FinanceMetricComparison
}

export interface FinanceProfitLossData {
  /** Section-specific accounting period, independent of the Finance filter cutoff. */
  effectivePeriod?: FinancePeriodMeta
  status: FinanceDataStatus
  comparison: FinanceProfitLossRow[]
  monthly: FinanceProfitLossMonthlyMetric[]
  waterfall: FinanceProfitLossWaterfallStep[]
  expenseStructure: FinanceProfitLossRow[]
  expenseSummary?: FinanceProfitLossExpenseSummary
  profitabilityMatrix: FinanceProfitabilityMatrixItem[]
  profitabilityIdentityAudit?: {
    summaryCount: number
    presentationCount: number
    sourceObservationCount: number
    unmatchedSummary: string[]
    unmatchedPresentation: string[]
  }
  statement: FinanceProfitLossRow[]
  statementTree?: FinanceStatementNode[]
  sourceWarnings: string[]
}

export interface FinanceSummaryData {
  estateOptions: Array<{ estateCode: string; estateName: string; commodities: FinanceCommodity[] }>
  kpi: FinanceSummaryKpi
  sourceWarnings: string[]
  commodities: FinanceCommoditySummaryItem[]
  estateFinancialStrip: FinanceEstateFinancialStripItem[]
  monthlyTrends: FinanceMonthlyTrendItem[]
  financialRatios: FinanceSummaryFinancialRatios
  profitComposition: FinanceProfitComposition
  /** P&L visualization model derived from the same validated EVA metrics. */
  profitLoss: FinanceProfitLossData
  regionalBenchmark: {
    estateCode: 'REG5'
    estateName: 'PTPN I REGIONAL 5'
    netSales: FinanceMetricComparison
    grossProfit: FinanceMetricComparison
    operatingProfit: FinanceMetricComparison
    cashCostTotal: FinanceMetricComparison
  } | null
}

/** One estate-commodity pair per row; both comparisons use the response period and basis. */
export interface FinanceEstateFinancialStripItem {
  estateCode: string
  estateName: string
  commodities: FinanceCommodity[]
  cashCost: FinanceMetricComparison
  operatingProfit: FinanceMetricComparison
}

// =============================================================================
// CASH COST DOMAIN CONTRACTS
// =============================================================================

export interface FinanceCostDetailItem {
  code: string
  label: string
  real: number | null
  rkap: number | null
  variance: number | null
  achievementPercent: number | null
  perKgReal: number | null
  perKgRkap: number | null
  status: FinanceDataStatus
}

export interface FinanceCostGroupBreakdown {
  subtotal: FinanceCostDetailItem
  items: FinanceCostDetailItem[]
}

export interface FinanceHierarchicalCostBreakdown {
  // Biaya Pemeliharaan Tanaman (Rows 10-16 in LM13)
  plantCost: FinanceCostGroupBreakdown
  // Biaya Pengolahan Pabrik (Rows 19-25 in LM13)
  processingCost: FinanceCostGroupBreakdown
  // Biaya Penyusutan (Rows 26-28 in LM13) - Strictly segregated from Cash Cost
  depreciationCost: FinanceCostGroupBreakdown
  // Cash Cost = Plant + Processing
  cashCost: FinanceCostDetailItem
  // Total Cost (HPP) = Cash Cost + Depreciation
  totalProductionCost: FinanceCostDetailItem
}

export interface FinanceCommodityCashCostItem {
  commodity: FinanceCommodity
  commodityName: string
  dryProductionKg: FinanceMetricComparison
  plantCost: FinanceMetricComparison
  processingCost: FinanceMetricComparison
  cashCostTotal: FinanceMetricComparison
  cashCostPerKg: FinanceMetricComparison
  depreciationCost: FinanceMetricComparison
  hppTotal: FinanceMetricComparison
  hppPerKg: FinanceMetricComparison
  status: FinanceDataStatus
}

export interface FinanceEstateCashCostItem {
  estateCode: string
  estateName: string
  commodity: FinanceCommodity
  arealHa: { real: number | null; rkap: number | null }
  dryProductionKg: FinanceMetricComparison
  plantCost: FinanceMetricComparison
  processingCost: FinanceMetricComparison
  cashCostTotal: FinanceMetricComparison
  costHierarchy: FinanceHierarchicalCostBreakdown
  monthlyTrend: FinanceEstateMonthlyPoint[]
  cashCostPerKg: FinanceMetricComparison
  depreciationCost: FinanceMetricComparison
  hppTotal: FinanceMetricComparison
  hppPerKg: FinanceMetricComparison
  isSpecialAllocation?: boolean
  isRegionalConsolidated?: boolean
  status: FinanceDataStatus
}

export interface FinanceCashCostMonthlySeriesItem {
  month: number
  monthName: string
  cashCostReal: number | null
  cashCostRkap: number | null
  cashCostPerKgReal: number | null
  cashCostPerKgRkap: number | null
  dryProductionReal: number | null
  dryProductionRkap: number | null
  status: FinanceDataStatus
}

/** Monthly LM13 composition for the Cash Cost lead visual; amounts are full IDR. */
export interface FinanceCashCostCompositionMonth {
  month: number
  hierarchy: FinanceHierarchicalCostBreakdown
}

export interface FinanceCashCostData {
  /** Differences between native monthly flows and source YTD cut-off deltas, when comparable. */
  sourceWarnings?: string[]
  kpi: {
    totalCashCost: FinanceMetricComparison
    cashCostPerKg: FinanceMetricComparison
    totalHpp: FinanceMetricComparison
    hppPerKg: FinanceMetricComparison
    dryProductionKg: FinanceMetricComparison
  }
  costHierarchy: FinanceHierarchicalCostBreakdown
  commodities: FinanceCommodityCashCostItem[]
  estates: FinanceEstateCashCostItem[]
  monthlySeries: FinanceCashCostMonthlySeriesItem[]
  compositionSeries: FinanceCashCostCompositionMonth[]
  regionalConsolidation: FinanceEstateCashCostItem | null
}

// =============================================================================
// API RESPONSE ENVELOPES
// =============================================================================

export interface FinanceSheetDiagnostic {
  workbook: 'eva' | 'lm13'
  sheetName: string
  range: string
  rowsRead: number
  status: 'ok' | 'empty' | 'failed'
  truncationRisk: boolean
}

export interface FinanceSourceDiagnostics {
  totalRowsRead: number
  evaRowsRead: number
  lm13RowsRead: number
  evaSheetsRead: number
  evaSheetsConfigured: number
  lm13SheetsRead: number
  lm13SheetsConfigured: number
  lm13RecordCount: number
  commoditiesDetected: FinanceCommodity[]
  estatesDetected: number
  evaStatus: 'ok' | 'degraded'
  evaReadError: string | null
  truncationRiskSheets: string[]
  warnings: string[]
  sheets: FinanceSheetDiagnostic[]
}

export interface FinanceDashboardMeta {
  reportingPeriod: FinancePeriodMeta
  unit: {
    monetary: 'IDR'
    unitRate: 'RP_PER_KG'
    volume: 'KG'
    areal: 'HA'
  }
  generatedAt: string
  diagnostics?: FinanceSourceDiagnostics
}

export interface FinanceDashboardSuccess<T> {
  apiVersion: 'v1'
  requestId: string
  data: {
    source: FinanceSourceStatus
    payload: T
  }
  meta: FinanceDashboardMeta
}

export type FinanceSummaryResponse = FinanceDashboardSuccess<FinanceSummaryData>
export type FinanceCashCostResponse = FinanceDashboardSuccess<FinanceCashCostData>

export interface FinanceDashboardErrorResponse {
  apiVersion: 'v1'
  requestId: string
  error: {
    code: string
    message: string
    retryable: boolean
    details: Record<string, unknown> | null
  }
}
