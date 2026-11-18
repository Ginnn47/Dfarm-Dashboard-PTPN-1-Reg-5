/**
 * DFARM Finance - Calculation & Aggregation Services
 *
 * Implements pure financial calculations, aggregation, and comparison logic:
 * 1. Cash Cost = Plant + Processing (Row 16 + Row 25).
 * 2. HPP = Cash Cost + Depreciation (Row 16 + Row 25 + Row 28 = Row 29).
 * 3. Weighted Unit Rates: Cash Cost/kg = sum(Cash Cost) / sum(Dry Production).
 *    NEVER an arithmetic average of ratios. Returns null if dry production is 0 or null.
 * 4. Robusta YTD Special Rule: (SD REAL row 16 + SD REAL row 25) * 1000 / SD REAL dry prod row 6.
 * 5. Arabica Special Allocation: Isolate DEPRE PBK KLJ & BLW.
 * 6. Regional 5 Consolidation Isolation: NEVER sum Regional 5 into estate aggregates.
 * 7. Variance & Achievement Calculations.
 * 8. Zero vs Null vs Dash semantics preserved.
 */

import type {
  FinanceCommodity,
  FinanceDataStatus,
  FinanceMetricComparison,
  FinanceFinancialRatio,
  FinanceCashCostAbsorption,
  FinanceCostDetailItem,
  FinanceCostGroupBreakdown,
  FinanceHierarchicalCostBreakdown,
  FinanceCommodityCashCostItem,
  FinanceEstateCashCostItem,
  FinanceCashCostMonthlySeriesItem,
  FinanceSummaryKpi,
  FinanceCommoditySummaryItem,
  FinanceMonthlyTrendItem,
  FinancePeriodBasis,
  FINANCE_COMMODITY_LIST,
} from '../../shared/api/finance.ts'
import type { Lm13EstateMonthRecord, Lm13CostBreakdown } from './financeLm13Mapper.ts'
import type { EvaDataset, EvaProfitCutoff } from './financeEvaMapper.ts'

const PROFIT_COMMODITIES: FinanceCommodity[] = ['karet', 'teh', 'robusta', 'arabika', 'edelweis', 'bulk']

function sameEstateName(left: string, right: string): boolean {
  const normalize = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return normalize(left) === normalize(right)
}

