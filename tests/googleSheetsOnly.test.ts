import test from 'node:test'
import assert from 'node:assert/strict'
import { useDataSource, resetDataSourceToDefault, initDataSourceStore, DEFAULT_SOURCE_ID } from '../app/composables/useDataSource.ts'
import { getDataSource } from '../app/data/sources/index.ts'

test('dashboard sources stay on Sheets even with a retired browser selection', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: { getItem: () => 'development', removeItem() {}, setItem() {} } } })
  try {
    resetDataSourceToDefault()
    initDataSourceStore(true)
    const source = useDataSource()
    assert.equal(DEFAULT_SOURCE_ID, 'google-sheets')
    assert.equal(source.activeSourceId.value, 'google-sheets')
    assert.equal(source.onFarmActiveSourceId.value, 'google-sheets')
    assert.equal(source.setActiveSource('development'), false)
    assert.equal(source.setDomainActiveSource('investment-on-farm', 'development'), false)
    assert.deepEqual(source.availableSources.map(item => item.id), ['google-sheets'])
    assert.equal(getDataSource('development').meta.id, 'google-sheets')
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
    resetDataSourceToDefault()
  }
})
