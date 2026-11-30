import test from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateVariance,
  calculateAchievementPercent,
  calculateRatioPercent,
  buildFinancialRatio,
  buildCashCostAbsorption,
  type FinanceRatioObservation,
  buildMetricComparison,
  calculateWeightedRate,
  calculateRobustaYtdRate,
  buildCostDetailItem,
  aggregateBreakdowns,
  buildHierarchicalCostBreakdown,
  buildCashCostMonthlySeries,
  aggregateProfitCutoff,
} from '../server/utils/financeCalculationService.ts'
import type { EvaProfitCutoff } from '../server/utils/financeEvaMapper.ts'
import type { Lm13CostBreakdown, Lm13EstateMonthRecord } from '../server/utils/financeLm13Mapper.ts'
import { FINANCE_COMMODITY_LIST } from '../shared/api/finance.ts'

test('Profit per Ha divides aggregated REAL profit by corresponding TM area', () => {
  const source: EvaProfitCutoff = {
    month: 9, commodity: 'karet', sourceSheet: 'FORMAT EVA SEPT', status: 'complete',
    records: [
      { estateCode: '7K01', estateName: 'Pasewaran', grossProfit: 1_000_000_000, profitBeforeTax: -200_000_000, areaHa: 100 },
      { estateCode: '7K03', estateName: 'Sungai Lembu', grossProfit: 3_000_000_000, profitBeforeTax: 600_000_000, areaHa: 300 },
    ],
  }
  const result = aggregateProfitCutoff([source], [], 9, 'karet')
  assert.equal(result.grossProfitReal, 4_000_000_000)
  assert.equal(result.grossProfitPerHaReal, 10_000_000)
  assert.equal(result.profitBeforeTaxPerHaReal, 1_000_000)
  assert.equal(result.profitReportingBasis, 'cumulative')

  source.warnings = ['Snapshot pembanding tidak selaras.']
  const flagged = aggregateProfitCutoff([source], [], 9, 'karet')
  assert.equal(flagged.grossProfitReal, 4_000_000_000, 'Verified source value remains visible with its warning')
  assert.equal(flagged.profitStatus, 'partial')
  assert.deepEqual(flagged.profitSourceWarnings, ['Snapshot pembanding tidak selaras.'])

  source.records[1]!.areaHa = null
  const missingArea = aggregateProfitCutoff([source], [], 9, 'karet')
  assert.equal(missingArea.grossProfitReal, 4_000_000_000)
  assert.equal(missingArea.grossProfitPerHaReal, null)
  assert.equal(missingArea.profitPerHaStatus, 'partial')
  assert.equal(aggregateProfitCutoff([source], [], 9, 'all').grossProfitReal, null, 'Regional total cannot omit five commodities')
})

test('Regional Gross Profit is independent of missing PBT and does not turn missing Gross Profit into zero', () => {
  const gross = FINANCE_COMMODITY_LIST.map(({ id }, index): EvaProfitCutoff => ({
    month: 8, commodity: id, sourceSheet: 'FORMAT EVA', status: 'partial', grossProfitStatus: 'complete',
    records: [{ estateCode: `7K0${index + 1}`, estateName: `Estate ${index + 1}`,
      grossProfit: index === 0 ? 0 : -1_000_000, profitBeforeTax: null, areaHa: 100 }],
  }))
  const result = aggregateProfitCutoff([], [], 8, 'all', gross)
  assert.equal(result.grossProfitReal, -5_000_000)
  assert.equal(result.profitBeforeTaxReal, null)
  gross[1]!.records[0]!.grossProfit = null
  assert.equal(aggregateProfitCutoff([], [], 8, 'all', gross).grossProfitReal, null)
})

