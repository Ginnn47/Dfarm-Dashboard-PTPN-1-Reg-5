import { KAYU_GRADES, KAYU_SPECIES, type KayuDataset, type KayuRecord } from '../../shared/api/kayu.ts'
import { ProductionApiError } from './productionApiError.ts'

export interface KayuSheet { sheetName: string; values: unknown[][] }
const YEAR = 2026
const DAY_MS = 86400000
const EPOCH = Date.UTC(1899, 11, 30)
const norm = (value: unknown) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
const headerKey = (value: unknown) => (String(value ?? '').includes('>') ? 'gt' : '') + norm(value)
const estateKey = (value: unknown) => norm(value)
const actualHeaders = ['Pohon Ditebang', 'Luas Tebang', ...KAYU_GRADES, 'Jumlah']
const planHeaders = [...KAYU_SPECIES.slice(0, -1), 'Lainnya', 'Jumlah']
const schema = (message: string): never => { throw new ProductionApiError('SCHEMA_INVALID', message, { statusCode: 422 }) }

export function kayuSheetDate(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 100000) return null
  const date = new Date(EPOCH + value * DAY_MS).toISOString().slice(0, 10)
  return date.startsWith(`${YEAR}-`) ? date : null
}

export function kayuNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value
  return null
}

const sum = (values: (number | null)[]) => values.reduce<number>((total, value) => total + (value ?? 0), 0)
const differs = (a: number, b: number) => Math.abs(a - b) > 0.011

function parseGrid(sheet: KayuSheet, headers: readonly string[]) {
  const [first, header] = sheet.values
  if (!first || !header || norm(header[0]) !== 'tanggal') schema(`Header tanggal sheet ${sheet.sheetName} tidak valid.`)
  const estates = new Map<string, { name: string; column: number }>()
  const missingAreaHeaders = new Set<string>()
  for (let c = 1; c < first!.length; c += headers.length) {
    const name = String(first![c] ?? '').trim()
    if (norm(name) === 'jumlah' || norm(name) === 'regional5') break
    const missingArea = sheet.sheetName === 'Mindi' && estateKey(name) === 'kalisanenkottablater' && !norm(header![c + 1])
    if (missingArea) missingAreaHeaders.add(estateKey(name))
    if (!name || estates.has(estateKey(name)) || headers.some((label, i) => {
      if (missingArea && i === 1) return false
      if (headers === planHeaders && i === 8 && norm(header![c + i]) === 'kayulainnya') return false
      return headerKey(header![c + i]) !== headerKey(label)
    })) {
      schema(`Blok kebun atau header sheet ${sheet.sheetName} tidak valid.`)
    }
    estates.set(estateKey(name), { name, column: c })
  }
  if (!estates.size) schema(`Tidak ada blok kebun di sheet ${sheet.sheetName}.`)
  const days = new Map<string, unknown[]>()
  for (const row of sheet.values.slice(2)) {
    if (!row.some(cell => cell !== '' && cell != null)) continue
    const date = kayuSheetDate(row[0])
    if (!date || days.has(date)) schema(`Tanggal tidak valid atau duplikat di sheet ${sheet.sheetName}.`)
    days.set(date!, row)
  }
  if (!days.size) schema(`Tidak ada tanggal di sheet ${sheet.sheetName}.`)
  return { estates, days, missingAreaHeaders }
}

