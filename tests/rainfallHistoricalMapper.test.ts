import test from 'node:test'
import assert from 'node:assert/strict'
import { mapRainfallHistoricalSheet } from '../server/utils/rainfallHistoricalMapper.ts'

test('Rainfall historical mapper detects semantic CH/HH headers including 2020 reverse order', () => {
  const result = mapRainfallHistoricalSheet({
    reportingYear: 2020,
    sheetName: 'Tahun 2020',
    values: [
      ['Tabel bantu', 'Januari', 'Jumlah'],
      ['Kebun', 'Bulan', 'HH', 'CH'],
      ['Kertowono', 'Jan', 10, 125.5],
      ['Bangelan', 'Februari', 12, 0],
      ['Jumlah', '', 22, 125.5],
    ],
  })
  assert.equal(result.observations.length, 2)
  assert.equal(result.observations[0]?.rainfallMm, 125.5)
  assert.equal(result.observations[0]?.rainyDays, 10)
  assert.equal(result.observations[0]?.provenance.rainfallColumn, 4)
  assert.equal(result.qualityDiagnostics.skippedStructuralRows, 1)
})

test('Rainfall historical mapper preserves dash, blank, Excel errors, and anomalous HH without correction', () => {
  const result = mapRainfallHistoricalSheet({
    reportingYear: 2021,
    sheetName: 'Tahun 2021',
    values: [
      ['Estate', 'Month', 'Curah Hujan', 'Hari Hujan'],
      ['Kertowono', 'Maret', '-', 31],
      ['Bangelan', 'April', '#VALUE!', 30.5],
      ['Pasewaran', 'Mei', '', 3],
    ],
  })
  const [dash, invalid, blank] = result.observations
  assert.equal(dash?.rainfallMm, null)
  assert.equal(dash?.rainfallStatus, 'dash-unclassified')
  assert.equal(dash?.rainyDays, 31)
  assert.equal(invalid?.rainfallStatus, 'excel-error')
  assert.equal(invalid?.rainyDays, null)
  assert.equal(blank?.rainfallStatus, 'blank')
  assert.equal(result.qualityDiagnostics.anomalyCount, 1)
})