/** Aggregates cumulative profit; per-ha uses matching historical TM area, never averaged ratios. */
export function aggregateProfitCutoff(
  cutoffs: EvaProfitCutoff[],
  lm13Records: Lm13EstateMonthRecord[],
  month: number,
  selectedCommodity: FinanceCommodity | 'all',
): Pick<FinanceMonthlyTrendItem,
  'grossProfitReal' | 'profitBeforeTaxReal' | 'grossProfitPerHaReal' | 'profitBeforeTaxPerHaReal'
  | 'profitStatus' | 'profitPerHaStatus' | 'profitSourceSheets' | 'profitSourceWarnings' | 'profitReportingBasis'> {
  const commodities = selectedCommodity === 'all' ? PROFIT_COMMODITIES : [selectedCommodity]
  const sources = commodities.map((commodity) => cutoffs.find((item) => item.month === month && item.commodity === commodity))
  const present = sources.filter((item): item is EvaProfitCutoff => Boolean(item))
  const sourceSheets = [...new Set(present.map((item) => item.sourceSheet))]
  const sourceWarnings = [...new Set(present.flatMap((item) => item.warnings ?? []))]
  const empty = {
    grossProfitReal: null, profitBeforeTaxReal: null,
    grossProfitPerHaReal: null, profitBeforeTaxPerHaReal: null,
    profitStatus: (present.length ? 'partial' : 'unavailable') as FinanceDataStatus,
    profitPerHaStatus: (present.length ? 'partial' : 'unavailable') as FinanceDataStatus,
    profitSourceSheets: sourceSheets,
    profitSourceWarnings: sourceWarnings,
    profitReportingBasis: 'cumulative' as const,
  }
  // An incomplete commodity must not be silently omitted from a regional total.
  if (present.length !== commodities.length || present.some((item) => item.status !== 'complete')) return empty
  const records = present.flatMap((item) => item.records.map((record) => ({ ...record, commodity: item.commodity })))
  if (!records.length) return empty
  if (records.some((item) => item.grossProfit === null || item.profitBeforeTax === null)) return empty
  const grossProfitReal = records.reduce((sum, item) => sum + item.grossProfit!, 0)
  const profitBeforeTaxReal = records.reduce((sum, item) => sum + item.profitBeforeTax!, 0)

  let areaTotal = 0
  let areaComplete = true
  const estateKeys = new Set<string>()
  for (const item of records) {
    const estateKey = `${item.commodity}|${item.estateName.toUpperCase().replace(/[^A-Z0-9]/g, '')}`
    if (estateKeys.has(estateKey)) { areaComplete = false; break }
    estateKeys.add(estateKey)
    let area = item.areaHa
    if (area === null && month <= 8) {
      const matches = lm13Records.filter((candidate) => candidate.month === month
        && candidate.commodity === item.commodity
        && sameEstateName(candidate.estateName, item.estateName)
        && !candidate.isRegionalConsolidated && !candidate.isSpecialAllocation)
      area = matches.length === 1 ? matches[0]!.monthly.real.arealHa : null
    }
    if (area === null || area <= 0) { areaComplete = false; break }
    areaTotal += area
  }
  return {
    grossProfitReal, profitBeforeTaxReal,
    grossProfitPerHaReal: areaComplete && areaTotal > 0 ? grossProfitReal / areaTotal : null,
    profitBeforeTaxPerHaReal: areaComplete && areaTotal > 0 ? profitBeforeTaxReal / areaTotal : null,
    profitStatus: sourceWarnings.length ? 'partial' : 'complete',
    profitPerHaStatus: areaComplete && areaTotal > 0 && !sourceWarnings.length ? 'complete' : 'partial',
    profitSourceSheets: sourceSheets,
    profitSourceWarnings: sourceWarnings,
    profitReportingBasis: 'cumulative',
  }
}

export function calculateVariance(real: number | null, rkap: number | null): number | null {
  if (real === null || rkap === null) return null
  return real - rkap
}

export function calculateAchievementPercent(real: number | null, rkap: number | null): number | null {
  if (real === null || rkap === null || rkap === 0) return null
  const pct = (real / rkap) * 100
  return Math.round(pct * 10) / 10
}

export function calculateRatioPercent(numerator: number | null, denominator: number | null): number | null {
  if (numerator === null || denominator === null || !Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) return null
  return Math.round((numerator / denominator) * 1000) / 10
}

