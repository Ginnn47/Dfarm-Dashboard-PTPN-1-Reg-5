import type { RainfallHistoricalCellStatus, RainfallHistoricalDiagnostics, RainfallMonthlyObservation } from '../../shared/api/rainfallV2.ts'
import { normalizeRainfallEstate, type RainfallSheetCell } from '../../shared/rainfall/mapper.ts'
import { ProductionApiError } from './productionApiError.ts'

export interface RainfallHistoricalSheetInput {
  reportingYear: number
  sheetName: string
  values: RainfallSheetCell[][]
}

export interface RainfallHistoricalMappingResult {
  observations: RainfallMonthlyObservation[]
  qualityDiagnostics: RainfallHistoricalDiagnostics
}

const MONTHS: Record<string, number> = {
  januari: 1, jan: 1, februari: 2, pebruari: 2, feb: 2, maret: 3, mar: 3,
  april: 4, apr: 4, mei: 5, may: 5, juni: 6, jun: 6, juli: 7, jul: 7,
  agustus: 8, ags: 8, agt: 8, aug: 8, september: 9, sept: 9, sep: 9,
  oktober: 10, okt: 10, oct: 10, november: 11, nopember: 11, nov: 11,
  desember: 12, des: 12, dec: 12,
}

function cellText(cell: RainfallSheetCell): string { return cell == null ? '' : String(cell).trim() }
function label(cell: RainfallSheetCell): string { return cellText(cell).toLowerCase().replace(/[^a-z0-9]/g, '') }
function month(cell: RainfallSheetCell): number | null { return MONTHS[label(cell)] ?? null }
function isStructural(cell: RainfallSheetCell): boolean {
  const value = label(cell)
  return ['jumlah', 'total', 'ratarata', 'rerata', 'average', 'keterangan', 'catatan', 'padakolom', 'grandtotal', 'bulankering', 'bulanlembap', 'bulanlembab', 'bulanbasah', 'iklim'].some((word) => value === word || value.startsWith(word))
}
function daysInMonth(year: number, value: number): number { return new Date(Date.UTC(year, value, 0)).getUTCDate() }

function parseCell(cell: RainfallSheetCell, allowDecimal: boolean): { value: number | null; status: RainfallHistoricalCellStatus } {
  const raw = cellText(cell)
  if (!raw) return { value: null, status: 'blank' }
  if (raw === '-' || raw === '–' || raw === '—') return { value: null, status: 'dash-unclassified' }
  if (/^#(?:N\/A|VALUE!|REF!|DIV\/0!|NAME\?|NUM!|NULL!)/i.test(raw)) return { value: null, status: 'excel-error' }
  const normalized = raw.replace(',', '.')
  if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) return { value: null, status: 'invalid' }
  const value = Number(normalized)
  if (!Number.isFinite(value) || value < 0 || (!allowDecimal && !Number.isInteger(value))) return { value: null, status: 'invalid' }
  return { value, status: value === 0 ? 'zero' : 'valid' }
}

interface Header { row: number; estate: number; month: number; rainfall: number; rainyDays: number }
interface CrossTabMonthColumns { month: number; rainfall: number; rainyDays: number }
interface CrossTabHeader { dataStartRow: number; estate: number; months: CrossTabMonthColumns[] }

function isRainfallHeader(value: string): boolean { return value === 'ch' || value === 'mm' || value.includes('curahhujan') || value.includes('rainfall') }
function isRainyDaysHeader(value: string): boolean { return value === 'hh' || value.includes('harihujan') || value.includes('rainydays') }
function isEstateHeader(value: string): boolean { return value.includes('kebun') || value.includes('estate') || value.includes('unit') }

function detectHeader(values: RainfallSheetCell[][]): Header | null {
  for (let row = 0; row < Math.min(values.length, 40); row++) {
    let estate = -1; let monthColumn = -1; let rainfall = -1; let rainyDays = -1
    for (let column = 0; column < (values[row]?.length ?? 0); column++) {
      const value = label(values[row]![column])
      if (isEstateHeader(value)) estate = column
      else if (value === 'bulan' || value === 'month') monthColumn = column
      else if (isRainfallHeader(value)) rainfall = column
      else if (isRainyDaysHeader(value)) rainyDays = column
    }
    if (estate >= 0 && monthColumn >= 0 && rainfall >= 0 && rainyDays >= 0) return { row, estate, month: monthColumn, rainfall, rainyDays }
  }
  return null
}

