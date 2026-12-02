import test from 'node:test'
import assert from 'node:assert/strict'
import { parseRainfallWorkbook } from '../app/utils/rainfallWorkbookParser.ts'

/**
 * Minimal zero-dependency ZIP builder (Store method = 0) to generate authentic .xlsx ArrayBuffers for testing.
 */
function buildStoredZip(files: Record<string, string>): ArrayBuffer {
  const encoder = new TextEncoder()
  const localParts: Uint8Array[] = []
  const centralParts: Uint8Array[] = []
  let offset = 0

  for (const [name, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(name)
    const dataBytes = encoder.encode(content)

    // Local File Header (30 bytes + name + data)
    const localHeader = new Uint8Array(30 + nameBytes.length + dataBytes.length)
    const lv = new DataView(localHeader.buffer)
    lv.setUint32(0, 0x04034b50, true) // Local signature
    lv.setUint16(4, 20, true) // Version
    lv.setUint16(8, 0, true) // Method: store
    lv.setUint32(18, dataBytes.length, true) // Comp size
    lv.setUint32(22, dataBytes.length, true) // Uncomp size
    lv.setUint16(26, nameBytes.length, true) // File name len
    lv.setUint16(28, 0, true) // Extra len
    localHeader.set(nameBytes, 30)
    localHeader.set(dataBytes, 30 + nameBytes.length)
    localParts.push(localHeader)

    // Central Directory Header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(centralHeader.buffer)
    cv.setUint32(0, 0x02014b50, true) // Central signature
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(10, 0, true) // Method: store
    cv.setUint32(20, dataBytes.length, true) // Comp size
    cv.setUint32(24, dataBytes.length, true) // Uncomp size
    cv.setUint16(28, nameBytes.length, true) // Name len
    cv.setUint32(42, offset, true) // Local header offset
    centralHeader.set(nameBytes, 46)
    centralParts.push(centralHeader)

    offset += localHeader.length
  }

  const cdOffset = offset
  const cdSize = centralParts.reduce((sum, p) => sum + p.length, 0)

  // End of Central Directory (22 bytes)
  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, centralParts.length, true)
  ev.setUint16(10, centralParts.length, true)
  ev.setUint32(12, cdSize, true)
  ev.setUint32(16, cdOffset, true)

  const totalLen = cdOffset + cdSize + eocd.length
  const out = new Uint8Array(totalLen)
  let pos = 0
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, pos)
    pos += part.length
  }
  return out.buffer
}

function buildWorksheetXml(
  rows: Array<{ r: number; cells: Record<string, string | number> }>,
  sharedStrings: string[],
): string {
  const getSharedIndex = (val: string) => {
    let idx = sharedStrings.indexOf(val)
    if (idx < 0) {
      idx = sharedStrings.length
      sharedStrings.push(val)
    }
    return idx
  }

  const rowXmls = rows.map(({ r, cells }) => {
    const cellXmls = Object.entries(cells).map(([col, val]) => {
      const ref = `${col}${r}`
      if (typeof val === 'number') {
        return `<c r="${ref}"><v>${val}</v></c>`
      }
      const sIdx = getSharedIndex(val)
      return `<c r="${ref}" t="s"><v>${sIdx}</v></c>`
    })
    return `<row r="${r}">${cellXmls.join('')}</row>`
  })

  return `<?xml version="1.0" encoding="UTF-8"?><worksheet><sheetData>${rowXmls.join('')}</sheetData></worksheet>`
}

function buildSharedStringsXml(strings: string[]): string {
  const items = strings
    .map((s) => `<si><t>${s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</t></si>`)
    .join('')
  return `<?xml version="1.0" encoding="UTF-8"?><sst count="${strings.length}">${items}</sst>`
}

