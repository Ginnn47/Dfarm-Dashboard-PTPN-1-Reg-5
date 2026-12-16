import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseFinanceQuery,
  formatFinanceErrorResponse,
  getFinanceSummaryDashboard,
  getFinanceCashCostDashboard,
  ingestFinanceSheets,
  clearFinanceCache,
  buildFinanceSummaryData,
  buildJulyProfitLoss,
  buildFinanceCashCostData,
  getProfitRkapYtd,
  getMatchedProfitRealYtd,
  buildFinanceMonthlyComparison,
  type FinanceMockReader,
} from '../server/utils/financeDashboardService.ts'
import { ProductionApiError } from '../server/utils/productionApiError.ts'
import type { FinanceGoogleSourceConfig } from '../server/utils/financeSourceConfig.ts'
import { combineEvaData, parseEvaFormatOkSheet } from '../server/utils/financeEvaMapper.ts'
import { parseLm13Sheet } from '../server/utils/financeLm13Mapper.ts'
import { FINANCE_COMMODITY_LIST, type FinanceCommodity } from '../shared/api/finance.ts'

test('Profit & Loss fixes July YTD and shares one REAL SD value across chart, rows, and KPIs', () => {
  const evaData = combineEvaData()
  const monthly = Object.fromEntries(Array.from({ length: 7 }, (_, index) => [index + 1, {
    netSales: { real: 10, rkap: 10 }, grossProfit: { real: 4, rkap: 4 },
    operatingProfit: { real: 1, rkap: 1 }, profitBeforeTax: { real: 0, rkap: 0 },
  }]))
  const cumulative = Object.fromEntries(Array.from({ length: 7 }, (_, index) => [index + 1, {
    netSales: { real: (index + 1) * 10, rkap: (index + 1) * 10 },
    grossProfit: { real: (index + 1) * 4, rkap: (index + 1) * 4 },
    operatingProfit: { real: index + 1, rkap: index + 1 },
    profitBeforeTax: { real: 0, rkap: 0 },
  }]))
  evaData.detailByCommodity.set('karet', { sheetName: 'KARET', commodity: 'karet',
    records: [{ estateCode: '7K01', estateName: 'Pasewaran', isRegionalConsolidated: false, monthly, cumulative }],
    monthlyTotals: monthly, cumulativeTotals: cumulative })
  evaData.rkap = { sheetName: 'RKAP', accountRecords: [], monthlyNetSalesRkap: {}, annualNetSalesRkap: null,
    monthlyNetSalesByCommodity: new Map([['karet', Object.fromEntries(Array.from({ length: 7 }, (_, i) => [i + 1, 10]))]]),
    monthlyHppByCommodity: new Map([['karet', Object.fromEntries(Array.from({ length: 7 }, (_, i) => [i + 1, 6]))]]),
    monthlyGrossProfitByCommodity: new Map([['karet', Object.fromEntries(Array.from({ length: 7 }, (_, i) => [i + 1, 4]))]]),
    monthlyOperatingProfitByCommodity: new Map([['karet', Object.fromEntries(Array.from({ length: 7 }, (_, i) => [i + 1, 1]))]]),
  }
  evaData.estateGrossProfitRkapByCommodity = new Map([['karet', new Map([['PASEWARAN',
    Object.fromEntries(Array.from({ length: 7 }, (_, i) => [i + 1, 4]))]])]])
  evaData.estateOperatingProfitRkapByCommodity = new Map([['karet', new Map([['PASEWARAN',
    Object.fromEntries(Array.from({ length: 7 }, (_, i) => [i + 1, 1]))]])]])
  const source = Array.from({ length: 7 }, (_, index) => ({ month: index + 1, commodity: 'karet' as const,
    sourceSheet: 'REAL SD', status: 'complete' as const, records: [{ estateCode: '7K01', estateName: 'Pasewaran',
      netSales: (index + 1) * 10, hpp: (index + 1) * 6, hppSourceSigned: (index + 1) * 6,
      grossProfit: (index + 1) * 4, operatingProfit: index + 1, profitBeforeTax: 0, areaHa: null }] }))
  const ingested = { lm13Records: parseLm13Sheet('LM 13 KRT', createSyntheticFinanceGrids().lm13Grid).records,
    evaData, evaRealSdCutoffs: source, evaProfitCutoffs: source,
    evaGrossProfitCutoffs: source, retrievedAt: '2026-11-25T00:00:00.000Z' }
  const profit = buildJulyProfitLoss(ingested, { period: 10, rangeStart: 8, rangeEnd: 10,
    commodity: 'karet', basis: 'cumulative', comparison: 'rkap' })
  assert.equal(profit.effectivePeriod?.month, 7)
  assert.deepEqual(profit.monthly.map((point) => point.month), [1, 2, 3, 4, 5, 6, 7])
  assert.equal(profit.profitabilityMatrix[0]?.grossProfit.real, 28, 'matrix row remains July YTD')
  assert.equal(profit.profitabilityIdentityAudit?.sourceObservationCount, 1)
  assert.equal(profit.profitabilityIdentityAudit?.presentationCount, 1)
  assert.deepEqual(profit.profitabilityIdentityAudit?.unmatchedPresentation, [])
  assert.deepEqual(profit.profitabilityMatrix[0]?.grossProfitMonthlyTrend?.map((point) => point.comparison.real),
    Array(7).fill(4), 'matrix chart receives monthly movements under an October global cutoff')
  assert.deepEqual(profit.profitabilityMatrix[0]?.grossProfitMonthlyTrend?.map((point) => point.comparison.rkap),
    Array(7).fill(4), 'each monthly point compares against its own RKAP month')
  assert.deepEqual(profit.profitabilityMatrix[0]?.grossProfitYtdTrend?.map((point) => point.comparison.real),
    [4, 8, 12, 16, 20, 24, 28], 'matrix YTD chart uses cumulative REAL cutoffs')
  assert.deepEqual(profit.profitabilityMatrix[0]?.grossProfitYtdTrend?.map((point) => point.comparison.rkap),
    [4, 8, 12, 16, 20, 24, 28], 'matrix YTD chart sums matched monthly RKAP once')
  assert.equal(profit.profitabilityMatrix[0]?.grossProfitYtdTrend?.[6]?.comparison.real,
    profit.profitabilityMatrix[0]?.grossProfit.real, 'July matrix chart agrees with its lead value')
  assert.equal(profit.monthly[6]?.summaryValues.netSales.real, 70)
  assert.equal(profit.monthly[6]?.summaryValues.hpp?.real, 42)
  assert.equal(profit.monthly[6]?.summaryValues.hpp?.rkap, 42)
  assert.deepEqual(profit.monthly[6]?.leadBudgetCoverage?.hpp, {
    observed: 7, expected: 7, observedAmount: 42, source: 'RKAP', comparable: true,
  })
  assert.equal(profit.comparison[1]?.metric.real, 42)
  assert.equal(profit.waterfall.length, 12)
  assert.equal(profit.waterfall.find((step) => step.id === 'cogs')?.real, -42,
    'the missing COGS row is derived from matching EVA sales and gross profit')
  assert.equal(profit.waterfall.find((step) => step.id === 'cogs')?.realOrigin, 'fallback')
  const hppPlan = evaData.rkap.monthlyHppByCommodity!.get('karet')!
  hppPlan[7] = 2_000
  const incomparable = buildJulyProfitLoss(ingested, { period: 10, commodity: 'karet',
    basis: 'cumulative', comparison: 'rkap' })
  assert.equal(incomparable.comparison[1]?.metric.variance, -1_994,
    'the observed REAL and RKAP remain visible even when REKAP and detail disagree')
  assert.equal(incomparable.comparison[1]?.metric.status, 'partial')
  assert.ok(incomparable.sourceWarnings.some((warning) => warning.includes('hpp RKAP Juli')))
  assert.equal(incomparable.waterfall.find((step) => step.id === 'cogs')?.real, -42,
    'the EVA fallback remains independent of the changed RKAP plan')
  assert.equal(incomparable.waterfall.find((step) => step.id === 'cogs')?.rkap, -42,
    'the EVA detail fallback does not borrow the altered REKAP HPP plan')
  assert.equal(incomparable.statement.find((item) => item.id === 'operating-expense-bridge')?.metric.real, 21)
  assert.deepEqual(incomparable.expenseStructure.map((item) => item.id),
    ['cogs', 'selling-expense', 'admin-expense', 'other-operating-expense', 'finance-expense'])
  hppPlan[7] = null
  const partialBudget = buildJulyProfitLoss(ingested, { period: 10, commodity: 'karet',
    basis: 'cumulative', comparison: 'rkap' })
  assert.equal(partialBudget.comparison[1]?.metric.rkap, 36, 'six observed RKAP months are retained')
  assert.equal(partialBudget.comparison[1]?.metric.variance, 6)
  assert.equal(partialBudget.comparison[1]?.metric.achievementPercent, 116.7)
  assert.equal(partialBudget.comparison[1]?.metric.status, 'partial')
  hppPlan[7] = 6
  const estate = buildJulyProfitLoss(ingested, { period: 10, commodity: 'karet', estate: '7K01',
    basis: 'cumulative', comparison: 'rkap' })
  assert.equal(estate.comparison[1]?.metric.real, 42)
  assert.equal(estate.profitabilityMatrix[0]?.grossProfitMonthlyTrend?.[6]?.comparison.real, 4)
  assert.equal(estate.profitabilityMatrix[0]?.grossProfitYtdTrend?.[6]?.comparison.real, 28)
  assert.equal(estate.comparison[1]?.metric.rkap, null, 'commodity budget is not distributed to an estate')
  assert.equal(estate.monthly[6]?.leadBudgetCoverage?.hpp?.observedAmount, null)

  source[2]!.records[0]!.grossProfit = null
  const gap = buildJulyProfitLoss(ingested, { period: 10, commodity: 'karet',
    basis: 'cumulative', comparison: 'rkap' })
  assert.equal(gap.profitabilityMatrix[0]?.grossProfitYtdTrend?.[2]?.comparison.real, null,
    'a missing YTD cutoff remains a gap, not zero or a monthly delta')
  assert.equal(gap.profitabilityMatrix[0]?.grossProfitYtdTrend?.[2]?.comparison.rkap, 12)
  source[2]!.records[0]!.grossProfit = 12

  for (const cutoff of source) cutoff.records[0]!.operatingProfit = null
  const detailOperating = buildJulyProfitLoss(ingested, { period: 10, commodity: 'karet',
    basis: 'cumulative', comparison: 'rkap' })
  assert.equal(detailOperating.monthly[6]?.summaryValues.operatingProfit.real, 7)
  assert.equal(detailOperating.monthly[6]?.leadCoverage?.operatingProfit?.source, 'EVA_DETAIL')

  const detail = evaData.detailByCommodity.get('karet')!
  detail.records.push({ ...detail.records[0]!, estateCode: '7K02', estateName: 'Second Estate' })
  const partial = buildJulyProfitLoss(ingested, { period: 10, commodity: 'karet',
    basis: 'cumulative', comparison: 'rkap' })
  assert.equal(partial.monthly[6]?.summaryValues.hpp?.real, 42, 'observed REAL remains visible')
  assert.equal(partial.monthly[6]?.summaryValues.hpp?.rkap, 42, 'observed RKAP remains visible')
  assert.equal(partial.monthly[6]?.summaryValues.hpp?.status, 'partial')
  assert.equal(partial.monthly[6]?.summaryValues.hpp?.variance, 0, 'observed values remain comparable in the visual')
  assert.equal(partial.monthly[6]?.summaryValues.hpp?.achievementPercent, 100)
  assert.ok(partial.sourceWarnings.some((warning) => warning.includes('hpp REAL SD Juli: 1/2')),
    'the incomplete estate population is explained in Catatan cakupan sumber')
  assert.deepEqual(partial.monthly[6]?.leadCoverage?.hpp, {
    observed: 1, expected: 2, partialAmount: 42, source: 'REAL SD', cohortKey: 'karet/7K01',
  })
})

