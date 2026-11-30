/**
 * DFARM Finance � LM13 Biaya Produksi Semantic Mapper
 *
 * Implements pure, deterministic transformations from raw LM13 Google Sheets grids
 * for the 6 approved core commodities:
 * - LM 13 KRT (Karet)
 * - LM 13 TEH (Teh)
 * - LM 13 ARB (Kopi Arabika)
 * - LM 13 ROB (Kopi Robusta)
 * - LM 13 EDEL (Kakao Edelweis)
 * - LM 13 BULK (Kakao Bulk)
 *
 * Enforces strict business invariants:
 * 1. 40-row monthly cycle per block across Jan (row 4) to Dec (row 444).
 * 2. Cash Cost = Plant (row 16) + Processing (row 25).
 * 3. HPP = Cash Cost + Depreciation (row 28) = Total (row 29).
 * 4. Regional 5 isolation: flagged as `isRegionalConsolidated: true` to prevent double-counting.
 * 5. Arabica special allocation: `DEPRE PBK KLJ & BLW` flagged as `isSpecialAllocation: true`.
 * 6. Preserves blank vs zero vs dash vs formula error distinctions.
 * 7. Normalizes absolute monetary amounts to Full IDR (Rp. 000 * 1000).
 */

import type { FinanceCommodity, FinanceDataStatus } from '../../shared/api/finance.ts'
import { ProductionApiError } from './productionApiError.ts'

export interface Lm13ParsedNumberResult {
  value: number | null
  isError: boolean
  isBlank: boolean
  isFormulaError: boolean
  raw: unknown
}

export function isFinanceFormulaError(value: unknown): boolean {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  return /^#(REF!|VALUE!|N\/A|DIV\/0!|NAME\?|NUM!|NULL!|ERROR!)/i.test(trimmed)
}

export function parseLm13Number(val: unknown): Lm13ParsedNumberResult {
  if (val === null || val === undefined) {
    return { value: null, isError: false, isBlank: true, isFormulaError: false, raw: val }
  }
  if (typeof val === 'number') {
    if (isNaN(val) || !isFinite(val)) {
      return { value: null, isError: true, isBlank: false, isFormulaError: false, raw: val }
    }
    return { value: val, isError: false, isBlank: false, isFormulaError: false, raw: val }
  }
  if (typeof val === 'string') {
    const trimmed = val.trim()
    if (trimmed === '' || trimmed === '-') {
      return { value: null, isError: false, isBlank: true, isFormulaError: false, raw: val }
    }
    if (isFinanceFormulaError(trimmed)) {
      return { value: null, isError: true, isBlank: false, isFormulaError: true, raw: val }
    }

    let clean = trimmed.replace(/Rp\.?[\s]*/gi, '').replace(/%/g, '').replace(/\s/g, '')

    // Handle European vs US formatting (e.g. 1.234,56 vs 1,234.56)
    if (clean.includes(',') && clean.includes('.')) {
      clean = clean.lastIndexOf(',') > clean.lastIndexOf('.')
        ? clean.replace(/\./g, '').replace(',', '.')
        : clean.replace(/,/g, '')
    } else if (clean.includes(',')) {
      clean = clean.replace(',', '.')
    }

    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(clean)) {
      return { value: null, isError: true, isBlank: false, isFormulaError: false, raw: val }
    }

    const num = parseFloat(clean)
    if (isNaN(num) || !isFinite(num)) {
      return { value: null, isError: true, isBlank: false, isFormulaError: false, raw: val }
    }
    return { value: num, isError: false, isBlank: false, isFormulaError: false, raw: val }
  }

  return { value: null, isError: true, isBlank: false, isFormulaError: false, raw: val }
}

export function getLm13Cell(row: unknown[] | undefined, colIdx: number): unknown {
  if (!row || colIdx < 0 || colIdx >= row.length) return null
  const val = row[colIdx]
  return val === undefined ? null : val
}

export function getLm13CellString(row: unknown[] | undefined, colIdx: number): string {
  const cell = getLm13Cell(row, colIdx)
  if (cell === null || cell === undefined) return ''
  return String(cell).trim()
}

