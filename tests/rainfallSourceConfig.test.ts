import test from 'node:test'
import assert from 'node:assert/strict'
import {
  defaultRainfallSheetRanges,
  getRainfallGoogleSourceConfig,
  isValidRainfallSpreadsheetId,
} from '../server/utils/rainfallSourceConfig.ts'
import { ProductionApiError } from '../server/utils/productionApiError.ts'

test('Rainfall Source Config: resolves 2024, 2025, 2026 with default SHEETS_JSON', () => {
  const result = getRainfallGoogleSourceConfig(
    {
      accessToken: 'test-token-123',
      rainfall2024SpreadsheetId: '1AbCdEfGhIjKlMnOpQrSt2024',
      rainfall2025SpreadsheetId: '1AbCdEfGhIjKlMnOpQrSt2025',
      rainfall2026SpreadsheetId: '1AbCdEfGhIjKlMnOpQrSt2026',
    },
    { env: {} },
  )

  assert.equal(result.accessToken, 'test-token-123')
  assert.deepEqual(result.configuredYears, [2024, 2025, 2026])
  assert.equal(result.sources.length, 3)
  assert.deepEqual(result.sources[0], {
    reportingYear: 2024,
    spreadsheetId: '1AbCdEfGhIjKlMnOpQrSt2024',
    sheetName: 'Curah Hujan 2024',
    range: "'Curah Hujan 2024'!A1:CG403",
  })
  assert.deepEqual(result.sources[1], {
    reportingYear: 2025,
    spreadsheetId: '1AbCdEfGhIjKlMnOpQrSt2025',
    sheetName: 'Curah Hujan 2025',
    range: "'Curah Hujan 2025'!A1:CG403",
  })
  assert.deepEqual(defaultRainfallSheetRanges(2025), [
    { sheetName: 'Curah Hujan 2025', range: 'A1:CG403' },
  ])
})

test('Rainfall Source Config: supports process.env fallback and custom SHEETS_JSON', () => {
  const result = getRainfallGoogleSourceConfig(
    {},
    {
      env: {
        NUXT_GOOGLE_SHEETS_RAINFALL2025_SPREADSHEET_ID: 'envSpreadsheetId2025Valid',
        NUXT_GOOGLE_SHEETS_RAINFALL2025_SHEETS_JSON: JSON.stringify([
          { sheetName: 'Curah Hujan 2025', range: 'A1:AI400' },
        ]),
      },
    },
  )

  assert.equal(result.accessToken, undefined)
  assert.deepEqual(result.configuredYears, [2025])
  assert.equal(result.sources.length, 1)
  assert.equal(result.sources[0]?.range, "'Curah Hujan 2025'!A1:AI400")
})

test('Rainfall Source Config: filters sources to requested tahun to save API quota', () => {
  const result = getRainfallGoogleSourceConfig(
    {
      rainfall2024SpreadsheetId: '1ValidSpreadsheetIdFor2024',
      rainfall2025SpreadsheetId: '1ValidSpreadsheetIdFor2025',
    },
    { tahun: 2025, env: {} },
  )

  assert.deepEqual(result.configuredYears, [2024, 2025])
  assert.equal(result.sources.length, 1)
  assert.equal(result.sources[0]?.reportingYear, 2025)

  assert.throws(
    () =>
      getRainfallGoogleSourceConfig(
        { rainfall2025SpreadsheetId: '1ValidSpreadsheetIdFor2025' },
        { tahun: 2024, env: {} },
      ),
    (err: unknown) =>
      err instanceof ProductionApiError
      && err.code === 'SOURCE_NOT_CONFIGURED'
      && err.statusCode === 503,
  )
})

test('Rainfall Source Config: throws 503 SOURCE_NOT_CONFIGURED when 0 years are configured', () => {
  assert.throws(
    () => getRainfallGoogleSourceConfig({}, { env: {} }),
    (err: unknown) =>
      err instanceof ProductionApiError
      && err.code === 'SOURCE_NOT_CONFIGURED'
      && err.statusCode === 503,
  )
})

test('Rainfall Source Config: rejects URLs, paths, placeholders, and short spreadsheet IDs', () => {
  assert.equal(isValidRainfallSpreadsheetId('https://docs.google.com/spreadsheets/d/1234567890'), false)
  assert.equal(isValidRainfallSpreadsheetId('folder/spreadsheetId12345'), false)
  assert.equal(isValidRainfallSpreadsheetId('MASUKKAN_SPREADSHEET_ID_DI_SINI'), false)
  assert.equal(isValidRainfallSpreadsheetId('MY_PLACEHOLDER_SHEET_ID'), false)
  assert.equal(isValidRainfallSpreadsheetId('short123'), false)
  assert.equal(isValidRainfallSpreadsheetId('1Valid_Sheet-ID_2025'), true)

  for (const badId of [
    'https://docs.google.com/spreadsheets/d/abc123456789',
    'MASUKKAN_SPREADSHEET_ID_2025',
    'PLACEHOLDER_RAINFALL_2025',
    'too_short',
  ]) {
    assert.throws(
      () =>
        getRainfallGoogleSourceConfig(
          { rainfall2025SpreadsheetId: badId },
          { env: {} },
        ),
      (err: unknown) =>
        err instanceof ProductionApiError
        && err.code === 'SOURCE_NOT_CONFIGURED'
        && err.statusCode === 503,
    )
  }
})

test('Rainfall Source Config: rejects invalid JSON, single-cell range, and duplicate ranges', () => {
  // Invalid JSON
  assert.throws(
    () =>
      getRainfallGoogleSourceConfig(
        {
          rainfall2025SpreadsheetId: '1ValidSpreadsheetId2025',
          rainfall2025SheetsJson: '{not-json',
        },
        { env: {} },
      ),
    (err: unknown) => err instanceof ProductionApiError && err.code === 'SOURCE_NOT_CONFIGURED' && err.statusCode === 503,
  )

  // Single-cell range (no colon)
  assert.throws(
    () =>
      getRainfallGoogleSourceConfig(
        {
          rainfall2025SpreadsheetId: '1ValidSpreadsheetId2025',
          rainfall2025SheetsJson: JSON.stringify([{ sheetName: 'Curah Hujan 2025', range: 'A1' }]),
        },
        { env: {} },
      ),
    (err: unknown) => err instanceof ProductionApiError && err.code === 'SOURCE_NOT_CONFIGURED' && err.statusCode === 503,
  )

  // Duplicate range
  assert.throws(
    () =>
      getRainfallGoogleSourceConfig(
        {
          rainfall2025SpreadsheetId: '1ValidSpreadsheetId2025',
          rainfall2025SheetsJson: JSON.stringify([
            { sheetName: 'Curah Hujan 2025', range: 'A1:CG403' },
            { sheetName: 'Curah Hujan 2025', range: 'A1:CG403' },
          ]),
        },
        { env: {} },
      ),
    (err: unknown) => err instanceof ProductionApiError && err.code === 'SOURCE_NOT_CONFIGURED' && err.statusCode === 503,
  )
})
