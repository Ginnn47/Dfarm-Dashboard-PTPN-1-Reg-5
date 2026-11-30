import test from 'node:test'
import assert from 'node:assert/strict'
import { combineEvaData } from '../server/utils/financeEvaMapper.ts'
import { buildFinanceSummaryData } from '../server/utils/financeDashboardService.ts'
import { estateVarianceFavorability, estateVariancePercent, formatSignedVariancePercent } from '../app/utils/financeEstateTrend.ts'

test('estate Gross Profit keeps cumulative differences across sources and detail RKAP', () => {
  const grid: unknown[][] = Array.from({ length: 80 }, () => [])
  grid[2]![3] = 'BANTARAN'
  const realYtd = [1_000, 2_500, 1_500, 1_000]
  const rkapYtd = [900, 2_300, 2_500, 2_800]
  for (let month = 1; month <= 4; month++) {
    const row = (month - 1) * 20 + 9
    grid[row]![2] = 'LABA KOTOR'
    grid[row]![3] = realYtd[month - 1]
    grid[row]![4] = rkapYtd[month - 1]
  }
  const evaData = combineEvaData(undefined, undefined, undefined, { 'KOPI ROB': grid })
  const detail = evaData.detailByCommodity.get('robusta')!
  assert.equal(detail.records.length, 1)
  const estate = detail.records[0]!
  const cutoffs = realYtd.map((amount, index) => ({
    month: index + 1, commodity: 'robusta' as const,
    sourceSheet: index < 2 ? 'KOPI ROB' : 'REAL SD', status: 'complete' as const,
    records: [{ estateCode: estate.estateCode, estateName: estate.estateName,
      grossProfit: amount * 1_000, profitBeforeTax: 0, areaHa: null }],
  }))
  const ingested = { lm13Records: [], evaData, evaProfitCutoffs: cutoffs, retrievedAt: '2026-11-13T00:00:00Z' }
  const params = { period: 2, commodity: 'robusta' as const, basis: 'cumulative' as const, comparison: 'rkap' as const }
  const february = buildFinanceSummaryData(ingested, params).profitComposition.commodities[0]!.estates[0]!
  assert.equal(february.real, 2_500_000, 'KPI remains cumulative YTD')
  assert.equal(february.rkap, 2_300_000)
  assert.deepEqual(february.monthlyTrend.map((point) => [point.real, point.rkap]), [
    [1_000_000, 900_000], [1_500_000, 1_400_000],
  ])

  const april = buildFinanceSummaryData(ingested, { ...params, period: 4 }).profitComposition.commodities[0]!.estates[0]!
  assert.equal(april.real, 1_000_000)
  assert.deepEqual(april.monthlyTrend.map((point) => point.real), [1_000_000, 1_500_000, -1_000_000, -500_000])
  assert.deepEqual(april.monthlyTrend.map((point) => point.rkap), [900_000, 1_400_000, 200_000, 300_000])
  assert.equal(april.monthlyTrend[2]?.realStatus, 'partial', 'unverified source change stays visibly indicative')
  assert.match(april.monthlyTrend[2]?.realNote ?? '', /Indikatif/)
  assert.equal(april.monthlyTrend[3]?.realSource, 'REAL SD')
})

