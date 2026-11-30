// @ts-nocheck — repository test compilation currently lacks Node ambient types.
import test from 'node:test'
import assert from 'node:assert/strict'
import { profitabilityStraightLine } from '../app/utils/financeProfitabilityVisual.ts'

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