/** Cash Cost budget absorption uses only matched eligible LM13 observations. */
export function buildCashCostAbsorption(
  records: Lm13EstateMonthRecord[],
  basis: FinancePeriodBasis,
  expectedCommodities: FinanceCommodity[],
): FinanceCashCostAbsorption {
  const bucket = basis === 'cumulative' ? 'cumulative' : 'monthly'
  const eligible = records.filter((record) => !record.isRegionalConsolidated
    && expectedCommodities.includes(record.commodity))
  const pairKey = (record: Lm13EstateMonthRecord) => `${record.commodity}|${record.estateCode}|${record.isSpecialAllocation}`
  const counts = new Map<string, number>()
  for (const record of eligible) counts.set(pairKey(record), (counts.get(pairKey(record)) ?? 0) + 1)
  const matched = eligible.filter((record) => {
    if (counts.get(pairKey(record)) !== 1) return false
    const values = record[bucket]
    const components = [
      values.real.plantCost.subtotal, values.real.processingCost.subtotal,
      values.rkap.plantCost.subtotal, values.rkap.processingCost.subtotal,
    ]
    return components.every((value) => value !== null && Number.isFinite(value))
      && values.rkap.plantCost.subtotal! + values.rkap.processingCost.subtotal! > 0
  })
  const cashCostReal = matched.length ? matched.reduce((total, record) => {
    const values = record[bucket].real
    return total + values.plantCost.subtotal! + values.processingCost.subtotal!
  }, 0) : null
  const cashCostRkap = matched.length ? matched.reduce((total, record) => {
    const values = record[bucket].rkap
    return total + values.plantCost.subtotal! + values.processingCost.subtotal!
  }, 0) : null
  const real = calculateRatioPercent(cashCostReal, cashCostRkap)
  const matchedCommodities = new Set(matched.map((record) => record.commodity)).size
  const status: FinanceDataStatus = real === null ? 'unavailable'
    : matched.length === eligible.length && matchedCommodities === expectedCommodities.length ? 'complete' : 'partial'
  return {
    real,
    deltaPp: real === null ? null : Math.round((real - 100) * 10) / 10,
    cashCostReal,
    cashCostRkap,
    budgetVariance: cashCostReal === null || cashCostRkap === null ? null : cashCostReal - cashCostRkap,
    status,
    budgetStatus: real === null ? 'unavailable' : real < 100 ? 'below' : real > 100 ? 'above' : 'equal',
    coverage: {
      expectedPairs: eligible.length,
      matchedPairs: matched.length,
      expectedCommodities: expectedCommodities.length,
      matchedCommodities,
    },
  }
}

export interface FinanceRatioObservation {
  commodity: FinanceCommodity
  estateKey: string
  realNumerator: number | null
  realDenominator: number | null
  rkapNumerator: number | null
  rkapDenominator: number | null
}

export interface FinanceRatioRkapReference {
  commodity: FinanceCommodity
  numerator: number | null
  denominator: number | null
}