/**
 * Known Estate Code & Name Mapping
 */
export const ESTATE_MAP: Record<string, { code: string; name: string }> = {
  PASEWARAN: { code: '7K01', name: 'Pasewaran' },
  PSW: { code: '7K01', name: 'Pasewaran' },
  'SUNGAI LEMBU': { code: '7K03', name: 'Sungai Lembu' },
  SGL: { code: '7K03', name: 'Sungai Lembu' },
  'SUMBER JAMBE': { code: '7K04', name: 'Sumber Jambe' },
  SBJ: { code: '7K04', name: 'Sumber Jambe' },
  KALIKEMPIT: { code: '7K05', name: 'Kalikempit' },
  KLK: { code: '7K05', name: 'Kalikempit' },
  JATIRONO: { code: '7K05', name: 'Kalikempit' }, // Merged into KLK
  JTR: { code: '7K05', name: 'Kalikempit' },
  'KENDENG LEMBU': { code: '7K09', name: 'Kendeng Lembu' },
  KDL: { code: '7K09', name: 'Kendeng Lembu' },
  MALANGSARI: { code: '7K11', name: 'Malangsari' },
  MLS: { code: '7K11', name: 'Malangsari' },
  'GUNUNG GUMITIR': { code: '7K12', name: 'Gunung Gumitir' },
  GTR: { code: '7K12', name: 'Gunung Gumitir' },
  BLAWAN: { code: '7K15', name: 'Blawan' },
  BLW: { code: '7K15', name: 'Blawan' },
  'PANCUR ANGKREK': { code: '7K16', name: 'Pancur Angkrek' },
  PCA: { code: '7K16', name: 'Pancur Angkrek' },
  SILOSANEN: { code: '7K17', name: 'Silosanen' },
  SIL: { code: '7K17', name: 'Silosanen' },
  'SUMBER TENGAH': { code: '7K17', name: 'Silosanen' }, // Merged into SIL
  SBT: { code: '7K17', name: 'Silosanen' },
  GLANTANGAN: { code: '7K19', name: 'Glantangan' },
  GLT: { code: '7K19', name: 'Glantangan' },
  KALISANEN: { code: '7K20', name: 'Kalisanen' },
  KLN: { code: '7K20', name: 'Kalisanen' },
  BANJARSARI: { code: '7K24', name: 'Banjarsari' },
  BJS: { code: '7K24', name: 'Banjarsari' },
  ZEELANDIA: { code: '7K25', name: 'Zeelandia' },
  ZLD: { code: '7K25', name: 'Zeelandia' },
  'GUNUNG GAMBIR': { code: '7K26', name: 'Gunung Gambir' },
  GGB: { code: '7K26', name: 'Gunung Gambir' },
  KERTOWONO: { code: '7K27', name: 'Kertowono' },
  KTW: { code: '7K27', name: 'Kertowono' },
  PANCURSARI: { code: '7K28', name: 'Pancursari' },
  PCS: { code: '7K28', name: 'Pancursari' },
  BANTARAN: { code: '7K31', name: 'Bantaran' },
  BTR: { code: '7K31', name: 'Bantaran' },
  WONOSARI: { code: '7K32', name: 'Wonosari' },
  WNS: { code: '7K32', name: 'Wonosari' },
  'NGRANGKAH PAWON': { code: '7K33', name: 'Ngrangkah Pawon' },
  NPW: { code: '7K33', name: 'Ngrangkah Pawon' },
  TRETES: { code: '7K34', name: 'Tretes' },
  TRT: { code: '7K34', name: 'Tretes' },
  'REGIONAL 5': { code: 'REG5', name: 'PTPN I REGIONAL 5' },
  'PTPN I REGIONAL 5': { code: 'REG5', name: 'PTPN I REGIONAL 5' },
  REG5: { code: 'REG5', name: 'PTPN I REGIONAL 5' },
  'DEPRE PBK KLJ & BLW': { code: 'ALLOC_KLJ_BLW', name: 'Depre Pbk KLJ & BLW' },
}

