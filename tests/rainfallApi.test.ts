import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRuntimeGoogleSheetsAccessTokenProvider } from '../server/utils/googleSheetsAccessToken.ts'
import { ProductionApiError } from '../server/utils/productionApiError.ts'
import {
  formatRainfallErrorResponse,
  parseRainfallQuery,
  readRainfallDashboard,
} from '../server/utils/rainfallDashboardService.ts'

function createSyntheticRainfallGrid(year: number) {
  return [
    ['PTPN I REGIONAL 5'],
    [`CURAH HUJAN ${year}`],
    [''],
    ['', '', 'CURAH HUJAN (mm)'],
    ['Bulan', 'Tanggal', 'Pasewaran', 'Kalikempit', 'Kertowono'],
    ['Januari', 1, 120, 45, '-'],
    ['', 2, 0, 160, 0],
    ['Februari', 1, 80, 95, ''],
    ['Mei', 1, 110, 130, 0],
    ['Jumlah', '', 310, 430, 0],
  ]
}

test('Rainfall API: readRainfallDashboard returns 200 canonical envelope with mock fetchImpl', async () => {
  const requestedUrls: string[] = []
  const fetchImpl: typeof fetch = async (input, init) => {
    const auth = new Headers(init?.headers).get('authorization')
    assert.equal(auth, 'Bearer test-adc-token')
    const url = decodeURIComponent(String(input))
    requestedUrls.push(url)
    const year = url.includes('2024') ? 2024 : 2025
    return new Response(JSON.stringify({ values: createSyntheticRainfallGrid(year) }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  const res = await readRainfallDashboard(
    {
      sources: [
        {
          reportingYear: 2024,
          spreadsheetId: '1RainfallSheetId2024',
          sheetName: 'Curah Hujan 2024',
          range: "'Curah Hujan 2024'!A1:CG403",
        },
        {
          reportingYear: 2025,
          spreadsheetId: '1RainfallSheetId2025',
          sheetName: 'Curah Hujan 2025',
          range: "'Curah Hujan 2025'!A1:CG403",
        },
      ],
      configuredYears: [2024, 2025],
      accessTokenProvider: createRuntimeGoogleSheetsAccessTokenProvider('test-adc-token'),
      fetchImpl,
    },
    { agregasi: 'avg' },
  )

  assert.equal(res.apiVersion, 'v1')
  assert.equal(requestedUrls.length, 2)
  assert.equal(res.data.source.id, 'google-sheets')
  assert.equal(res.data.source.connectionStatus, 'available')
  assert.deepEqual(res.data.source.yearsLoaded, [2024, 2025])
  assert.deepEqual(res.data.source.sheetNames, ['Curah Hujan 2024', 'Curah Hujan 2025'])
  // Kertowono is all-zero so only Pasewaran & Kalikempit are active reporting
  assert.equal(res.data.kpi.reportingEstatesCount, 2)
  assert.equal(res.data.kpi.totalEstatesCount, 3)
  assert.equal(res.data.kpi.maxDailyMm, 160)
  assert.equal(res.data.kpi.maxDailyEstate, 'Kalikempit')
  assert.equal(res.data.kpi.maxDailyBmkg, 'ekstrem')
  assert.equal(res.meta.qualityDiagnostics.dashNormalizedCount, 2)
  assert.equal(res.data.monthlySeries.length, 12)
  assert.equal(res.data.polarSeries.length, 12)
})

test('Rainfall API: maps 403 ACCESS_TOKEN_SCOPE_INSUFFICIENT to SOURCE_AUTH_FAILED (502)', async () => {
  const fetchImpl: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        error: {
          code: 403,
          message: 'Request had insufficient authentication scopes.',
          details: [{ reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }],
        },
      }),
      { status: 403, headers: { 'Content-Type': 'application/json' } },
    )

  await assert.rejects(
    () =>
      readRainfallDashboard({
        sources: [
          {
            reportingYear: 2025,
            spreadsheetId: '1RainfallSheetId2025',
            sheetName: 'Curah Hujan 2025',
            range: "'Curah Hujan 2025'!A1:CG403",
          },
        ],
        accessTokenProvider: createRuntimeGoogleSheetsAccessTokenProvider('bad-scope-token'),
        fetchImpl,
      }),
    (err: unknown) =>
      err instanceof ProductionApiError
      && err.code === 'SOURCE_AUTH_FAILED'
      && err.statusCode === 502,
  )
})

test('Rainfall API: validates query parameters and rejects invalid inputs with 400 INVALID_QUERY', () => {
  // Valid minimal query
  assert.deepEqual(parseRainfallQuery({ source: 'google-sheets' }), {
    tahun: undefined,
    bulanAwal: undefined,
    bulanAkhir: undefined,
    kebun: undefined,
    agregasi: 'avg',
  })

  // Valid full query
  assert.deepEqual(
    parseRainfallQuery({
      source: 'google-sheets',
      tahun: '2025',
      bulanAwal: '1',
      bulanAkhir: '6',
      kebun: '5K05',
      agregasi: 'max',
    }),
    {
      tahun: 2025,
      bulanAwal: 1,
      bulanAkhir: 6,
      kebun: '5K05',
      agregasi: 'max',
    },
  )

  const invalidCases: Array<Record<string, unknown>> = [
    {},
    { source: 'development' },
    { source: 'google-sheets', tahun: '99' },
    { source: 'google-sheets', tahun: '1999' },
    { source: 'google-sheets', tahun: '2101' },
    { source: 'google-sheets', tahun: 'abc' },
    { source: 'google-sheets', bulanAwal: '0' },
    { source: 'google-sheets', bulanAkhir: '13' },
    { source: 'google-sheets', bulanAwal: '8', bulanAkhir: '4' },
    { source: 'google-sheets', agregasi: 'sum' },
  ]

  for (const badQuery of invalidCases) {
    assert.throws(
      () => parseRainfallQuery(badQuery),
      (err: unknown) =>
        err instanceof ProductionApiError
        && err.code === 'INVALID_QUERY'
        && err.statusCode === 400,
      `Expected INVALID_QUERY for ${JSON.stringify(badQuery)}`,
    )
  }
})

test('Rainfall API: formatRainfallErrorResponse sanitizes internal errors and endpoint validates before config', () => {
  const safe = formatRainfallErrorResponse(
    new Error('Secret token ya29.abc and spreadsheet 1SecretSpreadsheetId leaked'),
    'req_rf_test',
  )
  assert.equal(safe.apiVersion, 'v1')
  assert.equal(safe.requestId, 'req_rf_test')
  assert.equal(safe.error.code, 'INTERNAL_ERROR')
  assert.equal(safe.error.message.includes('ya29'), false)
  assert.equal(safe.error.message.includes('1SecretSpreadsheetId'), false)

  // Verify endpoint route enforces parseRainfallQuery BEFORE useRuntimeConfig and uses ADC provider
  const routeSource = readFileSync('server/api/v1/dashboard/rainfall.get.ts', 'utf8')
  const parseIdx = routeSource.indexOf('parseRainfallQuery(')
  const runtimeIdx = routeSource.indexOf('useRuntimeConfig(')
  assert.ok(parseIdx > 0 && runtimeIdx > 0 && parseIdx < runtimeIdx, 'Query validation must execute before useRuntimeConfig')
  assert.ok(routeSource.includes('createGoogleSheetsAccessTokenProvider('))
})