test('Profit RKAP YTD returns complete, partial, and unavailable observed sums with coverage', () => {
  const plans = new Map<FinanceCommodity, Record<number, number | null>>(
    FINANCE_COMMODITY_LIST.map(({ id }) => [id, { 1: 100, 2: -25, 3: 0 }]),
  )
  assert.deepEqual(getProfitRkapYtd(plans, 2, 'all'), {
    value: 450, status: 'complete', coverage: { observed: 12, expected: 12, commoditiesObserved: 6, commoditiesExpected: 6 },
  })
  assert.deepEqual(getProfitRkapYtd(plans, 3, 'karet'), {
    value: 75, status: 'complete', coverage: { observed: 3, expected: 3, commoditiesObserved: 1, commoditiesExpected: 1 },
  })
  plans.get('arabika')![1] = null
  plans.get('edelweis')![1] = null
  assert.deepEqual(getProfitRkapYtd(plans, 1, 'all'), {
    value: 400, status: 'partial', coverage: { observed: 4, expected: 6, commoditiesObserved: 4, commoditiesExpected: 6 },
  })
  assert.deepEqual(getProfitRkapYtd(plans, 2, 'all'), {
    value: 250, status: 'partial', coverage: { observed: 10, expected: 12, commoditiesObserved: 6, commoditiesExpected: 6 },
  })
  assert.deepEqual(getProfitRkapYtd(undefined, 2, 'all'), {
    value: null, status: 'unavailable', coverage: { observed: 0, expected: 12, commoditiesObserved: 0, commoditiesExpected: 6 },
  })
  plans.get('karet')![1] = 0
  assert.equal(getProfitRkapYtd(plans, 1, 'karet').status, 'complete')
  assert.equal(getProfitRkapYtd(plans, 1, 'karet').value, 0)
})

test('Partial profit comparisons use only budgeted commodity-month REAL and preserve cost favorability', () => {
  const plans = new Map<FinanceCommodity, Record<number, number | null>>([
    ['karet', { 1: 100, 2: null }], ['teh', { 1: null, 2: 200 }],
  ])
  const cutoffs = [
    { month: 1, commodity: 'karet', value: 150 }, { month: 2, commodity: 'karet', value: 350 },
    { month: 1, commodity: 'teh', value: 50 }, { month: 2, commodity: 'teh', value: 170 },
  ].map(({ month, commodity, value }) => ({
    month, commodity: commodity as FinanceCommodity, sourceSheet: 'TEST', status: 'complete' as const,
    records: [{ estateCode: commodity, estateName: commodity, grossProfit: value, profitBeforeTax: value, areaHa: null }],
  }))
  const matched = getMatchedProfitRealYtd(plans, cutoffs, 2, 'all', 'grossProfit')
  assert.equal(matched, 270)
  assert.deepEqual(buildFinanceMonthlyComparison(520, 300, 'profit', 'partial', matched), {
    matchedReal: 270, variance: -30, achievementPercent: 90, favorability: 'unfavorable', basis: 'matched',
  })
  assert.equal(getMatchedProfitRealYtd(plans, cutoffs.filter((item) => !(item.commodity === 'teh' && item.month === 1)), 2, 'all', 'grossProfit'), null)
  assert.equal(buildFinanceMonthlyComparison(520, 300, 'profit', 'partial', null).variance, null)
  assert.equal(buildFinanceMonthlyComparison(120, 100, 'profit').favorability, 'favorable')
  assert.equal(buildFinanceMonthlyComparison(120, 100, 'cost').favorability, 'unfavorable')
  assert.equal(buildFinanceMonthlyComparison(80, 100, 'cost').favorability, 'favorable')
  assert.equal(buildFinanceMonthlyComparison(100, 100, 'cost').favorability, 'neutral')
  assert.equal(buildFinanceMonthlyComparison(-20, -10, 'profit').achievementPercent, null)
  assert.equal(buildFinanceMonthlyComparison(20, 0, 'profit').achievementPercent, null)
  assert.equal(buildFinanceMonthlyComparison(20, null, 'profit').basis, 'unavailable')
})

test('Finance Summary selects REAL SD for a discrepant cutoff and retains matching detail cutoffs', async () => {
  clearFinanceCache()
  const sheets = ['KARET', 'TEH', 'KOPI ROB', 'KOPI ARB', 'KK EDL', 'KK BLK']
  const headings = ['Karet', 'Teh', 'Robusta', 'Arabika', 'Edelweis', 'Bulk']
  const detailGrids = Object.fromEntries(sheets.map((sheet, index) => {
    const grid: unknown[][] = Array.from({ length: 40 }, () => [])
    for (const month of [1, 2]) {
      const start = (month - 1) * 20
      grid[start + 2] = ['', '', '', `Estate ${index + 1}`]
      grid[start + 3] = ['', '', '', `7K0${index + 1}`]
      grid[start + 4] = ['', '', '', 'REAL']
      grid[start + 9] = ['', '', 'LABA KOTOR', 1_000]
      grid[start + 16] = ['', '', 'LABA SEBELUM PPh', 500]
    }
    return [sheet, grid]
  })) as Record<string, unknown[][]>
  const ledger: unknown[][] = Array.from({ length: 280 }, () => [])
  for (let estate = 0; estate < 7; estate++) {
    const start = estate * 40
    ledger[start] = ['', `Kebun Estate ${estate + 1}`, estate === 6 ? '7K07' : `7K0${estate + 1}`]
    ledger[start + 7] = ['', '', '', 'Penjualan Bersih']
    ledger[start + 16] = ['', '', '', 'Beban Pokok Penjualan']
    ledger[start + 36] = ['', '', '', 'Laba Sebelum Pajak']
    for (let commodity = 0; commodity < 6; commodity++) {
      for (const month of [1, 2]) {
        const col = 5 + commodity * 15 + month - 1
        ledger[start + 1]![col] = month
        ledger[start + 2]![col] = headings[commodity]
        ledger[start + 7]![col] = commodity === estate ? 2_000 : 0
        ledger[start + 16]![col] = commodity === estate ? 1_000 : 0
        ledger[start + 36]![col] = commodity === estate ? 500 : 0
      }
    }
  }
  // An allocation absent from the Robusta detail tab changes January only.
  ledger[6 * 40 + 16]![35] = 9_498_500
  ledger[6 * 40 + 36]![35] = -9_498_500
  const config: FinanceGoogleSourceConfig = {
    evaSpreadsheetId: 'valid_eva_id_1234567890', lm13SpreadsheetId: 'valid_lm13_id_1234567890',
    evaSheets: [...sheets.map((sheet) => ({ workbook: 'eva' as const, sheetName: sheet, range: 'A1:DL40', qualifiedRange: `'${sheet}'!A1:DL40` })),
      { workbook: 'eva', sheetName: 'REAL SD', range: 'A1:DL280', qualifiedRange: "'REAL SD'!A1:DL280" }],
    lm13Sheets: [], allSources: [],
  }
  const response = await getFinanceSummaryDashboard(
    { config, accessTokenProvider: async () => 'test_token', mockReader: {
      readSheetValues: async (_id, range) => ({ range, majorDimension: 'ROWS', values: range.includes('REAL SD') ? ledger : detailGrids[sheets.find((sheet) => range.includes(sheet)) ?? ''] ?? [] }),
    } },
    { period: 2, commodity: 'all', basis: 'cumulative', comparison: 'rkap' }, 'req_real_sd_choice',
  )
  const [january, february] = response.data.payload.monthlyTrends
  assert.equal(january?.grossProfitReal, 6_000_000 - 9_498_500_000)
  assert.equal(january?.profitBeforeTaxReal, 3_000_000 - 9_498_500_000)
  assert.deepEqual(january?.profitSourceSheets, ['REAL SD'])
  assert.equal(response.data.payload.profitComposition.totalReal, 6_000_000)
  assert.deepEqual(response.data.payload.profitComposition.sourceSheets, ['REAL SD'])
  assert.match(january?.profitSourceWarnings.join(' ') ?? '', /alokasi tambahan/)
  assert.equal(february?.grossProfitReal, 6_000_000)
  assert.equal(february?.profitBeforeTaxReal, 3_000_000)
  assert.deepEqual(february?.profitSourceSheets, ['REAL SD'])
})

test('Finance Summary ingests August FORMAT EVA as YTD profit and per-Ha without shifting months', async () => {
  clearFinanceCache()
  const names = ['Karet', 'Teh', 'Kopi Robusta', 'Kopi Arabika', 'Kakao Edelweis', 'Kakao Bulk']
  const grid: unknown[][] = [['Agustus']]
  for (const name of names) {
    grid.push([`Laba Rugi Komoditi ${name} per Kebun`])
    grid.push(['No', 'Kebun', 'Luas TM (ha)', 'Laba Rugi sd. Agustus 2026 (Rp. 000)'])
    grid.push(['', '', '', 'L/R Kotor', 'L/R Operasional', 'L/R sebelum Pajak'])
    grid.push([1, `${name} Estate`, 10, 1_000, 0, -500])
  }
  const config: FinanceGoogleSourceConfig = {
    evaSpreadsheetId: 'valid_eva_id_1234567890', lm13SpreadsheetId: 'valid_lm13_id_1234567890',
    evaSheets: [{ workbook: 'eva', sheetName: 'FORMAT EVA', range: 'A1:I95', qualifiedRange: "'FORMAT EVA'!A1:I95" }],
    lm13Sheets: [], allSources: [],
  }
  const mockReader: FinanceMockReader = {
    readSheetValues: async (_id, range) => ({ range, majorDimension: 'ROWS', values: grid }),
  }
  const response = await getFinanceSummaryDashboard(
    { config, accessTokenProvider: async () => 'test_token', mockReader },
    { period: 10, commodity: 'all', basis: 'cumulative', comparison: 'rkap' }, 'req_august',
  )
  assert.equal(response.meta.reportingPeriod.month, 10)
  assert.equal(response.data.payload.profitLoss.effectivePeriod?.month, 7)
  const months = response.data.payload.monthlyTrends
  assert.deepEqual(months.map((item) => item.month), Array.from({ length: 12 }, (_, index) => index + 1))
  assert.equal(months[7]?.grossProfitReal, 6_000_000)
  assert.equal(response.data.payload.profitComposition.totalReal, null, 'October must not inherit the August snapshot')
  assert.equal(months[7]?.profitBeforeTaxReal, -3_000_000)
  assert.equal(months[7]?.grossProfitPerHaReal, 100_000)
  assert.equal(months[7]?.profitBeforeTaxPerHaReal, -50_000)
  assert.deepEqual(months[7]?.profitSourceSheets, ['FORMAT EVA'])
  assert.equal(months[6]?.grossProfitReal, null)
  assert.equal(months[8]?.grossProfitReal, null)
  assert.equal(months[7]?.netSales, null)
})

test('Finance Summary serializes cumulative REAL profit and per-Ha trends without RKAP substitution', () => {
  const commodities = ['karet', 'teh', 'robusta', 'arabika', 'edelweis', 'bulk'] as const
  const data = buildFinanceSummaryData({
    lm13Records: [], evaData: combineEvaData(), retrievedAt: '2026-11-11T00:00:00.000Z',
    evaProfitCutoffs: commodities.map((commodity, index) => ({
      month: 9, commodity, sourceSheet: 'FORMAT EVA SEPT', status: 'complete' as const,
      records: [{ estateCode: `7K${index}`, estateName: `Estate ${index}`, grossProfit: 1_000_000_000, profitBeforeTax: -200_000_000, areaHa: 100 }],
    })),
  }, { period: 9, commodity: 'all', basis: 'monthly', comparison: 'rkap' })
  assert.equal(data.monthlyTrends[8]?.grossProfitReal, 6_000_000_000)
  assert.equal(data.monthlyTrends[8]?.profitBeforeTaxReal, -1_200_000_000)
  assert.equal(data.monthlyTrends[8]?.grossProfitPerHaReal, 10_000_000)
  assert.equal(data.monthlyTrends[8]?.profitReportingBasis, 'cumulative')
  assert.equal(data.monthlyTrends[9]?.grossProfitReal, null)
  assert.equal(data.monthlyTrends[8]?.netSales, null, 'Prior P&L fields remain independent')
})

