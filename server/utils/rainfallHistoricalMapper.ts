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
  return ['jumlah', 'total', 'ratarata', 'rerata', 'average', 'keterangan', 'grandtotal'].some((word) => value === word || value.startsWith(word))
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

function isRainfallHeader(value: string): boolean { return value === 'ch' || value.includes('curahhujan') || value.includes('rainfall') }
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

export function mapRainfallHistoricalSheet(input: RainfallHistoricalSheetInput): RainfallHistoricalMappingResult {
  const header = detectHeader(input.values)
  if (!header) throw new ProductionApiError('SCHEMA_INVALID', `Header tabel bulanan CH/HH tidak ditemukan pada ${input.sheetName}.`, { statusCode: 422 })
  const diagnostics: RainfallHistoricalDiagnostics = { dashNormalizedCount: 0, invalidDateSkippedCount: 0, invalidValueCount: 0, warnings: [], anomalyCount: 0, skippedStructuralRows: 0 }
  const observations: RainfallMonthlyObservation[] = []
  const seen = new Set<string>()
  for (let rowIndex = header.row + 1; rowIndex < input.values.length; rowIndex++) {
    const row = input.values[rowIndex] ?? []
    if (isStructural(row[header.month]) || isStructural(row[header.estate])) { diagnostics.skippedStructuralRows++; continue }
    const observedMonth = month(row[header.month])
    const rawEstateName = cellText(row[header.estate])
    if (!observedMonth || !rawEstateName) continue
    const estate = normalizeRainfallEstate(rawEstateName)
    if (!estate.isKnown) diagnostics.warnings.push(`${input.sheetName} baris ${rowIndex + 1}: alias kebun tidak dikenal "${rawEstateName}".`)
    const rainfall = parseCell(row[header.rainfall], true)
    const rainyDays = parseCell(row[header.rainyDays], false)
    if (rainfall.status === 'dash-unclassified' || rainyDays.status === 'dash-unclassified') diagnostics.dashNormalizedCount++
    if (rainfall.status === 'invalid' || rainyDays.status === 'invalid' || rainfall.status === 'excel-error' || rainyDays.status === 'excel-error') diagnostics.invalidValueCount++
    let validRainyDays = rainyDays.value
    if (rainyDays.status === 'invalid' || rainyDays.status === 'excel-error') {
      diagnostics.anomalyCount++
      diagnostics.warnings.push(`${input.sheetName} baris ${rowIndex + 1}: nilai HH "${cellText(row[header.rainyDays])}" tidak dapat digunakan.`)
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
      continue
    }
    seen.add(key)
    observations.push({
      granularity: 'monthly', year: input.reportingYear, month: observedMonth,
      estateCode: estate.estateCode, estateName: estate.estateName,
      rainfallMm: rainfall.value, rainyDays: validRainyDays,
      rainfallStatus: rainfall.status, rainyDaysStatus: rainyDays.status,
      provenance: { source: 'rainfall-historical', sheetName: input.sheetName, row: rowIndex + 1, rainfallColumn: header.rainfall + 1, rainyDaysColumn: header.rainyDays + 1, rawEstateName, rawRainfall: cellText(row[header.rainfall]), rawRainyDays: cellText(row[header.rainyDays]) },
    })
  }
  if (!observations.length) throw new ProductionApiError('SCHEMA_INVALID', `Tidak ada observasi bulanan valid pada ${input.sheetName}.`, { statusCode: 422 })
  return { observations, qualityDiagnostics: diagnostics }
}
