import test from 'node:test'
import assert from 'node:assert/strict'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { getDataSource } from '../app/data/sources/index.ts'
import { useDevelopmentStore } from '../app/data/development/productionStore.ts'
import { useOnFarmStore } from '../app/data/onfarm/onFarmStore.ts'
import { useLeadMeasureStore } from '../app/data/leadmeasure/leadMeasureStore.ts'
import { useRainfallStore } from '../app/data/rainfall/rainfallStore.ts'
import { useRainfallDashboard } from '../app/composables/useRainfallDashboard.ts'

test('dashboard stores share state within an SSR request and isolate the next request', async () => {
  const render = (mutate: boolean) => renderToString(createSSRApp({
    setup() {
      const source = getDataSource('google-sheets')
      const states = [useDevelopmentStore().isHydrated, useOnFarmStore().isRemoteError,
        useLeadMeasureStore().isError, useRainfallStore().isError]
      assert.equal(source.meta.status, 'not-connected')
      assert.ok(states.every(state => !state.value))
      if (mutate) {
        source.meta.status = 'error'
        for (const state of states) state.value = true
        assert.equal(getDataSource('google-sheets').meta.status, 'error')
        assert.equal(useRainfallStore().isError.value, true)
      }
      return () => h('div')
    },
  }))
  await render(true)
  await render(false)
})

test('Rainfall SSR does not start a remote request', async () => {
  const previous = Reflect.get(globalThis, '$fetch')
  let requests = 0
  Reflect.set(globalThis, '$fetch', async () => { requests++; throw Error('SSR must not fetch') })
  try {
    await renderToString(createSSRApp({
      setup() {
        useRainfallDashboard()
        assert.equal(useRainfallStore().isLoading.value, false)
        return () => h('div')
      },
    }))
    assert.equal(requests, 0)
  } finally {
    if (previous === undefined) Reflect.deleteProperty(globalThis, '$fetch')
    else Reflect.set(globalThis, '$fetch', previous)
  }
})
