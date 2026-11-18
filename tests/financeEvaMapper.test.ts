import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseEvaFormatOkSheet,
  parseEvaRealSdSheet,
  parseEvaRkapSheet,
  combineEvaData,
  normalizeMonthName,
  parseEvaDetailSheet,
  parseEvaProfitDetailCutoffs,
  parseEvaProfitRealSdCutoffs,
  parseEvaProfitSnapshotCutoffs,
  auditEvaOperatingRkap,
} from '../server/utils/financeEvaMapper.ts'

test('EVA operating RKAP audit requires labeled estate values and independent YTD reconciliation', () => {
  const grid: unknown[][] = Array.from({ length: 200 }, () => Array(19).fill(''))
  const start = 180 // October cumulative block; copied month headings are ignored.
  for (const [column, name, code, rkap] of [
    [3, 'Pasewaran', '7K01', 200],
    [7, 'Glantangan', '7K19', -50],
    [11, 'Kendeng Lembu', '7K09', 0],
    [15, 'PTPN I REGIONAL 5', '7K*', 150],
  ] as const) {
    grid[2]![column] = name
    grid[start + 2]![column] = name
    grid[start + 3]![column] = code
    grid[start + 4]![column + 1] = 'RKAP'
    grid[start + 13]![column + 1] = rkap
  }
  grid[start + 13]![2] = 'LABA OPERASI'
  const detail = parseEvaDetailSheet(grid, 'KARET')!
  const plan = Object.fromEntries(Array.from({ length: 10 }, (_, index) => [index + 1, index === 9 ? 150_000 : 0]))
  const valid = auditEvaOperatingRkap(grid, detail, plan, 10)
  assert.equal(valid.reason, 'verified')
  assert.deepEqual([...valid.values!], [['PASEWARAN', 200_000], ['GLANTANGAN', -50_000], ['KENDENGLEMBU', 0]])

  grid[start + 3]![3] = 'INVALID'
  assert.equal(auditEvaOperatingRkap(grid, detail, plan, 10).reason, 'invalid-estate')
  grid[start + 3]![3] = '7K01'
  grid[start + 4]![4] = 'PER HA'
  assert.equal(auditEvaOperatingRkap(grid, detail, plan, 10).reason, 'invalid-header')
  grid[start + 4]![4] = 'RKAP'
  grid[start + 13]![8] = ''
  assert.equal(auditEvaOperatingRkap(grid, detail, plan, 10).reason, 'invalid-value')
  grid[start + 13]![8] = '#REF!'
  assert.equal(auditEvaOperatingRkap(grid, detail, plan, 10).reason, 'invalid-value')
  grid[start + 13]![8] = -50
  assert.equal(auditEvaOperatingRkap(grid, detail, { ...plan, 10: 999_000 }, 10).reason, 'total-mismatch')
  assert.equal(auditEvaOperatingRkap(grid, detail, { ...plan, 9: null }, 10).reason, 'missing-plan')
})

