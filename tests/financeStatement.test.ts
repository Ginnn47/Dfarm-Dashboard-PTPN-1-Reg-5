import assert from 'node:assert/strict'
import test from 'node:test'
import { parseEvaStatementReal, parseEvaStatementRkap, type EvaDataset } from '../server/utils/financeEvaMapper.ts'
import { buildJulyStatementTree } from '../server/utils/financeStatementService.ts'

test('REAL SD July reads cumulative estate accounts, preserving zero, negative and missing cells', () => {
  const grid: unknown[][] = Array.from({ length: 40 }, () => [])
  grid[0]![2] = '7K01'
  grid[1]![11] = 7
  const set = (offset: number, code: string, label: string, value: unknown) => {
    grid[offset]![2] = code; grid[offset]![3] = label; grid[offset]![11] = value
  }
  set(4, '', 'Ekspor', 100)
  set(5, '', 'Lokal', 0)
  set(6, '', 'Aset Biologis', '')
  set(7, 'AA', 'Penjualan Bersih', 100)
  set(16, 'BB', 'Beban Pokok Penjualan', 60)
  set(22, 'CC', 'Beban Pemasaran dan Penjualan', -5)
  set(23, 'GG', 'Beban Keuangan', -3)
  set(25, 'EE', '', -12)
  set(28, '', 'Beban Operasi Lainnya', -4)
  set(36, '', 'Laba Sebelum Pajak', -2)
  set(37, 'HH', 'Depresiasi & Amortisasi', 0)
  const records = parseEvaStatementReal(grid)
  const get = (id: string) => records.find((record) => record.accountId === id)!
  assert.equal(get('aa-export').amount, 100_000)
  assert.equal(get('aa-local').amount, 0)
  assert.equal(get('aa-biological').state, 'missing')
  assert.equal(get('ee').amount, -12_000)
  assert.equal(get('cc').amount, -5_000)
  assert.equal(get('gg').amount, -3_000)
  assert.equal(get('ee-expense').amount, -4_000)
  assert.equal(get('pbt').amount, -2_000)
  assert.equal(get('hh').state, 'available')
})

test('RKAP REKAP monthly values become July YTD once; HPP depreciation remains distinct from HH', () => {
  const grid: unknown[][] = Array.from({ length: 20 }, () => [])
  grid[0]![2] = 'Laba (Rugi) Komoditi KARET'
  const set = (index: number, label: string, detail = '') => {
    grid[index]![1] = 'REKAP'; grid[index]![3] = detail; grid[index]![5] = label
    for (let column = 6; column <= 12; column++) grid[index]![column] = 2
  }
  set(1, 'Penjualan Bersih')
  set(2, 'Beban Penyusutan dan Amortisasi')
  set(3, 'Beban Umum dan Administrasi', 'Beban Administrasi/Umum (Kanreg)')
  grid[4]![1] = 'REKAP'; grid[4]![4] = 'Laba (Rugi) Sebelum Pajak'
  for (let column = 6; column <= 12; column++) grid[4]![column] = 3
  const records = parseEvaStatementRkap(grid)
  assert.equal(records.find((record) => record.accountId === 'aa')?.amount, 14_000)
  assert.equal(records.find((record) => record.accountId === 'bb-depreciation')?.amount, 14_000)
  assert.equal(records.find((record) => record.accountId === 'dd-office')?.amount, 14_000)
  assert.equal(records.find((record) => record.accountId === 'pbt')?.amount, 21_000)
  assert.equal(records.some((record) => record.accountId === 'hh'), false)
})

test('RKAP estate detail remains separate from commodity REKAP', () => {
  const grid: unknown[][] = Array.from({ length: 8 }, () => [])
  grid[0]![2] = 'Laba (Rugi) Komoditi KARET'; grid[1]![2] = 'Korporat'
  grid[2]![1] = 'REKAP'; grid[2]![5] = 'Penjualan Bersih'
  grid[3]![2] = 'Laba (Rugi) Komoditi Karet'; grid[4]![2] = 'Pasewaran'
  grid[5]![1] = 'PSW'; grid[5]![5] = 'Penjualan Bersih'
  for (let column = 6; column <= 12; column++) {
    grid[2]![column] = 10; grid[5]![column] = 2
  }
  const observations = parseEvaStatementRkap(grid)
  assert.equal(observations.find((item) => item.accountId === 'aa' && !item.estateName)?.amount, 70_000)
  assert.equal(observations.find((item) => item.accountId === 'aa' && item.estateName === 'Pasewaran')?.amount, 14_000)
})

