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
  resolveEvaEstateInfo,
} from '../server/utils/financeEvaMapper.ts'
import { aggregateProfitCutoff } from '../server/utils/financeCalculationService.ts'

test('November preserves official regional adjustments separately from estate metrics', () => {
  const heading = ['Laba Rugi Komoditi Karet per Kebun']
  const september = [
    ['September'], heading, ['No', 'Kebun', 'Luas TM', 'Rp. juta'],
    ['', '', '', 'L/R Kotor', 'L/R Operasional', 'L/R sebelum Pajak'],
    [1, 'Pasewaran', 10, 6, 4, 3],
  ]
  const november = [
    ['November'], heading, ['No', 'Kebun', 'Luas TM', 'Rp. juta', '', 'per Ha'],
    ['', '', '', 'L/R Kotor', 'L/R sebelum Pajak', 'L/R Kotor', 'L/R sebelum Pajak'],
    [1, 'Pasewaran', 10, 8, 3, 800, 300],
    ['REGIONAL 5', '', '', 8, 4],
  ]
  const [karet] = parseEvaProfitSnapshotCutoffs(november, 'FORMAT EVA NOV', september)
  assert.equal(karet?.grossProfitStatus, 'complete')
  assert.equal(karet?.records[0]?.grossProfit, 8_000_000)
  assert.equal(karet?.records[0]?.profitBeforeTax, 3_000_000)
  assert.match(karet?.warnings?.join(' ') ?? '', /penyesuaian di luar baris kebun/)
  const cutoffs = [karet!]
  const regional = aggregateProfitCutoff(cutoffs, [], 11, 'karet')
  assert.equal(regional.profitBeforeTaxReal, 4_000_000)
  assert.equal(regional.profitBeforeTaxPerHaReal, 300_000)
  assert.equal(aggregateProfitCutoff(cutoffs, [], 11, 'karet', cutoffs, ['karet'], true).profitBeforeTaxReal, 3_000_000)
  november[4]![1] = 'Malangsari'
  const unmatched = parseEvaProfitSnapshotCutoffs(november, 'FORMAT EVA NOV', september)
  assert.equal(unmatched[0]?.records[0]?.grossProfit, null)
  assert.equal(aggregateProfitCutoff(unmatched, [], 11, 'karet').grossProfitReal, 8_000_000)
})

test('EVA detail aliases join one REAL SD estate without fabricating absent blocks', () => {
  assert.equal(resolveEvaEstateInfo('KDL').code, '7K09')
  assert.equal(resolveEvaEstateInfo('KEND').code, '7K09')
  assert.equal(resolveEvaEstateInfo('KENDENGLEMBU').code, '7K09')
  assert.equal(resolveEvaEstateInfo('Pancur Angkrek').code, '7K14')
  assert.equal(resolveEvaEstateInfo('Wonosari').code, '7K28')
  const detailGrid: unknown[][] = Array.from({ length: 20 }, () => [])
  detailGrid[2] = ['', '', '', 'Kendeng Lembu', '', '', '', 'Kendeng Lembu']
  detailGrid[3] = ['', '', '', 'KEND', '', '', '', 'KDL']
  detailGrid[4] = ['', '', '', 'REAL', '', '', '', 'REAL']
  detailGrid[9] = ['', '', 'LABA KOTOR', 5, '', '', '', 5]
  detailGrid[16] = ['', '', 'LABA SEBELUM PPh', 1, '', '', '', 1]
  const detail = parseEvaProfitDetailCutoffs(detailGrid, 'KARET')[0]!
  assert.equal(detail.records.length, 1)
  assert.equal(detail.records[0]?.estateCode, '7K09')
  assert.equal(detail.status, 'partial', 'duplicate aliases must not be summed')
  detailGrid[3]![7] = '7K16'
  const conflicting = parseEvaProfitDetailCutoffs(detailGrid, 'KARET')[0]!
  assert.equal(conflicting.records.length, 1, 'a numeric code conflicting with a verified name is unresolved')
  detailGrid[3]![7] = 'KDL'

  const realGrid: unknown[][] = Array.from({ length: 196 }, () => [])
  const start = 158 // The HPP account lands at source row 175.
  realGrid[start] = ['', 'Kebun Kendeng Lembu', '7K09']
  realGrid[start + 1] = Array(12).fill(''); realGrid[start + 1]![11] = 7
  realGrid[start + 2] = Array(12).fill(''); realGrid[start + 2]![11] = 'Karet'
  realGrid[start + 7] = ['', '', '', 'Penjualan Bersih', '', '', '', '', '', '', '', 20_000_000]
  realGrid[start + 16] = ['', '', '', 'Beban Pokok Penjualan', '', '', '', '', '', '', '', 15_430_231.608]
  realGrid[start + 36] = ['', '', '', 'Laba Sebelum Pajak', '', '', '', '', '', '', '', 100]
  const july = { ...detail, month: 7 }
  const cutoff = parseEvaProfitRealSdCutoffs(realGrid, [july]).find((row) => row.month === 7 && row.commodity === 'karet')!
  assert.equal(cutoff.records.length, 1)
  assert.equal(cutoff.records[0]?.hpp, 15_430_231_608)
  assert.equal(cutoff.records[0]?.hppSourceSigned, 15_430_231_608)
  assert.equal(cutoff.records[0]?.sourceCells?.hpp?.cell, 'L175')
  assert.equal(cutoff.records[0]?.sourceCells?.hpp?.state, 'VALID_NONZERO')
  assert.equal(cutoff.records.some((row) => row.estateCode === '7K31'), false)
})

