import test from 'node:test'
import assert from 'node:assert/strict'
import { buildFinanceProfitLossData, buildMetricComparison, buildProfitLossObservedComparison } from '../server/utils/financeCalculationService.ts'
import type { FinanceMonthlyTrendItem, FinanceProfitLossWaterfallStep, FinanceSummaryKpi } from '../shared/api/finance.ts'
import { describeProfitWaterfallStage, prepareProfitWaterfall } from '../app/utils/financeProfitWaterfall.ts'
import { buildJulyEvaWaterfall, buildJulyExpenseStructure, buildJulyProfitabilityMatrix, type IngestedFinanceData } from '../server/utils/financeDashboardService.ts'
import { parseEvaDetailSheet, parseEvaRkapSheet, type EvaDetailEstateRecord, type EvaWaterfallAccountId } from '../server/utils/financeEvaMapper.ts'

function metric(real: number | null, rkap: number | null) {
  return buildMetricComparison(real, rkap)
}

test('P&L compares observed REAL and RKAP even with partial coverage', () => {
  const hpp = buildProfitLossObservedComparison(223_200_000_000, 190_900_000_000, false)
  assert.equal(hpp.status, 'partial')
  assert.equal(hpp.variance, 32_300_000_000)
  assert.equal(hpp.achievementPercent, 116.9)
  assert.ok(hpp.variancePercent! > 16)
  assert.deepEqual(buildProfitLossObservedComparison(0, 100, false), {
    real: 0, rkap: 100, variance: -100, achievementPercent: 0,
    variancePercent: -100, status: 'partial',
  })
  assert.equal(buildProfitLossObservedComparison(-20, 100, false).achievementPercent, -20)
  assert.equal(buildProfitLossObservedComparison(20, 0, false).variance, 20)
  assert.equal(buildProfitLossObservedComparison(20, 0, false).achievementPercent, null)
  assert.equal(buildProfitLossObservedComparison(20, -10, false).achievementPercent, null)
  assert.equal(buildProfitLossObservedComparison(20, null, false).variance, null)
  assert.deepEqual(buildProfitLossObservedComparison(20, 10, false, false), {
    real: 20, rkap: 10, variance: null, achievementPercent: null,
    variancePercent: null, status: 'partial',
  })
  assert.equal(buildProfitLossObservedComparison(null, null, false).status, 'unavailable')
})

function makeKpi(overrides: Partial<FinanceSummaryKpi> = {}): FinanceSummaryKpi {
  return {
    netSales: metric(100, 120),
    grossProfit: metric(60, 72),
    operatingProfit: metric(40, 48),
    profitBeforeTax: metric(30, 36),
    cashCostTotal: metric(null, null),
    hppTotal: metric(null, null),
    dryProductionKg: metric(null, null),
    cashCostPerKg: metric(null, null),
    ...overrides,
  }
}

function build(kpi: FinanceSummaryKpi) {
  return buildFinanceProfitLossData({
    kpi,
    commodities: [],
    estateFinancialStrip: [],
    monthlyTrends: [],
    profitComposition: { month: 1, status: 'complete', totalReal: 0, sourceSheets: [], sourceWarnings: [], commodities: [] },
    sourceWarnings: [],
  })
}

function trend(month: number, values: {
  sales: number | null; salesRkap: number | null
  gross: number | null; grossRkap: number | null
  operating: number | null; operatingRkap: number | null
  tax: number | null; taxRkap: number | null
}): FinanceMonthlyTrendItem {
  // The P&L builder consumes these canonical fields; the other trend fields belong to Cash Cost.
  return {
    month, monthName: ['Jan', 'Feb', 'Mar'][month - 1]!, netSales: values.sales,
    netSalesRkap: values.salesRkap, grossProfitReal: values.gross,
    grossProfitRkap: values.grossRkap, operatingProfit: values.operating,
    operatingProfitRkap: values.operatingRkap, profitBeforeTaxReal: values.tax,
    profitBeforeTaxRkap: values.taxRkap,
  } as FinanceMonthlyTrendItem
}

function buildWithTrends(monthlyTrends: FinanceMonthlyTrendItem[], kpi = makeKpi(),
  startMonth = 1, period = 3, basis: 'monthly' | 'cumulative' = 'cumulative') {
  return buildFinanceProfitLossData({
    kpi, commodities: [], estateFinancialStrip: [], monthlyTrends,
    profitComposition: { month: period, status: 'complete', totalReal: 0, sourceSheets: [], sourceWarnings: [], commodities: [] },
    sourceWarnings: [],
    matrixContext: { cutoffs: [], period, startMonth, basis, estateScoped: false, selectedCommodity: 'all' },
  })
}

test('Finance P&L keeps monthly flows distinct from cumulative snapshots and preserves signed and zero values', () => {
  const data = buildWithTrends([
    trend(1, { sales: 10, salesRkap: 20, gross: 5, grossRkap: 6, operating: 4, operatingRkap: 5, tax: 3, taxRkap: 4 }),
    trend(2, { sales: 20, salesRkap: 30, gross: 2, grossRkap: 9, operating: -2, operatingRkap: 4, tax: -1, taxRkap: 5 }),
    trend(3, { sales: null, salesRkap: 40, gross: 0, grossRkap: 10, operating: 1, operatingRkap: 0, tax: -1, taxRkap: 5 }),
  ])
  assert.equal(data.monthly[1]?.monthlyValues.netSales.real, 20)
  assert.equal(data.monthly[1]?.cumulativeValues.netSales.real, 30)
  assert.equal(data.monthly[1]?.monthlyValues.grossProfit.real, -3)
  assert.equal(data.monthly[1]?.monthlyValues.grossProfit.rkap, 3)
  assert.equal(data.monthly[1]?.monthlyValues.profitBeforeTax.real, -4)
  assert.equal(data.monthly[2]?.monthlyValues.grossProfit.real, -2)
  assert.equal(data.monthly[2]?.monthlyValues.profitBeforeTax.real, 0)
  assert.equal(data.monthly[2]?.monthlyValues.profitBeforeTax.rkap, 0)
  assert.equal(data.monthly[2]?.monthlyValues.profitBeforeTax.variancePercent, null)
  assert.equal(data.monthly[2]?.cumulativeValues.netSales.real, null)
  assert.equal(data.monthly[2]?.cumulativeValues.netSales.rkap, 90)
  assert.equal(data.monthly[2]?.cumulativeValues.operatingProfit.real, 3)
})