export function resolveEstateInfo(rawName: string): {
  code: string
  name: string
  isRegionalConsolidated: boolean
  isSpecialAllocation: boolean
} {
  const upper = rawName.toUpperCase().replace(/\s+/g, ' ').trim()
  const isRegional = upper.includes('REGIONAL 5') || upper === 'REG5'
  const isSpecial = upper.includes('KLJ') && upper.includes('BLW')

  // The cumulative header adds estate codes after this allocation's name.
  // Resolve it before fuzzy estate aliases such as BLW can claim the label.
  if (isSpecial) {
    return {
      code: 'ALLOC_KLJ_BLW',
      name: 'Depre Pbk KLJ & BLW',
      isRegionalConsolidated: false,
      isSpecialAllocation: true,
    }
  }

  if (ESTATE_MAP[upper]) {
    return {
      code: ESTATE_MAP[upper].code,
      name: ESTATE_MAP[upper].name,
      isRegionalConsolidated: isRegional,
      isSpecialAllocation: isSpecial,
    }
  }

  // Fuzzy match against known estates
  for (const [key, val] of Object.entries(ESTATE_MAP)) {
    if (upper.includes(key)) {
      return {
        code: val.code,
        name: val.name,
        isRegionalConsolidated: isRegional,
        isSpecialAllocation: isSpecial,
      }
    }
  }

  // Default slugification
  const autoCode = upper.replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'EST'
  return {
    code: autoCode,
    name: rawName,
    isRegionalConsolidated: isRegional,
    isSpecialAllocation: isSpecial,
  }
}

export interface Lm13EstateColumn {
  estateName: string
  estateCode: string
  isRegionalConsolidated: boolean
  isSpecialAllocation: boolean
  monthly: { real: number; rkap: number; pct: number }
  cumulative: { real: number; rkap: number; pct: number }
}

export interface Lm13CostBreakdown {
  arealHa: number | null
  wetProductionKg: number | null
  dryProductionKg: number | null
  rendemenPct: number | null
  protasKgHa: number | null
  // Absolute Costs normalized to Full IDR (val * 1000)
  plantCost: {
    gajiStaf: number | null
    pemelTm: number | null
    pemupukan: number | null
    panen: number | null
    angkutan: number | null
    biayaOverHead: number | null
    subtotal: number | null
  }
  processingCost: {
    gajiPengolahan: number | null
    pengolahan: number | null
    sortasi: number | null
    pengepakan: number | null
    pemelMesin: number | null
    overHeadPabrik: number | null
    subtotal: number | null
  }
  depreciationCost: {
    depresiasiTanaman: number | null
    depresiasiPabrik: number | null
    subtotal: number | null
  }
  cashCost: number | null // subtotal pemel + subtotal pengolahan
  totalProductionCost: number | null // cashCost + subtotal penyusutan
  // Unit Rates (Rp/Kg)
  ratesPerKg: {
    gajiStaf: number | null
    pemelTm: number | null
    pemupukan: number | null
    panen: number | null
    angkutan: number | null
    biayaOverHead: number | null
    biayaTanaman: number | null
    biayaPengolahan: number | null
    cashCostPerKg: number | null
    hppPerKg: number | null
  }
  status: FinanceDataStatus
}

export interface Lm13EstateMonthRecord {
  commodity: FinanceCommodity
  estateCode: string
  estateName: string
  month: number
  isRegionalConsolidated: boolean
  isSpecialAllocation: boolean
  monthly: {
    real: Lm13CostBreakdown
    rkap: Lm13CostBreakdown
  }
  cumulative: {
    real: Lm13CostBreakdown
    rkap: Lm13CostBreakdown
  }
}

export interface Lm13SheetParseResult {
  commodity: FinanceCommodity
  sheetName: string
  estates: Array<{
    estateCode: string
    estateName: string
    isRegionalConsolidated: boolean
    isSpecialAllocation: boolean
  }>
  records: Lm13EstateMonthRecord[]
  warnings: string[]
}

/**
 * Maps commodity sheet name to FinanceCommodity
 */
