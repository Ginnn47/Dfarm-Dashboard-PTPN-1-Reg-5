// @ts-nocheck — repository test compilation currently lacks Node ambient types.
import test from 'node:test'
import assert from 'node:assert/strict'
import { profitabilityStraightLine, selectProfitabilityMatrixRows } from '../app/utils/financeProfitabilityVisual.ts'

test('monthly line preserves sharp rises and falls at observed points', () => {
  const line = profitabilityStraightLine([
    { x: 0, y: 90, month: 1, value: 1 },
    { x: 50, y: 20, month: 2, value: 5 },
    { x: 100, y: 85, month: 3, value: -2 },
  ])
  assert.equal(line, 'M 0 90 L 50 20 L 100 85')
  assert.equal(profitabilityStraightLine([]), '')
  assert.equal(profitabilityStraightLine([{ x: 24, y: 50, month: 1, value: 0 }]), 'M 24 50')
})


test('profitability matrix limits estate identities to the approved commodity pairs', () => {
  const source = (commodity, estateName, extra = {}) => ({
    id: `${commodity}-${estateName}`, kind: 'estate', commodity, estateName, estateCode: '7K09',
    grossProfit: { real: 0, rkap: 5 }, ...extra,
  })
  const input = [source('edelweis', ' Kebun KENDENG  LEMBU '), source('edelweis', 'Bantaran'),
    source('teh', 'Gunung Gambir'), source('robusta', 'Bantaran'), source('arabika', 'Kalisat Jampit'),
    source('arabika', 'Blawan')]
  const rows = selectProfitabilityMatrixRows(input)
  assert.equal(rows.length, 27)
  assert.deepEqual(rows.filter((row) => row.commodity === 'teh').map((row) => row.estateName), ['Kertowono', 'Wonosari'])
  assert.deepEqual(rows.filter((row) => row.commodity === 'edelweis').map((row) => row.estateName), ['Kendeng Lembu'])
  assert.equal(rows.find((row) => row.commodity === 'edelweis')?.grossProfit.real, 0)
  assert.deepEqual(rows.filter((row) => row.commodity === 'arabika').map((row) => row.estateName), ['Pancur Angkrek', 'Kertowono'])
  assert.equal(rows.some((row) => row.estateName === 'Kalisat Jampit'), false)
  assert.deepEqual(selectProfitabilityMatrixRows(input, { selectedCommodity: 'robusta', selectedEstate: '7K09' })
    .map((row) => row.estateName), ['Bantaran'])
})
