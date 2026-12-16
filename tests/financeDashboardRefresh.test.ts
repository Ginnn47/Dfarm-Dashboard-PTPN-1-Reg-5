import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope, ref } from 'vue'
import { DEFAULT_FINANCE_FILTERS, useFinanceDashboard } from '../app/composables/useFinanceDashboard.ts'

test('Finance refresh publishes Summary and Cash Cost together and ignores stale responses', async () => {
  const originalFetch = (globalThis as any).$fetch
  const pending: Array<{ period: string; endpoint: string; resolve: (value: unknown) => void }> = []
  ;(globalThis as any).$fetch = (endpoint: string, options: { query: { period: string } }) =>
    new Promise((resolve) => pending.push({ endpoint, period: options.query.period, resolve }))
  const scope = effectScope()
  try {
    const filters = ref({ ...DEFAULT_FINANCE_FILTERS })
    const dashboard = scope.run(() => useFinanceDashboard(filters))!
    const first = dashboard.refreshDashboard()
    assert.equal(pending.length, 2)
    pending[0]!.resolve({ id: 'summary-old' })
    await Promise.resolve()
    assert.equal(dashboard.summary.value, null, 'one finished request must not publish partial data')

    filters.value = { ...filters.value, period: 9 }
    const second = dashboard.refreshDashboard()
    assert.equal(pending.length, 4)
    pending[2]!.resolve({ id: 'summary-new' })
    pending[3]!.resolve({ id: 'cost-new' })
    assert.equal(await second, true)
    assert.equal((dashboard.summary.value as any).id, 'summary-new')
    assert.equal((dashboard.cashCost.value as any).id, 'cost-new')

    pending[1]!.resolve({ id: 'cost-old' })
    assert.equal(await first, false)
    assert.equal((dashboard.summary.value as any).id, 'summary-new')
    assert.equal((dashboard.cashCost.value as any).id, 'cost-new')
  } finally {
    scope.stop()
    ;(globalThis as any).$fetch = originalFetch
  }
})

test('July Revenue and marquee share one January–July Summary without replacing the November dashboard', async () => {
  const originalFetch = (globalThis as any).$fetch
  const requests: Array<{ endpoint: string; query: Record<string, string> }> = []
  const november = { data: { payload: {} }, meta: { reportingPeriod: { month: 11 } } }
  const july = { data: { payload: { profitComposition: { totalReal: 425 } } }, meta: { reportingPeriod: { month: 7 } } }
  ;(globalThis as any).$fetch = async (endpoint: string, { query }: { query: Record<string, string> }) => {
    requests.push({ endpoint, query })
    return query.period === '7' ? july : november
  }
  const scope = effectScope()
  try {
    const filters = ref({ ...DEFAULT_FINANCE_FILTERS, commodity: 'karet' as const, estate: 'EST01' })
    const dashboard = scope.run(() => useFinanceDashboard(filters))!
    await dashboard.refreshDashboard()
    await dashboard.fetchJulySummary()
    assert.equal(dashboard.summary.value?.meta.reportingPeriod.month, 11)
    assert.equal(dashboard.julySummary.value?.data.payload.profitComposition.totalReal, 425)
    assert.deepEqual(requests[2], {
      endpoint: '/api/v1/dashboard/finance/summary',
      query: { period: '7', rangeStart: '1', rangeEnd: '7', commodity: 'karet', estate: 'EST01', basis: 'cumulative', comparison: 'rkap', source: 'google-sheets' },
    })
    filters.value = { ...filters.value, period: 7, rangeStart: 1, rangeEnd: 7 }
    await dashboard.refreshDashboard()
    await dashboard.fetchJulySummary()
    assert.equal(requests.length, 5)
    assert.equal(dashboard.julySummary.value, dashboard.summary.value)
  } finally {
    scope.stop()
    ;(globalThis as any).$fetch = originalFetch
  }
})