/** Only amounts from the same estate, commodity, period, and basis enter a ratio. */
export function buildFinancialRatio(
  observations: FinanceRatioObservation[],
  expectedCommodities: FinanceCommodity[],
  direction: 'lower' | 'higher',
  rkapReference: FinanceRatioRkapReference[] = [],
): FinanceFinancialRatio {
  const expectedPairs = new Set(observations.map((row) => `${row.commodity}|${row.estateKey}`))
  const duplicateKeys = new Set<string>()
  const seen = new Set<string>()
  for (const row of observations) {
    const key = `${row.commodity}|${row.estateKey}`
    if (seen.has(key)) duplicateKeys.add(key)
    seen.add(key)
  }
  const valid = (numerator: number | null, denominator: number | null) =>
    numerator !== null && Number.isFinite(numerator) && denominator !== null && Number.isFinite(denominator) && denominator > 0
  const realRows = observations.filter((row) => !duplicateKeys.has(`${row.commodity}|${row.estateKey}`)
    && valid(row.realNumerator, row.realDenominator))
  const rkapRows = observations.filter((row) => !duplicateKeys.has(`${row.commodity}|${row.estateKey}`)
    && valid(row.rkapNumerator, row.rkapDenominator))
  const summarize = (rows: FinanceRatioObservation[], side: 'real' | 'rkap') => {
    const numerator = rows.length ? rows.reduce((sum, row) => sum + row[`${side}Numerator`]!, 0) : null
    const denominator = rows.length ? rows.reduce((sum, row) => sum + row[`${side}Denominator`]!, 0) : null
    const commodities = new Set(rows.map((row) => row.commodity))
    const status: FinanceDataStatus = !rows.length ? 'unavailable'
      : rows.length === expectedPairs.size && commodities.size === expectedCommodities.length ? 'complete' : 'partial'
    return { numerator, denominator, commodities, status, ratio: calculateRatioPercent(numerator, denominator) }
  }
  const real = summarize(realRows, 'real')
  const estateRkap = summarize(rkapRows, 'rkap')
  const validReference = rkapReference.filter((row) => valid(row.numerator, row.denominator))
  const referenceCommodities = new Set(validReference.map((row) => row.commodity))
  const useReference = validReference.length > 0 && referenceCommodities.size === validReference.length
    && (estateRkap.status !== 'complete' || validReference.length === expectedCommodities.length)
  const rkap = useReference ? {
    numerator: validReference.reduce((sum, row) => sum + row.numerator!, 0),
    denominator: validReference.reduce((sum, row) => sum + row.denominator!, 0),
    commodities: referenceCommodities,
    status: (validReference.length === expectedCommodities.length ? 'complete' : 'partial') as FinanceDataStatus,
    ratio: calculateRatioPercent(
      validReference.reduce((sum, row) => sum + row.numerator!, 0),
      validReference.reduce((sum, row) => sum + row.denominator!, 0),
    ),
  } : estateRkap
  const realKeys = new Set(realRows.map((row) => `${row.commodity}|${row.estateKey}`))
  const rkapKeys = new Set(rkapRows.map((row) => `${row.commodity}|${row.estateKey}`))
  const comparable = real.ratio !== null && rkap.ratio !== null && (useReference
    ? real.status === 'complete' && rkap.status === 'complete'
    : realKeys.size === rkapKeys.size && [...realKeys].every((key) => rkapKeys.has(key)))
  const deltaPp = comparable ? Math.round((real.ratio! - rkap.ratio!) * 10) / 10 : null
  const comparisonStatus: FinanceDataStatus = !comparable ? 'unavailable'
    : real.status === 'complete' && rkap.status === 'complete' ? 'complete' : 'partial'
  const favorability = deltaPp === null ? 'unavailable' : deltaPp === 0 ? 'neutral'
    : (direction === 'lower' ? deltaPp < 0 : deltaPp > 0) ? 'favorable' : 'unfavorable'
  return {
    real: real.ratio, rkap: rkap.ratio, deltaPp,
    realStatus: real.status, rkapStatus: rkap.status, rkapScope: useReference ? 'commodity' : 'estate', comparisonStatus, favorability,
    realNumerator: real.numerator, realDenominator: real.denominator,
    rkapNumerator: rkap.numerator, rkapDenominator: rkap.denominator,
    coverage: {
      expectedPairs: expectedPairs.size, realPairs: realRows.length, rkapPairs: rkapRows.length,
      expectedCommodities: expectedCommodities.length,
      realCommodities: real.commodities.size, rkapCommodities: rkap.commodities.size,
    },
  }
}

export function buildMetricComparison(
  real: number | null,
  rkap: number | null,
  fallbackStatus?: FinanceDataStatus
): FinanceMetricComparison {
  const variance = calculateVariance(real, rkap)
  const achievementPercent = calculateAchievementPercent(real, rkap)

  let status: FinanceDataStatus = fallbackStatus || 'unavailable'
  if (real !== null || rkap !== null) {
    status = 'complete'
  }

  return {
    real,
    rkap,
    variance,
    achievementPercent,
    status,
  }
}

/**
 * Calculates weighted unit rate (Rp/Kg) = Total Cost (IDR) / Total Volume (Kg)
 * Guarantees null is returned if volume is 0 or null (avoids Division by Zero)
 */
export function calculateWeightedRate(costTotal: number | null, dryProductionKg: number | null): number | null {
  if (costTotal === null || dryProductionKg === null || dryProductionKg <= 0) {
    return null
  }
  const rate = costTotal / dryProductionKg
  return Math.round(rate * 10) / 10
}

/**
 * Calculates Robusta YTD unit rate strictly following the approved rule:
 * (SD REAL row 16 + SD REAL row 25) * 1000 / SD REAL dry production row 6
 */