export function getCommodityFromSheetName(sheetName: string): FinanceCommodity {
  const upper = sheetName.toUpperCase().trim()
  if (upper.includes('RAKYAT') || upper.includes('CEK') || upper.includes('SHEET4')) {
    throw new ProductionApiError('SCHEMA_INVALID', `Sheet tidak diizinkan atau dikecualikan dari cakupan LM13: ${sheetName}`, {
      statusCode: 422,
    })
  }
  if (upper.includes('KRT')) return 'karet'
  if (upper.includes('TEH')) return 'teh'
  if (upper.includes('ARB')) return 'arabika'
  if (upper.includes('ROB')) return 'robusta'
  if (upper.includes('EDEL')) return 'edelweis'
  if (upper.includes('BULK')) return 'bulk'
  throw new ProductionApiError('SCHEMA_INVALID', `Nama sheet tidak dikenali untuk komoditas LM13: ${sheetName}`, {
    statusCode: 422,
  })
}

/**
 * Detect column pairs in an LM13 sheet grid
 */
export function detectLm13Columns(grid: unknown[][]): Lm13EstateColumn[] {
  if (!grid || grid.length < 3) return []

  const row1 = grid[0] || []
  const row2 = grid[1] || []
  const row3 = grid[2] || []

  // Find column boundary between Monthly (left) and Cumulative (right)
  let cumulativeStartCol = -1
  for (let c = 4; c < row1.length; c++) {
    const val1 = String(row1[c] || '').toUpperCase()
    const val2 = String(row2[c] || '').toUpperCase()
    if (val1.includes('S.D') || val1.includes('SD') || (c >= 10 && (val1 === 'BULAN' || val2 === 'BULAN'))) {
      cumulativeStartCol = c
      break
    }
  }

  if (cumulativeStartCol === -1) {
    cumulativeStartCol = Math.min(52, Math.floor(row2.length / 2))
  }

  // The Arabica depreciation allocation has one REAL column, immediately
  // followed by Kertowono's own REAL/RKAP/% columns.
  const monthlyEstates: Array<{ name: string; real: number; rkap: number; pct: number }> = []
  let c = 2 // start at col C (index 2)
  while (c < cumulativeStartCol && c < row2.length) {
    const estateLabel = getLm13CellString(row2, c)
    if (estateLabel && !estateLabel.toUpperCase().includes('BULAN') && !estateLabel.toUpperCase().includes('BEBAN')) {
      const realIdx = c
      const standaloneAllocation = resolveEstateInfo(estateLabel).isSpecialAllocation
        && getLm13CellString(row3, c + 1).toUpperCase() !== 'RKAP'
      const rkapIdx = standaloneAllocation ? -1 : c + 1
      const pctIdx = standaloneAllocation ? -1 : c + 2
      monthlyEstates.push({ name: estateLabel, real: realIdx, rkap: rkapIdx, pct: pctIdx })
      c += standaloneAllocation ? 1 : 3
    } else {
      c++
    }
  }

  // Apply the same column shape on the cumulative side.
  const cumulativeEstates: Array<{ name: string; real: number; rkap: number; pct: number }> = []
  c = cumulativeStartCol
  while (c < row2.length) {
    const estateLabel = getLm13CellString(row2, c)
    if (estateLabel && !estateLabel.toUpperCase().includes('BULAN') && !estateLabel.toUpperCase().includes('BEBAN')) {
      const realIdx = c
      const standaloneAllocation = resolveEstateInfo(estateLabel).isSpecialAllocation
        && getLm13CellString(row3, c + 1).toUpperCase() !== 'RKAP'
      const rkapIdx = standaloneAllocation ? -1 : c + 1
      const pctIdx = standaloneAllocation ? -1 : c + 2
      cumulativeEstates.push({ name: estateLabel, real: realIdx, rkap: rkapIdx, pct: pctIdx })
      c += standaloneAllocation ? 1 : 3
    } else {
      c++
    }
  }

  // Correlate monthly with cumulative by resolved estate code/name
  const result: Lm13EstateColumn[] = []
  for (const mEstate of monthlyEstates) {
    const info = resolveEstateInfo(mEstate.name)
    // Find matching cumulative
    const matchingCum = cumulativeEstates.find((cum) => {
      const cumInfo = resolveEstateInfo(cum.name)
      return cumInfo.code === info.code
    })

    result.push({
      estateName: info.name,
      estateCode: info.code,
      isRegionalConsolidated: info.isRegionalConsolidated,
      isSpecialAllocation: info.isSpecialAllocation,
      monthly: { real: mEstate.real, rkap: mEstate.rkap, pct: mEstate.pct },
      cumulative: matchingCum
        ? { real: matchingCum.real, rkap: matchingCum.rkap, pct: matchingCum.pct }
        : cumulativeEstates.length < monthlyEstates.length
          && monthlyEstates.indexOf(mEstate) >= cumulativeEstates.length
          ? { real: mEstate.real, rkap: mEstate.rkap, pct: mEstate.pct }
          : { real: -1, rkap: -1, pct: -1 },
    })
  }

  return result
}

