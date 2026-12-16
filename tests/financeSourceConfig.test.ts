import test from 'node:test'
import assert from 'node:assert'
import {
  APPROVED_FINANCE_LM13_SHEETS,
  APPROVED_LM13_SHEET_NAMES,
  APPROVED_FINANCE_EVA_PRIMARY_SHEETS,
  getFinanceGoogleSourceConfig,
  isValidFinanceSpreadsheetId as isValidSpreadsheetId,
  qualifyFinanceRange as qualifyRange,
} from '../server/utils/financeSourceConfig.ts'
import { ProductionApiError } from '../server/utils/productionApiError.ts'

test('Finance Source Config 1: Validates spreadsheet ID validation helper', () => {
  assert.strictEqual(isValidSpreadsheetId('1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'), true)
  assert.strictEqual(isValidSpreadsheetId('short_id'), false)
  assert.strictEqual(isValidSpreadsheetId('https://docs.google.com/spreadsheets/d/abc'), false)
  assert.strictEqual(isValidSpreadsheetId('MASUKKAN_SPREADSHEET_ID_DISINI'), false)
  assert.strictEqual(isValidSpreadsheetId('your_placeholder_id_here'), false)
  assert.strictEqual(isValidSpreadsheetId(''), false)
  assert.strictEqual(isValidSpreadsheetId(undefined), false)
})

test('Finance Source Config 2: qualifyRange adds single-quotes properly', () => {
  assert.strictEqual(qualifyRange('LM 13 KRT', 'A1:CX485'), "'LM 13 KRT'!A1:CX485")
  assert.strictEqual(qualifyRange("Owner's Sheet", 'A1:B10'), "'Owner''s Sheet'!A1:B10")
})

test('Finance Source Config 3: Rejects missing EVA spreadsheet ID with SOURCE_NOT_CONFIGURED', () => {
  assert.throws(
    () => {
      getFinanceGoogleSourceConfig({
        financeEvaSpreadsheetId: '',
        financeLm13SpreadsheetId: 'valid_lm13_spreadsheet_id_12345',
      })
    },
    (err: any) => {
      assert(err instanceof ProductionApiError)
      assert.strictEqual(err.code, 'SOURCE_NOT_CONFIGURED')
      assert.strictEqual(err.statusCode, 503)
      assert(err.message.includes('EVA'))
      return true
    }
  )
})

test('Finance Source Config 4: Rejects missing LM13 spreadsheet ID with SOURCE_NOT_CONFIGURED', () => {
  assert.throws(
    () => {
      getFinanceGoogleSourceConfig({
        financeEvaSpreadsheetId: 'valid_eva_spreadsheet_id_12345',
        financeLm13SpreadsheetId: '',
      })
    },
    (err: any) => {
      assert(err instanceof ProductionApiError)
      assert.strictEqual(err.code, 'SOURCE_NOT_CONFIGURED')
      assert.strictEqual(err.statusCode, 503)
      assert(err.message.includes('LM13'))
      return true
    }
  )
})

test('Finance Source Config 5: Resolves valid config with default 6 LM13 sheets and primary EVA sheets', () => {
  const config = getFinanceGoogleSourceConfig({
    financeEvaSpreadsheetId: 'valid_eva_spreadsheet_id_12345',
    financeLm13SpreadsheetId: 'valid_lm13_spreadsheet_id_12345',
  })

  assert.strictEqual(config.evaSpreadsheetId, 'valid_eva_spreadsheet_id_12345')
  assert.strictEqual(config.lm13SpreadsheetId, 'valid_lm13_spreadsheet_id_12345')

  // LM13 must have exactly 6 sheets
  assert.strictEqual(config.lm13Sheets.length, 6)
  const lm13Names = config.lm13Sheets.map((s) => s.sheetName)
  assert.deepStrictEqual(lm13Names, APPROVED_LM13_SHEET_NAMES)

  // Verify none of the Rakyat sheets or CEK are in LM13
  assert.strictEqual(lm13Names.includes('LM13 ARB RAKYAT'), false)
  assert.strictEqual(lm13Names.includes('LM13 ROB RAKYAT'), false)
  assert.strictEqual(lm13Names.includes('CEK'), false)
  assert.strictEqual(lm13Names.includes('Sheet4'), false)

  // EVA default primary sheets
  assert.strictEqual(config.evaSheets.length, 6)
  const evaNames = config.evaSheets.map((s) => s.sheetName)
  assert.strictEqual(evaNames.includes('FORMAT EVA'), true)
  assert.strictEqual(evaNames.includes('FORMAT EVA SEPT'), true)
  assert.strictEqual(evaNames.includes('FORMAT EVA OKT'), true)
  assert.strictEqual(config.evaSheets.find(sheet => sheet.sheetName === 'FORMAT EVA NOV')?.range, 'A1:G63')
  assert.strictEqual(evaNames.includes('FORMAT EVA OK'), false)
  assert.strictEqual(evaNames.includes('REAL SD'), true)
  assert.strictEqual(evaNames.includes('RKAP'), true)
  assert.strictEqual(config.evaSheets.find((sheet) => sheet.sheetName === 'RKAP')?.range, 'A1:S3138')

  // Total sources
  assert.strictEqual(config.allSources.length, 12)
})