export function calculateRobustaYtdRate(
  sdPlantSubtotalIdr: number | null,
  sdProcessingSubtotalIdr: number | null,
  sdDryProductionKg: number | null
): number | null {
  if (sdPlantSubtotalIdr === null || sdProcessingSubtotalIdr === null || !sdDryProductionKg || sdDryProductionKg <= 0) {
    return null
  }
  const totalCashCostIdr = sdPlantSubtotalIdr + sdProcessingSubtotalIdr
  return calculateWeightedRate(totalCashCostIdr, sdDryProductionKg)
}

/**
 * Build a detailed cost item with REAL, RKAP, Variance, Achievement, and perKg
 */
export function buildCostDetailItem(
  code: string,
  label: string,
  real: number | null,
  rkap: number | null,
  dryProdReal: number | null,
  dryProdRkap: number | null,
  status: FinanceDataStatus = 'complete'
): FinanceCostDetailItem {
  const variance = calculateVariance(real, rkap)
  const achievementPercent = calculateAchievementPercent(real, rkap)
  const perKgReal = calculateWeightedRate(real, dryProdReal)
  const perKgRkap = calculateWeightedRate(rkap, dryProdRkap)

  return {
    code,
    label,
    real,
    rkap,
    variance,
    achievementPercent,
    perKgReal,
    perKgRkap,
    status: real !== null || rkap !== null ? status : 'unavailable',
  }
}

export interface AggregatedCostTotals {
  arealHaReal: number | null
  arealHaRkap: number | null
  wetProductionReal: number | null
  wetProductionRkap: number | null
  dryProductionReal: number | null
  dryProductionRkap: number | null
  // Plant costs
  plantGajiReal: number | null
  plantGajiRkap: number | null
  plantTmReal: number | null
  plantTmRkap: number | null
  plantPupukReal: number | null
  plantPupukRkap: number | null
  plantPanenReal: number | null
  plantPanenRkap: number | null
  plantAngkutReal: number | null
  plantAngkutRkap: number | null
  plantOhReal: number | null
  plantOhRkap: number | null
  plantSubtotalReal: number | null
  plantSubtotalRkap: number | null
  // Processing costs
  procGajiReal: number | null
  procGajiRkap: number | null
  procOlahReal: number | null
  procOlahRkap: number | null
  procSortirReal: number | null
  procSortirRkap: number | null
  procPakReal: number | null
  procPakRkap: number | null
  procMesinReal: number | null
  procMesinRkap: number | null
  procOhReal: number | null
  procOhRkap: number | null
  procSubtotalReal: number | null
  procSubtotalRkap: number | null
  // Depreciation costs
  depTanamanReal: number | null
  depTanamanRkap: number | null
  depPabrikReal: number | null
  depPabrikRkap: number | null
  depSubtotalReal: number | null
  depSubtotalRkap: number | null
  // Totals
  cashCostReal: number | null
  cashCostRkap: number | null
  totalProductionCostReal: number | null
  totalProductionCostRkap: number | null
}

function sumNulls(a: number | null, b: number | null): number | null {
  if (a === null && b === null) return null
  return (a || 0) + (b || 0)
}

/**
 * Aggregates cost breakdowns across an array of records
 * Invariant: Records passed to this function MUST NOT contain Regional 5
 */