test('statement retains REAL-only and RKAP-only rows, and does not compare a single estate with commodity REKAP', () => {
  const data = { statementReal: [
    { commodity: 'karet', estateCode: '7K01', accountId: 'aa-export', amount: 0, state: 'available', source: 'REAL SD', cell: 'L6' },
    { commodity: 'karet', estateCode: '7K01', accountId: 'aa', amount: 20_000, state: 'available', source: 'REAL SD', cell: 'L9' },
  ], statementRkap: [
    { commodity: 'karet', accountId: 'aa', amount: 18_000, state: 'available', source: 'RKAP REKAP', cell: 'G7:M7' },
    { commodity: 'karet', accountId: 'bb-depreciation', amount: 1_000, state: 'available', source: 'RKAP REKAP', cell: 'G12:M12' },
  ] } as unknown as EvaDataset
  const population = [{ commodity: 'karet' as const, estateCode: '7K01' }]
  const regional = buildJulyStatementTree(data, population, false, {})
  assert.equal(regional.find((row) => row.id === 'aa-export')?.real.amount, 0)
  assert.equal(regional.find((row) => row.id === 'aa-export')?.rkap.amount, null)
  assert.equal(regional.find((row) => row.id === 'bb-depreciation')?.rkap.amount, 1_000)
  assert.equal(regional.find((row) => row.id === 'aa')?.variance, 2_000)
  assert.equal(regional.find((row) => row.id === 'ebitda')?.real.status, 'unverified')
  const estate = buildJulyStatementTree(data, population, true, {})
  assert.equal(estate.find((row) => row.id === 'aa')?.rkap.amount, null)
  assert.equal(estate.find((row) => row.id === 'aa')?.variance, null)
  data.statementRkap!.push({ commodity: 'karet', estateName: 'Pasewaran', accountId: 'aa',
    amount: 16_000, state: 'available', source: 'RKAP kebun', cell: 'G36:M36' })
  const matched = buildJulyStatementTree(data, [{ ...population[0]!, estateName: 'Pasewaran' }], true, {})
  assert.equal(matched.find((row) => row.id === 'aa')?.rkap.amount, 16_000)
  assert.equal(matched.find((row) => row.id === 'aa')?.variance, 4_000)
})

test('statement calculates observed partial comparisons without replacing missing amounts', () => {
  const data = { statementReal: [
    { commodity: 'karet', estateCode: '7K01', accountId: 'aa', amount: 20_000, state: 'available', source: 'REAL SD', cell: 'L9' },
    { commodity: 'karet', estateCode: '7K01', accountId: 'ee-income', amount: 2_000, state: 'available', source: 'REAL SD', cell: 'L30' },
    { commodity: 'karet', estateCode: '7K01', accountId: 'gg', amount: 0, state: 'available', source: 'REAL SD', cell: 'L36' },
  ], statementRkap: [
    { commodity: 'karet', accountId: 'aa', amount: 10_000, state: 'partial', source: 'RKAP REKAP', cell: 'G7:M7' },
    { commodity: 'karet', accountId: 'ee-income', amount: 1_000, state: 'partial', source: 'RKAP REKAP', cell: 'G30:M30' },
    { commodity: 'karet', accountId: 'gg', amount: 0, state: 'available', source: 'RKAP REKAP', cell: 'G36:M36' },
  ] } as unknown as EvaDataset
  const population = [
    { commodity: 'karet' as const, estateCode: '7K01' },
    { commodity: 'karet' as const, estateCode: '7K02' },
  ]
  const rows = buildJulyStatementTree(data, population, false, {})
  const sales = rows.find((row) => row.id === 'aa')!
  assert.equal(sales.real.status, 'partial')
  assert.equal(sales.rkap.status, 'partial')
  assert.equal(sales.variance, 10_000)
  assert.equal(sales.achievementPercent, 200)
  assert.match(sales.comparisonNote ?? '', /nilai teramati/)
  const income = rows.find((row) => row.id === 'ee-income')!
  assert.equal(income.variance, 1_000, 'detail rows with two observed amounts remain comparable')
  assert.equal(income.achievementPercent, 200)
  const zeroBudget = rows.find((row) => row.id === 'gg')!
  assert.equal(zeroBudget.variance, 0)
  assert.equal(zeroBudget.achievementPercent, null)
  assert.match(zeroBudget.comparisonNote ?? '', /RKAP nol/)
  assert.equal(rows.find((row) => row.id === 'bb')?.variance, null)
  assert.deepEqual(rows.filter((row) => !row.parentId).map((row) => row.code).filter(Boolean),
    ['AA', 'BB', 'CC', 'DD', 'EE', 'FF', 'GG', 'HH'], 'all source account groups remain in the statement')
})

test('signed expense accounts show budget consumption while a negative profit target stays noncomparable', () => {
  const data = { statementReal: [
    { commodity: 'karet', estateCode: '7K01', accountId: 'cc', amount: -12_000, state: 'available', source: 'REAL SD', cell: 'L23' },
    { commodity: 'karet', estateCode: '7K01', accountId: 'pbt', amount: -2_000, state: 'available', source: 'REAL SD', cell: 'L37' },
  ], statementRkap: [
    { commodity: 'karet', accountId: 'cc', amount: -10_000, state: 'available', source: 'RKAP REKAP', cell: 'G23:M23' },
    { commodity: 'karet', accountId: 'pbt', amount: -1_000, state: 'available', source: 'RKAP REKAP', cell: 'G37:M37' },
  ] } as unknown as EvaDataset
  const rows = buildJulyStatementTree(data, [{ commodity: 'karet', estateCode: '7K01' }], false, {})
  assert.equal(rows.find((row) => row.id === 'cc')?.achievementPercent, 120)
  assert.equal(rows.find((row) => row.id === 'cc')?.comparisonKind, 'expense')
  assert.equal(rows.find((row) => row.id === 'pbt')?.achievementPercent, null)
})
