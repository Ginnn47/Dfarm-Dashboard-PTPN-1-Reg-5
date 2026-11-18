import test from 'node:test'
import assert from 'node:assert/strict'
import type { FinanceEstateFinancialStripItem, FinanceMetricComparison } from '../shared/api/finance.ts'
import { combineFinanceMarqueePeriods } from '../app/utils/financeMarqueePeriods.ts'

const metric = (real: number | null): FinanceMetricComparison => ({
  real, rkap: real === null ? null : 100, variance: real === null ? null : real - 100,
  achievementPercent: real === null ? null : real, status: real === null ? 'unavailable' : 'complete',
})
const row = (commodity: 'karet' | 'robusta', cash: number, profit: number): FinanceEstateFinancialStripItem => ({
  estateCode: '7K01', estateName: 'Pasewaran', commodities: [commodity],
  cashCost: metric(cash), operatingProfit: metric(profit),
})

test('marquee keeps current Cash Cost and matching July operating profit per estate-commodity pair', () => {
  const current = [row('karet', 410, 999), row('robusta', 700, 888)]
  const july = [row('robusta', 300, 22), row('karet', 200, 11)]
  const combined = combineFinanceMarqueePeriods(current, july)!
  assert.deepEqual(combined.map((item) => item.cashCost.real), [410, 700])
  assert.deepEqual(combined.map((item) => item.operatingProfit.real), [11, 22])
  assert.equal(combineFinanceMarqueePeriods(current, null)?.[0]?.operatingProfit.real, null)
  assert.equal(combineFinanceMarqueePeriods(null, july), null)
})