/**
 * Extracts cost breakdown for one column at a given month block
 */
function extractCostBreakdown(
  grid: unknown[][],
  blockStartRow: number,
  colIdx: number
): Lm13CostBreakdown {
  function getNum(offset: number): number | null {
    const row = grid[blockStartRow + offset]
    const parsed = parseLm13Number(getLm13Cell(row, colIdx))
    return parsed.value
  }

  // Absolute costs in Rp. 000 are converted to Full IDR (* 1000)
  function getCost(offset: number): number | null {
    const n = getNum(offset)
    return n !== null ? Math.round(n * 1000) : null
  }

  // Operational metrics
  const arealHa = getNum(0)
  const wetProductionKg = getNum(1)
  const dryProductionKg = getNum(2)
  const rendemenPct = getNum(3)
  const protasKgHa = getNum(4)

  // Plant costs (Rp. 000 -> Full IDR)
  const plantGaji = getCost(6)
  const plantTm = getCost(7)
  const plantPupuk = getCost(8)
  const plantPanen = getCost(9)
  const plantAngkut = getCost(10)
  const plantOh = getCost(11)
  const plantSubtotalRaw = getCost(12)

  const plantSubtotal =
    plantSubtotalRaw !== null
      ? plantSubtotalRaw
      : [plantGaji, plantTm, plantPupuk, plantPanen, plantAngkut, plantOh].some((v) => v !== null)
      ? [plantGaji, plantTm, plantPupuk, plantPanen, plantAngkut, plantOh].reduce<number>((acc, v) => acc + (v ?? 0), 0)
      : null

  // Processing costs (Rp. 000 -> Full IDR)
  const procGaji = getCost(15)
  const procOlah = getCost(16)
  const procSortir = getCost(17)
  const procPak = getCost(18)
  const procMesin = getCost(19)
  const procOh = getCost(20)
  const procSubtotalRaw = getCost(21)

  const procSubtotal =
    procSubtotalRaw !== null
      ? procSubtotalRaw
      : [procGaji, procOlah, procSortir, procPak, procMesin, procOh].some((v) => v !== null)
      ? [procGaji, procOlah, procSortir, procPak, procMesin, procOh].reduce<number>((acc, v) => acc + (v ?? 0), 0)
      : null

  // Depreciation costs (Rp. 000 -> Full IDR)
  const depTanaman = getCost(22)
  const depPabrik = getCost(23)
  const depSubtotalRaw = getCost(24)

  const depSubtotal =
    depSubtotalRaw !== null
      ? depSubtotalRaw
      : [depTanaman, depPabrik].some((v) => v !== null)
      ? (depTanaman || 0) + (depPabrik || 0)
      : null

  // Total absolute costs
  const cashCost =
    plantSubtotal !== null || procSubtotal !== null
      ? (plantSubtotal || 0) + (procSubtotal || 0)
      : null

  const totalRaw = getCost(25)
  const totalProductionCost =
    totalRaw !== null
      ? totalRaw
      : cashCost !== null || depSubtotal !== null
      ? (cashCost || 0) + (depSubtotal || 0)
      : null

  // Unit rates (Rp/Kg) - NOT multiplied by 1000
  const rateGajiStaf = getNum(28)
  const ratePemelTm = getNum(29)
  const ratePemupukan = getNum(30)
  const ratePanen = getNum(31)
  const rateAngkutan = getNum(32)
  const rateOverHead = getNum(33)
  const rateTanaman = getNum(34)
  const ratePengolahan = getNum(35)
  const rateCashCost = getNum(36)
  const rateHpp = getNum(37)

  let status: FinanceDataStatus = 'unavailable'
  if (cashCost !== null || dryProductionKg !== null || arealHa !== null) {
    status = 'complete'
  }

  return {
    arealHa,
    wetProductionKg,
    dryProductionKg,
    rendemenPct,
    protasKgHa,
    plantCost: {
      gajiStaf: plantGaji,
      pemelTm: plantTm,
      pemupukan: plantPupuk,
      panen: plantPanen,
      angkutan: plantAngkut,
      biayaOverHead: plantOh,
      subtotal: plantSubtotal,
    },
    processingCost: {
      gajiPengolahan: procGaji,
      pengolahan: procOlah,
      sortasi: procSortir,
      pengepakan: procPak,
      pemelMesin: procMesin,
      overHeadPabrik: procOh,
      subtotal: procSubtotal,
    },
    depreciationCost: {
      depresiasiTanaman: depTanaman,
      depresiasiPabrik: depPabrik,
      subtotal: depSubtotal,
    },
    cashCost,
    totalProductionCost,
    ratesPerKg: {
      gajiStaf: rateGajiStaf,
      pemelTm: ratePemelTm,
      pemupukan: ratePemupukan,
      panen: ratePanen,
      angkutan: rateAngkutan,
      biayaOverHead: rateOverHead,
      biayaTanaman: rateTanaman,
      biayaPengolahan: ratePengolahan,
      cashCostPerKg: rateCashCost,
      hppPerKg: rateHpp,
    },
    status,
  }
}