test('Gross Profit stays monthly through a REAL SD to EVA transition without borrowing PBT', () => {
  const ytd = [10, 10, 5, 25, 35, 45, 50, 60, 65, 70].map((value) => value * 1_000_000)
  const grossCutoffs = ytd.map((value, index) => ({
    month: index + 1, commodity: 'karet' as const,
    sourceSheet: index < 7 ? 'REAL SD' : index === 7 ? 'FORMAT EVA' : index === 8 ? 'FORMAT EVA SEPT' : 'FORMAT EVA OKT',
    status: 'partial' as const, grossProfitStatus: 'complete' as const,
    records: [{ estateCode: '7K01', estateName: 'Pasewaran', grossProfit: value, profitBeforeTax: null, areaHa: 100 }],
  }))
  const detailCutoffs = [
    { ...grossCutoffs[6]!, sourceSheet: 'KARET', records: [{ ...grossCutoffs[6]!.records[0]!, grossProfit: 49_000_000 }] },
    { ...grossCutoffs[7]!, sourceSheet: 'KARET' },
  ]
  const data = buildFinanceSummaryData({
    lm13Records: [], evaData: combineEvaData(), retrievedAt: '2026-11-19T00:00:00.000Z',
    evaProfitCutoffs: [], evaGrossProfitCutoffs: grossCutoffs, evaDetailProfitCutoffs: detailCutoffs,
  }, { period: 10, commodity: 'karet', basis: 'cumulative', comparison: 'rkap' })
  assert.deepEqual(data.monthlyTrends.slice(0, 10).map((point) => point.grossProfitReal), ytd)
  assert.equal(data.monthlyTrends[9]?.profitBeforeTaxReal, null)
  const points = data.profitComposition.commodities[0]!.estates[0]!.monthlyTrend
  assert.deepEqual(points.map((point) => point.real), [10, 0, -5, 20, 10, 10, 5, 10, 5, 5].map((value) => value * 1_000_000))
  assert.equal(points[7]?.realStatus, 'partial')
  assert.match(points[7]?.realNote ?? '', /Indikatif/)
  assert.equal(points[8]?.realNote, null)
  assert.equal(points.reduce((sum, point) => sum + point.real!, 0), data.profitComposition.commodities[0]!.real)
})

test('Finance Summary does not reuse an August snapshot for September KPIs', () => {
  const snapshot = [
    ['Agustus'],
    ['Laba Rugi'],
    ['No', 'Kebun', 'Luas TM', 'Laba Rugi sd. Agustus', '', '', 'Laba Rugi per Ha'],
    ['', '', '', 'L/R Kotor', 'L/R Operasional', 'L/R sebelum Pajak', 'L/R Kotor', 'L/R Operasional', 'L/R sebelum Pajak'],
    ['1', 'PTPN I REGIONAL 5', 5000, 15000, 8000, 7500, 3, 2, 1],
  ]
  const data = buildFinanceSummaryData(
    { lm13Records: [], evaData: combineEvaData(snapshot), retrievedAt: '2026-11-10T00:00:00.000Z' },
    { period: 9, commodity: 'all', basis: 'cumulative', comparison: 'rkap' },
  )

  assert.strictEqual(data.kpi.operatingProfit.real, null)
  assert.strictEqual(data.kpi.operatingProfit.rkap, null)
})

test('Finance Summary does not infer September from an unlabelled EVA snapshot', () => {
  const snapshot = [
    [''], ['Laba Rugi'], ['No', 'Kebun', 'Luas TM'],
    ['', '', '', 'L/R Kotor', 'L/R Operasional', 'L/R sebelum Pajak'],
    ['1', 'PTPN I REGIONAL 5', 5000, 15000, 8000, 7500],
  ]
  const data = buildFinanceSummaryData(
    { lm13Records: [], evaData: combineEvaData(snapshot), retrievedAt: '2026-11-10T00:00:00.000Z' },
    { period: 9, commodity: 'all', basis: 'cumulative', comparison: 'rkap' },
  )
  assert.strictEqual(data.kpi.operatingProfit.real, null)
})

test('Finance Summary selects the matching EVA snapshot only for cumulative reporting', () => {
  const makeSnapshot = (month: string, operatingProfit: number) => [
    [month],
    ['Laba Rugi'],
    ['No', 'Kebun', 'Luas TM', 'Laba Rugi', '', '', 'RKAP'],
    ['', '', '', 'L/R Kotor', 'L/R Operasional', 'L/R sebelum Pajak', 'L/R Kotor', 'L/R Operasional', 'L/R sebelum Pajak'],
    ['1', 'PTPN I REGIONAL 5', 5000, 15000, operatingProfit, 7500, 14000, operatingProfit - 100, 7000],
  ]
  const august = makeSnapshot('Agustus 2026', 8000)
  const september = makeSnapshot('September 2026', 9000)
  const ingested = {
    lm13Records: [],
    evaData: combineEvaData(september),
    evaSnapshots: {
      8: parseEvaFormatOkSheet(august, 'FORMAT EVA'),
      9: parseEvaFormatOkSheet(september, 'FORMAT EVA OKT'),
    },
    retrievedAt: '2026-11-10T00:00:00.000Z',
  }

  assert.strictEqual(buildFinanceSummaryData(ingested, { period: 8, commodity: 'all', basis: 'cumulative', comparison: 'rkap' }).kpi.operatingProfit.real, 8_000_000_000)
  assert.strictEqual(buildFinanceSummaryData(ingested, { period: 9, commodity: 'all', basis: 'cumulative', comparison: 'rkap' }).kpi.operatingProfit.real, 9_000_000_000)
  assert.strictEqual(buildFinanceSummaryData(ingested, { period: 9, commodity: 'all', basis: 'monthly', comparison: 'rkap' }).kpi.operatingProfit.real, null)
})

test('Finance Summary uses REKAP monthly Net Sales and operating plans', () => {
  const rkapGrid: unknown[][] = [
    ['', '', 'Laba (Rugi) Komoditi KARET'],
    ['KR', 'REKAP', '', '', '', 'Penjualan Bersih', 100, 200],
    ['KR', 'REKAP', '', '', 'Laba (Rugi) Usaha', '', 10, 20],
    ['KR', 'REKAP', 'Laba Kotor', '', 'Laba Kotor', '', 30, 40],
    ['KR', 'REKAP', 'Laba (Rugi) Sebelum Pajak', '', 'Laba (Rugi) Sebelum Pajak', '', -5, 12],
  ]
  const data = buildFinanceSummaryData(
    { lm13Records: [], evaData: combineEvaData(undefined, undefined, rkapGrid), retrievedAt: '2026-11-10T00:00:00.000Z' },
    { period: 2, commodity: 'karet', basis: 'monthly', comparison: 'rkap' },
  )

  assert.strictEqual(data.kpi.netSales.rkap, 200000)
  assert.strictEqual(data.kpi.operatingProfit.rkap, 20000)
  assert.strictEqual(data.kpi.profitBeforeTax.rkap, 12000)
  assert.strictEqual(data.monthlyTrends[1]?.netSalesRkap, 200000)
  assert.strictEqual(data.monthlyTrends[1]?.operatingProfitRkap, 20000)
  assert.strictEqual(data.monthlyTrends[1]?.grossProfitRkap, 70000)
  assert.strictEqual(data.monthlyTrends[1]?.grossProfitRkapStatus, 'complete')
  assert.strictEqual(data.monthlyTrends[1]?.profitBeforeTaxRkap, 7000)
  assert.strictEqual(data.monthlyTrends[1]?.profitBeforeTaxRkapStatus, 'complete')
  assert.strictEqual(data.monthlyTrends[1]?.profitRkapSourceSheet, 'RKAP')
})

test('Finance Summary PBT KPI uses complete EVA RKAP scope and preserves losses and zero', () => {
  const snapshot = (pbt: number | string) => [
    ['Januari 2026'], ['Laba Rugi Komoditi Karet per Kebun'],
    ['No', 'Kebun', 'Luas TM', 'Laba Rugi sd. Januari 2026', '', '', 'Laba Rugi per Ha'],
    ['', '', '', 'L/R Kotor', 'L/R Operasional', 'L/R sebelum Pajak'],
    ['1', 'PTPN I REGIONAL 5', 100, 900, 800, pbt],
  ]
  const names: Record<FinanceCommodity, string> = {
    karet: 'Karet', teh: 'Teh', arabika: 'Kopi Arabika', robusta: 'Kopi Robusta',
    edelweis: 'Kakao Edelweis', bulk: 'Kakao Bulk',
  }
  const plans: unknown[][] = FINANCE_COMMODITY_LIST.flatMap(({ id }) => [
    ['', '', `Laba (Rugi) Komoditi ${names[id]}`],
    ['', 'REKAP', '', '', '', 'Laba (Rugi) Sebelum Pajak', 100],
  ])
  const read = (pbt: number | string, grid = plans) => buildFinanceSummaryData(
    { lm13Records: [], evaData: combineEvaData(snapshot(pbt), undefined, grid), retrievedAt: '2026-11-10T00:00:00.000Z' },
    { period: 1, commodity: 'all', basis: 'cumulative', comparison: 'rkap' },
  ).kpi.profitBeforeTax

  assert.deepEqual([read(-1).real, read(-1).rkap, read(-1).variance], [-1_000_000, 600_000, -1_600_000])
  assert.deepEqual([read(1).real, read(1).rkap, read(1).variance], [1_000_000, 600_000, 400_000])
  assert.deepEqual([read(0).real, read(0).rkap, read(0).variance], [0, 600_000, -600_000])
  assert.deepEqual([read('').real, read('').rkap, read('').variance], [null, 600_000, null])
  const incomplete = read(1, plans.slice(0, -2))
  assert.deepEqual([incomplete.real, incomplete.rkap, incomplete.variance], [1_000_000, null, null])

  const cutoffReal = buildFinanceSummaryData({
    lm13Records: [], evaData: combineEvaData(snapshot(0), undefined, plans),
    evaProfitCutoffs: FINANCE_COMMODITY_LIST.map(({ id }) => ({
      month: 1, commodity: id, sourceSheet: 'REAL SD', status: 'complete' as const,
      records: [{ estateCode: id, estateName: id, grossProfit: 0, profitBeforeTax: 100_000, areaHa: null }],
    })),
    retrievedAt: '2026-11-10T00:00:00.000Z',
  }, { period: 1, commodity: 'all', basis: 'cumulative', comparison: 'rkap' }).kpi.profitBeforeTax
  assert.deepEqual([cutoffReal.real, cutoffReal.rkap, cutoffReal.variance], [600_000, 600_000, 0],
    'validated PBT cutoffs take precedence over a stale zero in the detail or snapshot view')
})

test('Finance API 1: parseFinanceQuery accepts valid queries and applies sensible defaults', () => {
  const defaults = parseFinanceQuery({})
  assert.strictEqual(defaults.period, 11)
  assert.strictEqual(defaults.commodity, 'all')
  assert.strictEqual(defaults.basis, 'cumulative')
  assert.strictEqual(defaults.comparison, 'rkap')
  assert.strictEqual(defaults.estate, 'all')

  const custom = parseFinanceQuery({
    period: '6',
    commodity: 'karet',
    basis: 'monthly',
    comparison: 'none',
    estate: '7k01',
  })
  assert.strictEqual(custom.period, 6)
  assert.strictEqual(custom.commodity, 'karet')
  assert.strictEqual(custom.basis, 'monthly')
  assert.strictEqual(custom.comparison, 'none')
  assert.strictEqual(custom.estate, '7K01')
})

