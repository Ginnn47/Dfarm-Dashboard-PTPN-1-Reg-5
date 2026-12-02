import type {
  RainfallBmkgCategory,
  RainfallDailyObservation,
  RainfallQualityDiagnostics,
  RainfallRawCellStatus,
} from '../api/rainfall.ts'

export type RainfallSheetCell = string | number | boolean | null | undefined

export interface RainfallSheetInput {
  sheetName: string
  reportingYear: number
  values: RainfallSheetCell[][]
}

export interface RainfallEstateMeta {
  estateCode: string
  estateName: string
  columnIndex: number
}

export interface RainfallSheetMappingResult {
  reportingYear: number
  sheetName: string
  estates: Array<{ estateCode: string; estateName: string }>
  observations: RainfallDailyObservation[]
  qualityDiagnostics: RainfallQualityDiagnostics
}

export interface CanonicalEstateDefinition {
  estateCode: string
  estateName: string
  aliases: string[]
}

export class RainfallSchemaError extends Error {
  readonly code = 'SCHEMA_INVALID' as const

  constructor(message: string) {
    super(message)
    this.name = 'RainfallSchemaError'
  }
}

export const REGIONAL5_RAINFALL_ESTATES: readonly CanonicalEstateDefinition[] = [
  { estateCode: '5K01', estateName: 'Pasewaran', aliases: ['pasewaran'] },
  { estateCode: '5K02', estateName: 'Kaliselogiri', aliases: ['kaliselogiri'] },
  { estateCode: '5K03', estateName: 'Sungai Lembu', aliases: ['sungailembu', 'sungai lembu'] },
  { estateCode: '5K04', estateName: 'Sumber Jambe', aliases: ['sumberjambe', 'sumber jambe'] },
  { estateCode: '5K05', estateName: 'Kalikempit', aliases: ['kalikempit', 'kali kempit'] },
  { estateCode: '5K06', estateName: 'Kalisepanjang', aliases: ['kalisepanjang', 'kali sepanjang'] },
  { estateCode: '5K07', estateName: 'Kalitelepak', aliases: ['kalitelepak', 'kali telepak'] },
  { estateCode: '5K08', estateName: 'Kalirejo', aliases: ['kalirejo', 'kali rejo'] },
  { estateCode: '5K09', estateName: 'Kendeng Lembu', aliases: ['kendenglembu', 'kendeng lembu'] },
  { estateCode: '5K10', estateName: 'Jatirono', aliases: ['jatirono'] },
  { estateCode: '5K11', estateName: 'Malangsari', aliases: ['malangsari'] },
  { estateCode: '5K12', estateName: 'Gunung Gumitir', aliases: ['gunung gumitir', 'gununggumitir', 'g gumitir', 'gn gumitir'] },
  { estateCode: '5K13', estateName: 'Kayumas', aliases: ['kayumas', 'kayu mas'] },
  { estateCode: '5K14', estateName: 'Pancur Anggrek', aliases: ['pancur angkrek', 'pancur anggrek', 'pancurangkrek', 'pancuranggrek'] },
  { estateCode: '5K15', estateName: 'Blawan', aliases: ['blawan'] },
  { estateCode: '5K16', estateName: 'Kalisat Jampit', aliases: ['kalisat jampit', 'kalisatjampit', 'kalisat/jampit', 'kalisat-jampit'] },
  { estateCode: '5K17', estateName: 'Silosanen', aliases: ['silosanen'] },
  { estateCode: '5K18', estateName: 'Sumber Tengah', aliases: ['sumber tengah', 'sumbertengah'] },
  { estateCode: '5K19', estateName: 'Glantangan', aliases: ['glantangan'] },
  { estateCode: '5K20', estateName: 'Kalisanen', aliases: ['kalisanen', 'kali sanen'] },
  { estateCode: '5K21', estateName: 'Kotta Blater', aliases: ['kotta blater', 'kottablater', 'kota blater', 'kotablater'] },
  { estateCode: '5K22', estateName: 'Mumbul', aliases: ['mumbul'] },
  { estateCode: '5K23', estateName: 'Renteng', aliases: ['renteng'] },
  { estateCode: '5K24', estateName: 'Banjarsari', aliases: ['banjarsari', 'banjar sari'] },
  { estateCode: '5K25', estateName: 'Zeelandia', aliases: ['zeelandia'] },
  { estateCode: '5K26', estateName: 'Gunung Gambir', aliases: ['gunung gambir', 'gununggambir', 'g gambir', 'gn gambir'] },
  { estateCode: '5K27', estateName: 'Kertowono', aliases: ['kertowono'] },
  { estateCode: '5K28', estateName: 'Wonosari', aliases: ['wonosari'] },
  { estateCode: '5K30', estateName: 'Pancursari', aliases: ['pancursari', 'pancur sari'] },
  { estateCode: '5K31', estateName: 'Bangelan', aliases: ['bangelan'] },
  { estateCode: '5K32', estateName: 'Bantaran', aliases: ['bantaran'] },
  { estateCode: '5K33', estateName: 'Ngrangkah Pawon', aliases: ['ngrangkah pawon', 'ngrangkahpawon'] },
  { estateCode: '5K34', estateName: 'Tretes', aliases: ['tretes'] },
] as const

