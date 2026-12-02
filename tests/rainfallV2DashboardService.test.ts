import test from 'node:test'
import assert from 'node:assert/strict'
import { createRuntimeGoogleSheetsAccessTokenProvider } from '../server/utils/googleSheetsAccessToken.ts'
import { readRainfallDashboardV2 } from '../server/utils/rainfallV2DashboardService.ts'

const historicalGrid = [['Kebun', 'Bulan', 'CH', 'HH'], ['Kertowono', 'Januari', 100, 5], ['Bangelan', 'Januari', 200, 10]]
const dailyGrid = [['Bulan', 'Tanggal', 'Kertowono'], ['Januari', 1, 50]]

test('Rainfall v2 combines monthly history while keeping historical daily buckets unavailable', async () => {
  const fetchImpl: typeof fetch = async (input) => {
    const url = decodeURIComponent(String(input))
    return new Response(JSON.stringify({ values: url.includes('Tahun') ? historicalGrid : dailyGrid }), { status: 200 })
  }
  const response = await readRainfallDashboardV2({
    historicalSources: [2020, 2021, 2022, 2023].map((year) => ({ reportingYear: year, spreadsheetId: '1HistoricalRainfallWorkbookId', sheetName: `Tahun ${year}`, range: `'Tahun ${year}'!A1:D10` })),
    dailySources: [2024, 2025].map((year) => ({ reportingYear: year, spreadsheetId: `1DailyRainfallWorkbookId${year}`, sheetName: `Curah Hujan ${year}`, range: "'Curah Hujan'!A1:C10" })),
    accessTokenProvider: createRuntimeGoogleSheetsAccessTokenProvider('test-token'), fetchImpl,
  }, { source: 'google-sheets', tahun: 2020 })
  assert.equal(response.apiVersion, 'v2')
  assert.equal(response.data.monthlySeries[0]?.rainfallMm, 150)
  assert.equal(response.data.dailyAnalytics.available, false)
  assert.deepEqual(response.data.dailyBuckets, {})
  assert.equal(response.meta.historicalCoverage[0]?.monthsReported, 1)
})