/**
 * Historical workbooks are crosstabs: estates are rows and every month owns a
 * CH/HH column pair. The source switches the pair order in 2020, so columns
 * are located from their metric labels rather than their positions.
 */
function detectCrossTabHeader(values: RainfallSheetCell[][]): CrossTabHeader | null {
  const scanLimit = Math.min(values.length, 40)
  for (let monthHeaderRow = 0; monthHeaderRow < scanLimit; monthHeaderRow++) {
    const monthStarts = (values[monthHeaderRow] ?? [])
      .map((cell, column) => ({ month: month(cell), column }))
      .filter((item): item is { month: number; column: number } => item.month !== null)
    if (monthStarts.length < 2) continue

    for (let metricRow = monthHeaderRow + 1; metricRow <= Math.min(monthHeaderRow + 3, scanLimit - 1); metricRow++) {
      const metricCells = values[metricRow] ?? []
      const months: CrossTabMonthColumns[] = []
      for (let index = 0; index < monthStarts.length; index++) {
        const start = monthStarts[index]!.column
        // A trailing annual-total pair often repeats the CH/HH labels. The
        // final named month is still exactly one two-column metric pair.
        const end = monthStarts[index + 1]?.column ?? start + 2
        let rainfall = -1
        let rainyDays = -1
        for (let column = start; column < end; column++) {
          const metric = label(metricCells[column])
          if (isRainfallHeader(metric)) rainfall = column
          if (isRainyDaysHeader(metric)) rainyDays = column
        }
        if (rainfall >= 0 && rainyDays >= 0) {
          months.push({ month: monthStarts[index]!.month, rainfall, rainyDays })
        }
      }
      if (months.length < 2) continue

      let estate = -1
      for (let row = Math.max(0, monthHeaderRow - 2); row <= metricRow; row++) {
        for (let column = 0; column < (values[row]?.length ?? 0); column++) {
          if (isEstateHeader(label(values[row]![column]))) estate = column
        }
      }
      if (estate >= 0) return { dataStartRow: metricRow + 1, estate, months }
    }
  }
  return null
}

function createDiagnostics(): RainfallHistoricalDiagnostics {
  return { dashNormalizedCount: 0, invalidDateSkippedCount: 0, invalidValueCount: 0, warnings: [], anomalyCount: 0, skippedStructuralRows: 0 }
}

function createObservation(
  input: RainfallHistoricalSheetInput,
  diagnostics: RainfallHistoricalDiagnostics,
  seen: Set<string>,
  rowIndex: number,
  rawEstateName: string,
  observedMonth: number,
  rainfallColumn: number,
  rainyDaysColumn: number,
): RainfallMonthlyObservation | null {
  const row = input.values[rowIndex] ?? []
  const estate = normalizeRainfallEstate(rawEstateName)
  if (!estate.isKnown) diagnostics.warnings.push(`${input.sheetName} baris ${rowIndex + 1}: alias kebun tidak dikenal "${rawEstateName}".`)
  const rainfall = parseCell(row[rainfallColumn], true)
  const rainyDays = parseCell(row[rainyDaysColumn], false)
  if (rainfall.status === 'dash-unclassified' || rainyDays.status === 'dash-unclassified') diagnostics.dashNormalizedCount++
  if (rainfall.status === 'invalid' || rainyDays.status === 'invalid' || rainfall.status === 'excel-error' || rainyDays.status === 'excel-error') diagnostics.invalidValueCount++
  let validRainyDays = rainyDays.value
  if (rainyDays.status === 'invalid' || rainyDays.status === 'excel-error') {
    diagnostics.anomalyCount++
    diagnostics.warnings.push(`${input.sheetName} baris ${rowIndex + 1}: nilai HH "${cellText(row[rainyDaysColumn])}" tidak dapat digunakan.`)
  }
  if (validRainyDays !== null && validRainyDays > daysInMonth(input.reportingYear, observedMonth)) {
    validRainyDays = null
    diagnostics.anomalyCount++
    diagnostics.warnings.push(`${input.sheetName} baris ${rowIndex + 1}: HH ${rainyDays.value} melebihi hari kalender bulan ${observedMonth}.`)
  }
  const key = `${estate.estateCode}|${observedMonth}`
  if (seen.has(key)) {
    diagnostics.anomalyCount++
    diagnostics.warnings.push(`${input.sheetName} baris ${rowIndex + 1}: observasi bulanan duplikat ${key} diabaikan.`)
    return null
  }
  seen.add(key)
  return {
    granularity: 'monthly', year: input.reportingYear, month: observedMonth,
    estateCode: estate.estateCode, estateName: estate.estateName,
    rainfallMm: rainfall.value, rainyDays: validRainyDays,
    rainfallStatus: rainfall.status, rainyDaysStatus: rainyDays.status,
    provenance: { source: 'rainfall-historical', sheetName: input.sheetName, row: rowIndex + 1, rainfallColumn: rainfallColumn + 1, rainyDaysColumn: rainyDaysColumn + 1, rawEstateName, rawRainfall: cellText(row[rainfallColumn]), rawRainyDays: cellText(row[rainyDaysColumn]) },
  }
}