test('Finance P&L range baseline and cutoff KPI stay separate from monthly bars', () => {
  const data = buildWithTrends([
    trend(1, { sales: 10, salesRkap: 20, gross: 5, grossRkap: 6, operating: 4, operatingRkap: 5, tax: 3, taxRkap: 4 }),
    trend(2, { sales: 20, salesRkap: 30, gross: 2, grossRkap: 9, operating: -2, operatingRkap: 4, tax: -1, taxRkap: 5 }),
    trend(3, { sales: 30, salesRkap: 40, gross: 0, grossRkap: 10, operating: 1, operatingRkap: 0, tax: -1, taxRkap: 5 }),
  ], makeKpi({ grossProfit: metric(-5, 4) }), 2)
  assert.equal(data.monthly[1]?.summaryValues.netSales.real, 20)
  assert.equal(data.monthly[1]?.summaryValues.grossProfit.real, -3)
  assert.equal(data.monthly[2]?.summaryValues.grossProfit.real, -5, 'selected cutoff uses canonical filtered KPI')
  assert.equal(data.monthly[2]?.monthlyValues.grossProfit.real, -2, 'outer bars retain the actual monthly delta')
  assert.equal(data.monthly[2]?.summaryValues.grossProfit.variancePercent, -225)
})

test('Finance P&L leaves a missing adjacent cutoff unavailable instead of bridging the gap', () => {
  const data = buildWithTrends([
    trend(1, { sales: 10, salesRkap: 20, gross: 5, grossRkap: 6, operating: 4, operatingRkap: 5, tax: 3, taxRkap: 4 }),
    trend(3, { sales: 30, salesRkap: 40, gross: 0, grossRkap: 10, operating: 1, operatingRkap: 0, tax: -1, taxRkap: 5 }),
  ])
  assert.deepEqual(data.monthly.map((point) => point.month), [1, 2, 3])
  assert.equal(data.monthly[1]?.monthlyValues.grossProfit.real, null)
  assert.equal(data.monthly[2]?.monthlyValues.grossProfit.real, null)
  assert.equal(data.monthly[2]?.monthlyValues.profitBeforeTax.real, null)
  assert.equal(data.monthly[2]?.cumulativeValues.netSales.real, null)
})

test('Finance P&L exposes partial Gross Profit budget coverage without turning it into a full-scope comparison', () => {
  const october = trend(3, { sales: null, salesRkap: 90, gross: 173, grossRkap: 140,
    operating: -2, operatingRkap: 10, tax: 120, taxRkap: 123 })
  october.grossProfitRkapStatus = 'partial'
  october.grossProfitRkapCoverage = { observed: 47, expected: 60, commoditiesObserved: 6, commoditiesExpected: 6 }
  const result = buildWithTrends([october], makeKpi({
    netSales: metric(null, 90), grossProfit: metric(173, null),
  }))
  const cutoff = result.monthly[2]!
  assert.equal(cutoff.summaryValues.grossProfit.rkap, null)
  assert.equal(cutoff.summaryValues.grossProfit.variance, null)
  assert.equal(cutoff.cumulativeValues.grossProfit.rkap, 140)
  assert.equal(cutoff.grossProfitRkapStatus, 'partial')
  assert.deepEqual(cutoff.grossProfitRkapCoverage, october.grossProfitRkapCoverage)
  assert.equal(cutoff.summaryValues.netSales.real, null)
})

test('Finance P&L waterfall preserves signed bridge reconciliation', () => {
  const result = build(makeKpi())
  assert.deepEqual(result.waterfall.map((step) => step.real), [100, -40, 60, -20, 40, -10, 30])
  assert.equal(result.waterfall[5]?.real, -10, 'PBT minus operating profit is the waterfall adjustment')
})

test('Finance P&L preserves unavailable values and does not repeat regional PBT per commodity', () => {
  const result = build(makeKpi({ netSales: metric(null, null), grossProfit: metric(null, null) }))
  assert.equal(result.waterfall[0]?.real, null)
  assert.equal(result.waterfall[1]?.real, null)
  assert.equal(result.expenseStructure[0]?.metric.real, null)

  const commodity = {
    commodity: 'karet' as const,
    commodityName: 'Karet',
    netSales: metric(10, 12),
    estates: [],
    grossProfit: metric(6, 7),
    operatingProfit: metric(4, 5),
    cashCostTotal: metric(null, null),
    dryProductionKg: metric(null, null),
    cashCostPerKg: metric(null, null),
    status: 'complete' as const,
  }
  const withCommodity = buildFinanceProfitLossData({
    kpi: makeKpi(), commodities: [commodity], estateFinancialStrip: [], monthlyTrends: [],
    profitComposition: { month: 1, status: 'complete', totalReal: 0, sourceSheets: [], sourceWarnings: [], commodities: [] }, sourceWarnings: [],
  })
  assert.equal(withCommodity.profitabilityMatrix[0]?.profitBeforeTax.real, null)
})

