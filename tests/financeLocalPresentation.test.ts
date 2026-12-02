import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parse } from '@babel/parser'
import { transformSync } from 'esbuild'
import type { FinanceCostDetailItem, FinanceEstateCashCostItem, FinanceHierarchicalCostBreakdown } from '../shared/api/finance.ts'
import { estateVariancePercent } from '../app/utils/financeEstateTrend.ts'

function localSymbols(file: string, names: string[], args: string[] = [], values: unknown[] = []) {
  const source = readFileSync(new URL(`../app/components/dashboard/finance/${file}`, import.meta.url), 'utf8')
  const script = source.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)?.[1]
  assert.ok(script, `${file} has a TypeScript setup script`)
  const ast = parse(script, { sourceType: 'module', plugins: ['typescript'] })
  const declarations = names.map((name) => {
    const node = ast.program.body.find((statement) => statement.type === 'FunctionDeclaration'
      ? statement.id?.name === name
      : statement.type === 'VariableDeclaration' && statement.declarations.some((item) => item.id.type === 'Identifier' && item.id.name === name))
    if (!node) throw new Error(`${name} does not belong to ${file}`)
    return script.slice(node.start!, node.end!)
  })
  const js = transformSync(declarations.join('\n'), { loader: 'ts', target: 'es2022' }).code
  return new Function(...args, `${js}\nreturn { ${names.join(', ')} }`)(...values) as Record<string, any>
}

test('Cost Dominance component preserves the 3% tile boundary and source order', () => {
  const { splitCostItemsByContribution: split } = localSymbols('FncSummaryCostDominance.vue', ['splitCostItemsByContribution'])
  const items = [
    { code: 'large', real: 90 }, { code: 'boundary', real: 3 }, { code: 'small', real: 2.9 },
    { code: 'zero', real: 0 }, { code: 'missing', real: null },
  ]
  assert.deepEqual(split(items, 100).treemapItems.map((item: { code: string }) => item.code), ['large', 'boundary'])
  assert.deepEqual(split(items, 100).smallContributionItems.map((item: { code: string }) => item.code), ['small'])
  assert.deepEqual(split(items, null).smallContributionItems, [])
})

const item = (code: string, variance: number | null): FinanceCostDetailItem => ({
  code, label: code, real: variance === null ? null : 100 + variance,
  rkap: variance === null ? null : 100, variance,
  achievementPercent: null, perKgReal: null, perKgRkap: null, status: 'complete',
})

test('Cash Cost variance component keeps all comparable plant and processing rows in descending order', () => {
  const hierarchy = {
    plantCost: { subtotal: item('PLANT', 0), items: [30, 20, 10, 0, -10, -20].map((n, i) => item(`P${i}`, n)) },
    processingCost: { subtotal: item('PROCESSING', 0), items: [25, 15, 5, -5, -15, -25].map((n, i) => item(`R${i}`, n)) },
    depreciationCost: { subtotal: item('DEP', 0), items: [item('D0', 1000)] },
    cashCost: item('CASH', 0), totalProductionCost: item('HPP', 0),
  } satisfies FinanceHierarchicalCostBreakdown
  const computed = (callback: () => unknown) => ({ value: callback() })
  const rows = localSymbols('FncCCVarianceChart.vue', ['rows'], ['props', 'computed'], [{ data: { costHierarchy: hierarchy } }, computed]).rows.value
  assert.deepEqual(rows.map((row: FinanceCostDetailItem) => row.variance), [30, 25, 20, 15, 10, 5, 0, -5, -10, -15, -20, -25])
  assert.equal(rows.some((row: FinanceCostDetailItem) => row.code.startsWith('D')), false)
  hierarchy.plantCost.items[0]!.real = null
  const filtered = localSymbols('FncCCVarianceChart.vue', ['rows'], ['props', 'computed'], [{ data: { costHierarchy: hierarchy } }, computed]).rows.value
  assert.equal(filtered.length, 11)
})

