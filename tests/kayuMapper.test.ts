import test from 'node:test'
import assert from 'node:assert/strict'
import { KAYU_GRADES, KAYU_SPECIES } from '../shared/api/kayu.ts'
import { DEFAULT_KAYU_SHEETS, getKayuSourceConfig } from '../server/utils/kayuSourceConfig.ts'
import { kayuNumber, kayuSheetDate, mapKayuDataset, type KayuSheet } from '../server/utils/kayuMapper.ts'
import { readKayuDashboard } from '../server/utils/kayuDashboardService.ts'
import { createRuntimeGoogleSheetsAccessTokenProvider } from '../server/utils/googleSheetsAccessToken.ts'
import { summarizeKayu, kayuMatrix, buildKayuPeriods, defaultKayuFilters, filterKayuScope, combineKayuSummaries, kayuYieldStats, kayuMatrixAchievementTier, sortKayuEstates, kayuLargeGradeShare } from '../app/data/kayu/analytics.ts'

const day1 = 46023, day2 = 46024
const estate = 'Kalisanen Kotta Blater'
const actualHeader = ['Tanggal','Pohon Ditebang','Luas Tebang',...KAYU_GRADES,'Jumlah']
const planHeader = ['Tanggal',...KAYU_SPECIES.slice(0,-1),'Lainnya','Jumlah']
function sheetFixture(): KayuSheet[] {
  const start = ['',estate]
  const zero = [0,0,0,0,0,0,0,0,0,0]
  const sheets = KAYU_SPECIES.map(species => {
    const headers = [...actualHeader]
    if (species === 'Mindi') headers[2] = ''
    return { sheetName: species, values: [start, headers, [day1,...(species === 'Sengon' ? [100,2,1,2,3,4,5,6,1,22] : zero)], [day2,...(species === 'Jabon' ? [2,1,1,0,0,0,0,0,0,1] : zero)]] }
  })
  const lhp = Array.from({length: 42}, () => [] as unknown[])
  lhp[3] = ['', '', day1]
  lhp[4] = ['', '', '', day1]
  lhp[7] = ['', 1, estate]
  lhp[28] = ['', '', 'Regional 5', 0,0,22]
  const mutu = Array.from({length: 31}, () => [] as unknown[])
  mutu[30] = Array(52).fill(null); mutu[30]![2]='Regional 5'; mutu[30]![51]=22
  const monthly = Array.from({length: 28}, () => [] as unknown[])
  monthly[26]=Array(15).fill(null); monthly[26]![0]='Regional 5'; monthly[26]![14]=23
  return [
    ...sheets,
    { sheetName: 'RKAP', values:[start, planHeader, [day1,20,'','','','','','','','',20], [day2,30,'','','','','','','','',30]] },
    { sheetName: 'RKO', values:[start, [...planHeader.slice(0,9),'Kayu Lainnya','Jumlah'], [day1,25,'','','','','','','','',25], [day2,35,'','','','','','','','',35]] },
    { sheetName: 'Rekapitulasi', values:[start,actualHeader,[day1,100,2,1,2,3,4,5,6,1,22],[day2,2,1,1,0,0,0,0,0,0,1]] },
    { sheetName: 'LHP', values:lhp }, { sheetName:'Mutu',values:mutu }, { sheetName:'Rekap Bulanan',values:monthly },
  ]
}

test('Kayu source configuration validates all 15 read-only ranges', () => {
  const config = getKayuSourceConfig({ kayu2026SpreadsheetId: 'example_spreadsheet_ID', kayu2026SheetsJson: JSON.stringify(DEFAULT_KAYU_SHEETS) })
  assert.equal(config.sources.length, 15)
  assert.equal(config.sources.find(s=>s.sheetName==='Kayu Lainnya')?.range, "'Kayu Lainnya'!A1:HM367")
  assert.throws(()=>getKayuSourceConfig({kayu2026SpreadsheetId:'example_spreadsheet_ID',kayu2026SheetsJson:'[{"sheetName":"Sengon","range":"A1:HM367"}]'}))
})

test('mapper respects LHP cutoff, preserves zeros and warnings, and reconciles source totals', () => {
  const data = mapKayuDataset(sheetFixture(), '2026-12-21T00:00:00Z')
  assert.equal(data.reportDate,'2026-01-01')
  assert.equal(data.latestInputDate,'2026-01-02')
  assert.equal(data.records.length,9)
  assert.equal(data.records.find(r=>r.species==='Mindi')?.harvestedArea,null)
  assert.equal(data.records.find(r=>r.species==='Jabon')?.actual,0)
  assert.equal(data.records.find(r=>r.species==='Jabon')?.rkap,null)
  assert.deepEqual(data.warnings.map(w=>w.code).sort(),['MISSING_AREA_HEADER','POST_CUTOFF'])
  const total=summarizeKayu(data.records,'rkap')
  assert.equal(total.actual,22);assert.equal(total.target,20);assert.ok(Math.abs(total.achievement! - 110) < 1e-9)
  assert.equal(total.yield,.22);assert.equal(total.afkir,1);assert.equal(total.fresh,21)
  assert.equal(summarizeKayu(data.records,'rko').target,25)
  assert.equal(kayuMatrix(data.records,data.estates,data.species,'rkap').length,9)
  const scope=filterKayuScope(data.records,{...defaultKayuFilters(),species:['Jabon']})
  assert.equal(scope.length,1)
  assert.equal(buildKayuPeriods(data.records,data,1,'rkap').length,1)
})