test('Finance P&L matrix keeps PBT YTD history and applies the active range only to the main value', () => {
  const commodity = {
    commodity: 'karet' as const, commodityName: 'Karet',
    netSales: metric(100, 120),
    estates: [{ commodity: 'karet' as const, estateCode: '7K01', estateName: 'Kebun A', netSales: metric(40, 50) },
      { commodity: 'karet' as const, estateCode: '7K02', estateName: 'Kebun B', netSales: metric(60, 70) }],
    grossProfit: metric(null, null), operatingProfit: metric(null, null),
    cashCostTotal: metric(null, null), dryProductionKg: metric(null, null), cashCostPerKg: metric(null, null),
    status: 'complete' as const,
  }
  const cutoffs = [
    { month: 1, commodity: 'karet' as const, sourceSheet: 'REAL SD', status: 'complete' as const,
      records: [{ estateCode: '7K01', estateName: 'Kebun A', grossProfit: 0, profitBeforeTax: -10, areaHa: null },
        { estateCode: '7K02', estateName: 'Kebun B', grossProfit: 0, profitBeforeTax: 20, areaHa: null }] },
    { month: 2, commodity: 'karet' as const, sourceSheet: 'REAL SD', status: 'complete' as const,
      records: [{ estateCode: '7K01', estateName: 'Kebun A', grossProfit: 0, profitBeforeTax: 0, areaHa: null },
        { estateCode: '7K02', estateName: 'Kebun B', grossProfit: 0, profitBeforeTax: 30, areaHa: null }] },
  ]
  const result = buildFinanceProfitLossData({
    kpi: makeKpi(), commodities: [commodity], monthlyTrends: [], sourceWarnings: [],
    estateFinancialStrip: [{ estateCode: '7K01', estateName: 'Kebun A', commodities: ['karet'], cashCost: metric(null, null), operatingProfit: metric(null, null) },
      { estateCode: '7K02', estateName: 'Kebun B', commodities: ['karet'], cashCost: metric(null, null), operatingProfit: metric(null, null) }],
    profitComposition: { month: 2, status: 'complete', totalReal: 0, sourceSheets: [], sourceWarnings: [], commodities: [] },
    matrixContext: { cutoffs, commodityPlans: new Map([['karet', { 1: 10, 2: 20 }]]),
      estatePlans: new Map([['karet', new Map([['KEBUNA', { 1: 4, 2: 8 }], ['KEBUNB', { 1: 6, 2: 12 }]])]]),
      period: 2, startMonth: 2, basis: 'cumulative', estateScoped: false, selectedCommodity: 'karet' },
  })
  const [total, first, second] = result.profitabilityMatrix
  assert.equal(total?.profitBeforeTax.real, 20)
  assert.deepEqual(total?.trend.map((point) => point.value), [10, 30])
  assert.equal(first?.profitBeforeTax.real, 10)
  assert.deepEqual(first?.trend.map((point) => point.value), [-10, 0])
  assert.equal(first?.marginReal, 25)
  assert.equal(first?.profitBeforeTax.rkap, 8)
  assert.equal(second?.profitBeforeTax.real, 10)
  assert.notEqual(first?.id, second?.id)
})

test('July profitability matrix keeps estate-commodity YTD cutoffs, null gaps, signs and comparable plans', () => {
  const cumulative = Object.fromEntries(Array.from({ length: 7 }, (_, index) => {
    const month = index + 1
    return [month, { netSales: { real: month * 100, rkap: month * 100 },
      grossProfit: { real: month === 3 ? null : month === 5 ? -10 : month * 20, rkap: month * 20 },
      operatingProfit: { real: month === 4 || month === 5 ? 0 : month === 6 ? -4 : month * 5, rkap: month * 6 },
      profitBeforeTax: { real: month, rkap: month * 2 } }]
  }))
  const accounts = Object.fromEntries(Array.from({ length: 7 }, (_, index) => {
    const month = index + 1
    return [month, { cogs: { real: month === 3 ? null : month * 100 - (month === 5 ? -10 : month * 20),
      rkap: month * 80 } }]
  }))
  const grossMonthlyReal = [20, 20, null, null, -90, 130, 20]
  const operatingMonthlyReal = [5, 5, 5, -15, 0, -4, 39]
  const monthly = Object.fromEntries(Array.from({ length: 7 }, (_, index) => [index + 1, {
    netSales: { real: 100, rkap: 100 },
    grossProfit: { real: grossMonthlyReal[index], rkap: 20 },
    operatingProfit: { real: operatingMonthlyReal[index], rkap: 6 },
    profitBeforeTax: { real: 1, rkap: 2 },
  }]))
  const first = { estateCode: '7K01', estateName: 'Kebun A', isRegionalConsolidated: false,
    cumulative, monthly, waterfallAccounts: accounts } as EvaDetailEstateRecord
  const other = { estateCode: '7K01', estateName: 'Kebun A', isRegionalConsolidated: false,
    cumulative: { 7: { netSales: { real: null, rkap: 0 }, grossProfit: { real: -3, rkap: -5 },
      operatingProfit: { real: -1, rkap: null }, profitBeforeTax: { real: 0, rkap: 0 } } },
    monthly: {} } as EvaDetailEstateRecord
  const source = Array.from({ length: 7 }, (_, index) => {
    const month = index + 1
    return [
      { month, commodity: 'karet', sourceSheet: 'REAL SD', status: 'complete', records: [{
        estateCode: '7K01', estateName: 'Kebun A', netSales: month * 100,
        grossProfit: cumulative[month].grossProfit.real, operatingProfit: cumulative[month].operatingProfit.real,
        profitBeforeTax: month,
      }] },
      { month, commodity: 'teh', sourceSheet: 'REAL SD', status: 'complete', records: month === 7 ? [{
        estateCode: '7K01', estateName: 'Kebun A', netSales: null, grossProfit: -3,
        operatingProfit: -1, profitBeforeTax: 0,
      }] : [] },
    ]
  }).flat()
  const plan = (amount: number) => Object.fromEntries(Array.from({ length: 7 }, (_, index) => [index + 1, amount]))
  const scoped = { evaRealSdCutoffs: source, evaData: { detailByCommodity: new Map([
    ['karet', { records: [first] }], ['teh', { records: [other] }],
  ]), estateGrossProfitRkapByCommodity: new Map([
    ['karet', new Map([['KEBUNA', plan(20)]])], ['teh', new Map([['KEBUNA', plan(-5)]])],
  ]), estateOperatingProfitRkapByCommodity: new Map([
    ['karet', new Map([['KEBUNA', plan(6)]])],
  ]) } } as unknown as IngestedFinanceData
  const rows = buildJulyProfitabilityMatrix(scoped, ['karet', 'teh'])
  assert.equal(rows.length, 2)
  assert.notEqual(rows[0]?.id, rows[1]?.id, 'the same estate code in two commodities is distinct')
  const rubber = rows.find((row) => row.commodity === 'karet')!
  assert.equal(rubber.grossProfit?.real, 140, 'July reads the cumulative cutoff once')
  assert.equal(rubber.grossProfit?.rkap, 140)
  assert.equal(rubber.grossProfit?.achievementPercent, 100)
  assert.equal(rubber.grossMarginReal, 20)
  assert.deepEqual(rubber.grossProfitTrend?.map((point) => point.value), [20, 40, null, 80, -10, 120, 140])
  assert.equal(rubber.grossProfitTrend?.[2]?.status, 'unavailable')
  assert.equal(rubber.operatingProfitTrend?.[3]?.value, 0)
  assert.equal(rubber.operatingProfitTrend?.[5]?.value, -4)
  assert.equal(rubber.operatingProfitTrend?.length, 7)
  assert.deepEqual(rubber.grossProfitMonthlyTrend?.map((point) => point.comparison.real),
    [20, 20, null, null, -90, 130, 20])
  assert.equal(rubber.grossProfitMonthlyTrend?.[2]?.comparison.rkap, 20,
    'an available monthly budget does not turn missing REAL into zero')
  assert.equal(rubber.grossProfitMonthlyTrend?.[2]?.comparison.achievementPercent, null)
  assert.equal(rubber.grossProfitMonthlyTrend?.[4]?.comparison.achievementPercent, -450)
  assert.equal(rubber.operatingProfitMonthlyTrend?.[4]?.comparison.real, 0)
  assert.equal(rubber.operatingProfitMonthlyTrend?.[4]?.comparison.achievementPercent, 0)
  assert.equal(rubber.operatingProfitMonthlyTrend?.[3]?.comparison.real, -15)
  assert.equal(rubber.operatingProfitMonthlyTrend?.[3]?.comparison.rkap, 6)
  const tea = rows.find((row) => row.commodity === 'teh')!
  assert.equal(tea.grossProfit?.real, -3)
  assert.equal(tea.grossProfit?.achievementPercent, null, 'negative target is not an achievement denominator')
  assert.equal(tea.operatingProfit.achievementPercent, null, 'missing plan is not zero')
  assert.equal(tea.grossMarginReal, null, 'missing sales cannot produce a margin')
  assert.equal(buildJulyProfitabilityMatrix(scoped, ['karet']).length, 1)
  accounts[7].cogs.real = 100_000
  const discrepant = buildJulyProfitabilityMatrix(scoped, ['karet'])[0]!
  assert.equal(discrepant.grossProfit?.real, 140, 'REAL SD is not replaced by a detail-sheet formula')
  assert.equal(discrepant.grossProfit?.status, 'complete')
  assert.equal(discrepant.grossProfit?.achievementPercent, 100,
    'same-scope observed REAL/RKAP remains visible with a partial status')
  const duplicates = { ...scoped, evaData: { ...scoped.evaData, detailByCommodity: new Map([['karet', { records: [first, first] }]]) } } as unknown as IngestedFinanceData
  assert.equal(buildJulyProfitabilityMatrix(duplicates, ['karet'])[0]?.grossProfit?.real, null,
    'duplicate estate rows are never added twice')
})