test('Historical TM area matches a unique estate name and commodity across differing codes', () => {
  const source: EvaProfitCutoff = {
    month: 7, commodity: 'arabika', sourceSheet: 'KOPI ARB', status: 'complete',
    records: [{ estateCode: '7K14', estateName: 'Pancur Angkrek', grossProfit: 200_000_000, profitBeforeTax: 100_000_000, areaHa: null }],
  }
  const areaRecord = (estateCode: string, commodity: 'arabika' | 'karet' = 'arabika') => ({
    month: 7, commodity, estateCode, estateName: 'Pancur Angkrek',
    isRegionalConsolidated: false, isSpecialAllocation: false,
    monthly: { real: { arealHa: 100 } },
  }) as Lm13EstateMonthRecord
  const result = aggregateProfitCutoff([source], [areaRecord('7K16'), areaRecord('7K14', 'karet')], 7, 'arabika')
  assert.equal(result.grossProfitPerHaReal, 2_000_000)
  assert.equal(aggregateProfitCutoff([source], [areaRecord('7K16'), areaRecord('7K17')], 7, 'arabika').grossProfitPerHaReal, null)
  assert.equal(aggregateProfitCutoff([source], [areaRecord('7K14', 'karet')], 7, 'arabika').grossProfitPerHaReal, null)
  source.records.push({ ...source.records[0]!, estateCode: '7K99' })
  assert.equal(aggregateProfitCutoff([source], [areaRecord('7K16')], 7, 'arabika').grossProfitPerHaReal, null)
})

test('Finance Calc 1: Variance and Achievement Percent calculations', () => {
  // Real 120, RKAP 100 -> Variance +20, Achievement 120%
  assert.strictEqual(calculateVariance(120, 100), 20)
  assert.strictEqual(calculateAchievementPercent(120, 100), 120)

  // Real 80, RKAP 100 -> Variance -20, Achievement 80%
  assert.strictEqual(calculateVariance(80, 100), -20)
  assert.strictEqual(calculateAchievementPercent(80, 100), 80)

  // Null handling: if either is null, variance and achievement are null
  assert.strictEqual(calculateVariance(null, 100), null)
  assert.strictEqual(calculateVariance(120, null), null)
  assert.strictEqual(calculateAchievementPercent(null, 100), null)
  assert.strictEqual(calculateAchievementPercent(120, 0), null)
})

test('Finance Calc 2: Weighted unit rate calculation and division-by-zero protection', () => {
  // Total Cost IDR 100,000,000 / Dry Prod 20,000 Kg = 5,000 Rp/Kg
  assert.strictEqual(calculateWeightedRate(100000000, 20000), 5000)

  // Dry Prod 0 -> returns null, never throws division by zero
  assert.strictEqual(calculateWeightedRate(100000000, 0), null)
  assert.strictEqual(calculateWeightedRate(100000000, null), null)
  assert.strictEqual(calculateWeightedRate(null, 20000), null)
})

test('Finance Calc: ratio percentages preserve null and zero-denominator semantics', () => {
  assert.strictEqual(calculateRatioPercent(25, 100), 25)
  assert.strictEqual(calculateRatioPercent(0, 100), 0)
  assert.strictEqual(calculateRatioPercent(null, 100), null)
  assert.strictEqual(calculateRatioPercent(25, 0), null)
  assert.strictEqual(calculateRatioPercent(25, -100), null)
})

test('Financial ratios divide six-commodity totals and interpret percentage-point direction', () => {
  const ids = FINANCE_COMMODITY_LIST.map(({ id }) => id)
  const rows: FinanceRatioObservation[] = ids.map((commodity, index) => ({
    commodity, estateKey: `ESTATE${index}`,
    realNumerator: index === 0 ? 90 : 10, realDenominator: 100,
    rkapNumerator: 25, rkapDenominator: 100,
  }))
  const cost = buildFinancialRatio(rows, ids, 'lower')
  assert.equal(cost.real, 23.3, '140 / 600, rather than the average of estate ratios')
  assert.equal(cost.rkap, 25)
  assert.equal(cost.deltaPp, -1.7)
  assert.equal(cost.favorability, 'favorable')
  assert.equal(cost.realStatus, 'complete')
  assert.equal(cost.comparisonStatus, 'complete')
  assert.deepEqual(cost.coverage, {
    expectedPairs: 6, realPairs: 6, rkapPairs: 6,
    expectedCommodities: 6, realCommodities: 6, rkapCommodities: 6,
  })
  assert.equal(buildFinancialRatio(rows, ids, 'higher').favorability, 'unfavorable')
})

