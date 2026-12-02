import {
  extractZipEntries,
  parseRowCells,
  parseSharedStrings,
} from './onFarmWorkbookParser.ts'
import {
  RainfallSchemaError,
  detectRainfallHeaderRow,
  mapRainfallSheetCore,
  type RainfallSheetCell,
} from '../../shared/rainfall/mapper.ts'
import { computeRainfallDashboard } from '../../shared/rainfall/calculator.ts'
import type { RainfallWorkbookParseResult } from '../data/rainfall/types.ts'

export interface ParseRainfallWorkbookOptions {
  fileName?: string
  targetYear?: number
}

interface SheetEntry {
  name: string
  targetPath: string
}

const MAX_COLUMN_INDEX = 85

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
}

function colLettersToIndex(letters: string): number {
  let index = 0
  for (let i = 0; i < letters.length; i++) {
    index = index * 26 + (letters.charCodeAt(i) - 64)
  }
  return index - 1
}

function isSummarySheetName(sheetName: string): boolean {
  const lower = sheetName.trim().toLowerCase()
  return (
    lower === 'data ch per bulan'
    || lower.includes('data ch per bulan')
    || lower.includes('rekap bulanan')
  )
}

function extractYearFromText(text: string): number | null {
  const match = /(20\d{2})/.exec(text)
  if (!match) return null
  const year = Number(match[1])
  return year >= 2000 && year <= 2099 ? year : null
}

function resolveWorkbookSheets(entries: Map<string, string>): SheetEntry[] {
  const workbookXml = entries.get('xl/workbook.xml')
  const relsXml = entries.get('xl/_rels/workbook.xml.rels')
  if (!workbookXml || !relsXml) return []

  const relMap = new Map<string, string>()
  const relRegex = /<Relationship\b([^>]*?)\/>/g
  let relMatch: RegExpExecArray | null
  while ((relMatch = relRegex.exec(relsXml)) !== null) {
    const attrs = relMatch[1] ?? ''
    const idMatch = /\bId="([^"]+)"/.exec(attrs)
    const targetMatch = /\bTarget="([^"]+)"/.exec(attrs)
    if (!idMatch || !targetMatch) continue
    let target = targetMatch[1]!.replace(/^\/+/, '')
    if (!target.startsWith('xl/')) {
      target = `xl/${target.replace(/^\.\//, '')}`
    }
    relMap.set(idMatch[1]!, target)
  }

  const sheets: SheetEntry[] = []
  const sheetRegex = /<sheet\b([^>]*?)\/>/g
  let sheetMatch: RegExpExecArray | null
  while ((sheetMatch = sheetRegex.exec(workbookXml)) !== null) {
    const attrs = sheetMatch[1] ?? ''
    const nameMatch = /\bname="([^"]+)"/.exec(attrs)
    const rIdMatch = /\br:id="([^"]+)"/.exec(attrs)
    if (!nameMatch || !rIdMatch) continue
    const targetPath = relMap.get(rIdMatch[1]!)
    if (!targetPath) continue
    sheets.push({
      name: decodeXmlEntities(nameMatch[1]!),
      targetPath,
    })
  }

  return sheets
}

export function worksheetXmlToMatrix(
  sheetXml: string,
  sharedStrings: string[],
): RainfallSheetCell[][] {
  const matrix: RainfallSheetCell[][] = []
  const rowRegex = /<row\b([^>]*)>([\s\S]*?)<\/row>/g
  let match: RegExpExecArray | null
  let fallbackRowIdx = 0

  while ((match = rowRegex.exec(sheetXml)) !== null) {
    const rowAttrs = match[1] ?? ''
    const rowInner = match[2] ?? ''
    const rAttrMatch = /\br="(\d+)"/.exec(rowAttrs)
    const rowIndex = rAttrMatch ? Math.max(0, Number(rAttrMatch[1]) - 1) : fallbackRowIdx
    fallbackRowIdx = rowIndex + 1

    const cellMap = parseRowCells(rowInner, sharedStrings)
    if (cellMap.size === 0) continue

    const rowValues: RainfallSheetCell[] = []
    for (const [colLetter, rawVal] of cellMap.entries()) {
      const colIdx = colLettersToIndex(colLetter)
      if (colIdx < 0 || colIdx > MAX_COLUMN_INDEX) continue
      rowValues[colIdx] = rawVal
    }

    if (rowValues.length > 0) {
      matrix[rowIndex] = rowValues
    }
  }

  for (let i = 0; i < matrix.length; i++) {
    if (!matrix[i]) matrix[i] = []
  }

  return matrix
}

function buildInvalidResult(
  fileName: string,
  reportingYear: number,
  errors: string[],
  sheetName = '',
): RainfallWorkbookParseResult {
  return {
    isValid: false,
    validationErrors: errors,
    reportingYear,
    sheetName,
    fileName,
    estates: [],
    observations: [],
    qualityDiagnostics: {
      dashNormalizedCount: 0,
      invalidDateSkippedCount: 0,
      invalidValueCount: 0,
      warnings: [],
    },
    summary: {
      totalEstatesDetected: 0,
      activeEstatesCount: 0,
      partialEstatesCount: 0,
      blankEstatesCount: 0,
      validObservationsCount: 0,
      dashNormalizedCount: 0,
      invalidDateSkippedCount: 0,
      totalRainfallMm: 0,
    },
  }
}