test('explicit RKAP Teh group aggregates physical REAL estates once and preserves monthly gaps', () => {
  const members = [
    ['7K28', 'Wonosari'], ['7K26', 'Gunung Gambir'], ['7K32', 'Bantaran'],
  ] as const
  const cutoffs = Array.from({ length: 7 }, (_, index) => {
    const month = index + 1
    return { month, commodity: 'teh' as const, sourceSheet: 'REAL SD', status: 'complete' as const,
      records: members.map(([estateCode, estateName]) => ({ estateCode, estateName,
        netSales: 100 * month, hpp: 60 * month, grossProfit: 40 * month,
        operatingProfit: 10 * month, profitBeforeTax: 5 * month, areaHa: null })) }
  })
  const detail = { records: members.map(([estateCode, estateName]) => ({
    estateCode, estateName, isRegionalConsolidated: false, cumulative: {}, monthly: {},
  })) }
  const scoped = { evaRealSdCutoffs: cutoffs, evaData: { detailByCommodity: new Map([['teh', detail]]) } } as unknown as IngestedFinanceData
  const groupPlan = Object.fromEntries(Array.from({ length: 7 }, (_, index) => [index + 1, 15]))
  const groupAccount = (amount: number) => Object.fromEntries(Array.from({ length: 7 }, (_, index) => [index + 1, amount]))
  const rkap = { matrixReportingGroups: new Map([['teh', new Map([['WONOSARI', {
    label: 'Wonosari (GGB + BNT)', estateCodes: members.map(([code]) => code),
  }]])]]), matrixEstatePlans: {
    netSales: new Map([['teh', new Map([['WONOSARI', groupAccount(100)]])]]),
    hpp: new Map([['teh', new Map([['WONOSARI', groupAccount(-60)]])]]),
    grossProfit: new Map([['teh', new Map([['WONOSARI', groupAccount(40)]])]]),
    operatingProfit: new Map([['teh', new Map([['WONOSARI', groupPlan]])]]),
  } } as unknown as ReturnType<typeof parseEvaRkapSheet>
  const rows = buildJulyProfitabilityMatrix(scoped, ['teh'], rkap)
  assert.equal(rows.length, 1, 'one reporting group replaces three physical rows')
  const row = rows[0]!
  assert.deepEqual(row.reportingEntity?.sourceEstateCodes, ['7K28', '7K26', '7K32'])
  assert.equal(row.reportingEntity?.kind, 'group')
  assert.equal(row.netSales.real, 2_100)
  assert.equal(row.hpp?.real, 1_260)
  assert.equal(row.hpp?.rkap, 420, 'signed RKAP HPP is normalized only after the source identity reconciles')
  assert.equal(row.grossProfit?.real, 840)
  assert.equal(row.operatingProfit.real, 210)
  assert.equal(row.netOperatingAdjustmentReal, 630)
  assert.equal(row.operatingMarginReal, 10)
  assert.equal(row.reportingEntity?.grossReconciliation, 'verified')
  assert.deepEqual(row.operatingProfitMonthlyTrend?.map((point) => point.comparison.real), Array(7).fill(30))
  assert.equal(row.operatingProfitMonthlyTrend?.[6]?.comparison.rkap, 15)
  cutoffs[2]!.records[1]!.operatingProfit = null
  const partial = buildJulyProfitabilityMatrix(scoped, ['teh'], rkap)[0]!
  assert.equal(partial.operatingProfitMonthlyTrend?.[2]?.comparison.real, 20)
  assert.equal(partial.operatingProfitMonthlyTrend?.[3]?.comparison.real, 20)
  assert.equal(partial.operatingProfitMonthlyTrend?.[2]?.comparison.rkap, 15)
  assert.equal(partial.operatingProfitMonthlyTrend?.[2]?.realStatus, 'partial')
  assert.equal(partial.operatingProfitMonthlyTrend?.[2]?.comparison.variance, null)
  assert.equal(partial.operatingProfit.real, 210, 'a missing March snapshot does not erase observed July YTD')
  cutoffs[6]!.records[1]!.operatingProfit = null
  const partialJuly = buildJulyProfitabilityMatrix(scoped, ['teh'], rkap)[0]!
  assert.equal(partialJuly.operatingProfit.real, 140, 'observed members remain visible')
  assert.equal(partialJuly.operatingProfit.status, 'partial')
  assert.equal(partialJuly.operatingProfit.achievementPercent, null)
  assert.equal(partialJuly.operatingMarginReal, null, 'partial numerator cannot become a complete group margin')
  const selectedEstate = { ...scoped,
    evaRealSdCutoffs: cutoffs.map((cutoff) => ({ ...cutoff,
      records: cutoff.records.filter((record) => record.estateCode === '7K28') })),
    evaData: { ...scoped.evaData, detailByCommodity: new Map([['teh', {
      records: detail.records.filter((record) => record.estateCode === '7K28'),
    }]]) },
  } as unknown as IngestedFinanceData
  const physical = buildJulyProfitabilityMatrix(selectedEstate, ['teh'], rkap)[0]!
  assert.equal(physical.reportingEntity?.kind, 'estate')
  assert.equal(physical.operatingProfit.rkap, null, 'a group RKAP cannot become one estate budget')
})