test('EVA detail waterfall reads twelve labeled accounts and preserves zero, negative, and absent rows', () => {
  const labels = ['Penjualan Bersih', 'Beban Pokok Penjualan', 'LABA KOTOR', 'Beban Pemasaran dan Penjualan',
    'Beban Umum dan Administrasi', 'Beban Operasi Lainnya', 'LABA OPERASI', 'Pendapatan di Luar Usaha',
    'Beban Keuangan', 'LABA SEBELUM PPh', 'Penyusutan dan Amortisasi', 'EBITDA']
  const grid: unknown[][] = Array.from({ length: 20 }, () => [])
  grid[2]![3] = 'Pasewaran'
  for (const [index, label] of labels.entries()) {
    grid[index + 7]![2] = label
    grid[index + 7]![3] = index === 1 ? -40 : index === 5 ? 0 : index + 1
    grid[index + 7]![4] = index + 1
  }
  grid[11]![2] = 'Label salah'
  const parsed = parseEvaDetailSheet(grid, 'KARET')!
  const accounts = parsed.records[0]?.waterfallAccounts?.[1]
  assert.equal(Object.keys(accounts ?? {}).length, 12)
  assert.equal(accounts?.cogs?.real, -40_000)
  assert.equal(accounts?.['other-operating-expense']?.real, 0)
  assert.equal(accounts?.['admin-expense']?.real, null, 'a wrong label cannot be read by row position alone')
})

test('EVA detail matrix accounts use labeled rows in column C and never guess an unlabeled offset', () => {
  const grid: unknown[][] = Array.from({ length: 140 }, () => [])
  grid[2]![3] = 'Pasewaran'
  for (let month = 1; month <= 7; month++) {
    const start = (month - 1) * 20
    grid[start + 7]![2] = 'Penjualan Bersih'
    grid[start + 7]![3] = month * 100
    grid[start + 7]![4] = 120 // Monthly RKAP, accumulated once by the mapper.
    grid[start + 9]![2] = 'LABA KOTOR'
    grid[start + 9]![3] = month === 3 ? 0 : month * 40
    grid[start + 9]![4] = month * 45
    grid[start + 13]![2] = 'LABA OPERASI'
    grid[start + 13]![3] = month === 5 ? -20 : month * 10
    grid[start + 13]![4] = month * 12
    grid[start + 16]![2] = 'LABA SEBELUM PPh'
    grid[start + 16]![3] = month * 5
    grid[start + 16]![4] = month * 6
  }
  // A shifted label must be found; the former positional fallback would read 999.
  grid[6]![2] = 'Penjualan Bersih'
  grid[6]![3] = 100
  grid[6]![4] = 120
  grid[7]![2] = 'Akun lain'
  grid[7]![3] = 999
  grid[7]![4] = 999
  // A missing label must not turn an unrelated amount into gross profit.
  grid[129]![2] = 'Akun lain'
  grid[129]![3] = 999
  grid[129]![4] = 999
  const record = parseEvaDetailSheet(grid, 'KARET')!.records[0]!
  assert.equal(record.cumulative[1]!.netSales.real, 100_000)
  assert.equal(record.cumulative[3]!.grossProfit.real, 0)
  assert.equal(record.cumulative[5]!.operatingProfit.real, -20_000)
  assert.equal(record.cumulative[7]!.netSales.rkap, 840_000)
  assert.equal(record.cumulative[7]!.grossProfit.real, null)
  assert.equal(record.waterfallAccounts?.[7]?.['gross-profit']?.real, null)
})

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