export const INDONESIAN_MONTH_LABELS: readonly string[] = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const

const MONTH_NAME_MAP: Readonly<Record<string, number>> = {
  januari: 1,
  jan: 1,
  februari: 2,
  pebruari: 2,
  feb: 2,
  maret: 3,
  mar: 3,
  april: 4,
  apr: 4,
  mei: 5,
  may: 5,
  juni: 6,
  jun: 6,
  juli: 7,
  jul: 7,
  agustus: 8,
  ags: 8,
  agt: 8,
  aug: 8,
  september: 9,
  sept: 9,
  sep: 9,
  oktober: 10,
  okt: 10,
  oct: 10,
  november: 11,
  nopember: 11,
  nov: 11,
  nop: 11,
  desember: 12,
  des: 12,
  dec: 12,
}

const STRUCTURAL_KEYWORDS = [
  'jumlah',
  'total',
  'rata-rata',
  'rata - rata',
  'rata rata',
  'rerata',
  'average',
  'keterangan',
  'nihil',
  'hari hujan',
  'curah hujan',
  'maksimum',
  'minimum',
  'max',
  'min',
]

function normalizeEstateKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^(kebun|kbn\.?)\s+/i, '')
    .replace(/[^a-z0-9]/g, '')
}

const ESTATE_ALIAS_LOOKUP: ReadonlyMap<string, { estateCode: string; estateName: string }> = (() => {
  const map = new Map<string, { estateCode: string; estateName: string }>()
  for (const def of REGIONAL5_RAINFALL_ESTATES) {
    map.set(normalizeEstateKey(def.estateName), { estateCode: def.estateCode, estateName: def.estateName })
    map.set(normalizeEstateKey(def.estateCode), { estateCode: def.estateCode, estateName: def.estateName })
    for (const alias of def.aliases) {
      map.set(normalizeEstateKey(alias), { estateCode: def.estateCode, estateName: def.estateName })
    }
  }
  return map
})()

export function normalizeRainfallEstate(rawName: string): {
  estateCode: string
  estateName: string
  isKnown: boolean
} {
  const cleaned = rawName.trim().replace(/\s+/g, ' ')
  const key = normalizeEstateKey(cleaned)
  const known = ESTATE_ALIAS_LOOKUP.get(key)
  if (known) {
    return { ...known, isKnown: true }
  }
  const slug = key.toUpperCase().slice(0, 12) || 'UNKNOWN'
  return {
    estateCode: `EXT_${slug}`,
    estateName: cleaned,
    isKnown: false,
  }
}

export function classifyDailyBmkg(rainfallMm: number): RainfallBmkgCategory {
  if (rainfallMm <= 0) return 'kering'
  if (rainfallMm <= 20) return 'ringan'
  if (rainfallMm <= 50) return 'sedang'
  if (rainfallMm <= 100) return 'lebat'
  if (rainfallMm <= 150) return 'sangat_lebat'
  return 'ekstrem'
}

export function daysInCalendarMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function cellText(cell: RainfallSheetCell): string {
  if (cell === null || cell === undefined) return ''
  return String(cell).trim()
}

function isStructuralLabel(raw: string): boolean {
  const lower = raw.trim().toLowerCase().replace(/[:.]+$/, '').replace(/\s+/g, ' ')
  if (!lower) return false
  return STRUCTURAL_KEYWORDS.some((kw) => lower === kw || lower.startsWith(`${kw} `) || lower.startsWith(`${kw}:`))
}

function parseMonthCell(cell: RainfallSheetCell): number | null {
  const text = cellText(cell).toLowerCase().replace(/[^a-z]/g, '')
  if (!text) return null
  return MONTH_NAME_MAP[text] ?? null
}

function parseDayCell(cell: RainfallSheetCell): number | null {
  if (typeof cell === 'number') {
    if (Number.isInteger(cell) && cell >= 1 && cell <= 31) return cell
    return null
  }
  const text = cellText(cell)
  if (!/^\d{1,2}$/.test(text)) return null
  const num = Number(text)
  return num >= 1 && num <= 31 ? num : null
}

