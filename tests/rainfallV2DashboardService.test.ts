import test from 'node:test'
import assert from 'node:assert/strict'
import { createRuntimeGoogleSheetsAccessTokenProvider } from '../server/utils/googleSheetsAccessToken.ts'
import { readRainfallDashboardV2 } from '../server/utils/rainfallV2DashboardService.ts'

const historicalGrid = [
  ['Kebun', 'Bulan', 'CH', 'HH'],
  ['Kertowono', 'Januari', 100, 5],
  ['Bangelan', 'Januari', 200, 10],
]
const dailyGrid = [['Bulan', 'Tanggal', 'Kertowono'], ['Januari', 1, 50]]

function createConfig() {
  return {
    historicalSources: [2020, 2021, 2022, 2023].map((year) => ({
      reportingYear: year,
      spreadsheetId: '1HistoricalRainfallWorkbookId',
      sheetName: `Tahun ${year}`,
      range: `'Tahun ${year}'!A1:D10`,
    })),
    dailySources: [2024, 2025].map((year) => ({
      reportingYear: year,
      spreadsheetId: `1DailyRainfallWorkbookId${year}`,
      sheetName: `Curah Hujan ${year}`,
      range: "'Curah Hujan'!A1:C10",
    })),
    accessTokenProvider: createRuntimeGoogleSheetsAccessTokenProvider('test-token'),
  }
}

test('Rainfall v2 exposes monthly history without fabricating daily analytics', async () => {
  const fetchImpl: typeof fetch = async (input) => {
    const url = decodeURIComponent(String(input))
    return new Response(JSON.stringify({ values: url.includes('Tahun') ? historicalGrid : dailyGrid }), { status: 200 })
  }
  const response = await readRainfallDashboardV2({ ...createConfig(), fetchImpl }, { source: 'google-sheets', tahun: 2020 })

  assert.equal(response.apiVersion, 'v2')
  assert.equal(response.data.monthly.monthlySeries[0]?.rainfallMm, 150)
  assert.equal(response.data.monthly.climateMonthlyDistribution.byYear[0]?.totalObserved, 2)
  assert.equal(response.data.monthly.climateMonthlyDistribution.byYear[0]?.lembap, 1)
  assert.equal(response.data.monthly.climateMonthlyDistribution.byYear[0]?.basah, 1)
  assert.equal(response.data.monthly.monthlySeries[0]?.rainyDays, 7.5)
  assert.equal(response.data.daily.availability, 'unavailable')
  assert.deepEqual(response.data.daily.buckets, {})
  assert.deepEqual(response.data.daily.alerts, [])
  assert.equal(response.data.daily.climateDailyBmkg, null)
  assert.equal(response.data.monthly.kpi.climateType, null, 'regional scope must not flatten estate climate types')
  assert.equal('maxDailyMm' in response.data.monthly.estateSummaries[0]!, false)
  assert.equal(response.meta.historicalCoverage[0]?.monthsReported, 1)
})

test('Rainfall v2 reads only the selected daily source for 2024', async () => {
  const requestedUrls: string[] = []
  const fetchImpl: typeof fetch = async (input) => {
    const url = decodeURIComponent(String(input))
    requestedUrls.push(url)
    if (url.includes('Tahun')) throw new Error('Historical source must not be read for 2024')
    return new Response(JSON.stringify({ values: dailyGrid }), { status: 200 })
  }

  const response = await readRainfallDashboardV2({ ...createConfig(), fetchImpl }, { source: 'google-sheets', tahun: 2024 })
  assert.equal(requestedUrls.length, 1)
  assert.equal(requestedUrls[0]?.includes('2024'), true)
  assert.equal(response.data.daily.availability, 'available')
  assert.deepEqual(response.data.daily.coverageYears, [2024])
  assert.equal(response.data.monthly.monthlySeries[0]?.rainfallMm, 50)
})

test('Rainfall v2 uses each selected historical sheet for both KPIs and estate summaries', async () => {
  const valuesByYear = [
    { year: 2020, ch: 120, hh: 4 },
    { year: 2021, ch: 220, hh: 10 },
    { year: 2022, ch: 350, hh: 14 },
    { year: 2023, ch: 480, hh: 16 },
  ]
  const sourceReads: number[] = []
  const fetchImpl: typeof fetch = async (input) => {
    const url = decodeURIComponent(String(input))
    const data = valuesByYear.find(({ year }) => url.includes(`'Tahun ${year}'!`))
    assert.ok(data, 'read the year-specific range')
    sourceReads.push(data.year)
    return new Response(JSON.stringify({ values: [
      ['Kebun', 'Bulan', 'CH', 'HH'],
      ['Kertowono', 'Januari', data.ch, data.hh],
    ] }))
  }

  for (const { year, ch, hh } of valuesByYear) {
    const response = await readRainfallDashboardV2({ ...createConfig(), fetchImpl }, { tahun: year })
    const { kpi, estateSummaries } = response.data.monthly
    assert.equal(response.meta.appliedFilters.tahun, year)
    assert.equal(kpi.totalOrAvgRainfallMm, ch)
    assert.equal(kpi.rainyDays, hh)
    assert.equal(kpi.intensityMmPerDay, ch / hh)
    assert.deepEqual(estateSummaries.map((row) => [row.year, row.totalRainfallMm, row.totalRainyDays]), [[year, ch, hh]])
    assert.equal(response.data.daily.peak, null)
  }
  assert.deepEqual(sourceReads, [2020, 2021, 2022, 2023])
})

