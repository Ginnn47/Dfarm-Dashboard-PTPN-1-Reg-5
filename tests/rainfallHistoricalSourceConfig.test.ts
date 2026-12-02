import test from 'node:test'
import assert from 'node:assert/strict'
import { getRainfallHistoricalSourceConfig } from '../server/utils/rainfallHistoricalSourceConfig.ts'

test('Rainfall historical source config accepts exactly the approved 2020-2023 sheets', () => {
  const sources = getRainfallHistoricalSourceConfig({}, {
    NUXT_GOOGLE_SHEETS_RAINFALLHIST_SPREADSHEET_ID: '1HistoricalRainfallWorkbookId',
    NUXT_GOOGLE_SHEETS_RAINFALLHIST_SHEETS_JSON: JSON.stringify([2020, 2021, 2022, 2023].map((year) => ({ sheetName: `Tahun ${year}`, range: 'A1:CG403' }))),
  })
  assert.deepEqual(sources.map((source) => source.reportingYear), [2020, 2021, 2022, 2023])
  assert.equal(sources[0]?.range, "'Tahun 2020'!A1:CG403")
})