function parsePositiveOrZeroNumericString(text: string): number | null {
  if (/^-?\d+(?:\.\d+)?$/.test(text)) {
    return Number(text)
  }
  if (/^-?\d+(?:,\d+)?$/.test(text)) {
    return Number(text.replace(',', '.'))
  }
  return null
}

export function normalizeRainfallCell(cell: RainfallSheetCell): {
  rainfallMm: number | null
  isRainyDay: boolean | null
  bmkgCategory: RainfallBmkgCategory | null
  rawStatus: RainfallRawCellStatus
} {
  if (cell === null || cell === undefined) {
    return { rainfallMm: null, isRainyDay: null, bmkgCategory: null, rawStatus: 'blank' }
  }

  if (typeof cell === 'boolean') {
    return { rainfallMm: null, isRainyDay: null, bmkgCategory: null, rawStatus: 'invalid-value' }
  }

  if (typeof cell === 'number') {
    if (!Number.isFinite(cell) || cell < 0) {
      return { rainfallMm: null, isRainyDay: null, bmkgCategory: null, rawStatus: 'invalid-value' }
    }
    return {
      rainfallMm: cell,
      isRainyDay: cell > 0,
      bmkgCategory: classifyDailyBmkg(cell),
      rawStatus: 'valid',
    }
  }

  const trimmed = cell.trim()
  if (trimmed === '') {
    return { rainfallMm: null, isRainyDay: null, bmkgCategory: null, rawStatus: 'blank' }
  }

  if (trimmed === '-' || trimmed === '\u2013' || trimmed === '\u2014') {
    return {
      rainfallMm: 0,
      isRainyDay: false,
      bmkgCategory: 'kering',
      rawStatus: 'dash',
    }
  }

  const parsed = parsePositiveOrZeroNumericString(trimmed)
  if (parsed === null || !Number.isFinite(parsed) || parsed < 0) {
    return { rainfallMm: null, isRainyDay: null, bmkgCategory: null, rawStatus: 'invalid-value' }
  }

  return {
    rainfallMm: parsed,
    isRainyDay: parsed > 0,
    bmkgCategory: classifyDailyBmkg(parsed),
    rawStatus: 'valid',
  }
}

function extractBlock1EstatesFromRow(
  row: RainfallSheetCell[],
  warnings: string[],
  recordWarnings: boolean,
): { estates: RainfallEstateMeta[]; knownCount: number } {
  const estates: RainfallEstateMeta[] = []
  const seenCodes = new Set<string>()
  let knownCount = 0

  for (let col = 2; col < row.length; col++) {
    const raw = cellText(row[col])
    if (!raw) {
      if (estates.length > 0) break
      continue
    }

    if (isStructuralLabel(raw)) {
      if (estates.length > 0) break
      continue
    }

    if (/^\d+$/.test(raw)) {
      if (estates.length > 0) break
      continue
    }

    const normalized = normalizeRainfallEstate(raw)
    if (seenCodes.has(normalized.estateCode)) {
      break
    }

    seenCodes.add(normalized.estateCode)
    if (normalized.isKnown) {
      knownCount++
    } else if (recordWarnings) {
      warnings.push(`Nama kebun tidak dikenal di kolom ${col + 1}: "${raw}" dipetakan ke kode fallback ${normalized.estateCode}.`)
    }

    estates.push({
      estateCode: normalized.estateCode,
      estateName: normalized.estateName,
      columnIndex: col,
    })
  }

  return { estates, knownCount }
}

export function detectRainfallHeaderRow(
  rows: RainfallSheetCell[][],
  warnings: string[] = [],
  recordWarnings = true,
): { headerRowIndex: number; estates: RainfallEstateMeta[] } | null {
  const scanLimit = Math.min(rows.length, 15)
  let bestRowIndex = -1
  let bestKnownCount = 0
  let bestEstateCount = 0

  for (let r = 0; r < scanLimit; r++) {
    const row = rows[r]
    if (!Array.isArray(row) || row.length < 3) continue
    const probe = extractBlock1EstatesFromRow(row, [], false)
    if (probe.estates.length === 0) continue

    const colA = cellText(row[0]).toLowerCase()
    const colB = cellText(row[1]).toLowerCase()
    const hasDateHeaderLabels = colA.includes('bulan') || colB.includes('tgl') || colB.includes('tanggal')

    if (
      probe.knownCount > bestKnownCount
      || (probe.knownCount === bestKnownCount && probe.knownCount > 0 && probe.estates.length > bestEstateCount)
      || (bestKnownCount === 0 && hasDateHeaderLabels && probe.estates.length > bestEstateCount)
    ) {
      bestRowIndex = r
      bestKnownCount = probe.knownCount
      bestEstateCount = probe.estates.length
    }
  }

  if (bestRowIndex < 0) return null

  const extracted = extractBlock1EstatesFromRow(rows[bestRowIndex]!, warnings, recordWarnings)
  if (extracted.estates.length === 0) return null

  return {
    headerRowIndex: bestRowIndex,
    estates: extracted.estates,
  }
}