test('Rainfall v2 all-years combines only monthly facts and labels daily coverage as partial', async () => {
  const fetchImpl: typeof fetch = async (input) => {
    const url = decodeURIComponent(String(input))
    return new Response(JSON.stringify({ values: url.includes('Tahun') ? historicalGrid : dailyGrid }), { status: 200 })
  }
  const response = await readRainfallDashboardV2({ ...createConfig(), fetchImpl }, { source: 'google-sheets' })

  assert.equal(response.data.daily.availability, 'partial')
  assert.deepEqual(response.data.daily.coverageYears, [2024, 2025])
  assert.match(response.data.daily.message ?? '', /2024-2025/)
  assert.deepEqual(response.data.monthly.source.yearsLoaded, [2020, 2021, 2022, 2023, 2024, 2025])
  assert.equal(response.data.monthly.climateMonthlyDistribution.byYear.length, 6)
})

test('Rainfall v2 reuses source read across filters and refresh invalidates it', async () => {
  const originalFetch = globalThis.fetch
  let reads = 0
  globalThis.fetch = async () => {
    reads++
    return new Response(JSON.stringify({ values: historicalGrid }), { status: 200 })
  }
  try {
    const config = createConfig()
    await readRainfallDashboardV2(config, { source: 'google-sheets', tahun: 2020, bulanAwal: 1, bulanAkhir: 1 })
    await readRainfallDashboardV2(config, { source: 'google-sheets', tahun: 2020, bulanAwal: 1, bulanAkhir: 2 })
    assert.equal(reads, 1, 'filter changes should reuse the raw source response')
    await readRainfallDashboardV2({ ...config, refreshSource: true }, { source: 'google-sheets', tahun: 2020 })
    assert.equal(reads, 2, 'manual refresh should fetch the source again')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('Rainfall v2 keeps monthly alerts separate and reports each extreme date in the active scope', async () => {
  const historical = [
    ['Kebun', 'Bulan', 'CH', 'HH'],
    ['Kertowono', 'Januari', 3500, 15],
    ['Bangelan', 'Januari', 120, 6],
    ['Bangelan', 'Februari', 50, 5],
    ['Kebun Tidak Melapor', 'Januari', '', ''],
  ]
  const daily = [
    ['Bulan', 'Tanggal', 'Kertowono', 'Bangelan'],
    ['Januari', 1, 175, 210],
    ['Januari', 2, 150, 0],
    ['Januari', 3, 151, ''],
    ['Januari', 4, 'invalid', 0],
    ['Februari', 1, 180, 0],
  ]
  const fetchImpl: typeof fetch = async (input) => new Response(JSON.stringify({
    values: decodeURIComponent(String(input)).includes('Tahun') ? historical : daily,
  }))
  const config = { ...createConfig(), fetchImpl }
  const response = await readRainfallDashboardV2(config, { bulanAwal: 1, bulanAkhir: 2 })
  const { monthly, daily: dailyResponse } = response.data
  assert.ok(monthly.alerts.every(({ severity, dateIso }) => severity !== 'EXTREME' && dateIso === undefined))
  const wet = monthly.alerts.find(({ id }) => id === 'WET|5K27|2020')
  assert.match(wet?.detail ?? '', /3\.500 mm.*1 bulan teramati/)
  const dry = monthly.alerts.find(({ id }) => id === 'DRY|5K31|2020')
  assert.match(dry?.detail ?? '', /tipe E.*2 bulan teramati/)
  assert.equal(dailyResponse.alerts.length, 8)
  assert.deepEqual(dailyResponse.alerts.map(({ dateIso }) => dateIso), [
    '2025-02-01', '2025-01-03', '2025-01-01', '2025-01-01',
    '2024-02-01', '2024-01-03', '2024-01-01', '2024-01-01',
  ])
  assert.equal(new Set(dailyResponse.alerts.map(({ id }) => id)).size, 8)

  const january = await readRainfallDashboardV2(config, { tahun: 2024, bulanAwal: 1, bulanAkhir: 1, kebun: '5K27' })
  assert.deepEqual(january.data.daily.alerts.map(({ dateIso, estateCode, metricValue }) => [dateIso, estateCode, metricValue]), [
    ['2024-01-03', '5K27', 151], ['2024-01-01', '5K27', 175],
  ])
  const noObservations = await readRainfallDashboardV2(config, { tahun: 2024, bulanAwal: 3, bulanAkhir: 3 })
  assert.deepEqual(noObservations.data.daily.coverageYears, [])
  assert.deepEqual(noObservations.data.daily.alerts, [])
  assert.deepEqual(noObservations.data.monthly.alerts, [])
})