test('RKAP estate Gross Profit uses labeled monthly rows and checks commodity REKAP', () => {
  const grid: unknown[][] = Array.from({ length: 85 }, () => [])
  grid[0] = ['', '', 'Laba (Rugi) Komoditi Karet']
  grid[1] = ['', '', 'Korporat']
  grid[3] = ['', 'REKAP', 'Laba Kotor', '', 'Laba Kotor', '']
  grid[29] = ['', '', 'Laba (Rugi) Komoditi Karet']
  grid[30] = ['', '', 'Glantangan']
  grid[43] = ['', 'GLT', 'Laba Kotor', '', 'Laba Kotor', '']
  grid[58] = ['', '', 'Laba (Rugi) Komoditi Karet']
  grid[59] = ['', '', 'Pasewaran']
  grid[72] = ['', 'PSW', 'Laba Kotor', '', 'Laba Kotor', '']
  for (let month = 1; month <= 10; month++) {
    const glantangan = month === 2 ? -10 : month * 100
    const pasewaran = month === 2 ? 0 : 50
    grid[43]![5 + month] = glantangan
    grid[72]![5 + month] = pasewaran
    grid[3]![5 + month] = glantangan + pasewaran
  }
  const parsed = parseEvaRkapSheet(grid)
  const plans = parsed.monthlyGrossProfitByEstateCommodity?.get('karet')
  assert.equal(plans?.get('GLANTANGAN')?.[1], 100_000)
  assert.equal(plans?.get('GLANTANGAN')?.[2], -10_000)
  assert.equal(plans?.get('PASEWARAN')?.[2], 0)
  assert.equal(plans?.get('GLANTANGAN')?.[10], 1_000_000)
  grid[3]![15] = 1_051
  assert.equal(parseEvaRkapSheet(grid).monthlyGrossProfitByEstateCommodity?.get('karet')?.get('GLANTANGAN')?.[10], 1_000_000,
    'A one-unit Rp 000 source rounding difference is accepted')
  grid[3]![15] = 999_999
  const mismatched = parseEvaRkapSheet(grid)
  assert.equal(mismatched.monthlyGrossProfitByEstateCommodity?.get('karet')?.get('GLANTANGAN')?.[10], null,
    'A commodity reconciliation failure invalidates the estate plan for that month')
  assert.equal(mismatched.matrixEstatePlans?.grossProfit?.get('karet')?.get('GLANTANGAN')?.[10], 1_000_000,
    'the observed source amount remains available for the matrix')
  assert.equal(mismatched.matrixRekapMatches?.grossProfit?.get('karet')?.[10], false)
  grid[3]![15] = 1_050
  grid[43]![15] = '#REF!'
  assert.equal(parseEvaRkapSheet(grid).monthlyGrossProfitByEstateCommodity?.get('karet')?.get('GLANTANGAN')?.[10], null,
    'A formula error must not become a zero plan')
})

test('RKAP estate Profit Before Tax preserves negative and zero plans and rejects mismatched months', () => {
  const grid: unknown[][] = Array.from({ length: 60 }, () => [])
  grid[0] = ['', '', 'Laba (Rugi) Komoditi Karet']
  grid[1] = ['', '', 'Korporat']
  grid[3] = ['', 'REKAP', 'Laba (Rugi) Sebelum Pajak', '', 'Laba (Rugi) Sebelum Pajak', '', -10, 0]
  grid[29] = ['', '', 'Laba (Rugi) Komoditi Karet']
  grid[30] = ['', '', 'Glantangan']
  grid[54] = ['', 'GLT', 'Laba (Rugi) Sebelum Pajak', '', 'Laba (Rugi) Sebelum Pajak', '', -10, 0]
  const plans = parseEvaRkapSheet(grid).monthlyProfitBeforeTaxByEstateCommodity?.get('karet')?.get('GLANTANGAN')
  assert.equal(plans?.[1], -10_000)
  assert.equal(plans?.[2], 0)
  grid[3]![7] = 500
  assert.equal(parseEvaRkapSheet(grid).monthlyProfitBeforeTaxByEstateCommodity?.get('karet')?.get('GLANTANGAN')?.[2], null)
  grid[3]![7] = 0
  grid[54]![7] = '#REF!'
  assert.equal(parseEvaRkapSheet(grid).monthlyProfitBeforeTaxByEstateCommodity?.get('karet')?.get('GLANTANGAN')?.[2], null)
})

