import type { FinanceCommodity, FinanceProfitLossComparisonValue, FinanceStatementNode, FinanceStatementValue } from '../../shared/api/finance.ts'
import type { EvaDataset, EvaStatementObservation } from './financeEvaMapper.ts'
import { evaRkapEstateIdentity } from './financeEvaMapper.ts'

const OUTLINE: Array<[string, string | null, string, string, FinanceStatementNode['kind']]> = [
  ['aa', null, 'AA', 'Penjualan Bersih', 'account'],
  ['aa-export', 'aa', '', 'Ekspor', 'detail'], ['aa-local', 'aa', '', 'Lokal', 'detail'],
  ['aa-biological', 'aa', '', 'Aset Biologis', 'detail'],
  ['bb', null, 'BB', 'Beban Pokok Penjualan (HPP)', 'account'],
  ['bb-opening', 'bb', '', 'Persediaan Awal', 'detail'],
  ['bb-production', 'bb', '', 'Biaya Produksi / COGM', 'detail'],
  ['bb-gi', 'bb', '', 'GI Cost Center', 'detail'], ['bb-lag', 'bb', '', 'Biaya Tertinggal', 'detail'],
  ['bb-variance', 'bb', '', 'Production Variance', 'detail'], ['bb-other', 'bb', '', 'Lain-lain', 'detail'],
  ['bb-closing', 'bb', '', 'Persediaan Akhir', 'detail'],
  ['bb-depreciation', 'bb', '', 'Penyusutan & Amortisasi dalam HPP', 'detail'],
  ['gross', null, '', 'LABA KOTOR', 'subtotal'],
  ['cc', null, 'CC', 'Beban Pemasaran dan Penjualan', 'account'],
  ['dd', null, 'DD', 'Beban Umum dan Administrasi', 'account'],
  ['dd-estate', 'dd', '', 'Administrasi Kebun', 'detail'],
  ['dd-office', 'dd', '', 'Administrasi Kanreg/Kandir', 'detail'],
  ['operating', null, '', 'LABA OPERASIONAL', 'subtotal'],
  ['ee', null, 'EE', 'Pos Luar Usaha Kebun', 'account'],
  ['ee-income', 'ee', '', 'Pendapatan di Luar Usaha', 'detail'],
  ['ee-expense', 'ee', '', 'Beban Operasi Lainnya', 'detail'],
  ['ff', null, 'FF', 'Pos Luar Usaha Kantor/Kandir', 'account'],
  ['ff-income', 'ff', '', 'Pendapatan di Luar Usaha', 'detail'],
  ['ff-expense', 'ff', '', 'Beban Operasi Lainnya', 'detail'],
  ['gg', null, 'GG', 'Beban Keuangan', 'account'],
  ['pbt', null, '', 'LABA SEBELUM PPh', 'subtotal'],
  ['hh', null, 'HH', 'Depresiasi dan Amortisasi', 'account'],
  ['ebitda', null, '', 'EBITDA', 'final'],
]
const EXPENSE_ACCOUNTS = new Set(['bb', 'bb-opening', 'bb-production', 'bb-gi', 'bb-lag',
  'bb-variance', 'bb-other', 'bb-closing', 'bb-depreciation', 'cc', 'dd', 'dd-estate',
  'dd-office', 'ee-expense', 'ff-expense', 'gg', 'hh'])

function collect(
  observations: EvaStatementObservation[] | undefined,
  id: string,
  population: Array<{ commodity: FinanceCommodity; estateCode: string; estateName?: string }>,
  side: 'real' | 'rkap',
  estateSelected: boolean,
): FinanceStatementValue {
  const expectedKeys = side === 'real'
    ? population.map((item) => `${item.commodity}|${item.estateCode}`)
    : estateSelected ? population.map((item) => `${item.commodity}|${evaRkapEstateIdentity(item.estateName ?? '')}`)
      : [...new Set(population.map((item) => item.commodity))]
  const expected = expectedKeys.length
  const source = side === 'real' ? 'REAL SD · Juli YTD'
    : estateSelected ? 'RKAP kebun · Jan–Jul bulanan' : 'RKAP REKAP · Jan–Jul bulanan'
  const candidate = (observations ?? []).filter((item) => item.accountId === id)
  let amount = 0; let observed = 0; let errors = 0; let partial = 0
  const cells: string[] = []
  for (const key of expectedKeys) {
    const matches = candidate.filter((item) => side === 'real'
      ? `${item.commodity}|${item.estateCode}` === key
      : estateSelected ? !!item.estateName && `${item.commodity}|${evaRkapEstateIdentity(item.estateName)}` === key
        : !item.estateName && item.commodity === key)
    if (matches.length > 1) { errors++; continue }
    const match = matches[0]
    if (!match) continue
    if (match.state === 'error') { errors++; cells.push(match.cell); continue }
    if (match.amount === null) continue
    observed++; amount += id === 'bb' ? Math.abs(match.amount) : match.amount
    if (match.state === 'partial') partial++
    cells.push(match.cell)
  }
  return {
    amount: observed ? amount : null,
    status: errors ? 'error' : observed === expected && !partial ? 'available' : observed ? 'partial' : 'missing',
    observed, expected, source,
    note: errors ? `Sel sumber bermasalah: ${cells.slice(0, 4).join(', ') || 'baris duplikat'}`
      : partial ? `${partial} sumber RKAP hanya terisi sebagian Januari–Juli.`
      : observed < expected ? `${observed}/${expected} sumber tersedia.` : cells.slice(0, 4).join(', '),
  }
}