test('October snapshot profile sums validated estate Gross Profit RKAP months from RKAP sheet', () => {
  const grid: unknown[][] = Array.from({ length: 75 }, () => [])
  grid[0] = ['', '', 'Laba (Rugi) Komoditi Karet']
  grid[1] = ['', '', 'Korporat']
  grid[3] = ['', 'REKAP', 'Laba Kotor', '', 'Laba Kotor', '']
  grid[29] = ['', '', 'Laba (Rugi) Komoditi Karet']
  grid[30] = ['', '', 'Glantangan']
  grid[43] = ['', 'GLT', 'Laba Kotor', '', 'Laba Kotor', '']
  for (let month = 1; month <= 10; month++) {
    grid[3]![5 + month] = month * 100
    grid[43]![5 + month] = month * 100
  }
  const cutoffs = [{ month: 10, commodity: 'karet' as const, sourceSheet: 'FORMAT EVA OKT', status: 'complete' as const,
    records: [{ estateCode: '7K19', estateName: 'Glantangan', grossProfit: 36_585_250_679,
      profitBeforeTax: null, areaHa: null }] }]
  const data = buildFinanceSummaryData({
    lm13Records: [], evaData: combineEvaData(undefined, undefined, grid),
    evaGrossProfitCutoffs: cutoffs, retrievedAt: '2026-11-19T00:00:00Z',
  }, { period: 10, commodity: 'karet', basis: 'cumulative', comparison: 'rkap' })
  const commodity = data.profitComposition.commodities[0]!
  const estate = commodity.estates[0]!
  assert.equal(estate.real, 36_585_250_679)
  assert.equal(estate.rkap, 5_500_000)
  assert.equal(commodity.rkap, 5_500_000)
  assert.equal(estate.monthlyTrend[9]?.rkap, 1_000_000)
  assert.equal(estate.monthlyTrend[9]?.rkapSource, 'RKAP')
  assert.equal(estate.achievementPercent, 665_186.4)

  grid[3]![6] = '-'
  grid[43]![6] = '-'
  const partial = buildFinanceSummaryData({
    lm13Records: [], evaData: combineEvaData(undefined, undefined, grid),
    evaGrossProfitCutoffs: cutoffs, retrievedAt: '2026-11-19T00:00:00Z',
  }, { period: 10, commodity: 'karet', basis: 'cumulative', comparison: 'rkap' })
    .profitComposition.commodities[0]!.estates[0]!
  assert.equal(partial.rkap, 5_400_000)
  assert.equal(partial.rkapStatus, 'partial')
  assert.deepEqual(partial.rkapCoverage, { observed: 9, expected: 10 })
  assert.equal(partial.monthlyTrend[0]?.rkap, null)
  assert.equal(partial.achievementPercent, null, 'A partial plan must not be compared with full REAL YTD')
})

test('signed variance respects zero RKAP and opposite profit/cost favorability', () => {
  assert.equal(estateVariancePercent(9_100_000, 8_740_000), (9_100_000 - 8_740_000) / 8_740_000 * 100)
  assert.equal(estateVarianceFavorability(9_100_000, 8_740_000, 'profit'), 'favorable')
  assert.equal(estateVarianceFavorability(9_100_000, 8_740_000, 'cost'), 'unfavorable')
  assert.equal(estateVarianceFavorability(8_000_000, 8_740_000, 'cost'), 'favorable')
  assert.equal(estateVariancePercent(0, 0), null)
  assert.equal(estateVariancePercent(-20, -10), null, 'negative RKAP is not a comparable percentage denominator')
  assert.equal(estateVarianceFavorability(-20, -10, 'profit'), 'unavailable')
  assert.equal(estateVariancePercent(Infinity, 100), null)
  assert.equal(estateVariancePercent(null, 100), null)
  assert.equal(formatSignedVariancePercent(4.12), '+4,12%')
})

test('successive complete EVA snapshots yield monthly REAL only for the same estate catalog', () => {
  const snapshot = (month: number, sourceSheet: string, estateName: string, grossProfit: number) => ({
    month, commodity: 'robusta' as const, sourceSheet, status: 'complete' as const,
    records: [{ estateCode: '7K01', estateName, grossProfit, profitBeforeTax: 0, areaHa: null }],
  })
  const params = { period: 9, commodity: 'robusta' as const, basis: 'cumulative' as const, comparison: 'rkap' as const }
  const base = { lm13Records: [], evaData: combineEvaData(), retrievedAt: '2026-11-13T00:00:00Z' }
  const valid = buildFinanceSummaryData({ ...base, evaProfitCutoffs: [
    snapshot(8, 'FORMAT EVA', 'BANTARAN', 2_000_000),
    snapshot(9, 'FORMAT EVA SEPT', 'BANTARAN', 2_500_000),
  ] }, params).profitComposition.commodities[0]!.estates[0]!
  assert.equal(valid.monthlyTrend[7]?.real, null, 'August has no validated July predecessor')
  assert.equal(valid.monthlyTrend[8]?.real, 500_000)
  const changedCatalog = buildFinanceSummaryData({ ...base, evaProfitCutoffs: [
    snapshot(8, 'FORMAT EVA', 'OTHER ESTATE', 2_000_000),
    snapshot(9, 'FORMAT EVA SEPT', 'BANTARAN', 2_500_000),
  ] }, params).profitComposition.commodities[0]!.estates[0]!
  assert.equal(changedCatalog.monthlyTrend[8]?.real, null)
})
