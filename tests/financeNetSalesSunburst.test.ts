import test from 'node:test'
import assert from 'node:assert/strict'
import type { FinanceCommodity, FinanceCommoditySummaryItem, FinanceMetricComparison, FinanceSummaryData } from '../shared/api/finance.ts'
import { buildNetSalesSunburstModel, formatNetSalesSunburstTooltip, NET_SALES_COLORS } from '../app/utils/netSalesSunburst.ts'

function metric(real: number | null, rkap: number | null = null): FinanceMetricComparison {
  return { real, rkap, variance: real !== null && rkap !== null ? real - rkap : null,
    achievementPercent: real !== null && rkap ? real / rkap * 100 : null,
    status: real === null ? 'unavailable' : 'complete' }
}

function commodity(id: FinanceCommodity, real: number | null, estates: Array<[string, number | null]>, rkap: number | null = null): FinanceCommoditySummaryItem {
  return {
    commodity: id, commodityName: id.toUpperCase(), netSales: metric(real, rkap),
    estates: estates.map(([code, amount]) => ({ commodity: id, estateCode: code, estateName: `Kebun ${code}`, netSales: metric(amount) })),
  } as FinanceCommoditySummaryItem
}

function summary(total: number | null, commodities: FinanceCommoditySummaryItem[]): FinanceSummaryData {
  return { kpi: { netSales: metric(total) }, commodities } as FinanceSummaryData
}

test('Sunburst reconciles API total, six-source-style commodity totals and exact estate totals', () => {
  const data = summary(150, [commodity('karet', 100, [['7K01', 60], ['7K03', 40]], 120), commodity('teh', 50, [['7K31', 50]])])
  const model = buildNetSalesSunburstModel(data)
  assert.equal(model.state, 'ready')
  assert.equal(model.total, 150)
  assert.equal(model.difference, 0)
  assert.equal(model.nodes.length, 2)
  assert.equal(model.nodes[0]?.children?.length, 2)
  assert.equal(model.nodes[0]?.children?.reduce((sum, node) => sum + node.value, 0), model.nodes[0]?.value)
  assert.equal(model.nodes[0]?.children?.[0]?.children, undefined, 'Exactly two business levels')
  assert.equal(model.commodities[0]?.share, 100 / 150 * 100)
  assert.equal(model.commodities[0]?.rkap, 120, 'RKAP remains separate from sector REAL')
  assert.equal(model.nodes[0]?.itemStyle.color, NET_SALES_COLORS.karet)
  assert.notEqual(model.nodes[0]?.children?.[0]?.itemStyle.color, NET_SALES_COLORS.teh)
  assert.notEqual(model.nodes[0]?.children?.[0]?.itemStyle.color, model.nodes[0]?.children?.[1]?.itemStyle.color)
  assert.equal(buildNetSalesSunburstModel(data).nodes[0]?.children?.[0]?.itemStyle.color, model.nodes[0]?.children?.[0]?.itemStyle.color)
})

test('Sunburst stays empty for missing October REAL, preserves valid zero, and never fills from RKAP', () => {
  assert.equal(buildNetSalesSunburstModel(summary(null, [commodity('karet', null, [], 500)])).state, 'unavailable')
  const zero = buildNetSalesSunburstModel(summary(0, [commodity('karet', 0, [['7K01', 0]])]))
  assert.equal(zero.state, 'zero')
  assert.equal(zero.total, 0)
  assert.deepEqual(zero.nodes, [])
})

test('Partial, signed, mismatched, and duplicate records never create misleading sectors', () => {
  assert.equal(buildNetSalesSunburstModel(summary(100, [commodity('karet', 100, [['7K01', 100]]), commodity('teh', null, [])])).state, 'partial')
  assert.equal(buildNetSalesSunburstModel(summary(110, [commodity('karet', 100, [['7K01', 100]])])).state, 'mismatch')
  const signed = buildNetSalesSunburstModel(summary(100, [commodity('karet', 100, [['7K01', 120], ['7K03', -20]])]))
  assert.equal(signed.state, 'signed')
  assert.deepEqual(signed.nodes, [])
  assert.equal(signed.commodities[0]?.estates[1]?.real, -20)
  const duplicate = buildNetSalesSunburstModel(summary(100, [commodity('karet', 100, [['7K01', 60], ['7K01', 40]])]))
  assert.equal(duplicate.state, 'ready')
  assert.equal(duplicate.commodities[0]?.estateCoverage, 'partial')
  assert.deepEqual(duplicate.nodes[0]?.children, [])
  const alias = commodity('karet', 100, [['7K01', 60], ['7K03', 40]])
  alias.estates[1]!.estateName = alias.estates[0]!.estateName
  assert.equal(buildNetSalesSunburstModel(summary(100, [alias])).commodities[0]?.estateCoverage, 'partial')
  const uncovered = buildNetSalesSunburstModel(summary(100, [commodity('karet', 100, [])]))
  assert.equal(uncovered.state, 'ready')
  assert.equal(uncovered.commodities[0]?.estateCoverage, 'unavailable')
  assert.deepEqual(uncovered.nodes[0]?.children, [])
})

test('Global commodity filter uses its selected KPI scope', () => {
  const data = summary(100, [commodity('karet', 100, [['7K01', 100]]), commodity('teh', 50, [['7K31', 50]])])
  assert.equal(buildNetSalesSunburstModel(data, 'all').state, 'mismatch')
  const filtered = buildNetSalesSunburstModel(data, 'karet')
  assert.equal(filtered.state, 'ready')
  assert.deepEqual(filtered.commodities.map((item) => item.id), ['karet'])
})

test('Hover text separates total share, commodity share, and verified RKAP achievement', () => {
  const data = summary(150, [commodity('karet', 100, [['7K01', 60], ['7K03', 40]], 120), commodity('teh', 50, [['7K31', 50]])])
  const model = buildNetSalesSunburstModel(data)
  const commodityTooltip = formatNetSalesSunburstTooltip(model, model.nodes[0]!)
  const estateTooltip = formatNetSalesSunburstTooltip(model, model.nodes[0]!.children![0]!)
  assert.match(commodityTooltip, /Porsi total: 66,67%/)
  assert.match(commodityTooltip, /Capaian RKAP: 83,33%/)
  assert.match(estateTooltip, /Porsi dalam KARET: 60,0%/)
  assert.match(estateTooltip, /Porsi total: 40,0%/)
  assert.doesNotMatch(estateTooltip, /Capaian RKAP/, 'Estate RKAP is not invented')
})