/** Presentation hierarchy, preserving observed account totals rather than summing parents and children. */
export function buildJulyStatementTree(
  dataset: EvaDataset,
  population: Array<{ commodity: FinanceCommodity; estateCode: string; estateName?: string }>,
  estateSelected: boolean,
  lead: Partial<Record<'netSales' | 'hpp' | 'grossProfit' | 'operatingProfit', FinanceProfitLossComparisonValue>>,
): FinanceStatementNode[] {
  const unique = [...new Map(population.map((item) => [`${item.commodity}|${item.estateCode}`, item])).values()]
  const cloneLead = (amount: number | null, status: string, source: string): FinanceStatementValue => ({
    amount, status: amount === null ? 'missing' : status === 'complete' ? 'available' : 'partial',
    observed: amount === null ? 0 : unique.length, expected: unique.length, source,
  })
  return OUTLINE.map(([id, parentId, code, label, kind]) => {
    let real = collect(dataset.statementReal, id, unique, 'real', estateSelected)
    let rkap = collect(dataset.statementRkap, id, unique, 'rkap', estateSelected)
    if (id === 'dd' && rkap.amount === null) {
      const estateAdmin = collect(dataset.statementRkap, 'dd-estate', unique, 'rkap', estateSelected)
      const officeAdmin = collect(dataset.statementRkap, 'dd-office', unique, 'rkap', estateSelected)
      if (estateAdmin.amount !== null && officeAdmin.amount !== null) {
        rkap = { amount: estateAdmin.amount + officeAdmin.amount,
          status: estateAdmin.status === 'available' && officeAdmin.status === 'available' ? 'available' : 'partial',
          observed: Math.min(estateAdmin.observed, officeAdmin.observed), expected: estateAdmin.expected,
          source: estateSelected ? 'RKAP kebun · dua akun administrasi' : 'RKAP REKAP · dua akun administrasi',
          note: 'Jumlah dua akun administrasi RKAP; tidak ada sel subtotal DD tersendiri.' }
      }
    }
    const leadKey = id === 'aa' ? 'netSales' : id === 'bb' ? 'hpp'
      : id === 'gross' ? 'grossProfit' : id === 'operating' ? 'operatingProfit' : null
    if (leadKey && lead[leadKey]) {
      const metric = lead[leadKey]!
      // The same canonical source powers the KPI, lead chart, and statement subtotal.
      if (id === 'gross' || id === 'operating') {
        real = cloneLead(metric.real, metric.status, id === 'gross' ? 'REAL SD · rekonsiliasi AA − BB' : 'REAL SD / EVA detail')
      }
    }
    if (id === 'ebitda') {
      real = { amount: null, status: 'unverified', observed: 0, expected: unique.length, source: 'REAL SD',
        note: 'EBITDA belum dapat direkonsiliasi dari EBIT dan penyusutan yang sesuai.' }
      rkap = { ...real, source: 'RKAP' }
    }
    const leadComparable = !leadKey || !lead[leadKey] || (lead[leadKey]?.variance !== null && lead[leadKey]?.variance !== undefined)
    const realAdmin = id === 'dd' ? [
      collect(dataset.statementReal, 'dd-estate', unique, 'real', estateSelected),
      collect(dataset.statementReal, 'dd-office', unique, 'real', estateSelected),
    ] : []
    const ddReconciled = id !== 'dd' || (real.amount !== null
      && realAdmin.every((value) => value.status === 'available' && value.amount !== null)
      && Math.abs(real.amount - realAdmin.reduce((sum, value) => sum + value.amount!, 0)) <= unique.length * 1_000)
    // Keep arithmetic visible for observed amounts even when source coverage
    // or account reconciliation is partial. Each side retains its status.
    const comparable = real.amount !== null && Number.isFinite(real.amount)
      && rkap.amount !== null && Number.isFinite(rkap.amount)
    const variance = comparable ? real.amount! - rkap.amount! : null
    const expense = EXPENSE_ACCOUNTS.has(id)
    const achievementPercent = comparable && (expense
      ? rkap.amount! !== 0 && (real.amount! === 0 || Math.sign(real.amount!) === Math.sign(rkap.amount!))
      : rkap.amount! > 0)
      ? real.amount! / rkap.amount! * 100 : null
    const partialComparison = comparable && (real.status !== 'available' || rkap.status !== 'available'
      || !leadComparable || !ddReconciled)
    return { id, parentId, code, label, kind, comparisonKind: EXPENSE_ACCOUNTS.has(id) ? 'expense' : 'result',
      level: parentId ? 1 : 0, real, rkap,
      variance, achievementPercent,
      comparisonNote: [partialComparison
        ? 'Perbandingan memakai nilai teramati; cakupan atau rekonsiliasi sumber masih parsial.' : null,
      comparable && achievementPercent === null
        ? 'Capaian tidak dihitung karena RKAP nol atau tanda akun tidak sebanding.' : null]
        .filter(Boolean).join(' ') || undefined,
      reconciliationNote: id === 'dd' && !ddReconciled
        ? 'Subtotal DD REAL tidak cocok dengan dua rincian administrasi; selisih memakai nilai subtotal sumber.'
        : id === 'ee' || id === 'ff'
        ? 'Nilai parent mengikuti sel sumber; anak tidak dijumlah ulang karena struktur sumber berbeda.'
        : id === 'bb-depreciation' ? 'Penyusutan RKAP dalam HPP berbeda dari akun HH REAL.' : undefined }
  })
}
