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
