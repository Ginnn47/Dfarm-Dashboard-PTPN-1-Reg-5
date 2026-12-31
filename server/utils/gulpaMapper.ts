import {
  GULPA_ESTATES,
  type GulpaDailyRecord,
  type GulpaDataset,
  type GulpaEstate,
  type GulpaEstateProfile,
  type GulpaMonthlyRkap,
  type GulpaWarning,
} from '../../shared/api/gulpa.ts'
import { ProductionApiError } from './productionApiError.ts'

export interface GulpaSheet {
  sheetName: string
  values: unknown[][]
}

const SHEET_ERROR_RE = /^#(REF|NAME|VALUE|DIV\/0|N\/A|NUM|NULL)[!?]?$/i

const MONTH_TOKENS: readonly [RegExp, number][] = [
  [/\bJAN(UARI)?\b/i, 1],
  [/\bFEB(RUARI)?\b/i, 2],
  [/\bMAR(ET)?\b/i, 3],
  [/\bAPR(IL)?\b/i, 4],
  [/\bMEI\b/i, 5],
  [/\bJUN(I)?\b/i, 6],
  [/\bJUL(I)?\b/i, 7],
  [/\b(AGS|AGU|AGUSTUS)\b/i, 8],
  [/\bSEP(TEMBER)?\b/i, 9],
  [/\bOKT(OBER)?\b/i, 10],
  [/\bNOV(EMBER)?\b/i, 11],
  [/\bDES(EMBER)?\b/i, 12],
]

export function matchGulpaEstate(raw: unknown): GulpaEstate | null {
  if (typeof raw !== 'string') return null
  const norm = raw.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  if (!norm || norm.startsWith('jumlah') || norm.startsWith('total')) return null
  if (norm.includes('pasewaran')) return 'Pasewaran'
  if (norm.includes('sungai') && norm.includes('lembu')) return 'Sungai Lembu'
  if (norm.includes('sumber') && norm.includes('jambe')) return 'Sumber Jambe'
  if (norm.includes('kalikempit') || norm === 'kkj') return 'Kalikempit Kalisepanjang Jatirono'
  if (norm.includes('kalirejo')) return 'Kalirejo Kendenglembu'
  if (norm.includes('kalisanen')) return 'Kalisanen Kotta Blater'
  if (norm.includes('kertowono')) return 'Kertowono'
  return null
}

export function detectGulpaMonth(sheetName: string): number | null {
  for (const [re, month] of MONTH_TOKENS) {
    if (re.test(sheetName)) return month
  }
  return null
}

export function gulpaNumber(raw: unknown, onErrorCell?: () => void): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0
  if (typeof raw !== 'string') return 0
  const trimmed = raw.trim()
  if (!trimmed || trimmed === '-' || trimmed === '—') return 0
  if (SHEET_ERROR_RE.test(trimmed)) {
    onErrorCell?.()
    return 0
  }
  const negParen = trimmed.startsWith('(') && trimmed.endsWith(')')
  const cleaned = trimmed.replace(/[()]/g, '').replace(/\s+/g, '')
  const normalized = cleaned.includes(',') && cleaned.includes('.')
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned.includes(',')
      ? cleaned.replace(',', '.')
      : cleaned
  const parsed = Number(normalized)
  if (!Number.isFinite(parsed)) return 0
  return negParen ? -Math.abs(parsed) : parsed
}

function cleanNote(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed === '0' || trimmed === '-' || SHEET_ERROR_RE.test(trimmed)) return null
  return trimmed
}

function pad2(n: number) {
  return String(n).padStart(2, '0')
}