test('Finance dashboard accepts November and rejects December as cutoff or range', () => {
  assert.equal(parseFinanceQuery({ period: '11', rangeEnd: '11' }).rangeEnd, 11)
  for (const query of [{ period: '12' }, { rangeEnd: '12' }, { rangeStart: '12' }]) {
    assert.throws(() => parseFinanceQuery(query), (error: unknown) =>
      error instanceof ProductionApiError && error.code === 'INVALID_QUERY' && error.statusCode === 400)
  }
})

test('Finance API 2: parseFinanceQuery rejects invalid period, commodity, and basis with INVALID_QUERY 400', () => {
  assert.throws(
    () => parseFinanceQuery({ period: '13' }),
    (err: any) => err instanceof ProductionApiError && err.code === 'INVALID_QUERY' && err.statusCode === 400
  )

  assert.throws(
    () => parseFinanceQuery({ commodity: 'kelapa_sawit' }),
    (err: any) => err instanceof ProductionApiError && err.code === 'INVALID_QUERY' && err.statusCode === 400
  )

  assert.throws(
    () => parseFinanceQuery({ basis: 'yearly' }),
    (err: any) => err instanceof ProductionApiError && err.code === 'INVALID_QUERY' && err.statusCode === 400
  )
  assert.throws(
    () => parseFinanceQuery({ estate: '7K01 OR 1=1' }),
    (err: any) => err instanceof ProductionApiError && err.code === 'INVALID_QUERY' && err.statusCode === 400
  )
})

test('Finance API 3: formatFinanceErrorResponse sanitizes errors and never leaks secrets or tokens', () => {
  const secretError = new ProductionApiError(
    'SOURCE_UNAVAILABLE',
    'Failed to fetch https://sheets.googleapis.com/v4/spreadsheets/secret_123456789?token=ya29.secret_token',
    { statusCode: 502, retryable: true }
  )

  const formatted = formatFinanceErrorResponse(secretError, 'req_test_123')
  assert.strictEqual(formatted.apiVersion, 'v1')
  assert.strictEqual(formatted.requestId, 'req_test_123')
  assert.strictEqual(formatted.error.code, 'SOURCE_UNAVAILABLE')
  assert.strictEqual(formatted.error.retryable, true)
})

