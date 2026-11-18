import assert from 'node:assert/strict'
import test from 'node:test'
import { splitCostItemsByContribution } from '../app/utils/financeCostDominance.ts'

test('cost dominance splits against the original subtotal, keeping exactly 3% in the treemap', () => {
  const items = [
    { code: 'large', real: 90 },
    { code: 'boundary', real: 3 },
    { code: 'small', real: 2.9 },
    { code: 'zero', real: 0 },
    { code: 'missing', real: null },
  ]
  const result = splitCostItemsByContribution(items, 100)
  assert.deepEqual(result.treemapItems.map((item) => item.code), ['large', 'boundary'])
  assert.deepEqual(result.smallContributionItems.map((item) => item.code), ['small'])
  assert.equal(result.smallContributionItems[0]?.real, 2.9, 'financial values are not normalized')
  assert.deepEqual(splitCostItemsByContribution([{ code: 'only', real: 2.9 }], 100).treemapItems, [])
  assert.deepEqual(splitCostItemsByContribution(items, null).smallContributionItems, [])
})
