import test from 'node:test'
import assert from 'node:assert/strict'
import type { FinanceCashCostCompositionMonth, FinanceCostDetailItem } from '../shared/api/finance.ts'
import { compositionCoverage, compositionRows, compositionStackLabelTotal, compositionTooltipDetails, compositionTotal, costVariance } from '../app/utils/financeCashCostComposition.ts'

const item = (code: string, real: number | null, rkap: number | null): FinanceCostDetailItem => ({ code, label: code, real, rkap, variance: null, achievementPercent: null, perKgReal: null, perKgRkap: null, status: 'complete' })
function month(): FinanceCashCostCompositionMonth {
  return { month: 7, hierarchy: {
    plantCost: { subtotal: item('PLANT', 30, 25), items: [item('A', 10, 10), item('B', 20, 15)] },
    processingCost: { subtotal: item('PROC', 20, 25), items: [item('C', 5, 10), item('D', 15, 15)] },
    depreciationCost: { subtotal: item('DEP', 9, 9), items: [] },
    cashCost: item('CASH', 50, 50), totalProductionCost: item('HPP', 59, 59),
  } }
}

test('Cash Cost composition uses only the two LM13 group subtotals, with no depreciation', () => {
  const point = month()
  assert.deepEqual(compositionRows(point, 'cash-cost').map((row) => [row.code, row.real, row.rkap]), [['PLANT', 30, 25], ['PROC', 20, 25]])
  assert.equal(compositionTotal(point, 'cash-cost').real, 50)
  assert.equal(compositionCoverage(point, 'cash-cost', 'real'), 'complete')
  assert.equal(compositionCoverage(point, 'plant', 'rkap'), 'complete')
  assert.equal(compositionCoverage(point, 'processing', 'real'), 'complete')
  assert.equal(compositionStackLabelTotal(point, 'cash-cost', 'real'), 50)
  assert.equal(compositionStackLabelTotal(point, 'plant', 'rkap'), 25)
})

test('detail colors follow the six approved component colors in source order', () => {
  const point = month()
  point.hierarchy.plantCost.items = ['A', 'B', 'C', 'D', 'E', 'F'].map((code) => item(code, 1, 1))
  assert.deepEqual(compositionRows(point, 'plant').map((row) => row.color), ['#ef6a00', '#cd001a', '#f2cd00', '#79c300', '#1961ae', '#61007d'])
  assert.deepEqual(compositionRows(point, 'cash-cost').map((row) => row.color), ['#FF6900', '#75BE80'])
})

test('missing, signed, zero, and non-reconciling components stay distinct', () => {
  const point = month()
  point.hierarchy.plantCost.items[0]!.real = null
  assert.equal(compositionCoverage(point, 'plant', 'real'), 'partial')
  assert.equal(compositionStackLabelTotal(point, 'plant', 'real'), null)
  point.hierarchy.plantCost.items[0]!.real = -10
  assert.equal(compositionRows(point, 'plant')[0]?.real, -10)
  assert.equal(compositionCoverage(point, 'plant', 'real'), 'mismatch')
  point.hierarchy.plantCost.subtotal.real = 10
  assert.equal(compositionCoverage(point, 'plant', 'real'), 'complete')
  assert.equal(compositionStackLabelTotal(point, 'plant', 'real'), null, 'signed adjustments cannot use a net-total label above the positive stack')
  point.hierarchy.plantCost.subtotal.rkap = 0
  assert.equal(costVariance(10, 0), null)
  assert.equal(costVariance(0, 10), -100)
  assert.equal(costVariance(12, 10), 20)
  assert.equal(costVariance(-20, -10), null)
  assert.equal(costVariance(Infinity, 10), null)
})

test('tooltip selects the exact component and keeps REAL and RKAP monthly stacks separate', () => {
  const point = month()
  const real = compositionTooltipDetails(point, 'cash-cost', 'real', 'PROC')!
  const rkap = compositionTooltipDetails(point, 'cash-cost', 'rkap', 'PROC')!
  assert.deepEqual([real.selected.value, real.total, real.selected.share, real.others.map((row) => row.code)], [20, 50, 40, ['PLANT']])
  assert.deepEqual([rkap.selected.value, rkap.total, rkap.selected.share, rkap.others.map((row) => row.code)], [25, 50, 50, ['PLANT']])
  assert.deepEqual(compositionTooltipDetails(point, 'plant', 'real', 'A')?.others.map((row) => row.code), ['B'])
  assert.equal(compositionTooltipDetails(point, 'plant', 'real', 'C'), null)
})

test('tooltip sorts at most three other valid components and preserves signed adjustments', () => {
  const point = month()
  point.hierarchy.processingCost.items = [
    item('A', 30, 20), item('B', 15, 10), item('C', -2, -1),
    item('D', 5, 4), item('E', null, 9), item('F', 0, 0),
  ]
  const real = compositionTooltipDetails(point, 'processing', 'real', 'C')!
  assert.equal(real.total, 48)
  assert.equal(real.selected.share, -2 / 48 * 100)
  assert.deepEqual(real.others.map((row) => row.code), ['A', 'B', 'D'])
  assert.equal(real.partial, true)
  const rkap = compositionTooltipDetails(point, 'processing', 'rkap', 'E')!
  assert.equal(rkap.total, 42)
  assert.equal(rkap.partial, false)
  point.hierarchy.processingCost.items = [item('X', -3, null), item('Y', 3, null)]
  assert.equal(compositionTooltipDetails(point, 'processing', 'real', 'X')?.selected.share, null)
  point.hierarchy.processingCost.items = [item('X', 0, null), item('Y', null, null)]
  assert.deepEqual(compositionTooltipDetails(point, 'processing', 'real', 'X')?.others, [])
  assert.equal(compositionTooltipDetails(point, 'processing', 'real', 'X')?.selected.share, null)
})
