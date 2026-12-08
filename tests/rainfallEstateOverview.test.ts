import test from 'node:test'
import assert from 'node:assert/strict'
import type { RainfallEstateSummary } from '../shared/api/rainfall.ts'
import { summarizeRainfallEstatesByPeriod } from '../shared/rainfall/calculator.ts'

function summary(code: string, year: number, ch: number, hh: number, months = 12, peak = false): RainfallEstateSummary {
  return {
    estateCode: code, estateName: code, year,
    totalRainfallMm: ch, totalRainyDays: hh,
    intensityMmPerDay: hh > 0 ? ch / hh : null,
    maxDailyMm: peak ? 130 : 0,
    maxDailyDateIso: peak ? `${year}-01-02` : null,
    maxDailyBmkg: peak ? 'sangat_lebat' : null,
    bulanBasah: 0, bulanLembap: 0, bulanKering: 0,
    schmidtQ: null, climateType: 'N/A', climateLabel: 'Belum Tersedia',
    monthsReported: months, daysReported: months,
    reportingStatus: months === 0 ? 'blank' : months === 12 ? 'full' : 'partial',
    monthlyTotals: Array.from({ length: 12 }, () => null),
  }
}

test('estate overview creates one point per code with matched annual means and weighted intensity', () => {
  const result = summarizeRainfallEstatesByPeriod([
    summary('BL', 2020, 1200, 100),
    summary('BL', 2021, 1800, 120, 10, true),
    summary('SG', 2020, 900, 90),
  ])
  assert.equal(result.length, 2)
  const bl = result.find((estate) => estate.estateCode === 'BL')!
  assert.equal(bl.totalRainfallMm, 1500)
  assert.equal(bl.totalRainyDays, 110)
  assert.equal(bl.intensityMmPerDay, 13.64)
  assert.equal(bl.observedYears, 2)
  assert.equal(bl.history.length, 2)
  assert.equal(bl.maxDailyDateIso, '2021-01-02')
  assert.equal(bl.hasDailyPeak, true)
})

test('empty years do not dilute mean or invent a daily peak', () => {
  const [overview] = summarizeRainfallEstatesByPeriod([
    summary('BL', 2020, 1200, 100),
    summary('BL', 2021, 0, 0, 0),
  ])
  assert.equal(overview?.totalRainfallMm, 1200)
  assert.equal(overview?.observedYears, 1)
  assert.equal(overview?.hasDailyPeak, false)
  assert.equal(overview?.maxDailyDateIso, null)
})

test('six annual observations for each of 33 estates remain 33 visual points', () => {
  const rows = Array.from({ length: 33 }, (_, index) =>
    Array.from({ length: 6 }, (_, yearIndex) =>
      summary(`K${String(index + 1).padStart(2, '0')}`, 2020 + yearIndex, 1200 + index, 100),
    ),
  ).flat()
  assert.equal(summarizeRainfallEstatesByPeriod(rows).length, 33)
})