export function mapGulpaDataset(sheets: GulpaSheet[], retrievedAt = new Date().toISOString()): GulpaDataset {
  const warningCounts = new Map<string, { message: string; count: number }>()
  const warn = (code: string, message: string, inc = 1) => {
    const prev = warningCounts.get(code)
    warningCounts.set(code, { message, count: (prev?.count ?? 0) + inc })
  }

  let reportingYear = 2026
  const rkapSheet = sheets.find(s => /rkap/i.test(s.sheetName))
  const profileSheet = sheets.find(s => /luas\s*&\s*pop/i.test(s.sheetName))
  const dailySheets = sheets.filter(s => /prod\s+harian/i.test(s.sheetName))

  if (!dailySheets.length) {
    throw new ProductionApiError('SCHEMA_INVALID', 'Tab Prod Harian Gula Kelapa tidak ditemukan.', { statusCode: 502 })
  }

  const yearMatch = /\b(20\d{2})\b/.exec(rkapSheet?.sheetName || dailySheets[0]!.sheetName)
  if (yearMatch) reportingYear = Number(yearMatch[1])

  // 1. Parse RKAP 2026 (monthly target per estate + effective days row)
  const effectiveDaysByMonth = new Map<number, number>()
  const rkapByKey = new Map<string, number>()
  if (rkapSheet) {
    const rows = rkapSheet.values
    // Locate effective-days row ('RKAP Harian')
    for (const row of rows) {
      if (typeof row[1] === 'string' && /rkap\s+harian/i.test(row[1])) {
        for (let m = 1; m <= 12; m++) {
          const days = gulpaNumber(row[2 + m])
          if (days > 0) effectiveDaysByMonth.set(m, Math.round(days))
        }
        break
      }
    }
    // Monthly RKAP block stops before cumulative ('Jumlah Sampai dengan')
    for (const row of rows) {
      if (typeof row[1] === 'string' && /sampai\s+dengan/i.test(row[1])) break
      const estate = matchGulpaEstate(row[2])
      if (!estate) continue
      for (let m = 1; m <= 12; m++) {
        rkapByKey.set(`${m}:${estate}`, Math.max(0, gulpaNumber(row[2 + m])))
      }
    }
  }

  const rkapMonthly: GulpaMonthlyRkap[] = []
  for (let m = 1; m <= 12; m++) {
    const defaultDays = new Date(reportingYear, m, 0).getDate()
    const effectiveDays = effectiveDaysByMonth.get(m) ?? defaultDays
    for (const estate of GULPA_ESTATES) {
      rkapMonthly.push({
        month: m,
        estate,
        rkap: rkapByKey.get(`${m}:${estate}`) ?? 0,
        effectiveDays,
      })
    }
  }

  // 2. Parse all Prod Harian sheets strictly from raw daily rows (ignore broken sheet total rows 39+)
  const records: GulpaDailyRecord[] = []
  let latestInputDate: string | null = null
  const latestByEstate = new Map<GulpaEstate, string>()

  for (const sheet of dailySheets) {
    const month = detectGulpaMonth(sheet.sheetName)
    if (!month) continue
    const rows = sheet.values
    // Find estate header row (typically row index 5, containing 'TGL' in col B)
    let headerIdx = rows.findIndex(r => typeof r[1] === 'string' && /^tgl$/i.test(r[1].trim()))
    if (headerIdx < 0) headerIdx = 5
    const headerRow = rows[headerIdx] ?? []

    const estateCols: Array<{ estate: GulpaEstate; col: number }> = []
    for (let col = 2; col < headerRow.length; col++) {
      const estate = matchGulpaEstate(headerRow[col])
      if (estate && !estateCols.some(item => item.estate === estate)) {
        estateCols.push({ estate, col })
      }
    }
    if (!estateCols.length) continue

    const daysInMonth = new Date(reportingYear, month, 0).getDate()
    for (let r = headerIdx + 2; r < Math.min(rows.length, headerIdx + 35); r++) {
      const row = rows[r] ?? []
      if (typeof row[1] === 'string' && /jumlah|total/i.test(row[1])) break
      const dayNum = Math.round(gulpaNumber(row[1]))
      if (dayNum < 1 || dayNum > daysInMonth) continue
      const date = `${reportingYear}-${pad2(month)}-${pad2(dayNum)}`

      for (const { estate, col } of estateCols) {
        const penderes = Math.max(0, gulpaNumber(row[col], () => warn('FORMULA_ERROR_CELL', 'Sel error rumus (#NAME?/#REF!) pada sheet harian dilewati dan dihitung ulang dari sel mentah.')))
        const pohon = Math.max(0, gulpaNumber(row[col + 1], () => warn('FORMULA_ERROR_CELL', 'Sel error rumus (#NAME?/#REF!) pada sheet harian dilewati dan dihitung ulang dari sel mentah.')))
        const cukai = Math.max(0, gulpaNumber(row[col + 2], () => warn('FORMULA_ERROR_CELL', 'Sel error rumus (#NAME?/#REF!) pada sheet harian dilewati dan dihitung ulang dari sel mentah.')))
        const petani = Math.max(0, gulpaNumber(row[col + 3], () => warn('FORMULA_ERROR_CELL', 'Sel error rumus (#NAME?/#REF!) pada sheet harian dilewati dan dihitung ulang dari sel mentah.')))
        const note = cleanNote(row[col + 4])

        if (penderes > 0 || pohon > 0 || cukai > 0 || petani > 0) {
          if (!latestInputDate || date > latestInputDate) latestInputDate = date
          const prev = latestByEstate.get(estate)
          if (!prev || date > prev) latestByEstate.set(estate, date)
        }
        records.push({
          date,
          month,
          day: dayNum,
          estate,
          penderes: Math.round(penderes * 100) / 100,
          pohon: Math.round(pohon * 100) / 100,
          cukai: Math.round(cukai * 100) / 100,
          petani: Math.round(petani * 100) / 100,
          note,
        })
      }
    }
  }

  // 3. Parse Luas, Populasi, Dapur & Realisasi 2024 from latest Isi Luas & pop sheet
  // Read primary estate rows (col B numbered 1..7) so Kalikempit sub-rows + subtotal row 21 never double-count.
  const profileMap = new Map<GulpaEstate, GulpaEstateProfile>()
  if (profileSheet) {
    for (const row of profileSheet.values) {
      const no = gulpaNumber(row[1])
      if (no < 1 || no > 20) continue
      const estate = matchGulpaEstate(row[2])
      if (!estate || profileMap.has(estate)) continue
      profileMap.set(estate, {
        estate,
        tbmArea: Math.max(0, gulpaNumber(row[3])),
        tbmTrees: Math.max(0, gulpaNumber(row[4])),
        tmArea: Math.max(0, gulpaNumber(row[5])),
        tmIntercropArea: Math.abs(gulpaNumber(row[6])),
        tmDideres: Math.max(0, gulpaNumber(row[7])),
        tmDibuahkan: Math.max(0, gulpaNumber(row[8])),
        tmNonProd: Math.max(0, gulpaNumber(row[9])),
        dapur: Math.max(0, Math.round(gulpaNumber(row[26]))),
        realisasi2024: Math.max(0, gulpaNumber(row[30])),
        areaNote: cleanNote(row[25]),
      })
    }
  }

  const profiles: GulpaEstateProfile[] = GULPA_ESTATES.map(estate => profileMap.get(estate) ?? {
    estate,
    tbmArea: 0,
    tbmTrees: 0,
    tmArea: 0,
    tmIntercropArea: 0,
    tmDideres: 0,
    tmDibuahkan: 0,
    tmNonProd: 0,
    dapur: 0,
    realisasi2024: 0,
    areaNote: null,
  })

  // Detect lagged daily estates compared to latest regional input date
  if (latestInputDate) {
    const latestTs = Date.parse(latestInputDate)
    for (const estate of GULPA_ESTATES) {
      const eLatest = latestByEstate.get(estate)
      if (!eLatest) continue
      const lagDays = Math.round((latestTs - Date.parse(eLatest)) / 86_400_000)
      if (lagDays >= 2) {
        warn('LAGGED_ESTATE_INPUT', `Ada kebun dengan input LHP tertinggal ≥ 2 hari dari tanggal terbaru (${latestInputDate}).`)
      }
    }
  }

  // Flag active estates with zero RKAP
  for (const estate of GULPA_ESTATES) {
    const totalRkap = rkapMonthly.filter(r => r.estate === estate).reduce((s, r) => s + r.rkap, 0)
    const totalCukai = records.filter(r => r.estate === estate).reduce((s, r) => s + r.cukai, 0)
    if (totalRkap === 0 && totalCukai > 0) {
      warn('UNPLANNED_PRODUCTION', 'Terdapat kebun dengan produksi cukai aktif tanpa target RKAP (ditandai Di luar target).')
    }
  }

  records.sort((a, b) => a.date.localeCompare(b.date) || GULPA_ESTATES.indexOf(a.estate) - GULPA_ESTATES.indexOf(b.estate))

  const warnings: GulpaWarning[] = [...warningCounts.entries()].map(([code, { message, count }]) => ({ code, message, count }))

  return {
    reportingYear,
    latestInputDate,
    retrievedAt,
    estates: [...GULPA_ESTATES],
    records,
    rkapMonthly,
    profiles,
    warnings,
  }
}
