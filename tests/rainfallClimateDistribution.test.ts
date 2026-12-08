import test from 'node:test'
import assert from 'node:assert/strict'
import { summarizeClimateMonthlyDistribution } from '../shared/rainfall/calculator.ts'

test('climate composition counts each valid estate-year-month before regional averaging', () => {
  const distribution = summarizeClimateMonthlyDistribution([
    { year: 2024, monthlyTotals: [0, 80, 120, null] },
    { year: 2024, monthlyTotals: [200, 40, null, null] },
    { year: 2025, monthlyTotals: [50, 100, 101, null] },
  ])

  assert.deepEqual(distribution.byYear.map(({ year, basah, lembap, kering, totalObserved }) =>
    ({ year, basah, lembap, kering, totalObserved })), [
    { year: 2024, basah: 2, lembap: 1, kering: 2, totalObserved: 5 },
    { year: 2025, basah: 1, lembap: 1, kering: 1, totalObserved: 3 },
  ])
  assert.equal(distribution.byYear[0]?.basahPercent, 40)
  assert.equal(distribution.byMonth[0]?.totalObserved, 3)
  assert.equal(distribution.byMonth[0]?.kering, 2)
  assert.equal(distribution.byMonth.some((bucket) => bucket.month === 4), false)
})

test('climate composition respects already scoped monthly totals and empty scope', () => {
  const distribution = summarizeClimateMonthlyDistribution([
    { year: 2025, monthlyTotals: [null, 0, null, 125] },
  ])
  assert.deepEqual(distribution.byMonth.map(({ month, totalObserved }) => ({ month, totalObserved })), [
    { month: 2, totalObserved: 1 },
    { month: 4, totalObserved: 1 },
  ])
  assert.equal(distribution.byYear[0]?.keringPercent, 50)
  assert.deepEqual(summarizeClimateMonthlyDistribution([]), { byYear: [], byMonth: [] })
})