test('REAL SD profit uses labeled cumulative rows, keeps zero and negative allocations, and converts Rp 000', () => {
  const grid: unknown[][] = Array.from({ length: 80 }, () => [])
  for (const start of [0, 40]) {
    grid[start + 1] = ['', '', start ? '7K03' : '7K01', '']
    grid[start + 1]![1] = start ? 'Kebun Sungai Lembu' : 'Kebun Pasewaran'
    grid[start + 2] = Array(92).fill('')
    grid[start + 3] = Array(92).fill('')
    grid[start + 8] = ['', '', '', 'Penjualan Bersih']
    grid[start + 17] = ['', '', '', 'Beban Pokok Penjualan']
    grid[start + 37] = ['', '', '', 'Laba Sebelum Pajak']
    for (const [index, name] of ['Karet', 'Teh', 'Kopi Robusta', 'Kopi Arabika', 'Kakao Edel', 'Kakao Bulk'].entries()) {
      const col = 5 + index * 15 + 4
      grid[start + 2]![col] = 5
      grid[start + 3]![col] = name
    }
  }
  grid[8]![9] = 1_000; grid[17]![9] = 600; grid[37]![9] = -50
  grid[8]![39] = 0; grid[17]![39] = 0; grid[37]![39] = 0
  grid[48]![39] = 0; grid[57]![39] = 9_498_500; grid[77]![39] = -9_498_500
  const approved = [
    { month: 5, commodity: 'karet' as const, sourceSheet: 'KARET', status: 'complete' as const,
      records: [{ estateCode: '7K01', estateName: 'Pasewaran', grossProfit: 0, profitBeforeTax: 0, areaHa: null }] },
    { month: 5, commodity: 'robusta' as const, sourceSheet: 'KOPI ROB', status: 'complete' as const,
      records: [{ estateCode: '7K01', estateName: 'Pasewaran', grossProfit: 0, profitBeforeTax: 0, areaHa: null }] },
  ]
  const result = parseEvaProfitRealSdCutoffs(grid, approved)
  const karet = result.find((item) => item.month === 5 && item.commodity === 'karet')!
  const robusta = result.find((item) => item.month === 5 && item.commodity === 'robusta')!
  assert.equal(karet.status, 'complete')
  assert.equal(karet.records[0]?.grossProfit, 400_000)
  assert.equal(karet.records[0]?.profitBeforeTax, -50_000)
  assert.equal(robusta.records[0]?.grossProfit, 0)
  assert.equal(robusta.records[1]?.grossProfit, -9_498_500_000)
  assert.equal(robusta.records[1]?.profitBeforeTax, -9_498_500_000)
  assert.match(robusta.warnings?.[0] ?? '', /Sungai Lembu/)
})

test('Profit detail accepts copied headings but stops at the first REAL formula error', () => {
  const grid: unknown[][] = Array.from({ length: 80 }, () => [])
  for (const month of [1, 2, 3, 4]) {
    const start = (month - 1) * 20
    grid[start] = ['', 1, 'LABA RUGI KARET SD JANUARI 2026']
    grid[start + 2] = ['', '', '', 'Pasewaran', '', '', '', 'PTPN I REGIONAL 5']
    grid[start + 3] = ['', '', '', '7K01', '', '', '', '7K*']
    grid[start + 4] = ['', '', '', 'REAL', 'RKAP', '', '', 'REAL']
    grid[start + 9] = ['', '', 'LABA KOTOR', 0, 10, '', '', 100]
    grid[start + 16] = ['', '', 'LABA SEBELUM PPh', -5, 10, '', '', 100]
  }
  grid[2 * 20 + 8] = ['', '', 'BEBAN', '#REF!']
  const cutoffs = parseEvaProfitDetailCutoffs(grid, 'KARET')
  assert.equal(cutoffs[0]?.status, 'complete')
  assert.equal(cutoffs[0]?.records.length, 1)
  assert.equal(cutoffs[0]?.records[0]?.grossProfit, 0)
  assert.equal(cutoffs[0]?.records[0]?.profitBeforeTax, -5_000)
  assert.equal(cutoffs[1]?.status, 'complete')
  assert.equal(cutoffs[2]?.status, 'unavailable')
  assert.equal(cutoffs[2]?.records.length, 0)
  assert.match(cutoffs[2]?.warnings?.[0] ?? '', /Rumus REAL/)
  assert.equal(cutoffs[3]?.status, 'unavailable')
})

test('Profit snapshot uses D/F in Rp juta, C for area, and excludes Regional 5 and Aneka Kayu', () => {
  const grid: unknown[][] = [
    ['September'], ['Laba Rugi Komoditi Karet per Kebun'],
    ['No', 'Kebun', 'Luas TM (ha)', 'Laba Rugi sd. September 2026 (Rp. juta)'],
    ['', '', '', 'L/R Kotor', 'L/R Usaha', 'L/R sebelum Pajak'],
    ['', '', 'ha'],
    [1, 'Pasewaran', 100, 12, 9, -3],
    ['REGIONAL 5', '', 100, 12, 9, -3],
    ['Laba Rugi Komoditi Aneka Kayu per Kebun'],
    [1, 'Pasewaran', 500, 99, 99, 99],
  ]
  const cutoffs = parseEvaProfitSnapshotCutoffs(grid, 'FORMAT EVA SEPT')
  const karet = cutoffs.find((item) => item.commodity === 'karet')
  assert.equal(karet?.records.length, 1)
  assert.equal(karet?.records[0]?.grossProfit, 12_000_000)
  assert.equal(karet?.records[0]?.profitBeforeTax, -3_000_000)
  assert.equal(karet?.records[0]?.areaHa, 100)
  assert.equal(cutoffs.find((item) => item.commodity === 'teh')?.status, 'unavailable')
})

