import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_GULPA_SHEETS, getGulpaSourceConfig } from '../server/utils/gulpaSourceConfig.ts'
import { gulpaNumber, mapGulpaDataset, type GulpaSheet } from '../server/utils/gulpaMapper.ts'
import {
  buildGulpaDailyMatrix,
  buildGulpaDailyTrend,
  buildGulpaEstateCards,
  buildGulpaMonthlyMatrix,
  buildGulpaMonthlyTrend,
  summarizeGulpaScope,
} from '../app/data/gulpa/analytics.ts'

function buildFixture(): GulpaSheet[] {
  const rkapRows: unknown[][] = Array.from({ length: 28 }, () => [])
  rkapRows[4] = [null, 1, 'Pasewaran', 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000]
  rkapRows[6] = [null, 3, 'Sumber Jambe', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  rkapRows[7] = [null, 4, 'Kalikempit', 18000, 18000, 12000, 18000, 18000, 18000, 18000, 18000, 18000, 18000, 18000, 18000]
  rkapRows[13] = [null, 'Jumlah Sampai dengan']
  rkapRows[24] = [null, 'RKAP Harian', null, 31, 28, 24, 30, 31, 30, 31, 31, 30, 31, 30, 31]

  const marRows: unknown[][] = Array.from({ length: 42 }, () => [])
  marRows[5] = [null, 'TGL', 'Pasewaran', null, null, null, null, 'Sungai Lembu', null, null, null, null, 'Sumber Jambe', null, null, null, null, 'Kalikempit Kase Jati']
  // Day 1: normal + broken formula error cell on Sungai Lembu penderes
  marRows[7] = [null, 1, 10, 300, 45, 110, '', '#NAME?', 37, 3.7, 0, '', 1, 40, 14, 28, '', 140, 4200, 630, 1500, '']
  // Day 2: Kalikempit has Bebas Cukai Idulfitri note; Pasewaran active
  marRows[8] = [null, 2, 10, 300, 45, 105, '', 2, 37, 3.7, 0, '', 0, 0, 0, 0, '', 140, 4200, 0, 1200, 'Bebas Cukai Hari raya idulfitri']
  // Day 3 & Day 4: Pasewaran stops reporting (missing/putus lapor!), Kalikempit continues
  marRows[9] = [null, 3, 0, 0, 0, 0, '', 2, 37, 3.7, 0, '', 0, 0, 0, 0, '', 142, 4260, 639, 1400, '']
  marRows[10] = [null, 4, 0, 0, 0, 0, '', 2, 37, 3.7, 0, '', 0, 0, 0, 0, '', 142, 4260, 639, 1400, '']
  // Broken row 39 JUMLAH that MUST be ignored by mapper
  marRows[38] = [null, 'JUMLAH', 999999, 999999, 999999, 999999]

  const lpRows: unknown[][] = Array.from({ length: 28 }, () => [])
  lpRows[8] = [null, 1, 'Pasewaran', 50.34, 10269, 19.54, 0, 330, 1532, 0, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, 2, null, null, null, 40046]
  lpRows[13] = [null, 4, 'Kalikempit Kalisepanjang Jatirono', 0, 0, 140.37, -764.26, 6349, 9374, 7294, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, 'KSO Balsa 50 Ha', 27, null, null, null, 283604]
  // Row 21 double-count subtotal row MUST be skipped because col B is empty
  lpRows[20] = [null, null, 'Jumlah Kalikempit', 0, 0, 280.74, -764.26, 6349, 9374, 7294]

  return [
    { sheetName: 'RKAP 2026', values: rkapRows },
    { sheetName: ' Prod Harian MAR 2026 (isian Ke', values: marRows },
    { sheetName: 'DES 2026 (Isi Luas & pop)', values: lpRows },
  ]
}

test('Gulpa source config preserves exact leading spaces on MAR/APRIL tabs and validates 14 default sheets', () => {
  const cfg = getGulpaSourceConfig({ gulpa2026SpreadsheetId: '1GulpaTestSpreadsheetId123456' })
  assert.equal(cfg.sources.length, 14)
  assert.equal(DEFAULT_GULPA_SHEETS.length, 14)
  assert.equal(
    cfg.sources.find(s => s.sheetName === ' Prod Harian MAR 2026 (isian Ke')?.range,
    "' Prod Harian MAR 2026 (isian Ke'!A1:AO46",
  )
  assert.throws(() => getGulpaSourceConfig({ gulpa2026SpreadsheetId: 'short' }))
})

test('Gulpa mapper re-aggregates raw daily rows, ignores broken sheet totals & double-count, and emits warnings', () => {
  assert.equal(gulpaNumber('(764,26)'), -764.26)
  let errCount = 0
  assert.equal(gulpaNumber('#NAME?', () => { errCount++ }), 0)
  assert.equal(errCount, 1)

  const ds = mapGulpaDataset(buildFixture(), '2026-12-28T00:00:00Z')
  assert.equal(ds.reportingYear, 2026)
  assert.equal(ds.latestInputDate, '2026-03-04')

  const kk = ds.profiles.find(p => p.estate === 'Kalikempit Kalisepanjang Jatirono')
  assert.ok(kk)
  assert.equal(kk.tmArea, 140.37)
  assert.equal(kk.tmIntercropArea, 764.26)
  assert.equal(kk.dapur, 27)
  assert.equal(kk.realisasi2024, 283604)

  const codes = new Set(ds.warnings.map(w => w.code))
  assert.ok(codes.has('FORMULA_ERROR_CELL'))
  assert.ok(codes.has('LAGGED_ESTATE_INPUT'))
  assert.ok(codes.has('UNPLANNED_PRODUCTION'))

  // Ensure row 39 JUMLAH (999999) was completely ignored
  const summary = summarizeGulpaScope(ds, 'Pasewaran')
  assert.equal(summary.cukai, 90)
  assert.equal(summary.petani, 215)
  assert.equal(summary.bruto, 305)
})

test('Gulpa analytics computes Bento cards, holiday trend, Layer 1 monthly matrix, and Layer 2 daily missing detection', () => {
  const ds = mapGulpaDataset(buildFixture(), '2026-12-28T00:00:00Z')
  const cards = buildGulpaEstateCards(ds)
  const cardsMap = new Map(cards.map(c => [c.estate, c]))

  const trend = buildGulpaMonthlyTrend(ds, null)
  assert.equal(trend.length, 12)
  assert.equal(trend[2]!.hasHolidayEvent, true)
  assert.ok(Math.abs(trend[2]!.cukai - (90 + 14.8 + 14 + 1908)) < 1e-9)

  const monthly = buildGulpaMonthlyMatrix(ds)
  const sjbMar = monthly.cells.get('Sumber Jambe:3')
  assert.equal(sjbMar?.tier, 'unplanned')

  const daily = buildGulpaDailyMatrix(ds, 3, cardsMap)
  assert.equal(daily.displayDays, 4)
  assert.equal(daily.cells.get('Pasewaran:3')?.status, 'missing')
  assert.equal(daily.cells.get('Pasewaran:4')?.status, 'missing')
  assert.equal(daily.cells.get('Kalikempit Kalisepanjang Jatirono:1')?.status, 'compliant')
  assert.equal(daily.cells.get('Sumber Jambe:1')?.status, 'periodic')

  const dailyTrend = buildGulpaDailyTrend(ds, 3, 'Kalikempit Kalisepanjang Jatirono')
  assert.equal(dailyTrend.length, 4)
  assert.equal(dailyTrend[0]!.rkap, 500) // 12000 / 24 effective days in Mar
  assert.equal(dailyTrend[0]!.cukai, 630)
  assert.equal(dailyTrend[1]!.hasHolidayEvent, true)
})