export function mapRainfallSheetCore(input: RainfallSheetInput): RainfallSheetMappingResult {
  const { sheetName, reportingYear, values } = input
  if (!Array.isArray(values) || values.length === 0) {
    throw new RainfallSchemaError(`Sheet Curah Hujan "${sheetName}" kosong atau tidak memiliki data.`)
  }

  const diagnostics: RainfallQualityDiagnostics = {
    dashNormalizedCount: 0,
    invalidDateSkippedCount: 0,
    invalidValueCount: 0,
    warnings: [],
  }

  const detected = detectRainfallHeaderRow(values, diagnostics.warnings, true)
  if (!detected) {
    throw new RainfallSchemaError(`Header kebun pada sheet Curah Hujan "${sheetName}" tidak ditemukan.`)
  }

  const { headerRowIndex, estates } = detected
  const observations: RainfallDailyObservation[] = []
  const seenKeys = new Set<string>()
  let currentMonth: number | null = null
  let validCalendarRows = 0

  for (let rowIndex = headerRowIndex + 1; rowIndex < values.length; rowIndex++) {
    const row = values[rowIndex]
    if (!Array.isArray(row) || row.length === 0) continue

    const colAText = cellText(row[0])
    const colBText = cellText(row[1])

    if (colAText && isStructuralLabel(colAText)) {
      if (colAText.toLowerCase().startsWith('keterangan')) {
        currentMonth = null
      }
      continue
    }

    if (colAText) {
      const parsedMonth = parseMonthCell(row[0])
      if (parsedMonth !== null) {
        currentMonth = parsedMonth
      }
    }

    if (colBText && isStructuralLabel(colBText)) {
      continue
    }

    const day = parseDayCell(row[1])
    if (day === null || currentMonth === null) {
      continue
    }

    const maxDays = daysInCalendarMonth(reportingYear, currentMonth)
    const mm = String(currentMonth).padStart(2, '0')
    const dd = String(day).padStart(2, '0')
    const dateIso = `${reportingYear}-${mm}-${dd}`

    if (day > maxDays) {
      diagnostics.invalidDateSkippedCount++
      for (const estate of estates) {
        const probe = normalizeRainfallCell(row[estate.columnIndex])
        if (probe.rainfallMm !== null && probe.rainfallMm > 0) {
          diagnostics.warnings.push(
            `Sheet "${sheetName}" baris ${rowIndex + 1}: tanggal tidak valid ${dateIso} memiliki nilai ${probe.rainfallMm} mm pada ${estate.estateName} dan diabaikan.`,
          )
        }
      }
      continue
    }

    validCalendarRows++

    for (const estate of estates) {
      const dedupeKey = `${estate.estateCode}|${dateIso}`
      if (seenKeys.has(dedupeKey)) {
        diagnostics.warnings.push(
          `Sheet "${sheetName}" baris ${rowIndex + 1}: duplikasi tanggal ${dateIso} pada ${estate.estateName} diabaikan.`,
        )
        continue
      }
      seenKeys.add(dedupeKey)

      const cellValue = row[estate.columnIndex]
      const normalized = normalizeRainfallCell(cellValue)

      if (normalized.rawStatus === 'dash') {
        diagnostics.dashNormalizedCount++
      } else if (normalized.rawStatus === 'invalid-value') {
        diagnostics.invalidValueCount++
        diagnostics.warnings.push(
          `Sheet "${sheetName}" baris ${rowIndex + 1}: nilai tidak valid "${cellText(cellValue)}" pada ${estate.estateName} (${dateIso}).`,
        )
      }

      observations.push({
        year: reportingYear,
        month: currentMonth,
        day,
        dateIso,
        estateCode: estate.estateCode,
        estateName: estate.estateName,
        rainfallMm: normalized.rainfallMm,
        isRainyDay: normalized.isRainyDay,
        bmkgCategory: normalized.bmkgCategory,
        rawStatus: normalized.rawStatus,
      })
    }
  }

  if (validCalendarRows === 0) {
    throw new RainfallSchemaError(`Sheet Curah Hujan "${sheetName}" tidak memiliki baris data harian yang valid.`)
  }

  return {
    reportingYear,
    sheetName,
    estates: estates.map(({ estateCode, estateName }) => ({ estateCode, estateName })),
    observations,
    qualityDiagnostics: diagnostics,
  }
}