export function mapKayuDataset(sheets: KayuSheet[], retrievedAt = new Date().toISOString()): KayuDataset {
  const byName = new Map(sheets.map(sheet => [sheet.sheetName, sheet]))
  const sheet = (name: string) => byName.get(name) ?? schema(`Sheet ${name} tidak ditemukan.`)
  const lhp = sheet('LHP').values
  const reportDate = kayuSheetDate(lhp[4]?.[3]) ?? schema('Tanggal laporan LHP (D5) tidak valid.')
  const actuals = KAYU_SPECIES.map(species => ({ species, grid: parseGrid(sheet(species), actualHeaders) }))
  const rkap = parseGrid(sheet('RKAP'), planHeaders)
  const rko = parseGrid(sheet('RKO'), planHeaders)
  const rekap = parseGrid(sheet('Rekapitulasi'), actualHeaders)
  const base = actuals[0]!.grid
  const reportEstates = new Map<string, string>()
  for (const row of lhp.slice(7, 29)) {
    const name = typeof row[2] === 'string' ? row[2].trim() : ''
    if (name && base.estates.has(estateKey(name))) reportEstates.set(estateKey(name), name)
  }
  const estates = [...base.estates].map(([key, entry]) => ({ key, name: reportEstates.get(key) ?? entry.name }))
  for (const grid of [...actuals.map(a => a.grid), rkap, rko, rekap]) {
    if (grid.estates.size !== base.estates.size || estates.some(e => !grid.estates.has(e.key))) schema('Identitas kebun antar sheet Kayu tidak sesuai.')
    if (grid.days.size !== base.days.size || [...base.days.keys()].some(date => !grid.days.has(date))) schema('Cakupan tanggal antar sheet Kayu tidak sesuai.')
  }
  if (!base.days.has(reportDate)) schema('Tanggal laporan LHP berada di luar input harian.')

  const records: KayuRecord[] = []
  const warnings: KayuDataset['warnings'] = []
  let latestInputDate: string | null = null
  let postCutoff = 0, fractionalTrees = 0, gradeMismatch = 0, recapMismatch = 0, invalidValues = 0
  let fullYearActual = 0
  function read(value: unknown) {
    if (value != null && value !== '' && value !== '-' && value !== '–' && kayuNumber(value) === null) invalidValues++
    return kayuNumber(value)
  }
  const allDates = [...base.days.keys()].sort()
  for (const date of allDates) {
    for (const estate of estates) {
      const recapRow = rekap.days.get(date)!
      const recapCol = rekap.estates.get(estate.key)!.column
      const dayGrades = KAYU_GRADES.map(() => 0)
      let dayActual = 0
      for (const [index, { species, grid }] of actuals.entries()) {
        const c = grid.estates.get(estate.key)!.column
        const row = grid.days.get(date)!
        const trees = read(row[c]), harvestedArea = grid.missingAreaHeaders.has(estate.key) ? null : read(row[c + 1])
        const grades = KAYU_GRADES.map((_, i) => read(row[c + 2 + i]))
        const actual = read(row[c + 9])
        const target = (plan: typeof rkap) => read(plan.days.get(date)![plan.estates.get(estate.key)!.column + index])
        const rkapValue = target(rkap), rkoValue = target(rko)
        const gradeTotal = sum(grades)
        if (actual !== null && differs(actual, gradeTotal)) gradeMismatch++
        if (trees !== null && !Number.isInteger(trees)) fractionalTrees++
        if ((actual ?? 0) > 0 || (trees ?? 0) > 0 || gradeTotal > 0) {
          latestInputDate = date
          if (date > reportDate) postCutoff++
        }
        fullYearActual += actual ?? 0
        dayActual += actual ?? 0
        grades.forEach((v, i) => { dayGrades[i] = dayGrades[i]! + (v ?? 0) })
        if (date <= reportDate && [actual, rkapValue, rkoValue, trees, harvestedArea, ...grades].some(v => v !== null)) {
          records.push({ date, estate: estate.name, species, actual, rkap: rkapValue, rko: rkoValue, trees, harvestedArea, grades })
        }
      }
      if (differs(dayActual, kayuNumber(recapRow[recapCol + 9]) ?? 0)
        || dayGrades.some((v, i) => differs(v, kayuNumber(recapRow[recapCol + 2 + i]) ?? 0))) recapMismatch++
    }
  }
  const warn = (code: string, message: string, count: number) => { if (count) warnings.push({ code, message, count }) }
  warn('POST_CUTOFF', 'Input setelah batas laporan LHP ditemukan. Volume tersebut belum termasuk pada dashboard.', postCutoff)
  warn('FRACTIONAL_TREES', 'Jumlah pohon pecahan tercatat pada input. Nilai sumber dipertahankan.', fractionalTrees)
  warn('GRADE_TOTAL_MISMATCH', 'Jumlah rincian kelas berbeda dari volume total input.', gradeMismatch)
  warn('RECAP_MISMATCH', 'Rincian input jenis berbeda dengan Rekapitulasi pada kombinasi tanggal dan kebun.', recapMismatch)
  warn('INVALID_VALUE', 'Nilai nonnumerik atau negatif ditemukan dan ditandai tidak tersedia.', invalidValues)
  warn('MISSING_AREA_HEADER', 'Header luas tebang Mindi pada Kalisanen Kotta Blater kosong. Luas tebang kombinasi tersebut tidak tersedia.', actuals.reduce((count, item) => count + item.grid.missingAreaHeaders.size, 0))
  const actual = sum(records.map(r => r.actual))
  const regional = (rows: unknown[][]) => rows.find(row => norm(row[2]) === 'regional5')
  const lhpTotal = kayuNumber(regional(lhp)?.[5])
  const mutu = sheet('Mutu').values
  const mutuTotal = kayuNumber(regional(mutu)?.[51])
  const monthly = sheet('Rekap Bulanan').values.find(row => norm(row[0]) === 'regional5' || norm(row[1]) === 'regional5')
  const monthlyTotal = kayuNumber(monthly?.[14])
  if (lhpTotal === null || mutuTotal === null || monthlyTotal === null) {
    warn('REPORT_TOTAL_MISSING', 'Total regional pada salah satu laporan kontrol tidak tersedia.', 1)
  }
  warn('LHP_MISMATCH', 'Total input sampai tanggal laporan berbeda dari LHP.', lhpTotal !== null && differs(actual, lhpTotal) ? 1 : 0)
  warn('MUTU_MISMATCH', 'Total input sampai tanggal laporan berbeda dari laporan Mutu.', mutuTotal !== null && differs(actual, mutuTotal) ? 1 : 0)
  warn('MONTHLY_MISMATCH', 'Total input setahun berbeda dari Rekap Bulanan.', monthlyTotal !== null && differs(fullYearActual, monthlyTotal) ? 1 : 0)
  const startMonth = kayuSheetDate(lhp[3]?.[2])
  warn('LHP_PERIOD_MISMATCH', 'Awal bulan pada LHP berbeda dari bulan tanggal laporan. Batas laporan memakai tanggal formula D5.', startMonth && startMonth.slice(0, 7) !== reportDate.slice(0, 7) ? 1 : 0)
  return { reportingYear: YEAR, reportDate, latestInputDate, retrievedAt, estates: estates.map(e => e.name), species: [...KAYU_SPECIES], records, warnings }
}