test('RKAP estate Operating Profit uses labeled monthly source rows, including zero and loss', () => {
  const grid: unknown[][] = Array.from({ length: 60 }, () => [])
  grid[0] = ['', '', 'Laba (Rugi) Komoditi Karet']
  grid[1] = ['', '', 'Korporat']
  grid[3] = ['', 'REKAP', '', '', '', 'Laba (Rugi) Usaha', 10, -5, 0]
  grid[29] = ['', '', 'Laba (Rugi) Komoditi Karet']
  grid[30] = ['', '', 'Kalisanen']
  grid[43] = ['', 'KLS', '', '', '', 'Laba (Rugi) Usaha', 10, -5, 0]
  const plans = parseEvaRkapSheet(grid).monthlyOperatingProfitByEstateCommodity?.get('karet')?.get('KALISANEN')
  assert.deepEqual([plans?.[1], plans?.[2], plans?.[3]], [10_000, -5_000, 0])
  grid[43]![7] = '#REF!'
  assert.equal(parseEvaRkapSheet(grid).monthlyOperatingProfitByEstateCommodity?.get('karet')?.get('KALISANEN')?.[2], null)
})

test('RKAP Teh combined Wonosari heading maps only to Wonosari', () => {
  const grid: unknown[][] = Array.from({ length: 46 }, () => [])
  grid[0] = ['', '', 'Laba (Rugi) Komoditi Teh']
  grid[1] = ['', '', 'Korporat']
  grid[3] = ['', 'REKAP', 'Laba Kotor', '', 'Laba Kotor', '', 300]
  grid[29] = ['', '', 'Laba (Rugi) Komoditi Teh']
  grid[30] = ['', '', 'Wonosari (GGB + BNT)']
  grid[43] = ['', 'WRI', 'Laba Kotor', '', 'Laba Kotor', '', 300]
  const plans = parseEvaRkapSheet(grid).monthlyGrossProfitByEstateCommodity?.get('teh')
  assert.equal(plans?.get('WONOSARI')?.[1], 300_000)
  assert.equal(plans?.get('GUNUNGGAMBIR'), undefined)
  assert.deepEqual(parseEvaRkapSheet(grid).matrixReportingGroups?.get('teh')?.get('WONOSARI'), {
    label: 'Wonosari (GGB + BNT)', estateCodes: ['7K28', '7K26', '7K32'],
  })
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
  grid[8]![9] = 1_000; grid[17]![9] = -600; grid[37]![9] = -50
  grid[26] = ['', '', '', 'LABA OPERASI', '', '', '', '', '', 25]
  grid[8]![39] = 0; grid[17]![39] = 0; grid[37]![39] = 0
  grid[48]![39] = 0; grid[57]![39] = 9_498_500; grid[77]![39] = -9_498_500
  for (const col of [40, 41]) {
    for (const start of [0, 40]) {
      grid[start + 2]![col] = col === 40 ? 6 : 7
      grid[start + 3]![col] = 'Kopi Robusta'
    }
    grid[48]![col] = 0; grid[57]![col] = 0; grid[77]![col] = 0
  }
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
  assert.equal(karet.records[0]?.netSales, 1_000_000)
  assert.equal(karet.records[0]?.hpp, 600_000)
  assert.equal(karet.records[0]?.hppSourceSigned, -600_000)
  assert.equal(karet.records[0]?.operatingProfit, 25_000)
  assert.equal(karet.records[0]?.profitBeforeTax, -50_000)
  assert.equal(robusta.records[0]?.grossProfit, 0)
  assert.equal(robusta.records[0]?.sourceCells?.hpp?.state, 'VALID_ZERO')
  assert.equal(robusta.records[1]?.grossProfit, -9_498_500_000)
  assert.equal(robusta.records[1]?.profitBeforeTax, -9_498_500_000)
  assert.match(robusta.warnings?.[0] ?? '', /Sungai Lembu/)
  const laterZero = result.find((item) => item.month === 7 && item.commodity === 'robusta')
    ?.records.find((item) => item.estateCode === '7K03')
  assert.equal(laterZero?.netSales, 0, 'an estate observed earlier retains an explicit later zero')
  assert.equal(laterZero?.grossProfit, 0)
})

