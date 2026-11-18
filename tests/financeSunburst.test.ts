import test from 'node:test'
import assert from 'node:assert/strict'
import type { FinanceCashCostData, FinanceSummaryData } from '../shared/api/finance.ts'
import { buildFinanceSunburstModel, formatFinanceSunburstTooltip, FINANCE_SUNBURST_COLORS } from '../app/utils/financeSunburst.ts'

const metric = (real: number | null, rkap: number | null = null) => ({
  real, rkap, achievementPercent: real !== null && rkap ? real / rkap * 100 : null,
})
const summary = (total: number | null, profitCommodities: unknown[]) => ({
  profitComposition: {
    month: 6, status: total === null ? 'unavailable' : 'complete', totalReal: total,
    sourceSheets: ['REAL SD'], sourceWarnings: [], commodities: profitCommodities,
  },
}) as FinanceSummaryData
const profitCommodity = (id: 'karet' | 'teh', real: number | null, estates: Array<[string, number | null]>) => ({
  commodity: id, commodityName: id === 'karet' ? 'Karet' : 'Teh', real,
  rkap: null, achievementPercent: null, status: real === null ? 'unavailable' : 'complete',
  estates: estates.map(([code, amount]) => ({ estateCode: code, estateName: `Kebun ${code}`, real: amount,
    rkap: null, achievementPercent: null })),
})

test('Profit Sunburst keeps signed net while drawing positive estate contributions at two levels', () => {
  const data = summary(100, [
    profitCommodity('karet', 80, [['7K01', 100], ['7K02', -20], ['7K03', 0]]),
    profitCommodity('teh', 20, [['7K04', 20]]),
  ])
  const model = buildFinanceSunburstModel('profit', data, null)
  assert.equal(model.state, 'positive')
  assert.equal(model.netTotal, 100)
  assert.equal(model.positiveTotal, 120)
  assert.equal(model.negativeTotal, -20)
  assert.equal(model.difference, 0)
  assert.equal(model.nodes[0]?.value, 100)
  assert.deepEqual(model.nodes[0]?.children?.map((item) => item.value), [100])
  assert.equal(model.nodes[0]?.children?.[0]?.children, undefined)
  assert.equal(model.commodities[0]?.estates.find((item) => item.real === -20)?.real, -20)
  assert.equal(model.commodities[0]?.estates.find((item) => item.real === 0)?.positiveShare, 0)
  assert.match(formatFinanceSunburstTooltip(model, model.nodes[0]!, 'Juni 2026'), /Porsi kontribusi positif: 83,33%/)
  assert.match(formatFinanceSunburstTooltip(model, model.nodes[0]!, 'Juni 2026'), /Total bersih bertanda: Rp 100/)
})

test('Cost Sunburst retains signed allocation outside the estate sectors and respects filter', () => {
  const cost = {
    kpi: { totalCashCost: metric(90) },
    commodities: [
      { commodity: 'karet', commodityName: 'Karet', cashCostTotal: metric(90, 100) },
      { commodity: 'teh', commodityName: 'Teh', cashCostTotal: metric(0) },
    ],
    estates: [
      { commodity: 'karet', estateCode: '7K01', estateName: 'Kebun Satu', cashCostTotal: metric(100, 110) },
      { commodity: 'karet', estateCode: 'ALLOC', estateName: 'Alokasi', cashCostTotal: metric(-10), isSpecialAllocation: true },
      { commodity: 'teh', estateCode: '7K02', estateName: 'Kebun Dua', cashCostTotal: metric(0) },
    ],
  } as FinanceCashCostData
  const model = buildFinanceSunburstModel('cost', summary(null, []), cost, 'karet')
  assert.equal(model.state, 'positive')
  assert.equal(model.netTotal, 90)
  assert.equal(model.nodes.length, 1)
  assert.equal(model.nodes[0]?.children?.length, 1)
  assert.equal(model.commodities[0]?.estates.find((item) => item.isAdjustment)?.real, -10)
  assert.equal(model.nodes[0]?.itemStyle.color, FINANCE_SUNBURST_COLORS.karet)
  assert.match(formatFinanceSunburstTooltip(model, model.nodes[0]!, 'Juni 2026'), /Capaian RKAP: 90,0%/)
})

test('Unavailable, mismatched, duplicate, and zero values never produce false sectors', () => {
  const unavailable = buildFinanceSunburstModel('profit', summary(null, [profitCommodity('karet', null, [])]), null)
  assert.equal(unavailable.state, 'unavailable')
  assert.deepEqual(unavailable.nodes, [])
  const mismatch = buildFinanceSunburstModel('profit', summary(99, [profitCommodity('karet', 100, [['7K01', 100]])]), null)
  assert.equal(mismatch.state, 'mismatch')
  assert.deepEqual(mismatch.nodes, [])
  const duplicate = buildFinanceSunburstModel('profit', summary(100, [profitCommodity('karet', 100, [['7K01', 60], ['7K01', 40]])]), null)
  assert.equal(duplicate.state, 'partial')
  assert.deepEqual(duplicate.nodes, [])
  const zero = buildFinanceSunburstModel('profit', summary(0, [profitCommodity('karet', 0, [['7K01', 0]])]), null)
  assert.equal(zero.state, 'zero')
  assert.deepEqual(zero.nodes, [])
  const cost = { kpi: { totalCashCost: metric(0) }, commodities: [], estates: [] } as FinanceCashCostData
  const future = buildFinanceSunburstModel('cost', summary(null, []), cost, 'all', false)
  assert.equal(future.state, 'unavailable')
  assert.equal(future.netTotal, null)
})