/**
 * Parses an entire LM13 commodity sheet grid into structured estate-month records
 */
export function parseLm13Sheet(
  sheetName: string,
  grid: unknown[][]
): Lm13SheetParseResult {
  const commodity = getCommodityFromSheetName(sheetName)
  const columns = detectLm13Columns(grid)
  const warnings: string[] = []

  if (columns.length === 0) {
    warnings.push(`Tidak ditemukan kolom kebun yang valid pada sheet ${sheetName}`)
    return {
      commodity,
      sheetName,
      estates: [],
      records: [],
      warnings,
    }
  }

  const records: Lm13EstateMonthRecord[] = []
  const estates = columns.map((col) => ({
    estateCode: col.estateCode,
    estateName: col.estateName,
    isRegionalConsolidated: col.isRegionalConsolidated,
    isSpecialAllocation: col.isSpecialAllocation,
  }))

  for (let m = 1; m <= 12; m++) {
    const blockStartRow = (m - 1) * 40 + 3

    if (blockStartRow >= grid.length) {
      break
    }

    for (const col of columns) {
      const monthlyReal = extractCostBreakdown(grid, blockStartRow, col.monthly.real)
      const monthlyRkap = extractCostBreakdown(grid, blockStartRow, col.monthly.rkap)
      const cumReal = extractCostBreakdown(grid, blockStartRow, col.cumulative.real)
      const cumRkap = extractCostBreakdown(grid, blockStartRow, col.cumulative.rkap)

      if (m === 10) {
        if (monthlyReal.status === 'complete' && (!monthlyReal.dryProductionKg || !monthlyReal.cashCost)) {
          monthlyReal.status = 'partial'
        }
      }

      records.push({
        commodity,
        estateCode: col.estateCode,
        estateName: col.estateName,
        month: m,
        isRegionalConsolidated: col.isRegionalConsolidated,
        isSpecialAllocation: col.isSpecialAllocation,
        monthly: {
          real: monthlyReal,
          rkap: monthlyRkap,
        },
        cumulative: {
          real: cumReal,
          rkap: cumRkap,
        },
      })
    }
  }

  return {
    commodity,
    sheetName,
    estates,
    records,
    warnings,
  }
}