export async function parseRainfallWorkbook(
  file: File | ArrayBuffer,
  options: ParseRainfallWorkbookOptions = {},
): Promise<RainfallWorkbookParseResult> {
  const fileName =
    options.fileName
    || (typeof File !== 'undefined' && file instanceof File ? file.name : '')
    || 'Curah Hujan.xlsx'

  const fallbackYear =
    options.targetYear && options.targetYear >= 2000 && options.targetYear <= 2099
      ? options.targetYear
      : extractYearFromText(fileName) ?? new Date().getFullYear()

  let buffer: ArrayBuffer
  try {
    buffer = file instanceof ArrayBuffer ? file : await file.arrayBuffer()
  } catch {
    return buildInvalidResult(fileName, fallbackYear, [
      'Gagal membaca berkas Excel. Pastikan file tidak rusak dan dapat diakses.',
    ])
  }

  let entries: Map<string, string>
  try {
    entries = await extractZipEntries(buffer)
  } catch (error) {
    return buildInvalidResult(fileName, fallbackYear, [
      error instanceof Error ? error.message : 'Format file bukan arsip Excel (.xlsx) yang valid.',
    ])
  }

  const sheets = resolveWorkbookSheets(entries)
  if (sheets.length === 0) {
    return buildInvalidResult(fileName, fallbackYear, [
      'Struktur workbook Excel tidak valid: daftar worksheet (xl/workbook.xml) tidak ditemukan.',
    ])
  }

  const sharedStringsXml = entries.get('xl/sharedStrings.xml') ?? ''
  const sharedStrings = sharedStringsXml ? parseSharedStrings(sharedStringsXml) : []

  const nonSummarySheets = sheets.filter((sheet) => !isSummarySheetName(sheet.name))
  if (nonSummarySheets.length === 0) {
    return buildInvalidResult(fileName, fallbackYear, [
      'Tidak ditemukan sheet detail harian Curah Hujan (hanya ditemukan sheet ringkasan Data CH per Bulan yang dilewati).',
    ])
  }

  const prioritizedSheets = [...nonSummarySheets].sort((a, b) => {
    const score = (name: string): number => {
      const lower = name.toLowerCase()
      const hasCurahHujan = /curah\s*hujan/.test(lower)
      const sheetYear = extractYearFromText(name)
      if (hasCurahHujan && options.targetYear && sheetYear === options.targetYear) return 0
      if (hasCurahHujan && sheetYear !== null) return 1
      if (hasCurahHujan) return 2
      return 3
    }
    return score(a.name) - score(b.name)
  })

  let chosenSheet: SheetEntry | null = null
  let chosenMatrix: RainfallSheetCell[][] | null = null

  for (const sheet of prioritizedSheets) {
    const sheetXml = entries.get(sheet.targetPath)
    if (!sheetXml) continue
    const matrix = worksheetXmlToMatrix(sheetXml, sharedStrings)
    if (detectRainfallHeaderRow(matrix, [], false) !== null) {
      chosenSheet = sheet
      chosenMatrix = matrix
      break
    }
  }

  if (!chosenSheet || !chosenMatrix) {
    return buildInvalidResult(fileName, fallbackYear, [
      'Sheet detail harian Curah Hujan dengan header kebun Regional 5 (Blok 1 kolom C..AI) tidak ditemukan pada workbook ini.',
    ])
  }

  const reportingYear =
    options.targetYear && options.targetYear >= 2000 && options.targetYear <= 2099
      ? options.targetYear
      : extractYearFromText(chosenSheet.name)
        ?? extractYearFromText(fileName)
        ?? new Date().getFullYear()

  try {
    const mapped = mapRainfallSheetCore({
      sheetName: chosenSheet.name,
      reportingYear,
      values: chosenMatrix,
    })

    if (mapped.estates.length === 0) {
      return buildInvalidResult(
        fileName,
        reportingYear,
        ['Tidak ada kolom kebun yang terdeteksi pada sheet detail harian.'],
        chosenSheet.name,
      )
    }

    const computed = computeRainfallDashboard({
      observations: mapped.observations,
      estates: mapped.estates,
      yearsLoaded: [reportingYear],
      sheetNames: [chosenSheet.name],
      qualityDiagnostics: mapped.qualityDiagnostics,
    })

    const summaries = computed.data.estateSummaries
    const activeEstatesCount = summaries.filter(
      (s) => s.reportingStatus === 'full' || s.reportingStatus === 'partial',
    ).length
    const partialEstatesCount = summaries.filter((s) => s.reportingStatus === 'partial').length
    const blankEstatesCount = summaries.filter(
      (s) => s.reportingStatus === 'blank' || s.reportingStatus === 'all-zero',
    ).length
    const validObservationsCount = mapped.observations.filter((o) => o.rainfallMm !== null).length
    const totalRainfallMm =
      Math.round(
        mapped.observations.reduce((sum, o) => sum + (o.rainfallMm ?? 0), 0) * 100,
      ) / 100

    return {
      isValid: true,
      validationErrors: [],
      reportingYear,
      sheetName: chosenSheet.name,
      fileName,
      estates: mapped.estates,
      observations: mapped.observations,
      qualityDiagnostics: mapped.qualityDiagnostics,
      summary: {
        totalEstatesDetected: mapped.estates.length,
        activeEstatesCount,
        partialEstatesCount,
        blankEstatesCount,
        validObservationsCount,
        dashNormalizedCount: mapped.qualityDiagnostics.dashNormalizedCount,
        invalidDateSkippedCount: mapped.qualityDiagnostics.invalidDateSkippedCount,
        totalRainfallMm,
      },
    }
  } catch (error) {
    const message =
      error instanceof RainfallSchemaError || error instanceof Error
        ? error.message
        : 'Gagal memetakan sheet detail harian Curah Hujan.'
    return buildInvalidResult(fileName, reportingYear, [message], chosenSheet.name)
  }
}