test('mapper rejects unexpected data headers and distinguishes numeric zero from blanks', () => {
  assert.equal(kayuNumber(0),0);assert.equal(kayuNumber(''),null);assert.equal(kayuNumber('-'),null)
  assert.equal(kayuSheetDate(day1),'2026-01-01');assert.equal(kayuSheetDate('2026-01-01'),null)
  const sheets=sheetFixture();sheets[0]!.values[1]![3]='Unexpected'
  assert.throws(()=>mapKayuDataset(sheets),/header/i)
})

test('Kayu read service batches all configured sheets with one token and propagates access failure', async () => {
  const oldFetch = globalThis.fetch
  const config = getKayuSourceConfig({ kayu2026SpreadsheetId:'example_spreadsheet_ID' })
  let tokenCalls = 0
  const fixtureProvider = createRuntimeGoogleSheetsAccessTokenProvider('fixture-token')
  const provider = { async getAccessToken() { tokenCalls++; return fixtureProvider.getAccessToken() } }
  const fixtures = new Map(sheetFixture().map(sheet=>[sheet.sheetName,sheet.values]))
  const observed = new Set<string>()
  let requests = 0
  try {
    globalThis.fetch = async (input, init) => {
      assert.equal(init?.method,'GET')
      assert.equal(new Headers(init?.headers).get('authorization'),'Bearer fixture-token')
      requests++
      const url = new URL(String(input))
      assert.ok(url.pathname.endsWith('/values:batchGet'))
      assert.equal(url.searchParams.get('valueRenderOption'), 'UNFORMATTED_VALUE')
      const valueRanges = url.searchParams.getAll('ranges').map(range => {
        const name = range.match(/^'([^']+)'!/)?.[1]
        assert.ok(name && fixtures.has(name))
        observed.add(name)
        return { range, values: fixtures.get(name) }
      })
      return new Response(JSON.stringify({ valueRanges }),{status:200})
    }
    const result = await readKayuDashboard(config.sources,provider)
    assert.equal(observed.size,15)
    assert.equal(requests,4)
    assert.equal(tokenCalls,1)
    assert.equal(summarizeKayu(result.records,'rkap').actual,22)
    globalThis.fetch = async () => new Response('denied',{status:403})
    await assert.rejects(readKayuDashboard(config.sources,provider), error => (error as { code?: string }).code === 'SOURCE_ACCESS_DENIED')
  } finally { globalThis.fetch = oldFetch }
})

test('Kayu yield stats, 5-level matrix tiers, marginal totals, and estate sorting handle edge cases', () => {
  const stats = kayuYieldStats([
    { label: 'Jan', yield: 0.12 },
    { label: 'Feb', yield: null },
    { label: 'Mar', yield: 0.18 },
    { label: 'Apr', yield: 0.15 },
  ])
  assert.deepEqual(stats.min, { label: 'Jan', value: 0.12 })
  assert.deepEqual(stats.max, { label: 'Mar', value: 0.18 })
  assert.ok(Math.abs((stats.delta ?? 0) - (-0.03)) < 1e-9)
  assert.equal(stats.previous?.label, 'Mar')

  assert.equal(kayuMatrixAchievementTier({ actual: 110, target: 100, achievement: 110 }), 'over')
  assert.equal(kayuMatrixAchievementTier({ actual: 90, target: 100, achievement: 90 }), 'near')
  assert.equal(kayuMatrixAchievementTier({ actual: 70, target: 100, achievement: 70 }), 'mid')
  assert.equal(kayuMatrixAchievementTier({ actual: 40, target: 100, achievement: 40 }), 'low')
  assert.equal(kayuMatrixAchievementTier({ actual: 25, target: 0, achievement: null }), 'unplanned')
  assert.equal(kayuMatrixAchievementTier({ actual: 25, target: null, achievement: null }), 'unplanned')
  assert.equal(kayuMatrixAchievementTier({ actual: null, target: null, achievement: null }), 'empty')

  const emptyGrades = KAYU_GRADES.map(() => null)
  const s1 = { actual: 100, target: 150, gap: -50, achievement: 66.67, trees: 500, harvestedArea: 10, yield: 0.2, grades: emptyGrades, fresh: 95, afkir: 5 }
  const s2 = { actual: 300, target: 250, gap: 50, achievement: 120, trees: 1000, harvestedArea: 20, yield: 0.3, grades: emptyGrades, fresh: 295, afkir: 5 }
  const combined = combineKayuSummaries([s1, s2])
  assert.equal(combined.actual, 400)
  assert.equal(combined.target, 400)
  assert.equal(combined.achievement, 100)
  assert.ok(Math.abs((combined.yield ?? 0) - (400 / 1500)) < 1e-9)

  const totals = new Map([['Kebun A', s2], ['Kebun B', s1]])
  assert.deepEqual(sortKayuEstates(['Kebun A', 'Kebun B'], totals, 'default'), ['Kebun A', 'Kebun B'])
  assert.deepEqual(sortKayuEstates(['Kebun A', 'Kebun B'], totals, 'deficit'), ['Kebun B', 'Kebun A'])
  assert.deepEqual(sortKayuEstates(['Kebun A', 'Kebun B'], totals, 'volume'), ['Kebun A', 'Kebun B'])

  const large = kayuLargeGradeShare({ actual: 22, grades: [1, 2, 3, 4, 5, 6, 1] })
  assert.equal(large.volume, 15)
  assert.ok(Math.abs((large.ratio ?? 0) - (15 / 22 * 100)) < 1e-9)
  assert.deepEqual(kayuLargeGradeShare({ actual: null, grades: emptyGrades }), { volume: null, ratio: null })
})