test('Finance Source Config 6: Custom JSON override parses and validates A1 ranges', () => {
  const config = getFinanceGoogleSourceConfig({
    financeEvaSpreadsheetId: 'valid_eva_spreadsheet_id_12345',
    financeLm13SpreadsheetId: 'valid_lm13_spreadsheet_id_12345',
    financeLm13SheetsJson: JSON.stringify([
      { sheetName: 'LM 13 KRT', range: 'A1:CX500' },
    ]),
  })

  const krt = config.lm13Sheets.find((s) => s.sheetName === 'LM 13 KRT')
  assert.strictEqual(krt?.range, 'A1:CX500')
  assert.strictEqual(krt?.qualifiedRange, "'LM 13 KRT'!A1:CX500")
})

test('Finance Source Config 7: Invalid A1 range in override throws SOURCE_NOT_CONFIGURED', () => {
  assert.throws(
    () => {
      getFinanceGoogleSourceConfig({
        financeEvaSpreadsheetId: 'valid_eva_spreadsheet_id_12345',
        financeLm13SpreadsheetId: 'valid_lm13_spreadsheet_id_12345',
        financeLm13SheetsJson: JSON.stringify([
          { sheetName: 'LM 13 KRT', range: 'B1:CX500' }, // Not starting from A
        ]),
      })
    },
    (err: any) => {
      assert(err instanceof ProductionApiError)
      assert.strictEqual(err.code, 'SOURCE_NOT_CONFIGURED')
      return true
    }
  )
})

test('Finance Source Config 8: EVA detail overrides retain required primary sheets', () => {
  const config = getFinanceGoogleSourceConfig({
    financeEvaSpreadsheetId: 'valid_eva_spreadsheet_id_12345',
    financeLm13SpreadsheetId: 'valid_lm13_spreadsheet_id_12345',
    financeEvaSheetsJson: JSON.stringify([
      { sheetName: 'KARET', range: 'A1:BP245' },
      { sheetName: 'TEH', range: 'A1:Y245' },
    ]),
  })

  const evaNames = config.evaSheets.map((sheet) => sheet.sheetName)
  assert.deepStrictEqual(evaNames.slice(0, 6), Object.values(APPROVED_FINANCE_EVA_PRIMARY_SHEETS).map((sheet) => sheet.sheetName))
  assert.deepStrictEqual(evaNames.slice(6), ['KARET', 'TEH'])
  assert.strictEqual(config.evaSheets.find((sheet) => sheet.sheetName === 'FORMAT EVA')?.isPrimaryMapping, true)
  assert.strictEqual(config.evaSheets.find((sheet) => sheet.sheetName === 'KARET')?.isPrimaryMapping, false)
})

test('Finance Source Config: primary EVA override changes range without duplicating the tab', () => {
  const config = getFinanceGoogleSourceConfig({
    financeEvaSpreadsheetId: 'valid_eva_spreadsheet_id_12345',
    financeLm13SpreadsheetId: 'valid_lm13_spreadsheet_id_12345',
    financeEvaSheetsJson: JSON.stringify([{ sheetName: 'FORMAT EVA', range: 'A1:I100' }]),
  })

  assert.strictEqual(config.evaSheets.filter((sheet) => sheet.sheetName === 'FORMAT EVA').length, 1)
  assert.strictEqual(config.evaSheets.find((sheet) => sheet.sheetName === 'FORMAT EVA')?.range, 'A1:I100')
})

test('Finance Source Config 9: blank Nuxt sheet config falls back to environment JSON', () => {
  const previous = process.env.NUXT_GOOGLE_SHEETS_FINANCE_EVA_SHEETS_JSON
  process.env.NUXT_GOOGLE_SHEETS_FINANCE_EVA_SHEETS_JSON = JSON.stringify([
    { sheetName: 'KARET', range: 'A1:BP245' },
  ])

  try {
    const config = getFinanceGoogleSourceConfig({
      financeEvaSpreadsheetId: 'valid_eva_spreadsheet_id_12345',
      financeLm13SpreadsheetId: 'valid_lm13_spreadsheet_id_12345',
      financeEvaSheetsJson: '',
      googleSheets: { financeEvaSheetsJson: '' },
    })

    assert.strictEqual(config.evaSheets.length, 7)
    assert.strictEqual(config.evaSheets.at(-1)?.sheetName, 'KARET')
  } finally {
    if (previous === undefined) delete process.env.NUXT_GOOGLE_SHEETS_FINANCE_EVA_SHEETS_JSON
    else process.env.NUXT_GOOGLE_SHEETS_FINANCE_EVA_SHEETS_JSON = previous
  }
})
