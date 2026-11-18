import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseLm13Number,
  isFinanceFormulaError as isFormulaError,
  getCommodityFromSheetName,
  detectLm13Columns,
  parseLm13Sheet,
  resolveEstateInfo,
} from '../server/utils/financeLm13Mapper.ts'

test('LM13 Mapper 1: parseLm13Number handles valid numbers and preserves numeric zero', () => {
  const zero = parseLm13Number(0)
  assert.strictEqual(zero.value, 0)
  assert.strictEqual(zero.isBlank, false)
  assert.strictEqual(zero.isError, false)

  const num = parseLm13Number(1250000)
  assert.strictEqual(num.value, 1250000)
  assert.strictEqual(num.isError, false)
})

test('LM13 Mapper 2: parseLm13Number distinguishes blank, dash, and formula errors without zero coercion', () => {
  const blank = parseLm13Number('')
  assert.strictEqual(blank.value, null)
  assert.strictEqual(blank.isBlank, true)

  const nullVal = parseLm13Number(null)
  assert.strictEqual(nullVal.value, null)
  assert.strictEqual(nullVal.isBlank, true)

  const dash = parseLm13Number('-')
  assert.strictEqual(dash.value, null)
  assert.strictEqual(dash.isBlank, true)

  const refErr = parseLm13Number('#REF!')
  assert.strictEqual(refErr.value, null)
  assert.strictEqual(refErr.isFormulaError, true)
  assert.strictEqual(refErr.isError, true)

  const divErr = parseLm13Number('#DIV/0!')
  assert.strictEqual(divErr.value, null)
  assert.strictEqual(divErr.isFormulaError, true)
})

test('LM13 Mapper 3: parseLm13Number handles Indonesian/European comma decimals and Rp prefix', () => {
  const p1 = parseLm13Number('Rp. 1.250.000,50')
  assert.strictEqual(p1.value, 1250000.5)

  const p2 = parseLm13Number('15,75%')
  assert.strictEqual(p2.value, 15.75)
})

test('LM13 Mapper 4: getCommodityFromSheetName identifies all 6 core commodities and rejects invalid sheets', () => {
  assert.strictEqual(getCommodityFromSheetName('LM 13 KRT'), 'karet')
  assert.strictEqual(getCommodityFromSheetName('LM 13 TEH'), 'teh')
  assert.strictEqual(getCommodityFromSheetName('LM 13 ARB'), 'arabika')
  assert.strictEqual(getCommodityFromSheetName('LM 13 ROB'), 'robusta')
  assert.strictEqual(getCommodityFromSheetName('LM 13 EDEL'), 'edelweis')
  assert.strictEqual(getCommodityFromSheetName('LM 13 BULK'), 'bulk')

  assert.throws(() => {
    getCommodityFromSheetName('LM13 ARB RAKYAT')
  })
})

test('LM13 Mapper 5: resolveEstateInfo identifies estates, special allocation, and Regional 5', () => {
  const psw = resolveEstateInfo('PASEWARAN')
  assert.strictEqual(psw.code, '7K01')
  assert.strictEqual(psw.isRegionalConsolidated, false)
  assert.strictEqual(psw.isSpecialAllocation, false)

  const reg5 = resolveEstateInfo('PTPN I REGIONAL 5')
  assert.strictEqual(reg5.code, 'REG5')
  assert.strictEqual(reg5.isRegionalConsolidated, true)

  const special = resolveEstateInfo('DEPRE PBK KLJ & BLW')
  assert.strictEqual(special.isSpecialAllocation, true)
  assert.strictEqual(special.isRegionalConsolidated, false)
})