test('matrix prefers a labeled RKAP estate row over a separate zero-valued alias', () => {
  const months = (amount: number) => Object.fromEntries(
    Array.from({ length: 7 }, (_, index) => [index + 1, amount]))
  const plans = (amount: number) => new Map([['karet', new Map([
    ['KALIKEMPIT', months(amount)], ['JATIRONO', months(0)],
  ])]])
  const cutoffs = Array.from({ length: 7 }, (_, index) => ({
    month: index + 1, commodity: 'karet', sourceSheet: 'REAL SD', status: 'complete',
    records: [{ estateCode: '7K05', estateName: 'Kalikempit',
      netSales: (index + 1) * 100, hpp: (index + 1) * 60,
      grossProfit: (index + 1) * 40, operatingProfit: (index + 1) * 10,
      profitBeforeTax: (index + 1) * 10 }],
  }))
  const scoped = { evaRealSdCutoffs: cutoffs, evaData: { detailByCommodity: new Map([
    ['karet', { records: [{ estateCode: '7K05', estateName: 'Kalikempit',
      isRegionalConsolidated: false, cumulative: {}, monthly: {} }] }],
  ]) } } as unknown as IngestedFinanceData
  const rkap = { matrixEstatePlans: {
    netSales: plans(100), hpp: plans(60), grossProfit: plans(40),
    operatingProfit: plans(10), profitBeforeTax: plans(10),
  } } as unknown as ReturnType<typeof parseEvaRkapSheet>
  const row = buildJulyProfitabilityMatrix(scoped, ['karet'], rkap)[0]!
  assert.equal(row.netSales.rkap, 700)
  assert.equal(row.hpp?.rkap, 420)
  assert.equal(row.grossProfit?.rkap, 280)
  assert.equal(row.operatingProfit.rkap, 70)
  assert.deepEqual(row.operatingProfitMonthlyTrend?.map((point) => point.comparison.rkap),
    Array(7).fill(10))
})

test('column C EVA detail remains validation only; matrix requires REAL SD and RKAP estate observations', () => {
  const grid: unknown[][] = Array.from({ length: 140 }, () => [])
  grid[2]![3] = 'Pasewaran'
  for (let month = 1; month <= 7; month++) {
    const start = (month - 1) * 20
    for (const [offset, label, real, rkap] of [
      [7, 'Penjualan Bersih', month * 100, 120],
      [8, 'Beban Pokok Penjualan', month * 60, month * 70],
      [9, 'Laba Kotor', month * 40, month * 50],
      [13, 'Laba Operasi', month * 10, month * 12],
    ] as const) {
      grid[start + offset]![2] = label
      grid[start + offset]![3] = real
      grid[start + offset]![4] = rkap
    }
  }
  const detail = parseEvaDetailSheet(grid, 'KARET')!
  const scoped = { evaData: { detailByCommodity: new Map([['karet', detail]]) } } as unknown as IngestedFinanceData
  const row = buildJulyProfitabilityMatrix(scoped, ['karet'])[0]!
  assert.equal(row.estateCode, '7K01')
  assert.equal(detail.records[0]?.cumulative[7]?.grossProfit.real, 280_000)
  assert.equal(row.netSales.real, null)
  assert.equal(row.grossProfit.real, null)
  assert.equal(row.grossProfit.rkap, null)
  assert.equal(row.grossProfit.achievementPercent, null)
  assert.deepEqual(row.grossProfitMonthlyTrend?.map((point) => point.comparison.real), Array(7).fill(null))
})

test('matrix uses the reported detail operating account when REAL SD has a matching estate but no labeled operating subtotal', () => {
  const cutoffs = Array.from({ length: 7 }, (_, index) => ({
    month: index + 1, commodity: 'karet' as const, sourceSheet: 'REAL SD', status: 'complete' as const,
    records: [{ estateCode: '7K24', estateName: 'Banjarsari', netSales: (index + 1) * 100,
      hpp: (index + 1) * 60, grossProfit: (index + 1) * 40,
      operatingProfit: null, profitBeforeTax: (index + 1) * 5 }],
  }))
  const cumulative = Object.fromEntries(Array.from({ length: 7 }, (_, index) => [index + 1,
    { operatingProfit: { real: -(index + 1) * 10, rkap: null } }]))
  const detail = { records: [{ estateCode: '7K24', estateName: 'Banjarsari',
    isRegionalConsolidated: false, cumulative, monthly: {} }] }
  const scoped = { evaRealSdCutoffs: cutoffs, evaData: {
    detailByCommodity: new Map([['karet', detail]]),
  } } as unknown as IngestedFinanceData
  const row = buildJulyProfitabilityMatrix(scoped, ['karet'])[0]!
  assert.equal(row.operatingProfit.real, -70)
  assert.deepEqual(row.operatingProfitMonthlyTrend?.map((point) => point.comparison.real), Array(7).fill(-10))
  assert.equal(row.reportingEntity?.realSource, 'REAL SD + EVA_DETAIL')
  assert.equal(row.netOperatingAdjustmentReal, 350)
  cumulative[6]!.operatingProfit.real = null as unknown as number
  const gap = buildJulyProfitabilityMatrix(scoped, ['karet'])[0]!
  assert.equal(gap.operatingProfit.real, -70, 'July account remains visible despite a June gap')
  assert.equal(gap.operatingProfitMonthlyTrend?.[6]?.comparison.real, null, 'do not bridge an absent June cutoff')
})