test('estate HPP local presentation preserves palette, source shares and comparison edge cases', () => {
  const symbols = localSymbols('FncCCEstateBreakdown.vue', [
    'OCEAN_EARTHY_GLOW', 'HPP_COMMODITY_COLORS', 'DETAIL_COLORS', 'GROUPS',
    'hppCommodityColor', 'estateCostVariancePercent', 'estateHppComposition', 'estateCostBarWidth',
  ], ['estateVariancePercent'], [estateVariancePercent])
  const estate = {
    hppPerKg: { real: 100, rkap: 80 },
    costHierarchy: {
      plantCost: { subtotal: { perKgReal: 60, perKgRkap: 40 } },
      processingCost: { subtotal: { perKgReal: 30, perKgRkap: 25 } },
      depreciationCost: { subtotal: { perKgReal: 10, perKgRkap: 15 } },
    },
  } as FinanceEstateCashCostItem
  assert.equal(symbols.hppCommodityColor('karet'), '#B9E9EB')
  assert.equal(symbols.hppCommodityColor('unknown'), '#F2E8CF')
  assert.equal(new Set(symbols.DETAIL_COLORS).size, 6)
  assert.deepEqual(symbols.estateHppComposition(estate, 'real').map((row: { share: number }) => row.share), [60, 30, 10])
  assert.deepEqual(symbols.estateHppComposition(estate, 'rkap').map((row: { share: number }) => row.share), [50, 31.25, 18.75])
  estate.costHierarchy.processingCost.subtotal.perKgReal = null
  assert.ok(symbols.estateHppComposition(estate, 'real').every((row: { share: number | null }) => row.share === null))
  assert.equal(symbols.estateCostVariancePercent(0, 100), -100)
  assert.equal(symbols.estateCostVariancePercent(-5, -10), null)
  assert.equal(symbols.estateCostVariancePercent(null, 100), null)
  assert.equal(symbols.estateCostBarWidth(-5, 100), '0%')
  assert.equal(symbols.estateCostBarWidth(50, 100), '50%')
})

test('Finance sidebar uses blue active state and KPI cards use diverse non-orange icons and colors', () => {
  const sidebar = readFileSync(new URL('../app/components/layout/AppSidebar.vue', import.meta.url), 'utf8')
  assert.equal(sidebar.includes("item.label === 'Finance'"), false, 'Finance sidebar item must use standard blue active styling')
  assert.equal(sidebar.includes('#ff8a00'), false, 'Sidebar must not use orange active bar for Finance')

  const setting = readFileSync(new URL('../app/components/dashboard/finance/FinanceSectionSetting.vue', import.meta.url), 'utf8')
  const { FINANCE_KPI_VISUALS } = localSymbols('FinanceSectionSetting.vue', ['FINANCE_KPI_VISUALS'],
    ['Coins01Icon', 'ChartIncreaseIcon', 'ProfitIcon', 'ChartLineData02Icon', 'Wallet02Icon', 'WeightScale01Icon', 'Leaf01Icon', 'Invoice02Icon'],
    ['Coins01Icon', 'ChartIncreaseIcon', 'ProfitIcon', 'ChartLineData02Icon', 'Wallet02Icon', 'WeightScale01Icon', 'Leaf01Icon', 'Invoice02Icon'])
  const entries = Object.entries(FINANCE_KPI_VISUALS) as Array<[string, { icon: string; accent: string; iconColor: string }]>
  for (const [label, visual] of entries) {
    assert.equal(visual.accent.includes('orange'), false, `${label} accent must not be orange`)
    assert.equal(visual.iconColor.includes('orange'), false, `${label} iconColor must not be orange`)
  }
  assert.equal(FINANCE_KPI_VISUALS['HPP'].icon, FINANCE_KPI_VISUALS['HPP / Total Production Cost'].icon)
  assert.equal(FINANCE_KPI_VISUALS['HPP'].accent, FINANCE_KPI_VISUALS['HPP / Total Production Cost'].accent)
  assert.equal(new Set([
    FINANCE_KPI_VISUALS['Penjualan Bersih'].icon,
    FINANCE_KPI_VISUALS['Laba Kotor'].icon,
    FINANCE_KPI_VISUALS['Laba Sebelum Pajak'].icon,
    FINANCE_KPI_VISUALS['Laba Operasional'].icon,
    FINANCE_KPI_VISUALS['Total Cash Cost'].icon,
    FINANCE_KPI_VISUALS['Cash Cost per Kg'].icon,
    FINANCE_KPI_VISUALS['Produksi Kering'].icon,
    FINANCE_KPI_VISUALS['HPP'].icon,
  ]).size, 8, 'All 8 distinct Finance KPI metrics have distinct icons')
})