test('Financial ratios preserve zero, negative and above-scale values without mismatched comparisons', () => {
  const base: FinanceRatioObservation = {
    commodity: 'karet', estateKey: 'PASEWARAN',
    realNumerator: 0, realDenominator: 100, rkapNumerator: 0, rkapDenominator: 100,
  }
  const zero = buildFinancialRatio([base], ['karet'], 'higher')
  assert.equal(zero.real, 0)
  assert.equal(zero.deltaPp, 0)
  assert.equal(zero.favorability, 'neutral')
  assert.equal(buildFinancialRatio([{ ...base, realNumerator: -20 }], ['karet'], 'higher').real, -20)
  assert.equal(buildFinancialRatio([{ ...base, realNumerator: 150 }], ['karet'], 'higher').real, 150)
  assert.equal(buildFinancialRatio([{ ...base, realDenominator: 0 }], ['karet'], 'higher').real, null)
  assert.equal(buildFinancialRatio([{ ...base, realDenominator: null }], ['karet'], 'higher').real, null)

  const second: FinanceRatioObservation = {
    commodity: 'teh', estateKey: 'GUNUNGGAMBIR',
    realNumerator: 30, realDenominator: 100, rkapNumerator: null, rkapDenominator: 100,
  }
  const mismatched = buildFinancialRatio([{ ...base, realNumerator: 50, rkapNumerator: 40 }, second], ['karet', 'teh'], 'higher')
  assert.equal(mismatched.real, 40)
  assert.equal(mismatched.rkap, 40)
  assert.equal(mismatched.deltaPp, null, 'REAL and RKAP cover different estate-commodity pairs')
  assert.equal(mismatched.rkapStatus, 'partial')
  const matchedPartial = buildFinancialRatio([base], ['karet', 'teh'], 'higher')
  assert.equal(matchedPartial.comparisonStatus, 'partial')
  assert.equal(matchedPartial.deltaPp, 0)
})

test('Commodity RKAP reference stays visible without estate targets and suppresses mismatched delta', () => {
  const row: FinanceRatioObservation = {
    commodity: 'karet', estateKey: 'PASEWARAN',
    realNumerator: 30, realDenominator: 100,
    rkapNumerator: null, rkapDenominator: null,
  }
  const reference = [{ commodity: 'karet' as const, numerator: 40, denominator: 100 }]
  const complete = buildFinancialRatio([row], ['karet'], 'higher', reference)
  assert.equal(complete.real, 30)
  assert.equal(complete.rkap, 40)
  assert.equal(complete.rkapScope, 'commodity')
  assert.equal(complete.deltaPp, -10)
  assert.equal(complete.favorability, 'unfavorable')

  const missingEstate = { ...row, estateKey: 'GLANTANGAN', realNumerator: null }
  const partial = buildFinancialRatio([row, missingEstate], ['karet'], 'higher', reference)
  assert.equal(partial.real, 30)
  assert.equal(partial.rkap, 40)
  assert.equal(partial.deltaPp, null, 'full-commodity RKAP cannot be compared with one estate REAL')
  const noReal = buildFinancialRatio([{ ...row, realNumerator: null }], ['karet'], 'higher', reference)
  assert.equal(noReal.real, null)
  assert.equal(noReal.rkap, 40)
  assert.equal(noReal.deltaPp, null)
})

