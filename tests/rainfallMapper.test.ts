import test from 'node:test'
import assert from 'node:assert/strict'
import {
  REGIONAL5_RAINFALL_ESTATES,
  mapRainfallSheet,
  normalizeRainfallCell,
  normalizeRainfallEstate,
  type RainfallSheetCell,
} from '../server/utils/rainfallMapper.ts'
import { ProductionApiError } from '../server/utils/productionApiError.ts'

const MONTH_NAMES_370 = [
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
  'Nopember',
  'Desember',
] as const

function buildFull370Sheet(year: number, estateHeaders: string[]): RainfallSheetCell[][] {
  const rows: RainfallSheetCell[][] = [
    ['PTPN I REGIONAL 5'],
    [`DATA CURAH HUJAN HARIAN TAHUN ${year}`],
    [''],
    ['', '', 'CURAH HUJAN (mm)'],
    // Row 5 (index 4): Block 1 estates + gap + Block 2 (Hari Hujan) repeating same names
    ['Bulan', 'Tanggal', ...estateHeaders, '', 'Jumlah', '', ...estateHeaders],
  ]

  for (let m = 0; m < 12; m++) {
    const monthLabel = MONTH_NAMES_370[m]!
    // Real workbook has 31 rows for every month except Feb (29 rows) => 11*31 + 29 = 370 rows
    const templateDays = m === 1 ? 29 : 31
    for (let day = 1; day <= templateDays; day++) {
      const cells: RainfallSheetCell[] = estateHeaders.map((_, idx) => {
        if (m === 10 && day === 1 && idx === 0) return '-'
        if (m === 10 && day === 2 && idx === 0) return ''
        if (m === 10 && day === 3 && idx === 0) return 0
        if (m === 10 && day === 4 && idx === 0) return '12,5'
        return 10 + idx
      })
      rows.push([day === 1 ? monthLabel : '', day, ...cells, '', 999, '', ...estateHeaders.map(() => 1)])
    }
    // Structural summary rows between months
    rows.push(['Jumlah', '', ...estateHeaders.map(() => 310)])
    rows.push(['Rata-rata', '', ...estateHeaders.map(() => 10)])
  }

  rows.push(['Keterangan :', 'Nihil', ...estateHeaders.map(() => '')])
  return rows
}

test('Rainfall Mapper: validates 370-row calendar to 365 days in 2025 and 366 days in 2024', () => {
  const grid2025 = buildFull370Sheet(2025, ['Pasewaran', 'Kalikempit'])
  const res2025 = mapRainfallSheet({
    sheetName: 'Curah Hujan 2025',
    reportingYear: 2025,
    values: grid2025,
  })

  // 365 valid days * 2 estates = 730 observations (rejects 29 Feb 2025, 31 Apr, 31 Jun, 31 Sep, 31 Nov)
  assert.equal(res2025.estates.length, 2)
  assert.equal(res2025.observations.length, 365 * 2)
  assert.equal(res2025.qualityDiagnostics.invalidDateSkippedCount, 5)
  assert.equal(res2025.observations.some((o) => o.dateIso === '2025-02-29'), false)
  assert.equal(res2025.observations.some((o) => o.dateIso === '2025-04-31'), false)
  assert.equal(res2025.observations.some((o) => o.dateIso === '2025-06-31'), false)
  assert.equal(res2025.observations.some((o) => o.dateIso === '2025-09-31'), false)
  assert.equal(res2025.observations.some((o) => o.dateIso === '2025-11-31'), false)
  // Invalid dates had positive values (10, 11) => warnings must be recorded
  assert.ok(res2025.qualityDiagnostics.warnings.some((w) => w.includes('2025-02-29')))
  assert.ok(res2025.qualityDiagnostics.warnings.some((w) => w.includes('2025-04-31')))

  // 2024 is leap year => 366 valid days (accepts 29 Feb 2024, still skips 31 Apr/Jun/Sep/Nov = 4 skipped)
  const grid2024 = buildFull370Sheet(2024, ['Pasewaran'])
  const res2024 = mapRainfallSheet({
    sheetName: 'Curah Hujan 2024',
    reportingYear: 2024,
    values: grid2024,
  })
  assert.equal(res2024.observations.length, 366)
  assert.equal(res2024.qualityDiagnostics.invalidDateSkippedCount, 4)
  assert.equal(res2024.observations.some((o) => o.dateIso === '2024-02-29'), true)
})