function mapCrossTabSheet(input: RainfallHistoricalSheetInput, header: CrossTabHeader): RainfallHistoricalMappingResult {
  const diagnostics = createDiagnostics()
  const observations: RainfallMonthlyObservation[] = []
  const seen = new Set<string>()
  let reachedPrimaryData = false
  for (let rowIndex = header.dataStartRow; rowIndex < input.values.length; rowIndex++) {
    const row = input.values[rowIndex] ?? []
    const rawEstateName = cellText(row[header.estate])
    // The primary matrix is one continuous estate block. A following blank or
    // total row starts a helper section and must never be treated as data.
    if (!rawEstateName) {
      if (reachedPrimaryData) break
      continue
    }
    if (isStructural(rawEstateName)) {
      diagnostics.skippedStructuralRows++
      if (reachedPrimaryData) break
      continue
    }
    reachedPrimaryData = true
    for (const columns of header.months) {
      const observation = createObservation(input, diagnostics, seen, rowIndex, rawEstateName, columns.month, columns.rainfall, columns.rainyDays)
      if (observation) observations.push(observation)
    }
  }
  if (!observations.length) throw new ProductionApiError('SCHEMA_INVALID', `Tidak ada observasi bulanan valid pada ${input.sheetName}.`, { statusCode: 422 })
  return { observations, qualityDiagnostics: diagnostics }
}

export function mapRainfallHistoricalSheet(input: RainfallHistoricalSheetInput): RainfallHistoricalMappingResult {
  const header = detectHeader(input.values)
  if (!header) {
    const crossTabHeader = detectCrossTabHeader(input.values)
    if (crossTabHeader) return mapCrossTabSheet(input, crossTabHeader)
    throw new ProductionApiError('SCHEMA_INVALID', `Header tabel bulanan CH/HH tidak ditemukan pada ${input.sheetName}.`, { statusCode: 422 })
  }
  const diagnostics = createDiagnostics()
  const observations: RainfallMonthlyObservation[] = []
  const seen = new Set<string>()
  for (let rowIndex = header.row + 1; rowIndex < input.values.length; rowIndex++) {
    const row = input.values[rowIndex] ?? []
    if (isStructural(row[header.month]) || isStructural(row[header.estate])) { diagnostics.skippedStructuralRows++; continue }
    const observedMonth = month(row[header.month])
    const rawEstateName = cellText(row[header.estate])
    if (!observedMonth || !rawEstateName) continue
    const observation = createObservation(input, diagnostics, seen, rowIndex, rawEstateName, observedMonth, header.rainfall, header.rainyDays)
    if (observation) observations.push(observation)
  }
  if (!observations.length) throw new ProductionApiError('SCHEMA_INVALID', `Tidak ada observasi bulanan valid pada ${input.sheetName}.`, { statusCode: 422 })
  return { observations, qualityDiagnostics: diagnostics }
}