test('REAL SD keeps Gross Profit when the matching detail and PBT are incomplete', () => {
  const grid: unknown[][] = Array.from({ length: 40 }, () => [])
  grid[0] = ['', 'Kebun Pasewaran', '7K01']
  grid[1] = Array(7).fill(''); grid[1]![6] = 2
  grid[2] = Array(7).fill(''); grid[2]![6] = 'Karet'
  grid[7] = ['', '', '', 'Penjualan Bersih', '', '', 100]
  grid[16] = ['', '', '', 'Beban Pokok Penjualan', '', '', 40]
  grid[36] = ['', '', '', 'Laba Sebelum Pajak', '', '', '#REF!']
  const record = { estateCode: '7K01', estateName: 'Pasewaran', grossProfit: 60_000, profitBeforeTax: null, areaHa: null }
  const detail = [
    { month: 1, commodity: 'karet' as const, sourceSheet: 'KARET', status: 'complete' as const, records: [record] },
    { month: 2, commodity: 'karet' as const, sourceSheet: 'KARET', status: 'partial' as const, records: [record] },
    { month: 3, commodity: 'karet' as const, sourceSheet: 'KARET', status: 'complete' as const,
      records: [{ ...record, grossProfit: 99_000 }] },
  ]
  const cutoff = parseEvaProfitRealSdCutoffs(grid, detail).find((item) => item.month === 2 && item.commodity === 'karet')!
  assert.equal(cutoff.grossProfitStatus, 'complete')
  assert.equal(cutoff.records[0]?.grossProfit, 60_000)
  assert.equal(cutoff.records[0]?.sourceCells?.hpp?.reconciliation, 'VERIFIED',
    'compare REAL SD against the detail row for the same month, not a later cutoff')
  assert.equal(cutoff.status, 'partial')
  assert.equal(cutoff.records[0]?.sourceCells?.profitBeforeTax?.state, 'SOURCE_ERROR')
  grid[16]![6] = ''
  const missing = parseEvaProfitRealSdCutoffs(grid, detail).find((item) => item.month === 2 && item.commodity === 'karet')!
  assert.equal(missing.records[0]?.sourceCells?.hpp?.state, 'MISSING_CELL')
})

test('Snapshot Gross Profit remains valid when PBT has a formula error', () => {
  const grid: unknown[][] = [
    ['September'], ['Laba Rugi Komoditi Karet per Kebun'],
    ['No', 'Kebun', 'Luas TM (ha)', 'Laba Rugi sd. September 2026 (Rp. juta)'],
    ['', '', '', 'L/R Kotor', 'L/R Usaha', 'L/R sebelum Pajak'],
    [], [1, 'Pasewaran', 100, -12, 9, '#REF!'],
  ]
  const cutoff = parseEvaProfitSnapshotCutoffs(grid, 'FORMAT EVA SEPT').find((item) => item.commodity === 'karet')!
  assert.equal(cutoff.grossProfitStatus, 'complete')
  assert.equal(cutoff.records[0]?.grossProfit, -12_000_000)
  assert.equal(cutoff.status, 'partial')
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
  assert.equal(cutoffs[2]?.grossProfitStatus, 'complete', 'unrelated formula errors must not discard Gross Profit')
  assert.equal(cutoffs[2]?.records[0]?.grossProfit, 0)
  assert.match(cutoffs[2]?.warnings?.[0] ?? '', /Rumus REAL/)
  assert.equal(cutoffs[3]?.status, 'unavailable')
  assert.equal(cutoffs[3]?.grossProfitStatus, 'complete')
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

test('EVA August snapshot normalizes declared Rp 000 for all REAL profit fields', () => {
  const grid: unknown[][] = [
    ['Agustus'], ['Laba Rugi Komoditi Karet per Kebun'],
    ['No', 'Kebun', 'Luas TM', 'Rp 000', '', '', 'Laba Rugi per Ha'],
    ['', '', '', 'L/R Kotor', 'L/R Operasional', 'L/R sebelum Pajak'],
    ['1', 'Pasewaran', 450, 1_500_000, -800_000, 750_000],
  ]
  const record = parseEvaFormatOkSheet(grid, 'FORMAT EVA').records[0]
  assert.equal(record?.real.grossProfit, 1_500_000_000)
  assert.equal(record?.real.operatingProfit, -800_000_000)
  assert.equal(record?.real.profitBeforeTax, 750_000_000)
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
  assert.equal(result.monthlyHppByCommodity?.get('teh')?.[1], 300_000)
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