test('Rainfall Mapper: normalizes dash vs numeric zero vs blank vs decimal comma vs invalid values', () => {
  assert.deepEqual(normalizeRainfallCell('-'), {
    rainfallMm: 0,
    isRainyDay: false,
    bmkgCategory: 'kering',
    rawStatus: 'dash',
  })
  assert.deepEqual(normalizeRainfallCell(0), {
    rainfallMm: 0,
    isRainyDay: false,
    bmkgCategory: 'kering',
    rawStatus: 'valid',
  })
  assert.deepEqual(normalizeRainfallCell(''), {
    rainfallMm: null,
    isRainyDay: null,
    bmkgCategory: null,
    rawStatus: 'blank',
  })
  assert.deepEqual(normalizeRainfallCell('   '), {
    rainfallMm: null,
    isRainyDay: null,
    bmkgCategory: null,
    rawStatus: 'blank',
  })
  assert.deepEqual(normalizeRainfallCell('12,5'), {
    rainfallMm: 12.5,
    isRainyDay: true,
    bmkgCategory: 'ringan',
    rawStatus: 'valid',
  })
  assert.deepEqual(normalizeRainfallCell('155.2'), {
    rainfallMm: 155.2,
    isRainyDay: true,
    bmkgCategory: 'ekstrem',
    rawStatus: 'valid',
  })
  assert.deepEqual(normalizeRainfallCell(-5), {
    rainfallMm: null,
    isRainyDay: null,
    bmkgCategory: null,
    rawStatus: 'invalid-value',
  })
  assert.deepEqual(normalizeRainfallCell('ABC'), {
    rainfallMm: null,
    isRainyDay: null,
    bmkgCategory: null,
    rawStatus: 'invalid-value',
  })

  // Verify end-to-end inside mapRainfallSheet including dashNormalizedCount & invalidValueCount
  const rows: RainfallSheetCell[][] = [
    ['Bulan', 'Tanggal', 'Kertowono', 'Bangelan'],
    ['Oktober', 1, '-', 0],
    ['', 2, '', '25,4'],
    ['', 3, -10, 'ERR'],
    ['Jumlah', '', 100, 200],
    ['Rata-rata', '', 10, 20],
  ]

  const res = mapRainfallSheet({ sheetName: 'Curah Hujan 2025', reportingYear: 2025, values: rows })
  assert.equal(res.qualityDiagnostics.dashNormalizedCount, 1)
  assert.equal(res.qualityDiagnostics.invalidValueCount, 2)
  assert.equal(res.observations.length, 6)

  const k1 = res.observations.find((o) => o.estateCode === '5K27' && o.day === 1)!
  assert.equal(k1.rainfallMm, 0)
  assert.equal(k1.isRainyDay, false)
  assert.equal(k1.bmkgCategory, 'kering')
  assert.equal(k1.rawStatus, 'dash')

  const k2 = res.observations.find((o) => o.estateCode === '5K27' && o.day === 2)!
  assert.equal(k2.rainfallMm, null)
  assert.equal(k2.rawStatus, 'blank')

  const b1 = res.observations.find((o) => o.estateCode === '5K31' && o.day === 1)!
  assert.equal(b1.rainfallMm, 0)
  assert.equal(b1.rawStatus, 'valid')

  const b2 = res.observations.find((o) => o.estateCode === '5K31' && o.day === 2)!
  assert.equal(b2.rainfallMm, 25.4)
  assert.equal(b2.bmkgCategory, 'sedang')
})