export function aggregateBreakdowns(
  breakdowns: Array<{ real: Lm13CostBreakdown; rkap: Lm13CostBreakdown }>
): AggregatedCostTotals {
  const result: AggregatedCostTotals = {
    arealHaReal: null,
    arealHaRkap: null,
    wetProductionReal: null,
    wetProductionRkap: null,
    dryProductionReal: null,
    dryProductionRkap: null,
    plantGajiReal: null,
    plantGajiRkap: null,
    plantTmReal: null,
    plantTmRkap: null,
    plantPupukReal: null,
    plantPupukRkap: null,
    plantPanenReal: null,
    plantPanenRkap: null,
    plantAngkutReal: null,
    plantAngkutRkap: null,
    plantOhReal: null,
    plantOhRkap: null,
    plantSubtotalReal: null,
    plantSubtotalRkap: null,
    procGajiReal: null,
    procGajiRkap: null,
    procOlahReal: null,
    procOlahRkap: null,
    procSortirReal: null,
    procSortirRkap: null,
    procPakReal: null,
    procPakRkap: null,
    procMesinReal: null,
    procMesinRkap: null,
    procOhReal: null,
    procOhRkap: null,
    procSubtotalReal: null,
    procSubtotalRkap: null,
    depTanamanReal: null,
    depTanamanRkap: null,
    depPabrikReal: null,
    depPabrikRkap: null,
    depSubtotalReal: null,
    depSubtotalRkap: null,
    cashCostReal: null,
    cashCostRkap: null,
    totalProductionCostReal: null,
    totalProductionCostRkap: null,
  }

  for (const b of breakdowns) {
    const r = b.real
    const k = b.rkap

    result.arealHaReal = sumNulls(result.arealHaReal, r.arealHa)
    result.arealHaRkap = sumNulls(result.arealHaRkap, k.arealHa)
    result.wetProductionReal = sumNulls(result.wetProductionReal, r.wetProductionKg)
    result.wetProductionRkap = sumNulls(result.wetProductionRkap, k.wetProductionKg)
    result.dryProductionReal = sumNulls(result.dryProductionReal, r.dryProductionKg)
    result.dryProductionRkap = sumNulls(result.dryProductionRkap, k.dryProductionKg)

    result.plantGajiReal = sumNulls(result.plantGajiReal, r.plantCost.gajiStaf)
    result.plantGajiRkap = sumNulls(result.plantGajiRkap, k.plantCost.gajiStaf)
    result.plantTmReal = sumNulls(result.plantTmReal, r.plantCost.pemelTm)
    result.plantTmRkap = sumNulls(result.plantTmRkap, k.plantCost.pemelTm)
    result.plantPupukReal = sumNulls(result.plantPupukReal, r.plantCost.pemupukan)
    result.plantPupukRkap = sumNulls(result.plantPupukRkap, k.plantCost.pemupukan)
    result.plantPanenReal = sumNulls(result.plantPanenReal, r.plantCost.panen)
    result.plantPanenRkap = sumNulls(result.plantPanenRkap, k.plantCost.panen)
    result.plantAngkutReal = sumNulls(result.plantAngkutReal, r.plantCost.angkutan)
    result.plantAngkutRkap = sumNulls(result.plantAngkutRkap, k.plantCost.angkutan)
    result.plantOhReal = sumNulls(result.plantOhReal, r.plantCost.biayaOverHead)
    result.plantOhRkap = sumNulls(result.plantOhRkap, k.plantCost.biayaOverHead)
    result.plantSubtotalReal = sumNulls(result.plantSubtotalReal, r.plantCost.subtotal)
    result.plantSubtotalRkap = sumNulls(result.plantSubtotalRkap, k.plantCost.subtotal)

    result.procGajiReal = sumNulls(result.procGajiReal, r.processingCost.gajiPengolahan)
    result.procGajiRkap = sumNulls(result.procGajiRkap, k.processingCost.gajiPengolahan)
    result.procOlahReal = sumNulls(result.procOlahReal, r.processingCost.pengolahan)
    result.procOlahRkap = sumNulls(result.procOlahRkap, k.processingCost.pengolahan)
    result.procSortirReal = sumNulls(result.procSortirReal, r.processingCost.sortasi)
    result.procSortirRkap = sumNulls(result.procSortirRkap, k.processingCost.sortasi)
    result.procPakReal = sumNulls(result.procPakReal, r.processingCost.pengepakan)
    result.procPakRkap = sumNulls(result.procPakRkap, k.processingCost.pengepakan)
    result.procMesinReal = sumNulls(result.procMesinReal, r.processingCost.pemelMesin)
    result.procMesinRkap = sumNulls(result.procMesinRkap, k.processingCost.pemelMesin)
    result.procOhReal = sumNulls(result.procOhReal, r.processingCost.overHeadPabrik)
    result.procOhRkap = sumNulls(result.procOhRkap, k.processingCost.overHeadPabrik)
    result.procSubtotalReal = sumNulls(result.procSubtotalReal, r.processingCost.subtotal)
    result.procSubtotalRkap = sumNulls(result.procSubtotalRkap, k.processingCost.subtotal)

    result.depTanamanReal = sumNulls(result.depTanamanReal, r.depreciationCost.depresiasiTanaman)
    result.depTanamanRkap = sumNulls(result.depTanamanRkap, k.depreciationCost.depresiasiTanaman)
    result.depPabrikReal = sumNulls(result.depPabrikReal, r.depreciationCost.depresiasiPabrik)
    result.depPabrikRkap = sumNulls(result.depPabrikRkap, k.depreciationCost.depresiasiPabrik)
    result.depSubtotalReal = sumNulls(result.depSubtotalReal, r.depreciationCost.subtotal)
    result.depSubtotalRkap = sumNulls(result.depSubtotalRkap, k.depreciationCost.subtotal)

    result.cashCostReal = sumNulls(result.cashCostReal, r.cashCost)
    result.cashCostRkap = sumNulls(result.cashCostRkap, k.cashCost)
    result.totalProductionCostReal = sumNulls(result.totalProductionCostReal, r.totalProductionCost)
    result.totalProductionCostRkap = sumNulls(result.totalProductionCostRkap, k.totalProductionCost)
  }

  return result
}