test('Kalisanen May monthly comparison uses RKAP account instead of a cached detail formula', () => {
  const grid: unknown[][] = Array.from({ length: 60 }, () => [])
  grid[0] = ['', '', 'Laba (Rugi) Komoditi Karet']
  grid[1] = ['', '', 'Korporat']
  grid[3] = ['', 'REKAP', '', '', '', 'Laba Kotor']
  grid[29] = ['', '', 'Laba (Rugi) Komoditi Karet']
  grid[30] = ['', '', 'Kalisanen']
  grid[43] = ['', 'KLS', '', '', '', 'Laba Kotor']
  for (let month = 1; month <= 7; month++) {
    const plan = month === 5 ? 3_448_503 : 1_000_000
    grid[3]![5 + month] = plan
    grid[43]![5 + month] = plan
  }
  const rkap = parseEvaRkapSheet(grid)
  const grossYtd = [2_000_000_000, 4_000_000_000, 6_000_000_000, 8_000_000_000,
    10_400_057_033, 12_000_000_000, 15_846_000_000]
  const cutoffs = grossYtd.map((grossProfit, index) => ({ month: index + 1, commodity: 'karet',
    sourceSheet: 'REAL SD', status: 'complete', records: [{ estateCode: '7K20', estateName: 'Kalisanen',
      netSales: grossProfit + 1_000_000_000, grossProfit, operatingProfit: null, profitBeforeTax: null }] }))
  const plan = (value: number, may: number) => Object.fromEntries(Array.from({ length: 7 }, (_, index) =>
    [index + 1, index === 4 ? may : value]))
  const hppPlan = plan(1_000_000_000, 1_551_497_000)
  const scoped = { evaRealSdCutoffs: cutoffs, evaData: { detailByCommodity: new Map(),
    estateGrossProfitRkapByCommodity: rkap.monthlyGrossProfitByEstateCommodity,
    estateNetSalesRkapByCommodity: new Map([['karet', new Map([['KALISANEN', plan(2_000_000_000, 5_000_000_000)]])]]),
    estateHppRkapByCommodity: new Map([['karet', new Map([['KALISANEN', hppPlan]])]]),
  } } as unknown as IngestedFinanceData
  const row = buildJulyProfitabilityMatrix(scoped, ['karet'])[0]!
  assert.equal(row.grossProfitMonthlyTrend?.[4]?.comparison.real, 2_400_057_033)
  assert.equal(row.grossProfitMonthlyTrend?.[4]?.comparison.rkap, 3_448_503_000)
  assert.ok(Math.abs(row.grossProfitMonthlyTrend![4]!.comparison.achievementPercent! - 69.6) < 0.1)
  assert.equal(row.grossProfit?.real, 15_846_000_000)
  assert.equal(row.grossProfit?.rkap, 9_448_503_000)
  assert.equal(row.operatingProfit.real, null, 'a Gross Profit row cannot supply Operating Profit')
  hppPlan[5] = 0
  const invalid = buildJulyProfitabilityMatrix(scoped, ['karet'])[0]!
  assert.equal(invalid.grossProfitMonthlyTrend?.[4]?.comparison.rkap, 3_448_503_000)
  assert.equal(invalid.grossProfitMonthlyTrend?.[4]?.comparison.achievementPercent, null,
    'a mismatched sales/HPP/Gross Profit RKAP identity cannot yield an achievement')
  hppPlan[5] = 1_551_497_000
  grid[3]![10] = 99_000_000
  const rekapMismatch = buildJulyProfitabilityMatrix(scoped, ['karet'], parseEvaRkapSheet(grid))[0]!
  assert.equal(rekapMismatch.grossProfitMonthlyTrend?.[4]?.comparison.rkap, 3_448_503_000,
    'an observed estate RKAP remains visible when commodity REKAP differs')
  assert.equal(rekapMismatch.grossProfitMonthlyTrend?.[4]?.comparison.achievementPercent, null)
})

test('Finance P&L partial waterfall draws only reconciled bridges and retains zero and negative totals', () => {
  const steps = build(makeKpi({ netSales: metric(null, null), grossProfit: metric(-10, 50),
    operatingProfit: metric(0, 30), profitBeforeTax: metric(5, 20) })).waterfall
  const real = prepareProfitWaterfall(steps, 'real')
  assert.equal(real[0]?.value, null)
  assert.equal(real[1]?.value, null)
  assert.equal(real[2]?.value, -10)
  assert.equal(real[3]?.value, 10)
  assert.equal(real[4]?.value, 0)
  assert.equal(real[5]?.value, 5)
  assert.equal(real[6]?.value, 5)
  const rkap = prepareProfitWaterfall(steps, 'rkap')
  assert.equal(rkap[2]?.value, 50)
  assert.equal(rkap[3]?.value, -20)
  const invalid = [...steps]
  invalid[3] = { ...invalid[3]!, real: 7 }
  assert.equal(prepareProfitWaterfall(invalid, 'real')[3]?.value, 7, 'an observed unverified movement remains visible')
  assert.equal(prepareProfitWaterfall(invalid, 'real')[3]?.connected, false, 'a missing server reconciliation cannot authorize a connector')
})