test('Rainfall Mapper: maps all 33 Regional 5 estate aliases to SAP codes 5K01-5K34 and handles unknown fallback', () => {
  assert.equal(REGIONAL5_RAINFALL_ESTATES.length, 33)

  const aliasVariants: Array<[string, string, string]> = [
    ['Pasewaran', '5K01', 'Pasewaran'],
    ['Kaliselogiri', '5K02', 'Kaliselogiri'],
    ['Sungailembu', '5K03', 'Sungai Lembu'],
    ['Sungai Lembu', '5K03', 'Sungai Lembu'],
    ['Sumberjambe', '5K04', 'Sumber Jambe'],
    ['Sumber Jambe', '5K04', 'Sumber Jambe'],
    ['Kalikempit', '5K05', 'Kalikempit'],
    ['Kalisepanjang', '5K06', 'Kalisepanjang'],
    ['Kalitelepak', '5K07', 'Kalitelepak'],
    ['Kalirejo', '5K08', 'Kalirejo'],
    ['Kendenglembu', '5K09', 'Kendeng Lembu'],
    ['Kendeng Lembu', '5K09', 'Kendeng Lembu'],
    ['Jatirono', '5K10', 'Jatirono'],
    ['Malangsari', '5K11', 'Malangsari'],
    ['Gunung Gumitir', '5K12', 'Gunung Gumitir'],
    ['Kayumas', '5K13', 'Kayumas'],
    ['Pancur Angkrek', '5K14', 'Pancur Anggrek'],
    ['Pancur Anggrek', '5K14', 'Pancur Anggrek'],
    ['Blawan', '5K15', 'Blawan'],
    ['Kalisat Jampit', '5K16', 'Kalisat Jampit'],
    ['Silosanen', '5K17', 'Silosanen'],
    ['Sumber Tengah', '5K18', 'Sumber Tengah'],
    ['Glantangan', '5K19', 'Glantangan'],
    ['Kalisanen', '5K20', 'Kalisanen'],
    ['Kotta Blater', '5K21', 'Kotta Blater'],
    ['Mumbul', '5K22', 'Mumbul'],
    ['Renteng', '5K23', 'Renteng'],
    ['Banjarsari', '5K24', 'Banjarsari'],
    ['Zeelandia', '5K25', 'Zeelandia'],
    ['Gunung Gambir', '5K26', 'Gunung Gambir'],
    ['Kertowono', '5K27', 'Kertowono'],
    ['Wonosari', '5K28', 'Wonosari'],
    ['Pancursari', '5K30', 'Pancursari'],
    ['Bangelan', '5K31', 'Bangelan'],
    ['Bantaran', '5K32', 'Bantaran'],
    ['Ngrangkah Pawon', '5K33', 'Ngrangkah Pawon'],
    ['Tretes', '5K34', 'Tretes'],
  ]

  for (const [raw, expectedCode, expectedName] of aliasVariants) {
    const normalized = normalizeRainfallEstate(raw)
    assert.equal(normalized.estateCode, expectedCode, `Alias "${raw}" must map to ${expectedCode}`)
    assert.equal(normalized.estateName, expectedName)
    assert.equal(normalized.isKnown, true)
  }

  // Verify full 33-column header + 1 unknown estate in sheet parsing
  const all33Headers = REGIONAL5_RAINFALL_ESTATES.map((e) => e.estateName)
  const rows: RainfallSheetCell[][] = [
    ['Bulan', 'Tanggal', ...all33Headers, 'Kebun Baru X', '', 'Pasewaran'],
    ['Januari', 1, ...all33Headers.map(() => 5), 12, '', 1],
  ]

  const res = mapRainfallSheet({ sheetName: 'Curah Hujan 2025', reportingYear: 2025, values: rows })
  // Must stop before blank gap + Block 2 repeat of Pasewaran
  assert.equal(res.estates.length, 34)
  assert.equal(res.estates[33]?.estateCode, 'EXT_BARUX')
  assert.ok(res.qualityDiagnostics.warnings.some((w) => w.includes('Kebun Baru X')))
})

test('Rainfall Mapper: throws 422 SCHEMA_INVALID on empty or malformed sheet', () => {
  assert.throws(
    () => mapRainfallSheet({ sheetName: 'Empty', reportingYear: 2025, values: [] }),
    (err: unknown) => err instanceof ProductionApiError && err.code === 'SCHEMA_INVALID' && err.statusCode === 422,
  )

  assert.throws(
    () =>
      mapRainfallSheet({
        sheetName: 'NoDailyRows',
        reportingYear: 2025,
        values: [['Bulan', 'Tanggal', 'Pasewaran'], ['Jumlah', '', 100]],
      }),
    (err: unknown) => err instanceof ProductionApiError && err.code === 'SCHEMA_INVALID' && err.statusCode === 422,
  )
})