test('Finance Calc 3: Robusta YTD special rate calculation', () => {
  // SD Plant Subtotal 60M + SD Proc Subtotal 40M = 100M IDR
  // SD Dry Prod 20,000 Kg -> Rate = 5,000 Rp/Kg
  const rate = calculateRobustaYtdRate(60000000, 40000000, 20000)
  assert.strictEqual(rate, 5000)

  // Missing volume -> null
  assert.strictEqual(calculateRobustaYtdRate(60000000, 40000000, 0), null)
})

function createSampleBreakdown(overrides: Partial<Lm13CostBreakdown> = {}): Lm13CostBreakdown {
  return {
    arealHa: 100,
    wetProductionKg: 50000,
    dryProductionKg: 10000,
    rendemenPct: 20,
    protasKgHa: 100,
    plantCost: {
      gajiStaf: 10000000,
      pemelTm: 15000000,
      pemupukan: 20000000,
      panen: 10000000,
      angkutan: 2000000,
      biayaOverHead: 3000000,
      subtotal: 60000000,
    },
    processingCost: {
      gajiPengolahan: 5000000,
      pengolahan: 20000000,
      sortasi: 3000000,
      pengepakan: 2000000,
      pemelMesin: 5000000,
      overHeadPabrik: 5000000,
      subtotal: 40000000,
    },
    depreciationCost: {
      depresiasiTanaman: 5000000,
      depresiasiPabrik: 5000000,
      subtotal: 10000000,
    },
    cashCost: 100000000, // 60M + 40M
    totalProductionCost: 110000000, // 100M + 10M
    ratesPerKg: {
      gajiStaf: 1000,
      pemelTm: 1500,
      pemupukan: 2000,
      panen: 1000,
      angkutan: 200,
      biayaOverHead: 300,
      biayaTanaman: 6000,
      biayaPengolahan: 4000,
      cashCostPerKg: 10000,
      hppPerKg: 11000,
    },
    status: 'complete',
    ...overrides,
  }
}

test('LM13 Cash Cost absorption sums matched money before division and excludes regional totals', () => {
  const makeRecord = (estateCode: string, real: number, rkap: number): Lm13EstateMonthRecord => {
    const realValues = createSampleBreakdown({
      plantCost: { ...createSampleBreakdown().plantCost, subtotal: real * 0.6 },
      processingCost: { ...createSampleBreakdown().processingCost, subtotal: real * 0.4 },
    })
    const budgetValues = createSampleBreakdown({
      plantCost: { ...createSampleBreakdown().plantCost, subtotal: rkap * 0.6 },
      processingCost: { ...createSampleBreakdown().processingCost, subtotal: rkap * 0.4 },
    })
    return {
      commodity: 'karet', estateCode, estateName: estateCode, month: 10,
      isRegionalConsolidated: false, isSpecialAllocation: false,
      monthly: { real: realValues, rkap: budgetValues },
      cumulative: { real: realValues, rkap: budgetValues },
    }
  }
  const first = makeRecord('7K01', 0, 100)
  const second = makeRecord('7K02', 150, 100)
  const regional = { ...makeRecord('REG5', 1_000, 1_000), isRegionalConsolidated: true }
  const result = buildCashCostAbsorption([first, second, regional], 'cumulative', ['karet'])
  assert.equal(result.real, 75)
  assert.equal(result.cashCostReal, 150)
  assert.equal(result.cashCostRkap, 200)
  assert.equal(result.budgetVariance, -50)
  assert.equal(result.deltaPp, -25)
  assert.equal(result.budgetStatus, 'below')
  assert.equal(result.status, 'complete')
  assert.deepEqual(result.coverage, { expectedPairs: 2, matchedPairs: 2, expectedCommodities: 1, matchedCommodities: 1 })
  assert.equal(buildCashCostAbsorption([makeRecord('7K03', 125, 100)], 'monthly', ['karet']).budgetStatus, 'above')
  assert.equal(buildCashCostAbsorption([makeRecord('7K04', 100, 100)], 'monthly', ['karet']).budgetStatus, 'equal')

  const noBudget = { ...second, cumulative: { ...second.cumulative, rkap: createSampleBreakdown({
    processingCost: { ...second.cumulative.rkap.processingCost, subtotal: null },
  }) } }
  const partial = buildCashCostAbsorption([first, noBudget], 'cumulative', ['karet'])
  assert.equal(partial.real, 0, 'A recorded zero REAL remains zero')
  assert.equal(partial.status, 'partial')
  assert.deepEqual(partial.coverage, { expectedPairs: 2, matchedPairs: 1, expectedCommodities: 1, matchedCommodities: 1 })
  assert.equal(buildCashCostAbsorption([noBudget], 'cumulative', ['karet']).real, null)
  assert.equal(buildCashCostAbsorption([makeRecord('7K05', 100, 0)], 'cumulative', ['karet']).real, null)
  assert.equal(buildCashCostAbsorption([first, first], 'cumulative', ['karet']).real, null, 'Duplicate estate rows cannot enter the ratio twice')
})