test('July EVA waterfall keeps twelve source accounts, reconciles signed stages, and detaches an incompatible EBITDA bridge', () => {
  const unit = 1_000_000_000
  const real = [100, -40, 60, -10, -5, -5, 40, 5, -2, 43, 7, 47].map((value) => value * unit)
  const rkap = [70, -30, 40, -5, -5, 0, 30, 0, -2, 28, 4, 34].map((value) => value * unit)
  const ids: EvaWaterfallAccountId[] = ['sales', 'cogs', 'gross-profit', 'selling-expense', 'admin-expense',
    'other-operating-expense', 'operating-profit', 'other-income', 'finance-expense', 'profit-before-tax', 'depreciation', 'ebitda']
  const july = Object.fromEntries(ids.map((id, index) => [id, { real: real[index]!, rkap: id === 'sales' ? 10 * unit : rkap[index]! }]))
  const record = { estateCode: '7K01', estateName: 'Pasewaran', isRegionalConsolidated: false,
    cumulative: {}, monthly: {}, waterfallAccounts: Object.fromEntries(Array.from({ length: 7 }, (_, index) =>
      [index + 1, index === 6 ? july : { sales: { real: 0, rkap: 10 * unit } }])) } as EvaDetailEstateRecord
  const scoped = { evaData: { detailByCommodity: new Map([['karet', { records: [record] }]]) } } as unknown as IngestedFinanceData
  const stages = buildJulyEvaWaterfall(scoped, ['karet'])
  assert.deepEqual(stages.map((stage) => stage.id), ids)
  assert.equal(stages[0]?.rkap, 70 * unit, 'monthly sales RKAP becomes July YTD once')
  assert.equal(stages[2]?.realReconciliation, 'verified')
  assert.deepEqual(stages[2]?.formulaTermIds, ['sales', 'cogs'])
  assert.equal(stages[6]?.realReconciliation, 'verified')
  assert.equal(stages[9]?.realReconciliation, 'verified')
  assert.equal(stages[11]?.realReconciliation, 'verified', 'EBITDA matches operating profit plus depreciation add-back')
  assert.equal(stages[10]?.real, -7 * unit)
  assert.equal(stages[10]?.rkap, -4 * unit, 'positive RKAP expense must lower profit in the waterfall')
  assert.equal(stages[10]?.rkapSourceValue, 4 * unit, 'original source sign remains available')
  assert.equal(stages[10]?.rkapProfitImpact, -4 * unit)
  const bars = prepareProfitWaterfall(stages, 'real')
  assert.equal(bars[1]?.before, 100 * unit)
  assert.equal(bars[1]?.cumulative, 60 * unit)
  assert.equal(bars[3]?.base, 50 * unit)
  assert.equal(bars[11]?.value, 47 * unit)
  assert.equal(bars[10]?.connected, false)
  assert.equal(bars[10]?.before, null, 'depreciation is disclosed without a false PBT-to-EBITDA bridge')
  const depreciationDetail = describeProfitWaterfallStage(bars, bars[10]!, 'real', (value) => `${value}`)
  assert.equal(depreciationDetail.result, -7 * unit)
  assert.equal(depreciationDetail.after, null)
  const planned = prepareProfitWaterfall(stages, 'rkap')
  assert.equal(planned[1]?.before, 70 * unit)
  assert.equal(planned[1]?.cumulative, 40 * unit)
  assert.equal(buildJulyEvaWaterfall(scoped, ['teh'])[0]?.real, null, 'a different commodity cannot inherit Karet values')
  const duplicate = { evaData: { detailByCommodity: new Map([['karet', { records: [record, record] }]]) } } as unknown as IngestedFinanceData
  assert.equal(buildJulyEvaWaterfall(duplicate, ['karet'])[0]?.realStatus, 'unavailable', 'duplicate estate rows cannot be counted twice')
  for (const id of ['cogs', 'selling-expense', 'admin-expense', 'other-operating-expense', 'finance-expense']) {
    july[id].rkap = Math.abs(july[id].rkap)
  }
  const positiveExpenseBudget = buildJulyEvaWaterfall(scoped, ['karet'])
  for (const id of ['cogs', 'selling-expense', 'admin-expense', 'other-operating-expense', 'finance-expense', 'depreciation']) {
    const stage = positiveExpenseBudget.find((item) => item.id === id)!
    assert.ok(stage.rkap! <= 0, `${id} is a deduction even when its RKAP source uses a positive expense magnitude`)
  }
})

test('expense structure sums five independent expense accounts for each basis and leaves depreciation outside the total', () => {
  const ids = ['cogs', 'selling-expense', 'admin-expense', 'other-operating-expense', 'finance-expense', 'depreciation']
  const steps = ids.map((id, index) => ({ id, label: id, type: 'deduction' as const,
    real: [-40, -10, -5, 0, -2, -7][index]!, rkap: [-30, -8, -4, -3, null, -4][index]!,
    realStatus: 'complete' as const, rkapStatus: index === 4 ? 'unavailable' as const : 'complete' as const,
    status: 'partial' as const, source: 'EVA' as const }))
  const result = buildJulyExpenseStructure(steps)
  assert.equal(result.summary.real, 57)
  assert.equal(result.summary.rkap, 45)
  assert.equal(result.summary.realStatus, 'complete')
  assert.equal(result.summary.rkapStatus, 'partial')
  assert.equal(result.summary.depreciation.real, 7)
  assert.equal(result.rows[3]?.metric.real, 0, 'an explicit zero remains present')
  assert.equal(result.rows[4]?.metric.rkap, null, 'a missing account remains missing')
  assert.equal(result.rows[0]?.realContributionPercent, 40 / 57 * 100)
  assert.ok(Math.abs(result.rows.reduce((sum, row) => sum + (row.realContributionPercent ?? 0), 0) - 100) < 1e-9)
})

test('waterfall detail explains all twelve stages and hides unverified equations', () => {
  const ids = ['sales', 'cogs', 'gross-profit', 'selling-expense', 'admin-expense',
    'other-operating-expense', 'operating-profit', 'other-income', 'finance-expense',
    'profit-before-tax', 'depreciation', 'ebitda']
  const real = [100, -40, 60, -10, -5, -5, 40, 2, -2, 40, 7, 47]
  const rkap = [80, -30, 50, -5, -3, -2, 40, 1, -1, 40, 5, 45]
  const stages = ids.map((id, index) => ({
    id, label: id === 'ebitda' ? 'EBITDA (Laba Operasional)' : id,
    type: index === 0 ? 'start' : index === 11 ? 'total'
      : [2, 6, 9].includes(index) ? 'subtotal'
        : [7, 10].includes(index) ? 'adjustment' : 'deduction',
    real: real[index]!, rkap: rkap[index]!, status: 'complete', source: 'EVA',
    realStatus: 'complete', rkapStatus: 'complete',
    realReconciliation: 'verified', rkapReconciliation: 'verified',
  })) as FinanceProfitLossWaterfallStep[]
  for (const side of ['real', 'rkap'] as const) {
    const bars = prepareProfitWaterfall(stages, side)
    assert.equal(bars.length, 12)
    for (const bar of bars) {
      const detail = describeProfitWaterfallStage(bars, bar, side, (value) => `${value}`)
      assert.notEqual(detail.result, null, `${side} ${bar.step.id}`)
      assert.notEqual(detail.formula, '', `${side} ${bar.step.id}`)
    }
    assert.equal(describeProfitWaterfallStage(bars, bars[11]!, side, (value) => `${value}`).result, side === 'real' ? 47 : 45)
  }
  const unverified = stages.map((step) => step.id === 'ebitda'
    ? { ...step, realReconciliation: 'unreconciled' as const } : step)
  const bars = prepareProfitWaterfall(unverified, 'real')
  const detail = describeProfitWaterfallStage(bars, bars[11]!, 'real', (value) => `${value}`)
  assert.equal(bars[11]?.value, 47, 'the reported source amount remains visible')
  assert.equal(detail.substitution, 'Perhitungan belum direkonsiliasi')
  assert.equal(detail.result, null)
  assert.equal(detail.after, null)
})