test('LM13 Mapper 6: parseLm13Sheet parses 40-row monthly blocks and normalizes costs to Full IDR (* 1000)', () => {
  // Construct a synthetic 50-row grid with 2 estates on both Monthly (Cols 2..7) and Cumulative (Cols 10..15)
  const grid: unknown[][] = Array.from({ length: 50 }, () => Array(20).fill(''))

  grid[0][0] = 'BULAN'
  grid[0][1] = 'BEBAN PRODUKSI'
  grid[0][9] = 's.d. BULAN'

  grid[1][2] = 'PASEWARAN'
  grid[1][5] = 'REGIONAL 5'
  grid[1][10] = 'PASEWARAN'
  grid[1][13] = 'REGIONAL 5'

  grid[2][2] = 'REAL'; grid[2][3] = 'RKAP'; grid[2][4] = '%'
  grid[2][5] = 'REAL'; grid[2][6] = 'RKAP'; grid[2][7] = '%'
  grid[2][10] = 'REAL'; grid[2][11] = 'RKAP'; grid[2][12] = '%'
  grid[2][13] = 'REAL'; grid[2][14] = 'RKAP'; grid[2][15] = '%'

  // Month 1 (Jan): block starts at row index 3
  // Pasewaran Real values in Ribuan Rp:
  grid[3][2] = 500 // Areal Ha
  grid[5][2] = 20000 // Dry Production Kg
  grid[15][2] = 60000 // Plant Subtotal (Rp. 60.000 ribu = 60.000.000 IDR)
  grid[24][2] = 40000 // Proc Subtotal (Rp. 40.000 ribu = 40.000.000 IDR)
  grid[27][2] = 10000 // Dep Subtotal (Rp. 10.000 ribu = 10.000.000 IDR)
  grid[28][2] = 110000 // Total Cost (Rp. 110.000 ribu = 110.000.000 IDR)
  grid[39][2] = 5000 // Cash Cost / kg (Rp 5.000/kg)
  grid[40][2] = 5500 // HPP / kg (Rp 5.500/kg)

  // Pasewaran RKAP values:
  grid[3][3] = 520
  grid[5][3] = 22000
  grid[15][3] = 65000
  grid[24][3] = 42000
  grid[27][3] = 10000
  grid[28][3] = 117000

  // Regional 5 values:
  grid[3][5] = 5000
  grid[5][5] = 200000
  grid[15][5] = 600000
  grid[24][5] = 400000
  grid[27][5] = 100000
  grid[28][5] = 1100000

  // Cumulative mirrors
  grid[3][10] = 500
  grid[5][10] = 20000
  grid[15][10] = 60000
  grid[24][10] = 40000
  grid[27][10] = 10000
  grid[28][10] = 110000

  const res = parseLm13Sheet('LM 13 KRT', grid)
  assert.strictEqual(res.commodity, 'karet')
  assert.strictEqual(res.estates.length, 2)

  // Find Jan record for Pasewaran
  const pswJan = res.records.find((r) => r.estateCode === '7K01' && r.month === 1)
  assert.ok(pswJan)
  assert.strictEqual(pswJan.isRegionalConsolidated, false)

  // Verify Full IDR conversion (* 1000)
  assert.strictEqual(pswJan.monthly.real.plantCost.subtotal, 60000000)
  assert.strictEqual(pswJan.monthly.real.processingCost.subtotal, 40000000)
  assert.strictEqual(pswJan.monthly.real.depreciationCost.subtotal, 10000000)
  assert.strictEqual(pswJan.monthly.real.cashCost, 100000000) // 60M + 40M
  assert.strictEqual(pswJan.monthly.real.totalProductionCost, 110000000) // 100M + 10M

  // Rates are kept as Rp/Kg (not multiplied by 1000)
  assert.strictEqual(pswJan.monthly.real.ratesPerKg.cashCostPerKg, 5000)
  assert.strictEqual(pswJan.monthly.real.ratesPerKg.hppPerKg, 5500)

  // Check Regional 5 record
  const reg5Jan = res.records.find((r) => r.isRegionalConsolidated && r.month === 1)
  assert.ok(reg5Jan)
  assert.strictEqual(reg5Jan.estateCode, 'REG5')
})
