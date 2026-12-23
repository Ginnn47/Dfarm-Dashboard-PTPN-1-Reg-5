/**
 * DFARM Lead Measure Karet — Excel Workbook Parser
 * Authoritative parser for rubber production lead measures from "2026 - LEAD MEASURE KARET.xlsx"
 */

import {
  extractZipEntries,
  parseSharedStrings,
  parseRowCells,
} from './onFarmWorkbookParser.ts'

import type {
  LeadMeasureDataset,
  LeadMeasureEstate,
  LeadMeasureObservation,
  LeadMeasureMetricCode,
  LeadMeasureValidationIssue,
  LeadMeasureMonthInfo,
  LeadMeasureOctoberDetail,
} from '../data/leadmeasure/types.ts'

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'
]

export function parseLeadMeasureWeekHeader(header: unknown, sheetMonth: number) {
  const text = String(header ?? '').trim().toUpperCase()
  const match = /^(?:RATA(?:-RATA|["“”])?\s+)?(?:([A-Z]+)\s+)?MGG?\s*[-–]?\s*([1-5])$/.exec(text)
  if (!match) return null
  const month = match[1] ? MONTH_NAMES.findIndex(name => name.toUpperCase() === match[1]!.slice(0, 3)) + 1 : sheetMonth
  const week = Number(match[2])
  return month >= 1 && month <= 12 && Number.isInteger(week) ? { month, week } : null
}

export function getLeadMeasureEvaluationMetric(section: string, rowLabel: string): LeadMeasureMetricCode | null {
  if (!rowLabel.includes('Hari Kerja Efektif (HKE)')) return null
  if (section.includes('Per Tapper')) return 'productivity_per_tapper'
  if (section.includes('KKK') || section.includes('DRC')) return 'drc_pct'
  if (!rowLabel.includes('(%)')) return null
  if (section.includes('Produksi')) return 'production_achievement_pct'
  if (section.includes('HKO Sadap')) return 'tapping_day_achievement_pct'
  return null
}

function parseCellNumber(valStr: string | null | undefined): number | null {
  if (valStr == null || valStr === '') return null
  let clean = valStr.trim().replace(/%/g, '').replace(/\s/g, '')
  if (!clean || clean === '-') return null
  if (clean.includes(',') && clean.includes('.')) {
    clean = clean.lastIndexOf(',') > clean.lastIndexOf('.')
      ? clean.replace(/\./g, '').replace(',', '.')
      : clean.replace(/,/g, '')
  } else if (clean.includes(',')) {
    clean = clean.replace(',', '.')
  }
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(clean)) return null
  const parsed = parseFloat(clean)
  return isNaN(parsed) ? null : parsed
}

export function normalizeSheetName(name: string): string {
  return (name || '').trim()
}

export function normalizeEstateKey(name: string): string {
  if (!name) return ''
  const clean = name.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (clean.includes('kempit') || clean.includes('jatirono') || clean.includes('kase')) return 'kalikempit'
  if (clean.includes('kendeng') || clean.includes('kembu') || clean.includes('rejo')) return 'kendenglembu'
  if (clean.includes('sumbertengah')) return 'sumbertengah'
  return clean
}

interface MasterProdSection {
  headerRow: number
  endRow: number
  metricCode: LeadMeasureMetricCode
  dayColumns: Array<{ col: string; day: number }>
}

function normalizeMasterEstateKey(name: string): string {
  const normalized = normalizeEstateKey(name)
  if (normalized === 'kanenkobla') return 'kalisanen'
  if (normalized === 'renbansar') return 'banjarsari'
  return normalized
}

function columnIndex(col: string): number {
  let index = 0
  for (const character of col) index = index * 26 + character.charCodeAt(0) - 64
  return index
}

function detectMasterDayColumns(cells: Map<string, string>): Array<{ col: string; day: number }> {
  const numericCells = [...cells.entries()]
    .map(([col, value]) => ({ col, day: parseCellNumber(value) }))
    .filter((cell): cell is { col: string; day: number } => cell.day != null && Number.isInteger(cell.day) && cell.day >= 1 && cell.day <= 31)
    .sort((a, b) => columnIndex(a.col) - columnIndex(b.col))

  let bestRun: Array<{ col: string; day: number }> = []
  for (let index = 0; index < numericCells.length; index++) {
    const first = numericCells[index]
    if (!first || first.day !== 1) continue

    const run = [first]
    for (let nextIndex = index + 1; nextIndex < numericCells.length; nextIndex++) {
      const previous = run[run.length - 1]!
      const next = numericCells[nextIndex]
      if (columnIndex(next.col) !== columnIndex(previous.col) + 1 || next.day !== previous.day + 1) break
      run.push(next)
    }
    if (run.length > bestRun.length) bestRun = run
  }

  return bestRun
}

function masterMetricFromHeader(cells: Map<string, string>): LeadMeasureMetricCode | null {
  const entries = [...cells.entries()]
  const hasSectionCols = entries.some(([col, value]) => columnIndex(col) >= 7 && value.trim() !== '')
  const targetValues = entries
    .filter(([col]) => (hasSectionCols ? columnIndex(col) >= 7 : columnIndex(col) >= 3))
    .map(([, value]) => value.trim().toUpperCase())
    .filter(Boolean)
  const text = targetValues.join(' ')
  if (text.includes('% PRODUKSI')) return 'production_achievement_pct'
  if (text.includes('% HKO SADAP')) return 'tapping_day_achievement_pct'
  if (text.includes('PER TAPPER')) return 'productivity_per_tapper'
  if (text.includes('DRC')) return 'drc_pct'
  return null
}

function detectMasterProdSections(sheetRows: Map<number, Map<string, string>>): MasterProdSection[] {
  const allSectionStarts: number[] = []
  for (const [rowNumber, cells] of sheetRows.entries()) {
    if ((cells.get('B') || '').trim().toUpperCase() === 'KEBUN') {
      allSectionStarts.push(rowNumber)
    }
  }
  allSectionStarts.sort((a, b) => a - b)

  const maxRow = sheetRows.size > 0 ? Math.max(...sheetRows.keys()) + 1 : 0
  const sections: MasterProdSection[] = []
  for (let i = 0; i < allSectionStarts.length; i++) {
    const headerRow = allSectionStarts[i]!
    const endRow = allSectionStarts[i + 1] ?? maxRow
    const cells = sheetRows.get(headerRow) || new Map<string, string>()
    const metricCode = masterMetricFromHeader(cells)
    const dayColumns = detectMasterDayColumns(sheetRows.get(headerRow + 1) || new Map())
    if (metricCode && dayColumns.length > 0) sections.push({ headerRow, endRow, metricCode, dayColumns })
  }

  return sections
}

function masterEstateForCells(cells: Map<string, string>, estates: LeadMeasureEstate[]): LeadMeasureEstate | null {
  const a = (cells.get('A') || '').trim()
  const b = (cells.get('B') || '').trim()
  if (a && !b && (a.toLowerCase().includes('ptpn') || a.toLowerCase().includes('total reg'))) {
    return { estateId: 'ALL', estateName: 'PTPN 1 Reg 5' }
  }
  if (!b) return null
  const key = normalizeMasterEstateKey(b)
  return estates.find((estate) => estate.estateId === key) || null
}

export async function parseLeadMeasureWorkbook(
  buffer: ArrayBuffer,
  targetYear = 2026
): Promise<LeadMeasureDataset> {
  const entries = await extractZipEntries(buffer)
  const sharedStrings = parseSharedStrings(entries.get('xl/sharedStrings.xml') || '')

  const wbXml = entries.get('xl/workbook.xml')
  if (!wbXml) {
    throw new Error('Workbook XML tidak ditemukan dalam arsip file Excel.')
  }

  const relsXml = entries.get('xl/_rels/workbook.xml.rels') || ''
  const rIdMap = new Map<string, string>()
  for (const m of relsXml.matchAll(/Id="([^"]+)"[^>]*Target="([^"]+)"/g)) {
    rIdMap.set(m[1], m[2])
  }

  const sheetEntries: Array<{ rawName: string; normalized: string; target: string }> = []
  for (const m of wbXml.matchAll(/<sheet\b[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)) {
    const rawName = m[1]
    const normalized = normalizeSheetName(rawName)
    const target = 'xl/' + (rIdMap.get(m[2]) || '').replace(/^\//, '')
    sheetEntries.push({ rawName, normalized, target })
  }

  const validationIssues: LeadMeasureValidationIssue[] = []

  // 1. Locate and parse Sheet6 (Estate Recap)
  const sheet6Entry = sheetEntries.find((s) => s.normalized.toUpperCase() === 'SHEET6')
  if (!sheet6Entry) {
    throw new Error('Sheet rekapitulasi (Sheet6) tidak ditemukan dalam workbook.')
  }

  const s6Xml = entries.get(sheet6Entry.target)
  if (!s6Xml) {
    throw new Error('Konten worksheet Sheet6 tidak dapat dibaca.')
  }

  const estates: LeadMeasureEstate[] = []
  const sheet6Recap = new Map<string, number>() // key: `${estateId}|${metric}|${monthIdx}`

  for (const r of s6Xml.matchAll(/<row\b[^>]*r="([0-9]+)"[^>]*>([\s\S]*?)<\/row>/g)) {
    const rNum = parseInt(r[1], 10)
    // Rows 4 to 18 contain the 15 estates; Row 19 is 'Total Reg' and must be skipped
    if (rNum >= 4 && rNum <= 18) {
      const cells = parseRowCells(r[2], sharedStrings)
      const name = (cells.get('B') || '').trim()
      if (name && name !== 'Total Reg') {
        const estateId = normalizeEstateKey(name)
        const est: LeadMeasureEstate = {
          estateId,
          estateName: name,
          hancaWajibTm: parseCellNumber(cells.get('C')) || 0,
          atp: parseCellNumber(cells.get('D')) || 0,
          jumlahHanca: parseCellNumber(cells.get('E')) || 0,
        }
        estates.push(est)

        // Columns Q..AA: Per Tapper Jan..Sep
        const tapperCols = ['Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y']
        tapperCols.forEach((col, i) => {
          const val = parseCellNumber(cells.get(col))
          if (val != null) {
            sheet6Recap.set(`${estateId}|productivity_per_tapper|${i + 1}`, val)
          }
        })

        // Columns AB..AJ: DRC Jan..Sep
        const drcCols = ['AB', 'AC', 'AD', 'AE', 'AF', 'AG', 'AH', 'AI', 'AJ']
        drcCols.forEach((col, i) => {
          const val = parseCellNumber(cells.get(col))
          if (val != null) {
            sheet6Recap.set(`${estateId}|drc_pct|${i + 1}`, val)
          }
        })
      }
    }
  }

  if (estates.length === 0) {
    validationIssues.push({
      severity: 'error',
      code: 'ESTATE_REGISTRY_EMPTY',
      message: 'Tidak ditemukan daftar kebun yang valid pada Sheet6.',
      sourceSheet: 'Sheet6',
    })
  }

  // 2. Locate EvaProKebun sheets for targetYear
  const yrSuffix = String(targetYear).slice(-2)
  const evaSheets = sheetEntries
    .filter((s) => s.normalized.startsWith('EvaProKebun') && s.normalized.includes(yrSuffix))
    .map((s) => {
      const mStr = s.normalized.replace('EvaProKebun', '').replace(yrSuffix, '').trim().toUpperCase()
      let monthIdx = 0
      if (mStr.startsWith('JAN')) monthIdx = 1
      else if (mStr.startsWith('FEB')) monthIdx = 2
      else if (mStr.startsWith('MAR')) monthIdx = 3
      else if (mStr.startsWith('APR')) monthIdx = 4
      else if (mStr.startsWith('MEI')) monthIdx = 5
      else if (mStr.startsWith('JUN')) monthIdx = 6
      else if (mStr.startsWith('JUL')) monthIdx = 7
      else if (mStr.startsWith('AGS')) monthIdx = 8
      else if (mStr.startsWith('SEP')) monthIdx = 9
      else if (mStr.startsWith('OKT')) monthIdx = 10
      else if (mStr.startsWith('NOV')) monthIdx = 11
      else if (mStr.startsWith('DES')) monthIdx = 12
      return { ...s, monthIdx }
    })
    .filter((s) => s.monthIdx > 0)
    .sort((a, b) => a.monthIdx - b.monthIdx)

  const masterSheets = sheetEntries
    .filter((s) => /^(?:Master\s*Prod)(?:\s|$)/i.test(s.normalized) && s.normalized.includes(yrSuffix))
    .map((s) => {
      const mStr = s.normalized.replace(/^Master\s*Prod/i, '').replace(yrSuffix, '').trim().toUpperCase()
      let monthIdx = 0
      if (mStr.startsWith('JAN')) monthIdx = 1
      else if (mStr.startsWith('FEB')) monthIdx = 2
      else if (mStr.startsWith('MAR')) monthIdx = 3
      else if (mStr.startsWith('APR')) monthIdx = 4
      else if (mStr.startsWith('MEI')) monthIdx = 5
      else if (mStr.startsWith('JUN')) monthIdx = 6
      else if (mStr.startsWith('JUL')) monthIdx = 7
      else if (mStr.startsWith('AGS')) monthIdx = 8
      else if (mStr.startsWith('SEP')) monthIdx = 9
      else if (mStr.startsWith('OKT')) monthIdx = 10
      else if (mStr.startsWith('NOV')) monthIdx = 11
      else if (mStr.startsWith('DES')) monthIdx = 12
      return { ...s, monthIdx }
    })
    .filter((s) => s.monthIdx > 0)
    .sort((a, b) => a.monthIdx - b.monthIdx)

  if (evaSheets.length === 0) {
    throw new Error(`Sheet EvaProKebun untuk tahun pelaporan ${targetYear} tidak ditemukan dalam workbook.`)
  }
  if (masterSheets.length === 0) {
    throw new Error(`Sheet Master Prod untuk tahun pelaporan ${targetYear} tidak ditemukan dalam workbook.`)
  }

  const latestEvaSheet = evaSheets[evaSheets.length - 1]
  const authXml = entries.get(latestEvaSheet.target)
  if (!authXml) {
    throw new Error(`Worksheet ${latestEvaSheet.normalized} tidak dapat dimuat.`)
  }

  const observations: LeadMeasureObservation[] = []
  function readEvaluationRows(xml: string) {
    const rows = new Map<number, Map<string, string>>()
    for (const r of xml.matchAll(/<row\b[^>]*r="([0-9]+)"[^>]*>([\s\S]*?)<\/row>/g)) {
      rows.set(parseInt(r[1], 10), parseRowCells(r[2], sharedStrings))
    }
    return rows
  }
  const sheetRows = readEvaluationRows(authXml)

  // Map monthly columns in row 5 (excluding weekly summary columns like MG-1)
  const row5 = sheetRows.get(5) || new Map<string, string>()
  const monthlyColMap = new Map<string, number>()
  for (const [col, val] of row5.entries()) {
    const v = (val || '').trim()
    if (v.startsWith('Rata"') && !v.includes('MG-') && !v.toUpperCase().includes('MGG')) {
      const mStr = v.replace('Rata"', '').trim().toUpperCase()
      let mIdx = 0
      if (mStr.startsWith('JAN')) mIdx = 1
      else if (mStr.startsWith('FEB')) mIdx = 2
      else if (mStr.startsWith('MAR')) mIdx = 3
      else if (mStr.startsWith('APR')) mIdx = 4
      else if (mStr.startsWith('MEI')) mIdx = 5
      else if (mStr.startsWith('JUN')) mIdx = 6
      else if (mStr.startsWith('JUL')) mIdx = 7
      else if (mStr.startsWith('AGS')) mIdx = 8
      else if (mStr.startsWith('SEP')) mIdx = 9
      else if (mStr.startsWith('OKT')) mIdx = 10
      else if (mStr.startsWith('NOV')) mIdx = 11
      else if (mStr.startsWith('DES')) mIdx = 12
      if (mIdx > 0) monthlyColMap.set(col, mIdx)
    }
  }

  // Detect estate section row starts
  function findEstateRows(rows: ReturnType<typeof readEvaluationRows>) {
    const starts: Array<{ row: number; estate: LeadMeasureEstate }> = []
    for (const [rNum, cells] of rows) {
      const b = (cells.get('B') || '').trim()
      const a = (cells.get('A') || '').trim()
      if (b && !a && !cells.get('C') && !cells.get('D') && !cells.get('M') && b !== 'Leadmeasure' && !b.startsWith('Kuantum') && !b.startsWith('Hari') && !b.startsWith('Jumlah') && !b.startsWith('KETERANGAN')) {
        const matchedEst = estates.find(e => e.estateId === normalizeEstateKey(b))
        if (matchedEst) starts.push({ row: rNum, estate: matchedEst })
      } else if (a && !b && (a.toLowerCase().includes('ptpn') || a.toLowerCase().includes('total reg'))) {
        starts.push({ row: rNum, estate: { estateId: 'ALL', estateName: 'PTPN 1 Reg 5' } })
      }
    }
    return starts
  }
  const estateRowStarts = findEstateRows(sheetRows)

  const octoberSheet = evaSheets.findLast(sheet => sheet.monthIdx === 10)
  const octoberXml = octoberSheet ? entries.get(octoberSheet.target) : null
  const octoberRows = octoberXml && octoberSheet !== latestEvaSheet ? readEvaluationRows(octoberXml) : sheetRows
  const octoberStarts = octoberRows === sheetRows ? estateRowStarts : findEstateRows(octoberRows)
  // Keep the existing October breakdown tied to the October worksheet when present.
  let colMg1 = ''
  let colMg2 = ''
  for (const [col, val] of octoberRows.get(5) ?? []) {
    const weekly = parseLeadMeasureWeekHeader(val, octoberSheet?.monthIdx ?? latestEvaSheet.monthIdx)
    if (weekly?.month === 10 && weekly.week === 1) colMg1 = col
    if (weekly?.month === 10 && weekly.week === 2) colMg2 = col
  }

  const octoberDetails: Record<string, LeadMeasureOctoberDetail> = {}

  for (const [index, item] of octoberStarts.entries()) {
    const { row: startRow, estate } = item

    const estDetail: LeadMeasureOctoberDetail = {
      estateId: estate.estateId,
      production: [],
      tapping: [],
      tapper: [],
      drc: [],
    }

    let detailMetric = ''
    const end = Math.min(startRow + 32, octoberStarts[index + 1]?.row ?? Infinity)
    for (let r = startRow; r < end; r++) {
      const c = octoberRows.get(r)
      if (!c) continue
      const b = (c.get('B') || '').trim()
      const param = (c.get('C') || '').trim()
      const targetRaw = (c.get('D') || '').trim()
      const mg1Raw = colMg1 ? (c.get(colMg1) || '').trim() : ''
      const mg2Raw = colMg2 ? (c.get(colMg2) || '').trim() : ''

      if (b === 'Produksi') detailMetric = 'production'
      else if (b === 'HKO Sadap') detailMetric = 'tapping'
      else if (b.includes('Per Tapper')) detailMetric = 'tapper'
      else if (b.includes('DRC') || b.includes('KKK')) detailMetric = 'drc'
      else if (b === 'Curah Hujan' || b === 'Hari Hujan') detailMetric = ''

      if (
        detailMetric &&
        b &&
        !['Produksi', 'HKO Sadap'].includes(b) &&
        !b.includes('Per Tapper') &&
        !b.includes('KKK (%) atau DRC')
      ) {
        const targetParsed = parseCellNumber(targetRaw)
        const mg1Parsed = parseCellNumber(mg1Raw)
        const mg2Parsed = parseCellNumber(mg2Raw)

        estDetail[detailMetric as keyof Omit<LeadMeasureOctoberDetail, 'estateId'>].push({
          label: b,
          param,
          target: targetParsed != null ? targetParsed : (targetRaw || null),
          mg1: mg1Parsed,
          mg2: mg2Parsed,
        })
      }
    }
    octoberDetails[estate.estateId] = estDetail
  }

  // Preserve the latest worksheet as the source of monthly averages for Excel imports.
  for (const [index, { row: startRow, estate }] of estateRowStarts.entries()) {
    let curSection = ''

    const end = Math.min(startRow + 36, estateRowStarts[index + 1]?.row ?? Infinity)
    for (let r = startRow; r < end; r++) {
      const cells = sheetRows.get(r)
      if (!cells) continue
      const colA = (cells.get('A') || '').trim()
      const colB = (cells.get('B') || '').trim()

      if (colA && colB) curSection = colB

      const metricCode = getLeadMeasureEvaluationMetric(curSection, colB)

      if (metricCode) {
        for (const [col, mIdx] of monthlyColMap.entries()) {
          const rawVal = cells.get(col)
          const val = parseCellNumber(rawVal)
          observations.push({
            id: `${estate.estateId}-${metricCode}-${targetYear}-${String(mIdx).padStart(2, '0')}-monthly`,
            estateId: estate.estateId,
            estateName: estate.estateName,
            reportingYear: targetYear,
            metricCode,
            periodType: 'monthly',
            periodKey: `${targetYear}-${String(mIdx).padStart(2, '0')}`,
            periodIndex: mIdx,
            periodLabel: MONTH_NAMES[mIdx - 1],
            value: val,
            unit: metricCode === 'productivity_per_tapper' ? 'kg/OHK' : '%',
            measurementBasis: 'working_day',
            sourceSheet: latestEvaSheet.rawName,
            sourceReference: `${col}${r}`,
            dataStatus: val != null ? 'valid' : 'missing',
          })
        }
      }
    }
  }

  const availableMonthsMap = new Map<number, LeadMeasureMonthInfo>()
  // Match the live source priority when evaluation sheets repeat a prior week's header.
  const readWeeks = new Map<string, { ownMonth: boolean; observations: LeadMeasureObservation[] }>()
  for (const sheet of [...evaSheets].reverse()) {
    const xml = entries.get(sheet.target)
    if (!xml) continue
    const rows = sheet === latestEvaSheet ? sheetRows : readEvaluationRows(xml)
    const columns = new Map<string, { week: number; key: string; observations: LeadMeasureObservation[] }>()
    for (const [col, header] of rows.get(5) ?? []) {
      const period = parseLeadMeasureWeekHeader(header, sheet.monthIdx)
      if (!period) continue
      const monthKey = `${targetYear}-${String(period.month).padStart(2, '0')}`
      const key = `${monthKey}-W${period.week}`
      const ownMonth = period.month === sheet.monthIdx
      const existing = readWeeks.get(key)
      if (existing && (existing.ownMonth || !ownMonth)) continue
      const weekObservations: LeadMeasureObservation[] = []
      readWeeks.set(key, { ownMonth, observations: weekObservations })
      columns.set(col, { week: period.week, key, observations: weekObservations })
      availableMonthsMap.set(period.month, {
        monthIndex: period.month, monthKey, monthLabel: MONTH_NAMES[period.month - 1]!,
        isAuthoritativeAverage: false, hasDailyObservations: false, dailyCount: 0,
      })
    }
    if (!columns.size) continue
    const starts = sheet === latestEvaSheet ? estateRowStarts : findEstateRows(rows)
    for (const [index, { row, estate }] of starts.entries()) {
      const end = Math.min(row + 36, starts[index + 1]?.row ?? Infinity)
      let section = ''
      for (let r = row; r < end; r++) {
        const cells = rows.get(r)
        if (!cells) continue
        const label = (cells.get('B') || '').trim()
        if (cells.get('A') && label) section = label
        const metricCode = getLeadMeasureEvaluationMetric(section, label)
        if (!metricCode) continue
        for (const [col, { week, key, observations: weekObservations }] of columns) {
          const value = parseCellNumber(cells.get(col))
          weekObservations.push({
            id: `${estate.estateId}-${metricCode}-${key}-weekly`,
            estateId: estate.estateId, estateName: estate.estateName, reportingYear: targetYear, metricCode,
            periodType: 'weekly', periodKey: key, periodIndex: week, periodLabel: `MG-${week}`,
            value, unit: metricCode === 'productivity_per_tapper' ? 'kg/OHK' : '%',
            measurementBasis: 'working_day', sourceSheet: sheet.rawName, sourceReference: `${col}${r}`,
            dataStatus: value == null ? 'missing' : 'valid',
          })
        }
      }
    }
  }
  for (const week of readWeeks.values()) observations.push(...week.observations)

  // 3. Extract daily observations exclusively from Master Prod month sheets.

  for (const [col, mIdx] of monthlyColMap.entries()) {
    availableMonthsMap.set(mIdx, {
      monthIndex: mIdx,
      monthKey: `${targetYear}-${String(mIdx).padStart(2, '0')}`,
      monthLabel: MONTH_NAMES[mIdx - 1],
      isAuthoritativeAverage: true,
      hasDailyObservations: false,
      dailyCount: 0,
    })
  }

  for (const masterSheet of masterSheets) {
    const mIdx = masterSheet.monthIdx
    if (mIdx < 1 || mIdx > 12 || availableMonthsMap.has(mIdx)) continue
    availableMonthsMap.set(mIdx, {
      monthIndex: mIdx,
      monthKey: `${targetYear}-${String(mIdx).padStart(2, '0')}`,
      monthLabel: MONTH_NAMES[mIdx - 1],
      isAuthoritativeAverage: [...monthlyColMap.values()].includes(mIdx),
      hasDailyObservations: false,
      dailyCount: 0,
    })
  }

  for (const masterSheet of masterSheets) {
    const sheetXml = entries.get(masterSheet.target)
    if (!sheetXml) continue
    const mIdx = masterSheet.monthIdx
    const mName = MONTH_NAMES[mIdx - 1]

    const curSheetRows = new Map<number, Map<string, string>>()
    for (const r of sheetXml.matchAll(/<row\b[^>]*r="([0-9]+)"[^>]*>([\s\S]*?)<\/row>/g)) {
      curSheetRows.set(parseInt(r[1], 10), parseRowCells(r[2], sharedStrings))
    }

    const sections = detectMasterProdSections(curSheetRows)
    if (sections.length === 0) continue

    const sheetDays = new Set<number>()
    let lastObservedDay = 0
    let lastNumericDay = 0

    for (const section of sections) {
      for (let r = section.headerRow + 2; r < section.endRow; r++) {
        const cells = curSheetRows.get(r) || new Map<string, string>()
        if (!masterEstateForCells(cells, estates)) continue
        for (const { col, day } of section.dayColumns) {
          if (day > new Date(targetYear, mIdx, 0).getDate()) continue
          const value = parseCellNumber(cells.get(col))
          if (value != null) lastNumericDay = Math.max(lastNumericDay, day)
          if (value != null && value !== 0) lastObservedDay = Math.max(lastObservedDay, day)
        }
      }
    }
    const observedCutoff = lastObservedDay || lastNumericDay

    for (const section of sections) {
      for (let r = section.headerRow + 2; r < section.endRow; r++) {
        const cells = curSheetRows.get(r) || new Map<string, string>()
        const estate = masterEstateForCells(cells, estates)
        if (!estate) continue

        for (const { col, day } of section.dayColumns) {
          if (day > new Date(targetYear, mIdx, 0).getDate() || day > observedCutoff) continue
          const value = parseCellNumber(cells.get(col))
          if (value == null) continue
          observations.push({
            id: `${estate.estateId}-${section.metricCode}-${targetYear}-${String(mIdx).padStart(2, '0')}-${String(day).padStart(2, '0')}-daily`,
            estateId: estate.estateId,
            estateName: estate.estateName,
            reportingYear: targetYear,
            metricCode: section.metricCode,
            periodType: 'daily',
            periodKey: `${targetYear}-${String(mIdx).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
            periodIndex: day,
            periodLabel: `${day} ${mName}`,
            value,
            unit: section.metricCode === 'productivity_per_tapper' ? 'kg/OHK' : '%',
            measurementBasis: 'working_day',
            sourceSheet: masterSheet.rawName,
            sourceReference: `${col}${r}`,
            dataStatus: 'valid',
          })
          sheetDays.add(day)
        }
      }
    }

    if (sheetDays.size > 0) {
      const curMonthInfo = availableMonthsMap.get(mIdx) || {
        monthIndex: mIdx,
        monthKey: `${targetYear}-${String(mIdx).padStart(2, '0')}`,
        monthLabel: mName,
        isAuthoritativeAverage: false,
        hasDailyObservations: true,
        dailyCount: sheetDays.size,
      }
      curMonthInfo.hasDailyObservations = true
      curMonthInfo.dailyCount = sheetDays.size
      availableMonthsMap.set(mIdx, curMonthInfo)

      if (![...monthlyColMap.values()].includes(mIdx)) {
        const monthPrefix = `${targetYear}-${String(mIdx).padStart(2, '0')}-`
        const grouped = new Map<string, { estateId: string; estateName: string; metricCode: LeadMeasureMetricCode; unit: string; sum: number; count: number }>()

        for (const obs of observations) {
          if (obs.periodType !== 'daily' || !obs.periodKey.startsWith(monthPrefix) || obs.value == null) continue
          const key = `${obs.estateId}|${obs.metricCode}`
          const entry = grouped.get(key) || {
            estateId: obs.estateId,
            estateName: obs.estateName,
            metricCode: obs.metricCode,
            unit: obs.unit,
            sum: 0,
            count: 0,
          }
          entry.sum += obs.value
          entry.count += 1
          grouped.set(key, entry)
        }

        for (const entry of grouped.values()) {
          const avg = Math.round((entry.sum / entry.count) * 100) / 100
          observations.push({
            id: `${entry.estateId}-${entry.metricCode}-${targetYear}-${String(mIdx).padStart(2, '0')}-monthly`,
            estateId: entry.estateId,
            estateName: entry.estateName,
            reportingYear: targetYear,
            metricCode: entry.metricCode,
            periodType: 'monthly',
            periodKey: `${targetYear}-${String(mIdx).padStart(2, '0')}`,
            periodIndex: mIdx,
            periodLabel: mName,
            value: avg,
            unit: entry.unit,
            measurementBasis: 'working_day',
            sourceSheet: masterSheet.rawName,
            sourceReference: `AVG(${entry.count}d)`,
            dataStatus: 'valid',
          })
        }
      }
    }
  }

  const deduplicatedObservations = Array.from(
    new Map(observations.map((observation) => [observation.id, observation])).values(),
  )

  // 4. Reconciliation against Sheet6 recap
  let comparedItems = 0
  let matchingItems = 0
  const discrepancies: Array<{
    estateName: string
    metricCode: LeadMeasureMetricCode
    periodKey: string
    evaProValue: number | null
    sheet6Value: number | null
    difference: number
  }> = []

  for (const obs of deduplicatedObservations) {
    if (obs.periodType === 'monthly') {
      const key = `${obs.estateId}|${obs.metricCode}|${obs.periodIndex}`
      if (sheet6Recap.has(key)) {
        comparedItems++
        const s6Val = sheet6Recap.get(key) ?? 0
        const diff = Math.abs((obs.value ?? 0) - s6Val)
        if (diff > 0.05) {
          discrepancies.push({
            estateName: obs.estateName,
            metricCode: obs.metricCode,
            periodKey: obs.periodKey,
            evaProValue: obs.value,
            sheet6Value: s6Val,
            difference: diff,
          })
          validationIssues.push({
            severity: 'warning',
            code: 'RECONCILIATION_DISCREPANCY',
            message: `Selisih nilai ${obs.metricCode} pada ${obs.estateName} bulan ${obs.periodLabel}: EvaProKebun=${obs.value}, Sheet6=${s6Val}.`,
            estateName: obs.estateName,
            metricCode: obs.metricCode,
            periodKey: obs.periodKey,
          })
        } else {
          matchingItems++
        }
      }
    }
  }

  const availableMonths = Array.from(availableMonthsMap.values()).sort((a, b) => a.monthIndex - b.monthIndex)

  return {
    schemaVersion: '1.0',
    reportingYear: targetYear,
    availableYears: [targetYear],
    availableMonths,
    metadata: {
      parsedAt: new Date().toISOString(),
      source: 'excel',
      sheetCount: sheetEntries.length,
      authoritativeSheet: latestEvaSheet.rawName,
    },
    estates,
    observations: deduplicatedObservations,
    validationIssues,
    reconciliation: {
      comparedItems,
      matchingItems,
      discrepancies,
    },
    octoberDetails,
  }
}