test('July waterfall retains partial RKAP and derives labeled EVA fallbacks without turning gaps into zero', () => {
  const accounts = Object.fromEntries(Array.from({ length: 7 }, (_, index) => [index + 1,
    { sales: { real: 100, rkap: index === 2 ? null : 10 },
      ...(index === 6 ? { cogs: { real: null, rkap: null },
        'gross-profit': { real: 60, rkap: null }, 'selling-expense': { real: null, rkap: null },
        'admin-expense': { real: -5, rkap: null }, 'other-operating-expense': { real: -5, rkap: null },
        depreciation: { real: 7, rkap: null },
        ebitda: { real: null, rkap: null } } : {}) }]))
  const record = { estateCode: '7K01', estateName: 'Pasewaran', isRegionalConsolidated: false,
    cumulative: { 7: { netSales: { real: 100, rkap: null }, grossProfit: { real: 60, rkap: null },
      operatingProfit: { real: 40, rkap: null }, profitBeforeTax: { real: 43, rkap: null } } },
    monthly: {}, waterfallAccounts: accounts } as unknown as EvaDetailEstateRecord
  const scoped = { evaData: { detailByCommodity: new Map([['karet', { records: [record] }]]) } } as unknown as IngestedFinanceData
  const stages = buildJulyEvaWaterfall(scoped, ['karet'])
  assert.equal(stages.length, 12)
  assert.equal(stages[0]?.rkap, 60)
  assert.equal(stages[0]?.rkapStatus, 'partial')
  assert.equal(stages[1]?.real, -40)
  assert.equal(stages[1]?.realOrigin, 'fallback')
  assert.equal(stages[3]?.real, -10)
  assert.equal(stages[3]?.realOrigin, 'fallback')
  assert.equal(stages[11]?.real, 47)
  assert.equal(stages[11]?.realOrigin, 'fallback')
  assert.equal(stages[7]?.real, null)
  const bars = prepareProfitWaterfall(stages, 'real')
  assert.equal(bars[1]?.value, -40)
  assert.equal(bars[1]?.cumulative, null, 'unverified bridge has no calculated connector')
  assert.equal(bars[11]?.value, 47)
})

test('July profitability matrix aligns 1-to-1 with evaGrossProfitCutoffs and fills grossProfit when REAL SD lacks it', () => {
  const realSd = Array.from({ length: 7 }, (_, index) => {
    const month = index + 1
    return [
      { month, commodity: 'karet' as const, sourceSheet: 'REAL SD', status: 'partial' as const,
        records: [
          { estateCode: '7K01', estateName: 'Pasewaran', netSales: null, hpp: null, grossProfit: null, operatingProfit: null, profitBeforeTax: month * 2, areaHa: null },
          { estateCode: '7K99', estateName: 'Alokasi Tambahan', netSales: 10, hpp: 5, grossProfit: 5, operatingProfit: null, profitBeforeTax: 1, areaHa: null },
        ] },
      { month, commodity: 'teh' as const, sourceSheet: 'REAL SD', status: 'complete' as const,
        records: [
          { estateCode: '7K28', estateName: 'Wonosari', netSales: month * 10, hpp: month * 6, grossProfit: month * 4, operatingProfit: month, profitBeforeTax: month, areaHa: null },
          { estateCode: '7K26', estateName: 'Gunung Gambir', netSales: month * 20, hpp: month * 12, grossProfit: month * 8, operatingProfit: month * 2, profitBeforeTax: month * 2, areaHa: null },
        ] },
    ]
  }).flat()
  const grossCutoffs = Array.from({ length: 7 }, (_, index) => {
    const month = index + 1
    return [
      { month, commodity: 'karet' as const, sourceSheet: 'KARET', status: 'complete' as const, grossProfitStatus: 'complete' as const,
        records: [{ estateCode: '7K01', estateName: 'Pasewaran', grossProfit: month * 40, profitBeforeTax: month * 10, areaHa: null }] },
      { month, commodity: 'teh' as const, sourceSheet: 'TEH', status: 'complete' as const, grossProfitStatus: 'complete' as const,
        records: [
          { estateCode: '7K28', estateName: 'Wonosari', grossProfit: month * 4, profitBeforeTax: month, areaHa: null },
          { estateCode: '7K26', estateName: 'Gunung Gambir', grossProfit: month * 8, profitBeforeTax: month * 2, areaHa: null },
        ] },
    ]
  }).flat()
  const rkap = {
    matrixReportingGroups: new Map([['teh', new Map([['WONOSARI', { label: 'Wonosari (GGB)', estateCodes: ['7K28', '7K26'] }]])]]),
  } as unknown as ReturnType<typeof parseEvaRkapSheet>
  const scoped = {
    evaRealSdCutoffs: realSd,
    evaGrossProfitCutoffs: grossCutoffs,
    evaDetailProfitCutoffs: grossCutoffs,
    evaData: { detailByCommodity: new Map() },
  } as unknown as IngestedFinanceData
  const rows = buildJulyProfitabilityMatrix(scoped, ['karet', 'teh'], rkap)
  assert.deepEqual(rows.map((r) => `${r.commodity}/${r.estateCode}`).sort(), ['karet/7K01', 'teh/7K26', 'teh/7K28'])
  const karet = rows.find((r) => r.commodity === 'karet')!
  assert.equal(karet.grossProfit?.real, 280)
  assert.deepEqual(karet.grossProfitYtdTrend?.map((p) => p.comparison.real), [40, 80, 120, 160, 200, 240, 280])
  assert.equal(karet.reportingEntity?.realSource, 'REAL SD + EVA_DETAIL')
})