/**
 * Builds canonical hierarchical cost breakdown from aggregated totals
 */
export function buildHierarchicalCostBreakdown(
  totals: AggregatedCostTotals,
  status: FinanceDataStatus = 'complete'
): FinanceHierarchicalCostBreakdown {
  const dryReal = totals.dryProductionReal
  const dryRkap = totals.dryProductionRkap

  const plantCost: FinanceCostGroupBreakdown = {
    subtotal: buildCostDetailItem('PLANT_SUBTOTAL', 'Jumlah Pemeliharaan Tanaman', totals.plantSubtotalReal, totals.plantSubtotalRkap, dryReal, dryRkap, status),
    items: [
      buildCostDetailItem('PLANT_GAJI', 'Gaji dan Biaya Kary. Staf', totals.plantGajiReal, totals.plantGajiRkap, dryReal, dryRkap, status),
      buildCostDetailItem('PLANT_TM', 'Pemeliharaan TM', totals.plantTmReal, totals.plantTmRkap, dryReal, dryRkap, status),
      buildCostDetailItem('PLANT_PUPUK', 'Pemupukan', totals.plantPupukReal, totals.plantPupukRkap, dryReal, dryRkap, status),
      buildCostDetailItem('PLANT_PANEN', 'Panen', totals.plantPanenReal, totals.plantPanenRkap, dryReal, dryRkap, status),
      buildCostDetailItem('PLANT_ANGKUT', 'Angkutan', totals.plantAngkutReal, totals.plantAngkutRkap, dryReal, dryRkap, status),
      buildCostDetailItem('PLANT_OH', 'Biaya Over Head Tanaman', totals.plantOhReal, totals.plantOhRkap, dryReal, dryRkap, status),
    ],
  }

  const processingCost: FinanceCostGroupBreakdown = {
    subtotal: buildCostDetailItem('PROC_SUBTOTAL', 'Jumlah Pengolahan', totals.procSubtotalReal, totals.procSubtotalRkap, dryReal, dryRkap, status),
    items: [
      buildCostDetailItem('PROC_GAJI', 'Gaji Pengolahan', totals.procGajiReal, totals.procGajiRkap, dryReal, dryRkap, status),
      buildCostDetailItem('PROC_OLAH', 'Pengolahan', totals.procOlahReal, totals.procOlahRkap, dryReal, dryRkap, status),
      buildCostDetailItem('PROC_SORTIR', 'Sortasi', totals.procSortirReal, totals.procSortirRkap, dryReal, dryRkap, status),
      buildCostDetailItem('PROC_PAK', 'Pengepakan', totals.procPakReal, totals.procPakRkap, dryReal, dryRkap, status),
      buildCostDetailItem('PROC_MESIN', 'Biaya Pemel Mesin & Bangunan', totals.procMesinReal, totals.procMesinRkap, dryReal, dryRkap, status),
      buildCostDetailItem('PROC_OH', 'Biaya Over Head Pabrik', totals.procOhReal, totals.procOhRkap, dryReal, dryRkap, status),
    ],
  }

  // Depreciation: Kept strictly segregated from Cash Cost
  const depreciationCost: FinanceCostGroupBreakdown = {
    subtotal: buildCostDetailItem('DEP_SUBTOTAL', 'Jumlah Penyusutan', totals.depSubtotalReal, totals.depSubtotalRkap, dryReal, dryRkap, status),
    items: [
      buildCostDetailItem('DEP_TANAMAN', 'Alokasi & Depresiasi Tanaman', totals.depTanamanReal, totals.depTanamanRkap, dryReal, dryRkap, status),
      buildCostDetailItem('DEP_PABRIK', 'Alokasi & Depresiasi Pabrik', totals.depPabrikReal, totals.depPabrikRkap, dryReal, dryRkap, status),
    ],
  }

  const cashCost = buildCostDetailItem('CASH_COST', 'Cash Cost Total', totals.cashCostReal, totals.cashCostRkap, dryReal, dryRkap, status)
  const totalProductionCost = buildCostDetailItem('HPP_TOTAL', 'Total Beban Produksi (HPP)', totals.totalProductionCostReal, totals.totalProductionCostRkap, dryReal, dryRkap, status)

  return {
    plantCost,
    processingCost,
    depreciationCost,
    cashCost,
    totalProductionCost,
  }
}