test('EVA Mapper 1: normalizeMonthName correctly maps Indonesian month strings', () => {
  assert.strictEqual(normalizeMonthName('Januari'), 1)
  assert.strictEqual(normalizeMonthName('September'), 9)
  assert.strictEqual(normalizeMonthName('Oktober'), 10)
  assert.strictEqual(normalizeMonthName('Desember'), 12)
})

test('EVA Mapper 2: parseEvaFormatOkSheet parses snapshot KPIs and isolates Regional 5', () => {
  const grid: unknown[][] = [
    ['September 2026', '', '', '', '', '', '', '', ''],
    ['Laba Rugi Komoditi Karet per Kebun', '', '', '', '', '', '', '', ''],
    ['No', 'Kebun', 'Luas TM (ha)', '', '', '', '', '', ''],
    ['', '', '', 'L/R Kotor', 'L/R Operasional', 'L/R sebelum Pajak', 'L/R Kotor', 'L/R Operasional', 'L/R sebelum Pajak'],
    ['1', 'PASEWARAN', 450, 1500, 800, 750, 1400, 750, 700],
    ['2', 'PTPN I REGIONAL 5', 5000, 25000, 12000, 11000, 24000, 11500, 10500],
  ]

  const res = parseEvaFormatOkSheet(grid)
  assert.strictEqual(res.reportingMonth, 'September 2026')
  assert.strictEqual(res.records.length, 1)

  const psw = res.records[0]
  assert.strictEqual(psw.estateCode, '7K01')
  assert.strictEqual(psw.estateName, 'Pasewaran')
  assert.strictEqual(psw.commodity, 'karet')
  // Converted from Rp. Juta to Full IDR (* 1e6)
  assert.strictEqual(psw.real.grossProfit, 1500000000)
  assert.strictEqual(psw.real.operatingProfit, 800000000)
  assert.strictEqual(psw.real.profitBeforeTax, 750000000)

  // Regional 5 isolation
  assert.ok(res.regionalConsolidated)
  assert.strictEqual(res.regionalConsolidated.estateCode, 'REG5')
  assert.strictEqual(res.regionalConsolidated.real.grossProfit, 25000000000)
})

test('EVA snapshot scopes titled commodity sections and skips Rakyat and Aneka Kayu', () => {
  const grid: unknown[][] = [
    ['Oktober'],
    ['Laba Rugi Komoditi Karet per Kebun'],
    ['No', 'Kebun', 'Luas TM', 'Rp Juta', '', '', 'Laba Rugi per Ha'],
    ['', '', '', 'L/R Kotor', 'L/R Operasional', 'L/R sebelum Pajak'],
    ['1', 'Glantangan', 100, 200, 0, 150],
    ['Laba Rugi Komoditi Karet Rakyat'],
    ['2', 'Rakyat A', 50, 90, 80, 70],
    ['Laba Rugi Komoditi Teh per Kebun'],
    ['3', 'Wonosari', 100, 300, '', 200],
    ['4', 'PTPN I REGIONAL 5', 1000, 500, 400, 300],
    ['Laba Rugi Komoditi Aneka Kayu'],
    ['5', 'Kayu A', 50, 80, 70, 60],
    ['Laba Rugi Komoditi Kopi Robusta per Kebun'],
    ['6', 'Pasewaran', 100, 500, -30, 400],
  ]
  const result = parseEvaFormatOkSheet(grid, 'FORMAT EVA OKT')
  assert.deepEqual(result.records.map(({ estateName, commodity, real }) =>
    [estateName, commodity, real.operatingProfit]), [
    ['Glantangan', 'karet', 0],
    ['Wonosari', 'teh', null],
    ['Pasewaran', 'robusta', -30_000_000],
  ])
  assert.equal(result.regionalConsolidated?.estateCode, 'REG5')
  assert.equal(result.records[0]?.rkap.operatingProfit, null, 'per-Ha columns are not RKAP')
})

