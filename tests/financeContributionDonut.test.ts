import test from 'node:test'
import assert from 'node:assert/strict'
import type { FinanceCashCostData, FinanceSummaryData } from '../shared/api/finance.ts'
import {
  buildContributionModel, contributionSegments, formatContributionTooltip, preferredSubset,
  COMMODITY_COLORS, ESTATE_SEEDS, type ContributionColorRegistry,
} from '../app/utils/financeContributionDonut.ts'

const metric = (real: number | null, rkap: number | null = null) => ({
  real, rkap, achievementPercent: real !== null && rkap ? real / rkap * 100 : null,
})
const summary = (total: number | null, commodities: unknown[]) => ({
  profitComposition: { month: 10, status: 'complete', totalReal: total,
    sourceSheets: ['REAL SD'], sourceWarnings: [], commodities },
}) as FinanceSummaryData
const profitCommodity = (id: 'karet' | 'bulk' | 'edelweis', real: number, estates: Array<[string, number | null]>) => ({
  commodity: id, commodityName: id, real, rkap: null, achievementPercent: null, status: 'complete',
  estates: estates.map(([code, amount]) => ({ estateCode: code, estateName: `Kebun ${code}`,
    real: amount, rkap: null, achievementPercent: null })),
})

test('regional and estate shares preserve signs and reconcile to the API net', () => {
  const data = summary(80, [
    profitCommodity('karet', 100, [['7K01', 120], ['7K02', -20]]),
    profitCommodity('bulk', -15, [['7K11', 5], ['7K12', -20]]),
    profitCommodity('edelweis', -5, [['7K21', -5]]),
  ])
  const model = buildContributionModel('profit', data, null)
  assert.equal(model.netTotal, 80)
  assert.equal(model.positiveTotal, 100)
  assert.equal(model.negativeTotal, -20)
  assert.equal(model.difference, 0)
  assert.deepEqual(contributionSegments(model, null, 'positive').map((item) => item.commodityId), ['karet'])
  assert.equal(model.commodities.find((item) => item.id === 'bulk')?.negativeShare, 75)
  const bulk = model.commodities.find((item) => item.id === 'bulk')!
  assert.equal(preferredSubset(bulk), 'negative')
  assert.equal(bulk.estatePositiveTotal, 5)
  assert.equal(bulk.estateNegativeMagnitude, 20)
  const lossSectors = contributionSegments(model, 'bulk', 'negative')
  assert.equal(lossSectors.length, 1)
  assert.equal(lossSectors[0]?.value, 20)
  assert.equal(lossSectors[0]?.real, -20)
  assert.equal(bulk.estates.find((estate) => estate.real === -20)?.negativeShare, 100)
  assert.match(formatContributionTooltip(model, lossSectors[0]!, 'Oktober 2026', 'negative'), /-Rp 20/)
  assert.doesNotMatch(formatContributionTooltip(model, lossSectors[0]!, 'Oktober 2026', 'negative'), /Porsi|Dasar porsi|Periode/)
  assert.match(formatContributionTooltip(model, contributionSegments(model, null, 'positive')[0]!, 'Oktober 2026', 'positive'), /Porsi positif/)
})