/**
 * Filter records by target month, period basis, and commodity
 */
export function filterLm13Records(
  records: Lm13EstateMonthRecord[],
  targetMonth: number,
  commodity?: FinanceCommodity | 'all'
): Lm13EstateMonthRecord[] {
  return records.filter((r) => {
    if (r.month !== targetMonth) return false
    if (commodity && commodity !== 'all' && r.commodity !== commodity) return false
    return true
  })
}

/**
 * Generate 12-month series for Cash Cost
 */
export function buildCashCostMonthlySeries(
  records: Lm13EstateMonthRecord[],
  selectedCommodity: FinanceCommodity | 'all',
  basis: FinancePeriodBasis = 'monthly'
): FinanceCashCostMonthlySeriesItem[] {
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nop', 'Des']
  const result: FinanceCashCostMonthlySeriesItem[] = []

  for (let m = 1; m <= 12; m++) {
    const matchingRecords = records.filter((r) => {
      if (r.month !== m) return false
      if (r.isRegionalConsolidated) return false
      if (selectedCommodity !== 'all' && r.commodity !== selectedCommodity) return false
      return true
    })

    const breakdowns = matchingRecords.map((r) => (basis === 'cumulative' ? r.cumulative : r.monthly))
    const totals = aggregateBreakdowns(breakdowns)

    let status: FinanceDataStatus = 'unavailable'
    if (totals.cashCostReal !== null || totals.dryProductionReal !== null) {
      status = m === 10 && totals.dryProductionReal === null ? 'partial' : 'complete'
    }

    result.push({
      month: m,
      monthName: monthNames[m - 1] || 'N/A',
      cashCostReal: totals.cashCostReal,
      cashCostRkap: totals.cashCostRkap,
      cashCostPerKgReal: calculateWeightedRate(totals.cashCostReal, totals.dryProductionReal),
      cashCostPerKgRkap: calculateWeightedRate(totals.cashCostRkap, totals.dryProductionRkap),
      dryProductionReal: totals.dryProductionReal,
      dryProductionRkap: totals.dryProductionRkap,
      status,
    })
  }

  return result
}