function createSyntheticFinanceGrids() {
  // Synthetic LM13 grid with both Monthly and Cumulative sections for Pasewaran & Regional 5
  // Cols 2..4: Pasewaran Monthly [REAL, RKAP, %]
  // Cols 5..7: Regional 5 Monthly [REAL, RKAP, %]
  // Col 9: "s.d. Bulan" (separator)
  // Cols 10..12: Pasewaran Cumulative [REAL, RKAP, %]
  // Cols 13..15: Regional 5 Cumulative [REAL, RKAP, %]
  const largeGrid: unknown[][] = Array.from({ length: 450 }, () => Array(20).fill(''))
  largeGrid[0][0] = 'BULAN'
  largeGrid[0][1] = 'BEBAN PRODUKSI'
  largeGrid[0][9] = 's.d. BULAN'

  largeGrid[1][2] = 'PASEWARAN'
  largeGrid[1][5] = 'REGIONAL 5'
  largeGrid[1][10] = 'PASEWARAN'
  largeGrid[1][13] = 'REGIONAL 5'

  largeGrid[2][2] = 'REAL'; largeGrid[2][3] = 'RKAP'; largeGrid[2][4] = '%'
  largeGrid[2][5] = 'REAL'; largeGrid[2][6] = 'RKAP'; largeGrid[2][7] = '%'
  largeGrid[2][10] = 'REAL'; largeGrid[2][11] = 'RKAP'; largeGrid[2][12] = '%'
  largeGrid[2][13] = 'REAL'; largeGrid[2][14] = 'RKAP'; largeGrid[2][15] = '%'

  // Month 9 (September): block starts at row index (9-1)*40 + 3 = 323
  const m1Start = 3
  largeGrid[m1Start + 25][2] = 1000 // Monthly HPP: 1M IDR after normalization
  largeGrid[m1Start + 25][10] = 9000 // Cumulative HPP: deliberately different from monthly

  const m9Start = (9 - 1) * 40 + 3

  // Pasewaran Monthly (Cols 2..3)
  largeGrid[m9Start + 0][2] = 500 // Areal Ha
  largeGrid[m9Start + 2][2] = 20000 // Dry Production Kg
  largeGrid[m9Start + 12][2] = 60000 // Plant Subtotal (Rp. 60.000 ribu)
  largeGrid[m9Start + 21][2] = 40000 // Proc Subtotal (Rp. 40.000 ribu)
  largeGrid[m9Start + 24][2] = 10000 // Dep Subtotal (Rp. 10.000 ribu)
  largeGrid[m9Start + 25][2] = 110000 // Total Cost (Rp. 110.000 ribu)

  largeGrid[m9Start + 0][3] = 520
  largeGrid[m9Start + 2][3] = 22000
  largeGrid[m9Start + 12][3] = 65000
  largeGrid[m9Start + 21][3] = 42000
  largeGrid[m9Start + 24][3] = 10000
  largeGrid[m9Start + 25][3] = 117000

  // Regional 5 Monthly (Cols 5..6)
  largeGrid[m9Start + 0][5] = 5000
  largeGrid[m9Start + 2][5] = 200000
  largeGrid[m9Start + 12][5] = 600000
  largeGrid[m9Start + 21][5] = 400000
  largeGrid[m9Start + 24][5] = 100000
  largeGrid[m9Start + 25][5] = 1100000

  // Pasewaran Cumulative (Cols 10..11)
  largeGrid[m9Start + 0][10] = 500
  largeGrid[m9Start + 2][10] = 20000
  largeGrid[m9Start + 12][10] = 60000
  largeGrid[m9Start + 21][10] = 40000
  largeGrid[m9Start + 24][10] = 10000
  largeGrid[m9Start + 25][10] = 110000

  largeGrid[m9Start + 0][11] = 520
  largeGrid[m9Start + 2][11] = 22000
  largeGrid[m9Start + 12][11] = 65000
  largeGrid[m9Start + 21][11] = 42000
  largeGrid[m9Start + 24][11] = 10000
  largeGrid[m9Start + 25][11] = 117000

  // Regional 5 Cumulative (Cols 13..14)
  largeGrid[m9Start + 0][13] = 5000
  largeGrid[m9Start + 2][13] = 200000
  largeGrid[m9Start + 12][13] = 600000
  largeGrid[m9Start + 21][13] = 400000
  largeGrid[m9Start + 24][13] = 100000
  largeGrid[m9Start + 25][13] = 1100000

  // Synthetic EVA Format OK grid
  const formatOkGrid: unknown[][] = [
    ['September 2026', '', '', '', '', '', '', '', ''],
    ['Laba Rugi Komoditi Karet per Kebun', '', '', '', '', '', '', '', ''],
    ['No', 'Kebun', 'Luas TM', '', '', '', '', '', ''],
    ['', '', '', 'L/R Kotor', 'L/R Operasional', 'L/R sebelum Pajak', 'L/R Kotor', 'L/R Operasional', 'L/R sebelum Pajak'],
    ['1', 'PASEWARAN', 500, 1500, 800, 750, 1400, 750, 700],
    ['2', 'PTPN I REGIONAL 5', 5000, 15000, 8000, 7500, 14000, 7500, 7000],
  ]

  // Synthetic REAL SD grid
  const realSdGrid: unknown[][] = [
    ['Estate', 'Unit', 'Akun', 'Deskripsi', 'SD Lalu', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'],
    ['PASEWARAN', 'PSW', 'AA', 'Penjualan', 0, 50000, 60000, 55000, 70000, 65000, 80000, 75000, 85000, 90000, 40000, '', ''],
  ]

  // Synthetic RKAP grid
  const rkapGrid: unknown[][] = [
    ['Estate', 'Unit', 'Akun', 'Komoditas', 'Kategori', 'Deskripsi', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des', 'Tahunan'],
    ['PASEWARAN', 'PSW', 'AA', 'Karet', 'Sales', 'Penjualan', 52000, 58000, 60000, 65000, 70000, 75000, 80000, 82000, 88000, 85000, 80000, 78000, 873000],
  ]

  return {
    lm13Grid: largeGrid,
    formatOkGrid,
    realSdGrid,
    rkapGrid,
  }
}

test('Finance estate filter narrows LM13 and EVA before aggregation across both APIs', () => {
  const grids = createSyntheticFinanceGrids()
  const karet = parseLm13Sheet('LM 13 KRT', grids.lm13Grid).records
  const teh = karet.filter((record) => !record.isRegionalConsolidated).map((record) => ({ ...record, commodity: 'teh' as const }))
  const ingested = {
    lm13Records: [...karet, ...teh],
    evaData: combineEvaData(grids.formatOkGrid),
    retrievedAt: '2026-11-17T00:00:00.000Z',
  }
  const params = { period: 9, commodity: 'all' as const, basis: 'cumulative' as const, comparison: 'rkap' as const }
  const regional = buildFinanceSummaryData(ingested, params)
  const selected = buildFinanceSummaryData(ingested, { ...params, estate: '7K01' })
  const selectedCost = buildFinanceCashCostData(ingested, { ...params, estate: '7K01' })
  assert.equal(selected.estateOptions.filter((item) => item.estateCode === '7K01').length, 1)
  assert.deepEqual(selected.estateOptions.find((item) => item.estateCode === '7K01')?.commodities, ['karet', 'teh'])
  assert.equal(selected.kpi.cashCostTotal.real, 200_000_000)
  assert.equal(selectedCost.kpi.totalCashCost.real, selected.kpi.cashCostTotal.real)
  assert.equal(selectedCost.regionalConsolidation, null)
  assert.equal(selected.regionalBenchmark, null)
  assert.ok(regional.kpi.cashCostTotal.real === selected.kpi.cashCostTotal.real,
    'the synthetic source has one estate in two commodities; both must be retained')
  assert.equal(selected.estateFinancialStrip.length, 2)
  assert.equal(selected.commodities.find((item) => item.commodity === 'karet')?.cashCostTotal.real, 100_000_000)
  assert.equal(selected.commodities.find((item) => item.commodity === 'teh')?.cashCostTotal.real, 100_000_000)
  assert.equal(selected.kpi.operatingProfit.real, null, 'a missing second commodity snapshot must not produce a partial estate KPI')
  const karetOnly = buildFinanceSummaryData(ingested, { ...params, estate: '7K01', commodity: 'karet' })
  assert.equal(karetOnly.kpi.grossProfit.real, 1_500_000_000)
  assert.equal(karetOnly.kpi.operatingProfit.real, 800_000_000)
  assert.equal(karetOnly.regionalBenchmark, null)
  assert.equal(buildFinanceSummaryData(ingested, { ...params, estate: '7K01', commodity: 'arabika' }).kpi.cashCostTotal.real, null)
  assert.throws(() => buildFinanceSummaryData(ingested, { ...params, estate: '7K99' }),
    (err: any) => err instanceof ProductionApiError && err.code === 'INVALID_QUERY')
})

test('Arabica LM13 separates the standalone allocation from Kertowono and excludes it from dashboard totals', () => {
  const grid: unknown[][] = Array.from({ length: 405 }, () => Array(26).fill(''))
  grid[0][0] = 'BULAN'
  grid[0][14] = 'SD BULAN'
  for (const [col, label] of [
    [2, 'PANCUR ANGKREK'], [5, 'DEPRE PBK KLJ & BLW'], [6, 'KERTOWONO'], [9, 'REGIONAL 5'],
    [16, 'PANCUR ANGKREK'], [19, 'DEPRE PBK KLJ & BLW/7K16&7K15'],
    [20, 'KERTOWONO/7K27'], [23, 'REGIONAL 5'],
  ] as const) grid[1][col] = label
  for (const col of [2, 6, 9, 16, 20, 23]) {
    grid[2][col] = 'REAL'
    grid[2][col + 1] = 'RKAP'
    grid[2][col + 2] = '% thd RKAP'
  }
  grid[2][5] = 'REAL'
  grid[2][19] = 'REAL'

  const monthlyKertowono = [0, 0, 0, -4_169.999, 86_092.256, 55_317.133,
    31_110.416, 38_791.699, -946.934, -946.934]
  const monthlyRkap = [0, 0, 4_300, 2_658, 28_990, 107_839, 158_962, 43_070, 6_227, 0]
  for (let month = 1; month <= 10; month++) {
    const start = (month - 1) * 40 + 3
    grid[start + 12][6] = monthlyKertowono[month - 1]
    grid[start + 12][7] = monthlyRkap[month - 1]
    grid[start + 21][6] = 0
    grid[start + 21][7] = 0
    grid[start + 2][6] = month === 10 ? '' : 0
    grid[start + 2][7] = month === 10 ? '' : 0
  }
  const october = 9 * 40 + 3
  grid[october + 12][16] = 9_012_264.656
  grid[october + 21][16] = 1_280_662.407
  grid[october + 12][17] = 23_170_980
  grid[october + 21][17] = 1_767_561.5
  grid[october + 12][19] = 0
  grid[october + 21][19] = -16_707.404
  grid[october + 12][20] = 205_247.637
  grid[october + 21][20] = 0
  grid[october + 2][20] = 1_266
  grid[october + 12][21] = 347_059
  grid[october + 21][21] = 4_987
  grid[october + 2][21] = 5_000
  grid[october + 12][23] = 9_217_512.293
  grid[october + 21][23] = 1_263_955.003

  const parsed = parseLm13Sheet('LM 13 ARB', grid)
  assert.deepEqual(parsed.estates.map((item) => item.estateCode),
    ['7K16', 'ALLOC_KLJ_BLW', '7K27', 'REG5'])
  const allocation = parsed.records.find((item) => item.month === 10 && item.isSpecialAllocation)
  assert.equal(allocation?.cumulative.real.cashCost, -16_707_404)
  assert.equal(allocation?.cumulative.rkap.cashCost, null, 'standalone allocation has no RKAP column')
  const kertowono = parsed.records.find((item) => item.month === 10 && item.estateCode === '7K27')
  assert.equal(kertowono?.monthly.real.cashCost, -946_934)
  assert.equal(kertowono?.monthly.rkap.cashCost, 0)
  assert.equal(kertowono?.cumulative.real.cashCost, 205_247_637)
  assert.equal(kertowono?.cumulative.rkap.cashCost, 352_046_000)

  const ingested = {
    lm13Records: parsed.records,
    evaData: combineEvaData(createSyntheticFinanceGrids().formatOkGrid),
    retrievedAt: '2026-11-20T00:00:00.000Z',
  }
  const params = { period: 10, commodity: 'arabika' as const, basis: 'cumulative' as const, comparison: 'rkap' as const }
  const cost = buildFinanceCashCostData(ingested, params)
  const summary = buildFinanceSummaryData(ingested, params)
  assert.deepEqual(cost.estates.map((item) => item.estateCode), ['7K16', '7K27'])
  assert.equal(cost.kpi.totalCashCost.real, 10_498_174_700)
  assert.equal(cost.kpi.totalCashCost.rkap, 25_290_587_500)
  assert.equal(cost.commodities.find((item) => item.commodity === 'arabika')?.cashCostTotal.real, cost.kpi.totalCashCost.real)
  assert.equal(summary.kpi.cashCostTotal.real, cost.kpi.totalCashCost.real)
  assert.equal(summary.monthlyTrends[9]?.cashCostTotal, -946_934)
  assert.equal(cost.regionalConsolidation?.cashCostTotal.real, 10_481_467_296)
  assert.equal(cost.kpi.totalCashCost.real! - cost.regionalConsolidation!.cashCostTotal.real!, 16_707_404)
  assert.equal(cost.estates.find((item) => item.estateCode === '7K27')?.monthlyTrend[9]?.real, -946_934)
  assert.throws(() => buildFinanceCashCostData(ingested, { ...params, estate: 'ALLOC_KLJ_BLW' }),
    (error: any) => error instanceof ProductionApiError && error.code === 'INVALID_QUERY')
})

test('Monthly Profit charts use only a selected estate\'s commodities and verified estate RKAP', () => {
  const grids = createSyntheticFinanceGrids()
  const karet = parseLm13Sheet('LM 13 KRT', grids.lm13Grid).records
  const robusta = karet.map((record) => ({ ...record, commodity: 'robusta' as const }))
  const rkapGrid: unknown[][] = [
    ['', '', 'Laba (Rugi) Komoditi Karet'], ['', '', 'Korporat'],
    ['', 'REKAP', 'Laba Kotor', '', 'Laba Kotor', '', 100, 200],
    ['', 'REKAP', 'Laba (Rugi) Sebelum Pajak', '', 'Laba (Rugi) Sebelum Pajak', '', 50, 75],
    ['', '', 'Laba (Rugi) Komoditi Karet'], ['', '', 'Pasewaran'],
    ['', 'PSW', 'Laba Kotor', '', 'Laba Kotor', '', 100, 200],
    ['', 'PSW', 'Laba (Rugi) Sebelum Pajak', '', 'Laba (Rugi) Sebelum Pajak', '', 50, 75],
    ['', '', 'Laba (Rugi) Komoditi KOPI ROBUSTA'], ['', '', 'Korporat'],
    ['', 'REKAP', 'Laba Kotor', '', 'Laba Kotor', '', -10, 20],
    ['', 'REKAP', 'Laba (Rugi) Sebelum Pajak', '', 'Laba (Rugi) Sebelum Pajak', '', -20, 0],
    ['', '', 'Laba (Rugi) Komoditi KOPI ROBUSTA'], ['', '', 'Pasewaran'],
    ['', 'PSW', 'Laba Kotor', '', 'Laba Kotor', '', -10, 20],
    ['', 'PSW', 'Laba (Rugi) Sebelum Pajak', '', 'Laba (Rugi) Sebelum Pajak', '', -20, 0],
  ]
  const cutoffs = [
    { month: 1, commodity: 'karet' as const, grossProfit: 1_000_000, profitBeforeTax: 500_000, status: 'complete' as const },
    { month: 1, commodity: 'robusta' as const, grossProfit: 200_000, profitBeforeTax: -100_000, status: 'complete' as const },
    { month: 2, commodity: 'karet' as const, grossProfit: 3_000_000, profitBeforeTax: -200_000, status: 'complete' as const },
    { month: 2, commodity: 'robusta' as const, grossProfit: 700_000, profitBeforeTax: 0, status: 'partial' as const },
  ].map((item) => ({
    month: item.month, commodity: item.commodity, status: item.status, sourceSheet: 'REAL SD',
    records: [{ estateCode: '7K01', estateName: 'Pasewaran', grossProfit: item.grossProfit,
      profitBeforeTax: item.profitBeforeTax, areaHa: null }],
  }))
  const ingested = {
    lm13Records: [...karet, ...robusta], evaData: combineEvaData(undefined, undefined, rkapGrid),
    evaProfitCutoffs: cutoffs, evaGrossProfitCutoffs: cutoffs, retrievedAt: '2026-11-20T00:00:00.000Z',
  }
  const params = { period: 2, commodity: 'all' as const, basis: 'cumulative' as const, comparison: 'rkap' as const }
  assert.equal(buildFinanceSummaryData(ingested, params).monthlyTrends[1]?.grossProfitReal, null,
    'Regional view still requires all commodities')
  const selected = buildFinanceSummaryData(ingested, { ...params, estate: '7K01' }).monthlyTrends[1]!
  assert.equal(selected.grossProfitReal, 3_700_000)
  assert.equal(selected.profitBeforeTaxReal, -200_000)
  assert.equal(selected.profitStatus, 'partial')
  assert.equal(selected.grossProfitRkap, 310_000)
  assert.equal(selected.profitBeforeTaxRkap, 105_000)
  assert.equal(selected.grossProfitRkapStatus, 'complete')
  assert.equal(selected.profitBeforeTaxRkapStatus, 'complete')
  assert.equal(selected.profitRkapSourceSheet, 'RKAP')
})

test('Finance estate strip keeps each estate-commodity pair separate and rejects invalid RKAP', () => {
  const grids = createSyntheticFinanceGrids()
  grids.formatOkGrid.push(['Laba Rugi Komoditi Teh per Kebun'])
  grids.formatOkGrid.push(['3', 'PASEWARAN', 500, 500, 200, 150, 450, -50, 100])
  const karet = parseLm13Sheet('LM 13 KRT', grids.lm13Grid).records
  const teh = karet.map((record) => ({ ...record, commodity: 'teh' as const }))
  const ingested = {
    lm13Records: [...karet, ...teh],
    evaData: combineEvaData(grids.formatOkGrid),
    retrievedAt: '2026-11-17T00:00:00.000Z',
  }
  const params = { period: 9, commodity: 'all' as const, basis: 'cumulative' as const, comparison: 'rkap' as const }
  const strip = buildFinanceSummaryData(ingested, params).estateFinancialStrip
  assert.equal(strip.length, 2, 'the same estate in two commodities occupies two rows')
  assert.equal(strip[0]?.estateCode, '7K01')
  assert.deepEqual(strip[0]?.commodities, ['karet'])
  assert.deepEqual(strip[1]?.commodities, ['teh'])
  assert.equal(strip[0]?.cashCost.real, 100_000_000)
  assert.equal(strip[1]?.cashCost.real, 100_000_000)
  assert.equal(strip[0]?.operatingProfit.real, 800_000_000)
  assert.equal(strip[1]?.operatingProfit.real, 200_000_000)
  assert.equal(strip[1]?.operatingProfit.rkap, -50_000_000, 'negative source plan remains available for inspection')
  assert.equal(strip[1]?.operatingProfit.achievementPercent, null)

  const karetOnly = buildFinanceSummaryData(ingested, { ...params, commodity: 'karet' }).estateFinancialStrip[0]
  assert.deepEqual(karetOnly?.commodities, ['karet'])
  assert.equal(karetOnly?.operatingProfit.real, 800_000_000)
  assert.equal(karetOnly?.operatingProfit.rkap, 750_000_000)
  assert.equal(karetOnly?.operatingProfit.achievementPercent, 106.7)
  assert.equal(buildFinanceSummaryData(ingested, { ...params, basis: 'monthly' }).estateFinancialStrip[0]?.operatingProfit.real, null,
    'a cumulative snapshot cannot be presented as monthly profit')
})

test('Finance strip uses only audited snapshot RKAP for each commodity independently', () => {
  const grids = createSyntheticFinanceGrids()
  grids.formatOkGrid[0]![0] = 'September 2026'
  grids.formatOkGrid[2]![6] = 'Laba Rugi per Ha'
  grids.formatOkGrid.push(['Laba Rugi Komoditi Teh per Kebun'])
  grids.formatOkGrid.push(['3', 'PASEWARAN', 500, 500, 200, 150])
  const karet = parseLm13Sheet('LM 13 KRT', grids.lm13Grid).records
  const teh = karet.map((record) => ({ ...record, commodity: 'teh' as const }))
  const audits = new Map<FinanceCommodity, { values: Map<string, number> | null; reason: 'verified' }>([
    ['karet', { values: new Map([['PASEWARAN', 750_000_000]]), reason: 'verified' }],
    ['teh', { values: new Map([['PASEWARAN', 100_000_000]]), reason: 'verified' }],
  ])
  const ingested = {
    lm13Records: [...karet, ...teh],
    evaData: combineEvaData(grids.formatOkGrid),
    operatingRkapAudit: { 9: audits },
    retrievedAt: '2026-11-17T00:00:00.000Z',
  }
  const params = { period: 9, commodity: 'all' as const, basis: 'cumulative' as const, comparison: 'rkap' as const }
  const complete = buildFinanceSummaryData(ingested, params).estateFinancialStrip
  assert.equal(complete.length, 2)
  assert.equal(complete[0]?.operatingProfit.rkap, 750_000_000)
  assert.equal(complete[0]?.operatingProfit.achievementPercent, 106.7)
  assert.equal(complete[1]?.operatingProfit.real, 200_000_000)
  assert.equal(complete[1]?.operatingProfit.rkap, 100_000_000)
  assert.equal(complete[1]?.operatingProfit.achievementPercent, 200)
  audits.delete('teh')
  const partial = buildFinanceSummaryData(ingested, params).estateFinancialStrip
  assert.equal(partial[0]?.operatingProfit.rkap, 750_000_000)
  assert.equal(partial[1]?.operatingProfit.real, 200_000_000)
  assert.equal(partial[1]?.operatingProfit.rkap, null)
  assert.equal(partial[1]?.operatingProfit.achievementPercent, null)
})

test('Finance July strip keeps REAL and RKAP on the matching estate-commodity row', () => {
  const grids = createSyntheticFinanceGrids()
  const karet = parseLm13Sheet('LM 13 KRT', grids.lm13Grid).records
    .filter((record) => record.month === 9 && !record.isRegionalConsolidated)
    .map((record) => ({ ...record, month: 7 }))
  const teh = karet.map((record) => ({ ...record, commodity: 'teh' as const }))
  const detailGrid = (real: number, rkap: number): unknown[][] => {
    const grid: unknown[][] = Array.from({ length: 140 }, () => Array(7).fill(''))
    grid[2]![3] = 'PASEWARAN'
    grid[133]![2] = 'LABA OPERASI'
    grid[133]![3] = real
    grid[133]![4] = rkap
    return grid
  }
  const ingested = {
    lm13Records: [...karet, ...teh],
    evaData: combineEvaData(undefined, undefined, undefined, {
      KARET: detailGrid(1_000, 800),
      TEH: detailGrid(500, 400),
    }),
    retrievedAt: '2026-11-17T00:00:00.000Z',
  }
  const rows = buildFinanceSummaryData(ingested, {
    period: 7, commodity: 'all', basis: 'cumulative', comparison: 'rkap',
  }).estateFinancialStrip
  assert.equal(rows.length, 2)
  assert.deepEqual(rows.map((row) => row.commodities), [['karet'], ['teh']])
  assert.deepEqual(rows.map((row) => row.operatingProfit.real), [1_000_000, 500_000])
  assert.deepEqual(rows.map((row) => row.operatingProfit.rkap), [800_000, 400_000])
  assert.deepEqual(rows.map((row) => row.operatingProfit.achievementPercent), [125, 125])
})

test('Finance API ingests independently reconciled estate operating RKAP for a snapshot month', async () => {
  clearFinanceCache()
  const grids = createSyntheticFinanceGrids()
  grids.formatOkGrid[2]![6] = 'Laba Rugi per Ha'
  const detail: unknown[][] = Array.from({ length: 180 }, () => Array(7).fill(''))
  detail[2]![3] = 'PASEWARAN'
  detail[3]![3] = '7K01'
  detail[162]![3] = 'PASEWARAN'
  detail[163]![3] = '7K01'
  detail[164]![4] = 'RKAP'
  detail[173]![2] = 'LABA OPERASI'
  detail[173]![4] = 700_000
  const rekap: unknown[][] = [
    ['', '', 'Laba (Rugi) Komoditi KARET'],
    ['', 'REKAP', '', '', 'Laba (Rugi) Usaha', '', 0, 0, 0, 0, 0, 0, 0, 0, 700_000],
  ]
  const config: FinanceGoogleSourceConfig = {
    evaSpreadsheetId: 'eva_test_1234567890', lm13SpreadsheetId: 'lm13_test_1234567890',
    evaSheets: [
      { workbook: 'eva', sheetName: 'FORMAT EVA SEPT', range: 'A1:I95', qualifiedRange: "'FORMAT EVA SEPT'!A1:I95" },
      { workbook: 'eva', sheetName: 'RKAP', range: 'A1:S10', qualifiedRange: "'RKAP'!A1:S10" },
      { workbook: 'eva', sheetName: 'KARET', range: 'A1:G180', qualifiedRange: "'KARET'!A1:G180" },
    ],
    lm13Sheets: [{ workbook: 'lm13', sheetName: 'LM 13 KRT', range: 'A1:CX485', qualifiedRange: "'LM 13 KRT'!A1:CX485" }],
    allSources: [],
  }
  const reader: FinanceMockReader = { readSheetValues: async (_id, range) => ({
    range, majorDimension: 'ROWS', values: range.includes('FORMAT EVA SEPT') ? grids.formatOkGrid
      : range.includes('RKAP') ? rekap : range.includes("'KARET'") ? detail : grids.lm13Grid,
  }) }
  const response = await getFinanceSummaryDashboard(
    { config, accessTokenProvider: async () => 'test_token', mockReader: reader },
    { period: 9, commodity: 'karet', basis: 'cumulative', comparison: 'rkap' }, 'req_audit_01',
  )
  const row = response.data.payload.estateFinancialStrip[0]!
  assert.deepEqual(row.commodities, ['karet'])
  assert.equal(row.operatingProfit.real, 800_000_000)
  assert.equal(row.operatingProfit.rkap, 700_000_000)
  assert.equal(row.operatingProfit.achievementPercent, 114.3)
})

test('Finance API 4: getFinanceSummaryDashboard returns canonical envelope and accurate KPI calculations', async () => {
  clearFinanceCache()
  const grids = createSyntheticFinanceGrids()

  const mockReader: FinanceMockReader = {
    readSheetValues: async (_spreadsheetId, range) => {
      if (range.includes('FORMAT EVA OKT')) return { range, majorDimension: 'ROWS', values: grids.formatOkGrid }
      if (range.includes('REAL SD')) return { range, majorDimension: 'ROWS', values: grids.realSdGrid }
      if (range.includes('RKAP')) return { range, majorDimension: 'ROWS', values: grids.rkapGrid }
      // LM 13 KRT returns full data, others empty
      if (range.includes('LM 13 KRT')) return { range, majorDimension: 'ROWS', values: grids.lm13Grid }
      return { range, majorDimension: 'ROWS', values: [] }
    },
  }

  const dummyConfig: FinanceGoogleSourceConfig = {
    evaSpreadsheetId: 'valid_eva_id_1234567890',
    lm13SpreadsheetId: 'valid_lm13_id_1234567890',
    evaSheets: [
      { workbook: 'eva', sheetName: 'FORMAT EVA OKT', range: 'A1:I50', qualifiedRange: "'FORMAT EVA OKT'!A1:I50" },
      { workbook: 'eva', sheetName: 'REAL SD', range: 'A1:Q20', qualifiedRange: "'REAL SD'!A1:Q20" },
      { workbook: 'eva', sheetName: 'RKAP', range: 'A1:S20', qualifiedRange: "'RKAP'!A1:S20" },
    ],
    lm13Sheets: [
      { workbook: 'lm13', sheetName: 'LM 13 KRT', range: 'A1:CX485', qualifiedRange: "'LM 13 KRT'!A1:CX485" },
      { workbook: 'lm13', sheetName: 'LM 13 TEH', range: 'A1:X485', qualifiedRange: "'LM 13 TEH'!A1:X485" },
      { workbook: 'lm13', sheetName: 'LM 13 ARB', range: 'A1:Z485', qualifiedRange: "'LM 13 ARB'!A1:Z485" },
      { workbook: 'lm13', sheetName: 'LM 13 ROB', range: 'A1:AO485', qualifiedRange: "'LM 13 ROB'!A1:AO485" },
      { workbook: 'lm13', sheetName: 'LM 13 EDEL', range: 'A1:Q485', qualifiedRange: "'LM 13 EDEL'!A1:Q485" },
      { workbook: 'lm13', sheetName: 'LM 13 BULK', range: 'A1:R485', qualifiedRange: "'LM 13 BULK'!A1:R485" },
    ],
    allSources: [],
  }

  const dummyTokenProvider = async () => 'test_token'

  const res = await getFinanceSummaryDashboard(
    { config: dummyConfig, accessTokenProvider: dummyTokenProvider, mockReader },
    { period: 9, commodity: 'karet', basis: 'cumulative', comparison: 'rkap' },
    'req_test_sum_01'
  )

  assert.strictEqual(res.apiVersion, 'v1')
  assert.strictEqual(res.requestId, 'req_test_sum_01')
  assert.strictEqual(res.data.source.connectionStatus, 'available')

  // Check KPI metrics
  const payload = res.data.payload
  assert.ok(payload.kpi)
  assert.equal(payload.estateFinancialStrip.length, 1)
  assert.equal(payload.estateFinancialStrip[0]?.cashCost.real, 100_000_000)
  // Cash Cost Total = 60M + 40M = 100M
  assert.strictEqual(payload.kpi.cashCostTotal.real, 100000000)
  assert.strictEqual(payload.estateFinancialStrip[0]?.operatingProfit.real, 800_000_000)
  // Dry Production = 20,000 Kg
  assert.strictEqual(payload.kpi.dryProductionKg.real, 20000)
  // Cash Cost per Kg = 100M / 20,000 = 5,000 Rp/Kg
  assert.strictEqual(payload.kpi.cashCostPerKg.real, 5000)

  // Net Sales REAL cumulative Jan..Sep: 50+60+55+70+65+80+75+85+90 = 630M
  assert.strictEqual(payload.kpi.netSales.real, 630000000)

  // 6 Commodities present
  assert.strictEqual(payload.commodities.length, 6)

  // 12 Monthly Trends present
  assert.strictEqual(payload.monthlyTrends.length, 12)
  assert.strictEqual(payload.monthlyTrends[8]?.hppTotal, 110000000)
  assert.strictEqual(payload.monthlyTrends[8]?.hppTotalRkap, 117000000)
  assert.strictEqual(payload.monthlyTrends[0]?.hppTotal, 1000000, 'Monthly chart must not use cumulative HPP values')
})

test('Finance range query rejects windows beyond cut-off and preserves legacy basis requests', () => {
  assert.deepEqual(parseFinanceQuery({ period: '10', rangeStart: '4', rangeEnd: '6' }),
    { period: 10, rangeStart: 4, rangeEnd: 6, commodity: 'all', estate: 'all', basis: 'cumulative', comparison: 'rkap', source: undefined })
  assert.equal(parseFinanceQuery({ period: '10', basis: 'monthly' }).rangeStart, undefined)
  for (const input of [{ period: '6', rangeStart: '4', rangeEnd: '7' },
    { period: '10', rangeStart: '7', rangeEnd: '3' }, { period: '10', rangeStart: '1.5' }]) {
    assert.throws(() => parseFinanceQuery(input), (error: unknown) => error instanceof ProductionApiError && error.code === 'INVALID_QUERY')
  }
})

test('Finance range cash cost uses native monthly flows and keeps a missing month unavailable', async () => {
  clearFinanceCache()
  const grids = createSyntheticFinanceGrids()
  const config: FinanceGoogleSourceConfig = {
    evaSpreadsheetId: 'valid_eva_id_1234567890', lm13SpreadsheetId: 'valid_lm13_id_1234567890',
    evaSheets: [], lm13Sheets: [{ workbook: 'lm13', sheetName: 'LM 13 KRT', range: 'A1:CX485', qualifiedRange: "'LM 13 KRT'!A1:CX485" }], allSources: [],
  }
  const options = { config, accessTokenProvider: async () => 'test_token', mockReader: {
    readSheetValues: async (_id: string, range: string) => ({ range, majorDimension: 'ROWS' as const, values: grids.lm13Grid }),
  } }
  const single = await getFinanceCashCostDashboard(options,
    { period: 10, rangeStart: 9, rangeEnd: 9, commodity: 'karet', basis: 'cumulative', comparison: 'rkap' }, 'req_range_single')
  assert.equal(single.data.payload.kpi.totalCashCost.real, 100_000_000)
  assert.equal(single.data.payload.kpi.cashCostPerKg.real, 5_000)
  assert.deepEqual(single.data.payload.compositionSeries.map((point) => point.month), [9])
  assert.deepEqual(single.data.payload.monthlySeries.map((point) => point.month), [9])
  assert.deepEqual(single.meta.reportingPeriod.analysisRange, { startMonth: 9, endMonth: 9, cutoffMonth: 10 })

  const summary = await getFinanceSummaryDashboard(options,
    { period: 10, rangeStart: 9, rangeEnd: 9, commodity: 'karet', basis: 'cumulative', comparison: 'rkap' }, 'req_range_summary')
  assert.equal(summary.data.payload.kpi.cashCostTotal.real, 100_000_000)
  assert.deepEqual(summary.data.payload.monthlyTrends.map((point) => point.month), [9])
  assert.equal(summary.data.payload.kpi.netSales.real, null)

  const missing = await getFinanceCashCostDashboard(options,
    { period: 10, rangeStart: 8, rangeEnd: 9, commodity: 'karet', basis: 'cumulative', comparison: 'rkap' }, 'req_range_missing')
  assert.equal(missing.data.payload.kpi.totalCashCost.real, null)

  // A source YTD correction must not silently replace the native monthly RKAP flow.
  const augustStart = (8 - 1) * 40 + 3
  grids.lm13Grid[augustStart + 12]![11] = 1_000
  grids.lm13Grid[augustStart + 21]![11] = 2_000
  const adjusted = await getFinanceCashCostDashboard(options,
    { period: 10, rangeStart: 9, rangeEnd: 9, commodity: 'karet', basis: 'cumulative', comparison: 'rkap' }, 'req_range_adjusted')
  assert.equal(adjusted.data.payload.kpi.totalCashCost.rkap, 107_000_000)
  assert.ok(adjusted.data.payload.sourceWarnings?.some((warning) => warning.includes('Cash Cost RKAP') && warning.includes('Rp3.000.000')))
  const adjustedSummary = await getFinanceSummaryDashboard(options,
    { period: 10, rangeStart: 9, rangeEnd: 9, commodity: 'karet', basis: 'cumulative', comparison: 'rkap' }, 'req_range_adjusted_summary')
  assert.ok(adjustedSummary.data.payload.sourceWarnings.some((warning) => warning.includes('Cash Cost RKAP')))
})

test('Finance API 5: getFinanceCashCostDashboard returns hierarchical breakdown, estate breakdown, and isolates Regional 5', async () => {
  clearFinanceCache()
  const grids = createSyntheticFinanceGrids()
  // Add Regional 5 RKAP with a deliberately different production volume.
  const septemberRow = (9 - 1) * 40 + 3
  for (const [offset, value] of [[2, 240_000], [12, 650_000], [21, 420_000], [24, 100_000], [25, 1_170_000]]) {
    grids.lm13Grid[septemberRow + offset]![14] = value
  }


  const mockReader: FinanceMockReader = {
    readSheetValues: async (_spreadsheetId, range) => {
      if (range.includes('FORMAT EVA OKT')) return { range, majorDimension: 'ROWS', values: grids.formatOkGrid }
      if (range.includes('REAL SD')) return { range, majorDimension: 'ROWS', values: grids.realSdGrid }
      if (range.includes('RKAP')) return { range, majorDimension: 'ROWS', values: grids.rkapGrid }
      if (range.includes('LM 13 KRT')) return { range, majorDimension: 'ROWS', values: grids.lm13Grid }
      return { range, majorDimension: 'ROWS', values: [] }
    },
  }

  const dummyConfig: FinanceGoogleSourceConfig = {
    evaSpreadsheetId: 'valid_eva_id_1234567890',
    lm13SpreadsheetId: 'valid_lm13_id_1234567890',
    evaSheets: [
      { workbook: 'eva', sheetName: 'FORMAT EVA OKT', range: 'A1:I50', qualifiedRange: "'FORMAT EVA OKT'!A1:I50" },
      { workbook: 'eva', sheetName: 'REAL SD', range: 'A1:Q20', qualifiedRange: "'REAL SD'!A1:Q20" },
      { workbook: 'eva', sheetName: 'RKAP', range: 'A1:S20', qualifiedRange: "'RKAP'!A1:S20" },
    ],
    lm13Sheets: [
      { workbook: 'lm13', sheetName: 'LM 13 KRT', range: 'A1:CX485', qualifiedRange: "'LM 13 KRT'!A1:CX485" },
      { workbook: 'lm13', sheetName: 'LM 13 TEH', range: 'A1:X485', qualifiedRange: "'LM 13 TEH'!A1:X485" },
      { workbook: 'lm13', sheetName: 'LM 13 ARB', range: 'A1:Z485', qualifiedRange: "'LM 13 ARB'!A1:Z485" },
      { workbook: 'lm13', sheetName: 'LM 13 ROB', range: 'A1:AO485', qualifiedRange: "'LM 13 ROB'!A1:AO485" },
      { workbook: 'lm13', sheetName: 'LM 13 EDEL', range: 'A1:Q485', qualifiedRange: "'LM 13 EDEL'!A1:Q485" },
      { workbook: 'lm13', sheetName: 'LM 13 BULK', range: 'A1:R485', qualifiedRange: "'LM 13 BULK'!A1:R485" },
    ],
    allSources: [],
  }

  const dummyTokenProvider = async () => 'test_token'

  const res = await getFinanceCashCostDashboard(
    { config: dummyConfig, accessTokenProvider: dummyTokenProvider, mockReader },
    { period: 9, commodity: 'karet', basis: 'cumulative', comparison: 'rkap' },
    'req_test_cc_01'
  )

  assert.strictEqual(res.apiVersion, 'v1')
  assert.strictEqual(res.data.source.connectionStatus, 'available')

  const payload = res.data.payload
  // Hierarchical cost breakdown
  assert.strictEqual(payload.costHierarchy.plantCost.subtotal.real, 60000000)
  assert.strictEqual(payload.costHierarchy.processingCost.subtotal.real, 40000000)
  assert.strictEqual(payload.costHierarchy.depreciationCost.subtotal.real, 10000000)
  assert.strictEqual(payload.costHierarchy.cashCost.real, 100000000)
  assert.strictEqual(payload.costHierarchy.totalProductionCost.real, 110000000)
  assert.strictEqual(payload.compositionSeries.length, 9, 'composition stops at selected reporting cutoff')
  assert.strictEqual(payload.compositionSeries[8]?.hierarchy.cashCost.real, 100000000, 'composition uses the month, not cumulative snapshot')
  assert.strictEqual(payload.compositionSeries[8]?.hierarchy.plantCost.items.length, 6)
  assert.strictEqual(payload.compositionSeries[8]?.hierarchy.processingCost.items.length, 6)
  assert.strictEqual(payload.compositionSeries[7]?.hierarchy.cashCost.real, null, 'missing month remains null')

  // Estates breakdown (Pasewaran is the only non-regional estate in synthetic grid)
  assert.strictEqual(payload.estates.length, 1)
  assert.strictEqual(payload.estates[0].estateCode, '7K01')
  assert.strictEqual(payload.estates[0].isRegionalConsolidated, false)
  assert.strictEqual(payload.estates[0].costHierarchy.plantCost.subtotal.real, payload.estates[0].plantCost.real)
  assert.strictEqual(payload.estates[0].costHierarchy.processingCost.subtotal.real, payload.estates[0].processingCost.real)
  assert.strictEqual(payload.estates[0].costHierarchy.plantCost.items.length, 6)
  assert.strictEqual(payload.estates[0].costHierarchy.processingCost.items.length, 6)
  assert.strictEqual(payload.estates[0].costHierarchy.cashCost.real, payload.estates[0].cashCostTotal.real)
  assert.strictEqual(payload.estates[0].monthlyTrend.length, 9)
  assert.deepEqual(payload.estates[0].monthlyTrend[8] && [
    payload.estates[0].monthlyTrend[8].real, payload.estates[0].monthlyTrend[8].rkap,
  ], [100000000, 107000000], 'estate monthly Cash Cost must use LM13 monthly columns')
  assert.strictEqual(payload.estates[0].monthlyTrend[7]?.real, null, 'missing months stay empty')

  // Regional consolidation isolated
  assert.ok(payload.regionalConsolidation)
  assert.strictEqual(payload.regionalConsolidation.estateCode, 'REG5')
  assert.strictEqual(payload.regionalConsolidation.isRegionalConsolidated, true)
  for (const row of [payload.estates[0], payload.regionalConsolidation]) {
    assert.notEqual(row.dryProductionKg.real, row.dryProductionKg.rkap, 'regression fixture must use different volumes')
    assert.equal(row.cashCostPerKg.rkap, Number((row.cashCostTotal.rkap / row.dryProductionKg.rkap).toFixed(1)))
    assert.equal(row.hppPerKg.rkap, Number((row.hppTotal.rkap / row.dryProductionKg.rkap).toFixed(1)))
  }


  // 12-month monthly series
  assert.strictEqual(payload.monthlySeries.length, 12)
})

test('Finance API 6: Summary uses EVA detail sheets for commodity sales and monthly operating profit', async () => {
  clearFinanceCache()
  const detailGrid: unknown[][] = Array.from({ length: 240 }, () => Array(7).fill(''))
  detailGrid[2][3] = 'PASEWARAN'
  for (let month = 1; month <= 12; month++) {
    const start = (month - 1) * 20
    detailGrid[start + 2][3] = 'PASEWARAN'
    detailGrid[start + 3][3] = '7K01'
    detailGrid[start + 4][3] = 'REAL'
    detailGrid[start + 7][0] = 'Penjualan Bersih'
    detailGrid[start + 9][0] = 'LABA KOTOR'
    detailGrid[start + 9][2] = 'LABA KOTOR'
    detailGrid[start + 13][0] = 'LABA OPERASI'
    detailGrid[start + 16][0] = 'LABA SEBELUM PPh'
    detailGrid[start + 16][2] = 'LABA SEBELUM PPh'
    detailGrid[start + 7][3] = month * 100
    detailGrid[start + 7][4] = month * 120
    detailGrid[start + 9][3] = month * 80
    detailGrid[start + 9][4] = month * 90
    detailGrid[start + 13][3] = month * 50
    detailGrid[start + 13][4] = month * 60
    detailGrid[start + 16][3] = month * 40
    detailGrid[start + 16][4] = month * 45
  }
  detailGrid[8 * 20 + 7][3] = ''
  detailGrid[8 * 20 + 7][4] = ''

  const realSdGrid: unknown[][] = [
    ['Estate', 'Unit', 'Akun', 'Deskripsi'],
    ['PASEWARAN', 'PSW', 'AA', 'Penjualan', '', '', '', '', '', '', '', '', '', 999],
  ]

  const mockReader: FinanceMockReader = {
    readSheetValues: async (_spreadsheetId, range) => ({
      range,
      majorDimension: 'ROWS',
      values: range.includes('KARET') ? detailGrid : range.includes('REAL SD') ? realSdGrid : [],
    }),
  }
  const config: FinanceGoogleSourceConfig = {
    evaSpreadsheetId: 'valid_eva_id_1234567890',
    lm13SpreadsheetId: 'valid_lm13_id_1234567890',
    evaSheets: [
      { workbook: 'eva', sheetName: 'KARET', range: 'A1:BP245', qualifiedRange: "'KARET'!A1:BP245" },
      { workbook: 'eva', sheetName: 'REAL SD', range: 'A1:Q20', qualifiedRange: "'REAL SD'!A1:Q20" },
    ],
    lm13Sheets: [],
    allSources: [],
  }

  const response = await getFinanceSummaryDashboard(
    { config, accessTokenProvider: async () => 'test_token', mockReader },
    { period: 2, commodity: 'karet', basis: 'monthly', comparison: 'rkap' },
    'req_test_detail_01'
  )
  const payload = response.data.payload
  const karet = payload.commodities.find((item) => item.commodity === 'karet')
  assert.equal(karet?.netSales.real, 100000)
  assert.equal(karet?.netSales.rkap, 240000)
  assert.equal(karet?.estates.length, 1)
  assert.equal(karet?.estates[0]?.commodity, 'karet')
  assert.equal(karet?.estates[0]?.estateCode, '7K01')
  assert.equal(karet?.estates[0]?.netSales.real, 100000)
  assert.equal(karet?.estates[0]?.netSales.rkap, 240000)
  assert.equal(payload.monthlyTrends[1]?.netSales, 100000)
  assert.equal(payload.kpi.netSales.real, 100000)
  assert.equal(payload.kpi.netSales.rkap, 240000)
  assert.equal(payload.monthlyTrends[8]?.netSales, null, 'Missing detail must not fall back to a different source value')
  assert.equal(payload.monthlyTrends[1]?.operatingProfit, 50000)
  assert.equal(payload.monthlyTrends[1]?.operatingProfitRkap, 60000)
  assert.equal(payload.financialRatios.grossProfitMargin.real, 80)
  assert.equal(payload.financialRatios.grossProfitMargin.rkap, 37.5)
  assert.equal(payload.financialRatios.grossProfitMargin.deltaPp, 42.5)
  assert.equal(payload.financialRatios.operatingProfitMargin.real, 50)
  assert.equal(payload.financialRatios.operatingProfitMargin.rkap, 25)
  assert.equal(payload.financialRatios.operatingProfitMargin.deltaPp, 25)
  assert.equal(payload.financialRatios.cashCostRevenue.real, null, 'LM13 numerator is absent')
})

test('Finance Summary ratios match LM13 Cash Cost with EVA sales and profit for one reporting scope', () => {
  const grids = createSyntheticFinanceGrids()
  const detail: unknown[][] = Array.from({ length: 180 }, () => Array(7).fill(''))
  detail[2]![3] = 'PASEWARAN'
  for (let month = 1; month < 9; month++) {
    detail[(month - 1) * 20 + 7]![2] = 'Penjualan Bersih'
    detail[(month - 1) * 20 + 7]![4] = 0
  }
  const start = 8 * 20
  for (const [offset, label, real] of [
    [7, 'Penjualan Bersih', 200_000, 250_000],
    [9, 'LABA KOTOR', 100_000, 120_000],
    [13, 'LABA OPERASI', 50_000, 60_000],
  ] as const) {
    detail[start + offset]![2] = label
    detail[start + offset]![3] = real
  }
  const rekap: unknown[][] = [['', '', 'Laba (Rugi) Komoditi KARET']]
  for (const [label, value] of [
    ['Penjualan Bersih', 250_000], ['Laba Kotor', 120_000], ['Laba (Rugi) Usaha', 60_000],
  ] as const) {
    const row = Array(19).fill(0)
    row[1] = 'REKAP'
    row[4] = label
    row[5] = ''
    row[14] = value
    rekap.push(row)
  }
  const ingested = {
    lm13Records: parseLm13Sheet('LM 13 KRT', grids.lm13Grid).records,
    evaData: combineEvaData(undefined, undefined, rekap, { KARET: detail }),
    retrievedAt: '2026-11-17T00:00:00.000Z',
  }
  const ratios = buildFinanceSummaryData(ingested, {
    period: 9, commodity: 'karet', basis: 'cumulative', comparison: 'rkap',
  }).financialRatios
  assert.deepEqual([ratios.cashCostRevenue.real, ratios.cashCostRevenue.rkap, ratios.cashCostRevenue.deltaPp], [50, 42.8, 7.2])
  assert.equal(ratios.cashCostRevenue.favorability, 'unfavorable')
  assert.deepEqual([ratios.grossProfitMargin.real, ratios.grossProfitMargin.rkap, ratios.grossProfitMargin.deltaPp], [50, 48, 2])
  assert.deepEqual([ratios.operatingProfitMargin.real, ratios.operatingProfitMargin.rkap, ratios.operatingProfitMargin.deltaPp], [25, 24, 1])
  assert.equal(ratios.operatingProfitMargin.rkapScope, 'commodity')
  assert.equal(ratios.operatingProfitMargin.comparisonStatus, 'complete')
  assert.equal(ratios.cashCostAbsorption.real, 93.5)
  assert.equal(ratios.cashCostAbsorption.status, 'complete')
})

test('Ratio gauges independently use the latest matched period without mixing monthly and YTD values', () => {
  const grids = createSyntheticFinanceGrids()
  const september = parseLm13Sheet('LM 13 KRT', grids.lm13Grid).records.filter((record) => record.month === 9)
  const october = september.map((record) => ({ ...record, month: 10 }))
  const detail: unknown[][] = Array.from({ length: 200 }, () => Array(7).fill(''))
  detail[2]![3] = 'PASEWARAN'
  for (const [month, sales, gross] of [[8, 120_000, 60_000], [9, 200_000, 100_000]] as const) {
    const start = (month - 1) * 20
    detail[start + 7]![2] = 'Penjualan Bersih'
    detail[start + 7]![3] = sales
    detail[start + 9]![2] = 'LABA KOTOR'
    detail[start + 9]![3] = gross
  }
  // October profit is present, but the matching October Net Sales is absent.
  detail[9 * 20 + 9]![2] = 'LABA KOTOR'
  detail[9 * 20 + 9]![3] = 110_000
  const ingested = {
    lm13Records: [...september, ...october],
    evaData: combineEvaData(undefined, undefined, undefined, { KARET: detail }),
    retrievedAt: '2026-11-17T00:00:00.000Z',
  }
  const ytd = buildFinanceSummaryData(ingested, {
    period: 10, commodity: 'karet', basis: 'cumulative', comparison: 'rkap',
  }).financialRatios
  assert.equal(ytd.cashCostAbsorption.period?.effectiveMonth, 10)
  assert.equal(ytd.cashCostAbsorption.availability?.status, 'current')
  assert.equal(ytd.cashCostRevenue.period?.effectiveMonth, 9)
  assert.equal(ytd.grossProfitMargin.period?.effectiveMonth, 9)
  assert.equal(ytd.cashCostRevenue.availability?.status, 'fallback')
  assert.match(ytd.cashCostRevenue.availability?.reason ?? '', /Oktober: Net Sales REAL EVA/)
  assert.equal(ytd.cashCostRevenue.real, 50)
  assert.equal(ytd.grossProfitMargin.real, 50)
  assert.equal(ytd.cashCostRevenue.rkap, null, 'Missing matching RKAP does not move REAL to an older month')
  assert.equal(ytd.cashCostRevenue.deltaPp, null)
  const current = buildFinanceSummaryData(ingested, {
    period: 9, commodity: 'karet', basis: 'cumulative', comparison: 'rkap',
  }).financialRatios
  assert.equal(current.cashCostRevenue.availability?.status, 'current')
  assert.equal(current.cashCostRevenue.rkap, null)

  const monthly = buildFinanceSummaryData(ingested, {
    period: 10, commodity: 'karet', basis: 'monthly', comparison: 'rkap',
  }).financialRatios
  assert.equal(monthly.cashCostRevenue.period?.effectiveMonth, 9)
  assert.equal(monthly.cashCostRevenue.period?.basis, 'monthly')
  assert.equal(monthly.cashCostRevenue.real, 125, 'September monthly Cash Cost / September monthly Net Sales')
  assert.equal(current.grossProfitMargin.availability?.status, 'current')
  const incompleteRegional = buildFinanceSummaryData(ingested, {
    period: 10, commodity: 'all', basis: 'cumulative', comparison: 'rkap',
  }).financialRatios
  assert.equal(incompleteRegional.cashCostRevenue.real, null, 'One commodity cannot represent six-commodity regional ratio')
  assert.equal(incompleteRegional.cashCostRevenue.period?.effectiveMonth, null)
  assert.match(incompleteRegional.cashCostRevenue.availability?.reason ?? '', /cakupan komoditas REAL 1\/6/)
  assert.equal(buildFinanceSummaryData(ingested, {
    period: 7, commodity: 'teh', basis: 'cumulative', comparison: 'rkap',
  }).financialRatios.grossProfitMargin.period?.effectiveMonth, null, 'Never fall back to another commodity')
})

test('Summary preserves LM13 absorption when every EVA read fails', async () => {
  const grids = createSyntheticFinanceGrids()
  const config: FinanceGoogleSourceConfig = {
    evaSpreadsheetId: 'eva_test_1234567890', lm13SpreadsheetId: 'lm13_test_1234567890',
    evaSheets: [{ workbook: 'eva', sheetName: 'REAL SD', range: 'A1:Q20', qualifiedRange: "'REAL SD'!A1:Q20" }],
    lm13Sheets: [{ workbook: 'lm13', sheetName: 'LM 13 KRT', range: 'A1:CX485', qualifiedRange: "'LM 13 KRT'!A1:CX485" }],
    allSources: [],
  }
  const mockReader: FinanceMockReader = { readSheetValues: async (_id, range) => {
    if (range.includes('REAL SD')) throw new Error('EVA source offline')
    return { range, majorDimension: 'ROWS', values: grids.lm13Grid }
  } }
  const response = await getFinanceSummaryDashboard(
    { config, accessTokenProvider: async () => 'test_token', mockReader },
    { period: 9, commodity: 'karet', basis: 'cumulative', comparison: 'rkap' }, 'req_lm13_only',
  )
  const payload = response.data.payload
  assert.equal(payload.financialRatios.cashCostAbsorption.real, 93.5)
  assert.equal(payload.financialRatios.cashCostRevenue.real, null)
  assert.equal(payload.financialRatios.grossProfitMargin.real, null)
  assert.match(payload.sourceWarnings[0]!, /EVA tidak tersedia/)
  assert.equal(response.meta.reportingPeriod.dataStatus, 'partial')
})

test('Missing October snapshot preserves the available EVA ledger, RKAP and July detail', async () => {
  const grids = createSyntheticFinanceGrids()
  const sheetNames = ['FORMAT EVA OKT', 'REAL SD', 'RKAP', 'KARET'] as const
  const config: FinanceGoogleSourceConfig = {
    evaSpreadsheetId: 'eva_test_1234567890', lm13SpreadsheetId: 'lm13_test_1234567890',
    evaSheets: sheetNames.map(sheetName => ({
      workbook: 'eva', sheetName, range: 'A1:BP245', qualifiedRange: `'${sheetName}'!A1:BP245`,
    })),
    lm13Sheets: [],
    allSources: [],
  }
  const available = new Map([
    ['REAL SD', grids.realSdGrid], ['RKAP', grids.rkapGrid], ['KARET', [
      ...Array.from({ length: 129 }, (_, index) => index === 122 ? ['', '', '', 'Pasewaran']
        : index === 123 ? ['', '', '', '7K01'] : index === 124 ? ['', '', '', 'REAL'] : []),
      ['', '', 'LABA KOTOR', 5],
      ...Array.from({ length: 6 }, () => []),
      ['', '', 'LABA SEBELUM PPH', 3],
    ]],
  ])
  const result = await ingestFinanceSheets({ config, accessTokenProvider: async () => 'test', mockReader: {
    async readSheetValues(_id, range) {
      const values = available.get(range.split("'")[1]!)
      if (!values) throw new Error('missing snapshot')
      return { range, majorDimension: 'ROWS', values }
    },
  } })
  assert.equal(result.diagnostics.evaStatus, 'degraded')
  assert.equal(result.diagnostics.evaSheetsRead, 3)
  assert.match(result.diagnostics.evaReadError!, /FORMAT EVA OKT/)
  assert.ok(result.evaData.realSd)
  assert.ok(result.evaData.rkap)
  assert.ok(result.evaDetailProfitCutoffs?.some(item => item.month === 7 && item.records[0]?.grossProfit === 5000))
})