test('commodity and estate colors remain stable when financial values and API order change', () => {
  const registry: ContributionColorRegistry = {}
  const karet = profitCommodity('karet', 150, [
    ['7K05', 50], ['7K01', 10], ['7K03', 30], ['7K02', 20], ['7K04', 40], ['7K06', 0],
  ])
  const first = buildContributionModel('profit', summary(150, [karet]), null, 'all', true, registry)
  const second = buildContributionModel('profit', summary(150, [
    profitCommodity('karet', 150, [...karet.estates].reverse().map((estate) => [estate.estateCode, estate.real])),
  ]), null, 'all', true, registry)
  const colors = new Map(first.commodities[0]!.estates.map((estate) => [estate.id, estate.color]))
  assert.equal(COMMODITY_COLORS.karet, '#F88F58')
  assert.deepEqual(first.commodities[0]!.estates.slice(0, 5).map((estate) => estate.color), ESTATE_SEEDS.karet)
  assert.notEqual(first.commodities[0]!.estates[5]?.color, first.commodities[0]!.estates[4]?.color)
  for (const estate of second.commodities[0]!.estates) assert.equal(estate.color, colors.get(estate.id))
  const changedCode = buildContributionModel('profit', summary(150, [
    { ...karet, estates: karet.estates.map((estate) => estate.estateCode === '7K01'
      ? { ...estate, estateCode: '7K99' } : estate) },
  ]), null, 'all', true, registry)
  assert.equal(changedCode.commodities[0]!.estates.find((estate) => estate.name === 'Kebun 7K01')?.color,
    first.commodities[0]!.estates.find((estate) => estate.name === 'Kebun 7K01')?.color)
  const fewerEstates = buildContributionModel('profit', summary(100, [
    profitCommodity('karet', 100, karet.estates.slice(1).map((estate) => [estate.estateCode, estate.real])),
  ]), null, 'all', true, registry)
  for (const estate of fewerEstates.commodities[0]!.estates) assert.equal(estate.color, colors.get(estate.id))
  assert.deepEqual(Object.values(COMMODITY_COLORS), ['#F88F58', '#8BC28C', '#EA6759', '#6667AB', '#F18AAD', '#F3C65F'])
  assert.equal(ESTATE_SEEDS.arabika[0], '#9C302B')
  assert.equal(ESTATE_SEEDS.robusta[0], '#353774')
})

test('extra Karet estate colors stay unique and sectors follow the warm gradient', () => {
  const registry: ContributionColorRegistry = {}
  const estates = Array.from({ length: 24 }, (_, index) => [`7K${String(index + 1).padStart(2, '0')}`, 1] as [string, number])
  const model = buildContributionModel('profit', summary(24, [profitCommodity('karet', 24, estates)]), null, 'all', true, registry)
  const colors = model.commodities[0]!.estates.map((estate) => estate.color)
  assert.equal(new Set(colors).size, estates.length)
  for (const seed of ESTATE_SEEDS.karet) assert.ok(colors.includes(seed))
  const sectors = contributionSegments(model, 'karet', 'positive')
  assert.equal(sectors.length, estates.length)
  assert.deepEqual(sectors.map((sector) => sector.value), Array(estates.length).fill(1))
  assert.notDeepEqual(sectors.map((sector) => sector.id), model.commodities[0]!.estates.map((estate) => estate.id))
})

test('cash cost negative adjustment remains signed; zero and missing values make no sectors', () => {
  const cost = {
    kpi: { totalCashCost: metric(90) },
    commodities: [{ commodity: 'karet', commodityName: 'Karet', cashCostTotal: metric(90, 100) }],
    estates: [
      { commodity: 'karet', estateCode: '7K01', estateName: 'Kebun Satu', cashCostTotal: metric(100, 110) },
      { commodity: 'karet', estateCode: 'ALLOC', estateName: 'Alokasi', cashCostTotal: metric(-10), isSpecialAllocation: true },
      { commodity: 'karet', estateCode: 'ZERO', estateName: 'Nol', cashCostTotal: metric(0) },
    ],
  } as FinanceCashCostData
  const model = buildContributionModel('cost', summary(null, []), cost)
  assert.equal(model.netTotal, 90)
  assert.equal(model.commodities[0]?.coverage, 'complete')
  const adjustment = contributionSegments(model, 'karet', 'negative')[0]!
  assert.equal(adjustment.value, 10)
  assert.equal(adjustment.real, -10)
  assert.match(formatContributionTooltip(model, adjustment, 'Oktober 2026', 'negative'), /-Rp 10/)
  assert.doesNotMatch(formatContributionTooltip(model, adjustment, 'Oktober 2026', 'negative'), /Porsi|RKAP|Dasar porsi/)
  assert.equal(contributionSegments(model, 'karet', 'positive').length, 1)
  assert.equal(buildContributionModel('cost', summary(null, []), cost, 'all', false).netTotal, null)
  assert.equal(buildContributionModel('profit', summary(null, []), null).state, 'unavailable')
})