test('Finance Calc 4: Plant + Processing = Cash Cost, and Cash Cost + Depreciation = Total HPP', () => {
  const b = createSampleBreakdown()
  assert.strictEqual(b.cashCost, b.plantCost.subtotal! + b.processingCost.subtotal!)
  assert.strictEqual(b.totalProductionCost, b.cashCost! + b.depreciationCost.subtotal!)
})

test('Finance Calc 5: Aggregation sums multiple estates without double counting', () => {
  const estate1 = { real: createSampleBreakdown(), rkap: createSampleBreakdown() }
  const estate2 = { real: createSampleBreakdown(), rkap: createSampleBreakdown() }

  const totals = aggregateBreakdowns([estate1, estate2])

  // Dry production = 10,000 + 10,000 = 20,000 Kg
  assert.strictEqual(totals.dryProductionReal, 20000)
  // Plant subtotal = 60M + 60M = 120M
  assert.strictEqual(totals.plantSubtotalReal, 120000000)
  // Proc subtotal = 40M + 40M = 80M
  assert.strictEqual(totals.procSubtotalReal, 80000000)
  // Cash cost = 100M + 100M = 200M
  assert.strictEqual(totals.cashCostReal, 200000000)
  // Depreciation = 10M + 10M = 20M
  assert.strictEqual(totals.depSubtotalReal, 20000000)
  // Total Production Cost = 110M + 110M = 220M
  assert.strictEqual(totals.totalProductionCostReal, 220000000)
})

test('Finance Calc 6: buildHierarchicalCostBreakdown produces expected hierarchy and isolates depreciation from cash cost', () => {
  const estate1 = { real: createSampleBreakdown(), rkap: createSampleBreakdown() }
  const totals = aggregateBreakdowns([estate1])
  const hierarchy = buildHierarchicalCostBreakdown(totals)

  assert.strictEqual(hierarchy.plantCost.subtotal.real, 60000000)
  assert.strictEqual(hierarchy.plantCost.items.length, 6)

  assert.strictEqual(hierarchy.processingCost.subtotal.real, 40000000)
  assert.strictEqual(hierarchy.processingCost.items.length, 6)

  // Depreciation must be separate
  assert.strictEqual(hierarchy.depreciationCost.subtotal.real, 10000000)
  assert.strictEqual(hierarchy.depreciationCost.items.length, 2)

  // Cash Cost = Plant + Processing
  assert.strictEqual(hierarchy.cashCost.real, 100000000)
  // Per Kg rate = 100M / 10,000 = 10,000 Rp/Kg
  assert.strictEqual(hierarchy.cashCost.perKgReal, 10000)

  // Total HPP = Cash Cost + Depreciation
  assert.strictEqual(hierarchy.totalProductionCost.real, 110000000)
  assert.strictEqual(hierarchy.totalProductionCost.perKgReal, 11000)
})