test('EVA Mapper: FORMAT EVA per-hectare columns are not parsed as RKAP', () => {
  const grid: unknown[][] = [
    ['Agustus'],
    ['Laba Rugi Komoditi Karet per Kebun'],
    ['No', 'Kebun', 'Luas TM', 'Laba Rugi sd. Agustus 2026', '', '', 'Laba Rugi per Ha sd. Agustus 2026'],
    ['', '', '', 'L/R Kotor', 'L/R Operasional', 'L/R sebelum Pajak', 'L/R Kotor', 'L/R Operasional', 'L/R sebelum Pajak'],
    ['1', 'Pasewaran', 450, 1500, 800, 750, 3, 2, 1],
  ]

  const result = parseEvaFormatOkSheet(grid, 'FORMAT EVA')
  assert.equal(result.records[0]?.real.operatingProfit, 800000000)
  assert.equal(result.records[0]?.rkap.grossProfit, null)
  assert.equal(result.records[0]?.rkap.operatingProfit, null)
  assert.equal(result.records[0]?.rkap.profitBeforeTax, null)
})

test('EVA Mapper 3: parseEvaRealSdSheet parses Net Sales REAL (Account AA) across 12 months', () => {
  const grid: unknown[][] = [
    ['Estate', 'Unit', 'Akun', 'Deskripsi', 'SD Lalu', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'],
    ['PASEWARAN', 'PSW', 'AA', 'Penjualan Bersih', 0, 50000, 60000, 55000, 70000, 65000, 80000, 75000, 85000, 90000, 40000, '', ''],
  ]

  const res = parseEvaRealSdSheet(grid)
  assert.strictEqual(res.accountRecords.length, 1)

  const rec = res.accountRecords[0]
  assert.strictEqual(rec.estateCode, '7K01')
  // Converted from Rp. 000 to Full IDR (* 1000)
  assert.strictEqual(rec.monthlySales[1], 50000000) // Jan
  assert.strictEqual(rec.monthlySales[9], 90000000) // Sep
  assert.strictEqual(rec.monthlySales[10], 40000000) // Okt
  assert.strictEqual(rec.monthlySales[11], null) // Nov (empty)

  // Consolidated monthly net sales sum
  assert.strictEqual(res.monthlyNetSalesReal[1], 50000000)
  assert.strictEqual(res.monthlyNetSalesReal[9], 90000000)
})

test('EVA Mapper: live REAL SD commodity blocks are not parsed as flat monthly rows', () => {
  const commodityHeader: unknown[] = Array(21).fill('')
  commodityHeader[5] = 'Karet'
  commodityHeader[20] = 'Teh '
  const grid: unknown[][] = [
    [],
    ['PSW', 'Kebun Pasewaran', '7K01', 'Uraian'],
    ['PSW', 'Kebun Pasewaran', 'KODE'],
    commodityHeader,
    [], [], [], [],
    ['PSW', 'Kebun Pasewaran', 'AA', 'Penjualan Bersih', '', 100],
  ]

  const result = parseEvaRealSdSheet(grid)
  assert.equal(result.isCommodityCumulativeLayout, true)
  assert.equal(result.accountRecords.length, 0)
  assert.deepEqual(result.monthlyNetSalesReal, {})
})

test('EVA Mapper 4: parseEvaRkapSheet parses Net Sales RKAP across 12 months and annual target', () => {
  const grid: unknown[][] = [
    ['Estate', 'Unit', 'Akun', 'Komoditas', 'Kategori', 'Deskripsi', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des', 'Tahunan'],
    ['PASEWARAN', 'PSW', 'AA', 'Karet', 'Sales', 'Penjualan Bersih RKAP', 52000, 58000, 60000, 65000, 70000, 75000, 80000, 82000, 88000, 85000, 80000, 78000, 873000],
  ]

  const res = parseEvaRkapSheet(grid)
  assert.strictEqual(res.accountRecords.length, 1)

  const rec = res.accountRecords[0]
  assert.strictEqual(rec.estateCode, '7K01')
  assert.strictEqual(rec.monthlySales[1], 52000000) // Jan RKAP
  assert.strictEqual(rec.monthlySales[9], 88000000) // Sep RKAP
  assert.strictEqual(rec.annualTotal, 873000000) // Annual RKAP
})

test('EVA Mapper: live RKAP REKAP sections preserve monthly plans, zero, and dash', () => {
  const grid: unknown[][] = [
    ['', '', 'Laba (Rugi) Komoditi KARET'],
    ['KR', 'REKAP', '', '', '', 'Penjualan Bersih', 100, 200, 0],
    ['KR', 'REKAP', '', '', 'Laba (Rugi) Usaha', '', 10, 20, 0],
    ['', '', 'Laba (Rugi) Komoditi KOPI ROBUSTA'],
    ['ROB', 'REKAP', '', '', '', 'Penjualan Bersih', '-', 300],
    ['ROB', 'REKAP', '', '', 'Laba (Rugi) Usaha', '', '-', 30],
  ]
  const result = parseEvaRkapSheet(grid)
  assert.equal(result.monthlyNetSalesByCommodity?.get('karet')?.[1], 100000)
  assert.equal(result.monthlyNetSalesByCommodity?.get('karet')?.[3], 0)
  assert.equal(result.monthlyNetSalesByCommodity?.get('robusta')?.[1], null)
  assert.equal(result.monthlyNetSalesByCommodity?.get('robusta')?.[2], 300000)
  assert.equal(result.monthlyNetSalesRkap[2], 500000)
  assert.equal(result.monthlyOperatingProfitByCommodity?.get('karet')?.[2], 20000)
})

test('EVA Mapper: RKAP REKAP profit rows map monthly gross profit and PBT without turning dashes into zero', () => {
  const grid: unknown[][] = [
    ['', '', 'Laba (Rugi) Komoditi KARET'],
    ['', 'REKAP', 'Laba Kotor', '', 'Laba Kotor', '', 100, 0, '-'],
    ['', 'REKAP', 'Laba (Rugi) Sebelum Pajak', '', 'Laba (Rugi) Sebelum Pajak', '', -50, 20, 0],
    ['', '', 'Laba (Rugi) Komoditi KOPI ARABIKA'],
    ['', 'REKAP', 'Laba Kotor', '', 'Laba Kotor', '', '-', 30, 40],
    ['', 'REKAP', 'Laba (Rugi) Sebelum Pajak', '', 'Laba (Rugi) Sebelum Pajak', '', -10, 0, 60],
    ['', '', 'Laba (Rugi) Komoditi TEH'],
    ['', 'REKAP', '', '', '', 'Penjualan Bersih', 500],
    ['', 'REKAP', '', '', '', 'Beban Pokok Penjualan', 300],
    ['', 'REKAP', 'Laba Kotor', '', 'Laba Kotor', '', '-'],
  ]
  const result = parseEvaRkapSheet(grid)
  assert.equal(result.monthlyGrossProfitByCommodity?.get('karet')?.[1], 100_000)
  assert.equal(result.monthlyGrossProfitByCommodity?.get('karet')?.[2], 0)
  assert.equal(result.monthlyGrossProfitByCommodity?.get('karet')?.[3], null)
  assert.equal(result.monthlyGrossProfitByCommodity?.get('arabika')?.[1], null)
  assert.equal(result.monthlyGrossProfitByCommodity?.get('teh')?.[1], 200_000)
  assert.equal(result.monthlyProfitBeforeTaxByCommodity?.get('karet')?.[1], -50_000)
  assert.equal(result.monthlyProfitBeforeTaxByCommodity?.get('arabika')?.[2], 0)
})

test('EVA Mapper 5: combineEvaData combines snapshot, realSd, and rkap datasets', () => {
  const formatOkGrid: unknown[][] = [
    ['September', '', '', '', '', '', '', '', ''],
    ['Laba Rugi', '', '', '', '', '', '', '', ''],
    ['No', 'Kebun', 'Luas TM', '', '', '', '', '', ''],
    ['', '', '', 'L/R Kotor', 'L/R Operasional', 'L/R sebelum Pajak', 'L/R Kotor', 'L/R Operasional', 'L/R sebelum Pajak'],
    ['1', 'PASEWARAN', 450, 1500, 800, 750, 1400, 750, 700],
  ]

  const realSdGrid: unknown[][] = [
    ['Estate', 'Unit', 'Akun', 'Deskripsi', 'SD Lalu', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'],
    ['PASEWARAN', 'PSW', 'AA', 'Penjualan', 0, 50000, 60000, 55000, 70000, 65000, 80000, 75000, 85000, 90000, 40000, '', ''],
  ]

  const rkapGrid: unknown[][] = [
    ['Estate', 'Unit', 'Akun', 'Komoditas', 'Kategori', 'Deskripsi', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des', 'Tahunan'],
    ['PASEWARAN', 'PSW', 'AA', 'Karet', 'Sales', 'Penjualan', 52000, 58000, 60000, 65000, 70000, 75000, 80000, 82000, 88000, 85000, 80000, 78000, 873000],
  ]

  const combined = combineEvaData(formatOkGrid, realSdGrid, rkapGrid)
  assert.ok(combined.snapshot)
  assert.ok(combined.realSd)
  assert.ok(combined.rkap)

  const pswSales = combined.monthlySalesByEstate.get('7K01')
  assert.ok(pswSales)
  assert.strictEqual(pswSales.real[1], 50000000)
  assert.strictEqual(pswSales.rkap[1], 52000000)
})

test('EVA Mapper 6: parses detail P&L, preserves zero/null, derives monthly from cumulative, and excludes Regional 5', () => {
  const grid: unknown[][] = Array.from({ length: 240 }, () => Array(11).fill(''))
  grid[0] = ['', '', 'LABA RUGI KARET SD JANUARI']
  grid[2][3] = 'PASEWARAN'
  grid[2][7] = 'PTPN I REGIONAL 5'

  for (let month = 1; month <= 12; month++) {
    const start = (month - 1) * 20
    grid[start + 7][0] = 'Penjualan Bersih'
    grid[start + 9][0] = 'LABA KOTOR'
    grid[start + 13][0] = 'LABA OPERASI'
    grid[start + 16][0] = 'LABA SEBELUM PPh'

    grid[start + 7][3] = month === 2 ? '' : month === 3 ? 0 : month * 100
    grid[start + 7][4] = month * 120
    grid[start + 9][3] = month * 80
    grid[start + 9][4] = month * 90
    grid[start + 13][3] = month * 50
    grid[start + 13][4] = month * 60
    grid[start + 16][3] = month * 40
    grid[start + 16][4] = month * 45

    grid[start + 7][7] = month * 1000
    grid[start + 7][8] = month * 1200
    grid[start + 9][7] = month * 800
    grid[start + 9][8] = month * 900
    grid[start + 13][7] = month * 500
    grid[start + 13][8] = month * 600
    grid[start + 16][7] = month * 400
    grid[start + 16][8] = month * 450
  }

  const result = parseEvaDetailSheet(grid, 'KARET')
  assert.ok(result)
  assert.equal(result.records.length, 2)
  assert.equal(result.records[0]?.cumulative[1].netSales.real, 100000)
  assert.equal(result.records[0]?.monthly[2].netSales.real, null, 'Blank cumulative value must remain unavailable')
  assert.equal(result.records[0]?.cumulative[3].netSales.real, 0, 'Explicit zero must remain zero')
  assert.equal(result.records[0]?.monthly[3].netSales.real, null, 'Delta cannot be fabricated after a missing prior value')
  assert.equal(result.cumulativeTotals[1].netSales.real, 100000)
  assert.equal(result.cumulativeTotals[1].netSales.rkap, 120000)
  assert.equal(result.records[0]?.monthly[2].netSales.rkap, 240000, 'Net Sales RKAP is monthly in the source')
  assert.equal(result.records[0]?.cumulative[2].netSales.rkap, 360000)
  assert.equal(result.cumulativeTotals[1].operatingProfit.real, 50000)
})