test('Rainfall Workbook Parser: parses Curah Hujan <YEAR>, skips Data CH per Bulan, normalizes dash and invalid dates', async () => {
  const sharedStrings: string[] = []

  // Sheet 1: summary sheet that MUST be skipped
  const summarySheetXml = buildWorksheetXml(
    [
      { r: 1, cells: { A: 'DATA CH PER BULAN', B: 'Jan', C: 'Feb' } },
      { r: 2, cells: { A: 'Pasewaran', B: 9999, C: 9999 } },
    ],
    sharedStrings,
  )

  // Sheet 2: authoritative daily detail sheet "Curah Hujan 2025"
  const dailySheetXml = buildWorksheetXml(
    [
      { r: 1, cells: { A: 'PTPN I REGIONAL 5' } },
      { r: 2, cells: { A: 'CURAH HUJAN HARIAN 2025' } },
      { r: 5, cells: { A: 'Bulan', B: 'Tanggal', C: 'Kertowono', D: 'Bangelan', E: 'Pasewaran', G: 'Kertowono' } },
      { r: 6, cells: { A: 'Januari', B: 1, C: 45, D: '12,5', E: '' } },
      { r: 7, cells: { B: 2, C: '-', D: 0, E: '' } },
      { r: 8, cells: { A: 'Februari', B: 28, C: 80, D: 20, E: '' } },
      { r: 9, cells: { B: 29, C: 99, D: 10, E: '' } }, // Invalid date in non-leap year 2025!
      { r: 10, cells: { A: 'April', B: 30, C: 65, D: 15, E: '' } },
      { r: 11, cells: { B: 31, C: 55, D: 5, E: '' } }, // Invalid date (31 Apr)!
      { r: 12, cells: { A: 'Jumlah', C: 999, D: 999 } }, // Structural row skipped
    ],
    sharedStrings,
  )

  const buffer = buildStoredZip({
    'xl/workbook.xml': `<?xml version="1.0"?><workbook><sheets><sheet name="Data CH per Bulan" sheetId="1" r:id="rId1"/><sheet name="Curah Hujan 2025" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0"?><Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>`,
    'xl/sharedStrings.xml': buildSharedStringsXml(sharedStrings),
    'xl/worksheets/sheet1.xml': summarySheetXml,
    'xl/worksheets/sheet2.xml': dailySheetXml,
  })

  const result = await parseRainfallWorkbook(buffer, { fileName: 'Curah Hujan 2025.xlsx' })

  assert.equal(result.isValid, true)
  assert.deepEqual(result.validationErrors, [])
  assert.equal(result.reportingYear, 2025)
  assert.equal(result.sheetName, 'Curah Hujan 2025')
  // Block 1 stopped before gap + duplicate Kertowono in col G => 3 estates
  assert.deepEqual(
    result.estates.map((e) => e.estateCode),
    ['5K27', '5K31', '5K01'],
  )
  // 4 valid calendar days * 3 estates = 12 observations (29 Feb & 31 Apr skipped)
  assert.equal(result.observations.length, 12)
  assert.equal(result.summary.invalidDateSkippedCount, 2)
  assert.equal(result.summary.dashNormalizedCount, 1)
  assert.equal(result.summary.activeEstatesCount, 2)
  assert.equal(result.summary.blankEstatesCount, 1)
  // Kertowono: 45 + 0 + 80 + 65 = 190; Bangelan: 12.5 + 0 + 20 + 15 = 47.5; total = 237.5
  assert.equal(result.summary.totalRainfallMm, 237.5)
  assert.equal(result.observations.some((o) => o.dateIso === '2025-02-29'), false)
  assert.equal(result.observations.some((o) => o.dateIso === '2025-04-31'), false)

  // Explicit targetYear override (leap year 2024 accepts 29 Feb!)
  const leapRes = await parseRainfallWorkbook(buffer, {
    fileName: 'Curah Hujan 2025.xlsx',
    targetYear: 2024,
  })
  assert.equal(leapRes.isValid, true)
  assert.equal(leapRes.reportingYear, 2024)
  assert.equal(leapRes.summary.invalidDateSkippedCount, 1) // Only 31 Apr skipped
  assert.equal(leapRes.observations.some((o) => o.dateIso === '2024-02-29'), true)
})

test('Rainfall Workbook Parser: rejects malformed workbooks honestly with clear validationErrors', async () => {
  // 1. Non-ZIP garbage buffer
  const garbage = new TextEncoder().encode('NOT A ZIP FILE').buffer
  const res1 = await parseRainfallWorkbook(garbage, { fileName: 'rusak.xlsx' })
  assert.equal(res1.isValid, false)
  assert.ok(res1.validationErrors.length > 0)

  // 2. Workbook containing ONLY summary sheet "Data CH per Bulan"
  const ss: string[] = []
  const onlySummary = buildStoredZip({
    'xl/workbook.xml': `<?xml version="1.0"?><workbook><sheets><sheet name="Data CH per Bulan" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0"?><Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`,
    'xl/sharedStrings.xml': buildSharedStringsXml(ss),
    'xl/worksheets/sheet1.xml': buildWorksheetXml([{ r: 1, cells: { A: 'Rekap' } }], ss),
  })
  const res2 = await parseRainfallWorkbook(onlySummary, { fileName: 'rekap-only.xlsx' })
  assert.equal(res2.isValid, false)
  assert.ok(res2.validationErrors[0]?.includes('Data CH per Bulan'))

  // 3. Sheet without any recognizable Block 1 daily header
  const ss3: string[] = []
  const noHeaderXml = buildWorksheetXml([{ r: 1, cells: { A: 'Catatan Umum' } }], ss3)
  const noHeader = buildStoredZip({
    'xl/workbook.xml': `<?xml version="1.0"?><workbook><sheets><sheet name="Curah Hujan 2025" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0"?><Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`,
    'xl/sharedStrings.xml': buildSharedStringsXml(ss3),
    'xl/worksheets/sheet1.xml': noHeaderXml,
  })
  const res3 = await parseRainfallWorkbook(noHeader, { fileName: 'no-header.xlsx' })
  assert.equal(res3.isValid, false)
  assert.ok(res3.validationErrors.length > 0)
})
