import test from 'node:test'
import assert from 'node:assert/strict'
import { effectScope } from 'vue'
import {
  RAINFALL_STORAGE_KEY,
  deserializeRainfallDataset,
  serializeRainfallDataset,
  useRainfallStore,
} from '../app/data/rainfall/rainfallStore.ts'
import { createMockRainfallDataset } from '../app/data/rainfall/mockRainfallData.ts'
import {
  buildDailyBucketCsv,
  useRainfallDashboard,
} from '../app/composables/useRainfallDashboard.ts'
import { buildRainfallDailyExtremeAlerts, sortRainfallDashboardAlerts } from '../shared/rainfall/alerts.ts'
import { computeRainfallDashboard } from '../shared/rainfall/calculator.ts'
import type { RainfallDailyMonthBucket, RainfallWorkbookParseResult } from '../app/data/rainfall/types.ts'

function installMockLocalStorage() {
  const backing = new Map<string, string>()
  const storage: Storage = {
    get length() {
      return backing.size
    },
    clear() {
      backing.clear()
    },
    getItem(key: string) {
      return backing.has(key) ? backing.get(key)! : null
    },
    key(index: number) {
      return Array.from(backing.keys())[index] ?? null
    },
    removeItem(key: string) {
      backing.delete(key)
    },
    setItem(key: string, value: string) {
      backing.set(key, String(value))
    },
  }
  ;(globalThis as any).window = { localStorage: storage }
  return { backing, storage }
}

function makeParsedWorkbook(year: number, mmValue: number): RainfallWorkbookParseResult {
  return {
    isValid: true,
    validationErrors: [],
    reportingYear: year,
    sheetName: `Curah Hujan ${year}`,
    fileName: `Curah Hujan ${year}.xlsx`,
    estates: [
      { estateCode: '5K27', estateName: 'Kertowono' },
      { estateCode: '5K31', estateName: 'Bangelan' },
    ],
    observations: [
      {
        year,
        month: 1,
        day: 1,
        dateIso: `${year}-01-01`,
        estateCode: '5K27',
        estateName: 'Kertowono',
        rainfallMm: mmValue,
        isRainyDay: mmValue > 0,
        bmkgCategory: mmValue > 150 ? 'ekstrem' : mmValue > 0 ? 'sedang' : 'kering',
        rawStatus: 'valid',
      },
      {
        year,
        month: 1,
        day: 2,
        dateIso: `${year}-01-02`,
        estateCode: '5K27',
        estateName: 'Kertowono',
        rainfallMm: 0,
        isRainyDay: false,
        bmkgCategory: 'kering',
        rawStatus: 'dash',
      },
      {
        year,
        month: 1,
        day: 1,
        dateIso: `${year}-01-01`,
        estateCode: '5K31',
        estateName: 'Bangelan',
        rainfallMm: null,
        isRainyDay: null,
        bmkgCategory: null,
        rawStatus: 'blank',
      },
    ],
    qualityDiagnostics: {
      dashNormalizedCount: 1,
      invalidDateSkippedCount: 0,
      invalidValueCount: 0,
      warnings: [],
    },
    summary: {
      totalEstatesDetected: 2,
      activeEstatesCount: 1,
      partialEstatesCount: 1,
      blankEstatesCount: 1,
      validObservationsCount: 2,
      dashNormalizedCount: 1,
      invalidDateSkippedCount: 0,
      totalRainfallMm: mmValue,
    },
  }
}

test('Rainfall Store: compact serialization round-trip preserves non-null observations and dash status', () => {
  const baseline = createMockRainfallDataset()
  const serialized = serializeRainfallDataset(baseline)
  const restored = deserializeRainfallDataset(serialized)

  assert.ok(restored)
  assert.deepEqual(restored.yearsLoaded, baseline.yearsLoaded)
  assert.equal(restored.estates.length, 33)
  const expectedNonNull = baseline.observations.filter((o) => o.rainfallMm !== null).length
  assert.equal(restored.observations.length, expectedNonNull)

  const originalDashes = baseline.observations.filter((o) => o.rawStatus === 'dash')
  const restoredDashes = restored.observations.filter((o) => o.rawStatus === 'dash')
  assert.equal(restoredDashes.length, originalDashes.length)
  assert.ok(restoredDashes.length > 0)
  assert.equal(restoredDashes[0]?.dateIso, originalDashes[0]?.dateIso)
})

test('Rainfall Store: supports multi-year merge vs replace, localStorage persistence, and resetRainfallData', () => {
  const { backing } = installMockLocalStorage()
  const store = useRainfallStore()
  store.resetRainfallData(true)

  // 1. Replace with 2024 upload
  const parsed2024 = makeParsedWorkbook(2024, 42)
  store.applyParsedWorkbook(parsed2024, 'replace')
  assert.equal(store.isCustom.value, true)
  assert.deepEqual(store.availableYears.value, [2024])
  assert.ok(backing.has(RAINFALL_STORAGE_KEY))

  // 2. Merge 2025 upload => preserves 2024 AND adds 2025
  const parsed2025 = makeParsedWorkbook(2025, 165)
  store.applyParsedWorkbook(parsed2025, 'merge')
  assert.deepEqual(store.availableYears.value, [2024, 2025])
  assert.equal(
    store.observations.value.some((o) => o.year === 2024 && o.rainfallMm === 42),
    true,
  )
  assert.equal(
    store.observations.value.some((o) => o.year === 2025 && o.rainfallMm === 165),
    true,
  )

  // 3. Re-merge updated 2025 => replaces ONLY 2025 while 2024 stays untouched
  const parsed2025Updated = makeParsedWorkbook(2025, 88)
  store.applyParsedWorkbook(parsed2025Updated, 'merge')
  assert.equal(
    store.observations.value.some((o) => o.year === 2024 && o.rainfallMm === 42),
    true,
  )
  assert.equal(
    store.observations.value.some((o) => o.year === 2025 && o.rainfallMm === 165),
    false,
  )
  assert.equal(
    store.observations.value.some((o) => o.year === 2025 && o.rainfallMm === 88),
    true,
  )

  // 4. Cold rehydration from localStorage restores custom multi-year dataset
  store.resetRainfallData(false) // keep storage
  assert.equal(store.isCustom.value, false)
  store.initRainfallStore(true)
  assert.equal(store.isCustom.value, true)
  assert.deepEqual(store.availableYears.value, [2024, 2025])

  // 5. Full reset clears storage and returns to baseline
  store.resetRainfallData(true)
  assert.equal(store.isCustom.value, false)
  assert.equal(backing.has(RAINFALL_STORAGE_KEY), false)
  assert.equal(store.localDataset.value.metadata.label, 'Data Contoh Lokal (Development Baseline)')
})

test('Rainfall Composable: remote errors leave data unavailable', async () => {
  installMockLocalStorage()
  const oldFetch = Reflect.get(globalThis, '$fetch')
  const scope = effectScope()
  Reflect.set(globalThis, '$fetch', async () => {
    throw { data: { error: { message: 'Sumber Google Sheets Curah Hujan belum dikonfigurasi di server.' } } }
  })
  try {
    const dashboard = scope.run(useRainfallDashboard)!
    await dashboard.refresh()
    assert.equal(dashboard.isError.value, true)
    assert.equal(dashboard.dashboardData.value, null)
    assert.ok(dashboard.sourceError.value?.includes('belum dikonfigurasi'))
  } finally {
    scope.stop()
    if (oldFetch === undefined) Reflect.deleteProperty(globalThis, '$fetch')
    else Reflect.set(globalThis, '$fetch', oldFetch)
  }
})

test('Rainfall analytics shows one extreme alert per date and respects filters', () => {
  installMockLocalStorage()
  const store = useRainfallStore()
  const workbook = makeParsedWorkbook(2024, 180)
  const firstDay = workbook.observations[0]!
  workbook.observations.push(
    { ...firstDay, day: 3, dateIso: '2024-01-03', rainfallMm: 150 },
    { ...firstDay, day: 4, dateIso: '2024-01-04', rainfallMm: 151 },
    { ...firstDay, month: 2, dateIso: '2024-02-01', rainfallMm: 164 },
  )
  try {
    store.applyParsedWorkbook(workbook, 'replace')
    const dataset = store.localDataset.value
    const extremeDates = (bulanAkhir: number, kebun?: string) => {
      const { data } = computeRainfallDashboard({ ...dataset, availableYears: dataset.yearsLoaded,
        source: { id: 'development', label: dataset.metadata.label, connectionStatus: 'available' },
        query: { tahun: 2024, bulanAwal: 1, bulanAkhir, kebun, agregasi: 'avg' } })
      return sortRainfallDashboardAlerts(buildRainfallDailyExtremeAlerts(data.dailyBuckets)).map(({ dateIso }) => dateIso)
    }
    assert.deepEqual(extremeDates(12), ['2024-02-01', '2024-01-04', '2024-01-01'])
    assert.deepEqual(extremeDates(1), ['2024-01-04', '2024-01-01'])
    assert.deepEqual(extremeDates(1, '5K31'), [])
  } finally {
    store.resetRainfallData(true)
  }
})

test('Rainfall Composable: buildDailyBucketCsv formats header, UTF-8 BMKG labels, and null cells cleanly', () => {
  const bucket: RainfallDailyMonthBucket = {
    estateCode: '5K27',
    estateName: 'Kertowono',
    year: 2025,
    month: 10,
    totalRainfallMm: 35.5,
    rainyDays: 1,
    validDaysCount: 2,
    calendarDaysCount: 3,
    maxDailyMm: 35.5,
    maxDailyDay: 1,
    maxWetStreak: 1,
    maxDryStreak: 1,
    days: [
      {
        day: 1,
        dateIso: '2025-10-01',
        rainfallMm: 35.5,
        isRainyDay: true,
        bmkgCategory: 'sedang',
        rawStatus: 'valid',
      },
      {
        day: 2,
        dateIso: '2025-10-02',
        rainfallMm: 0,
        isRainyDay: false,
        bmkgCategory: 'kering',
        rawStatus: 'dash',
      },
      {
        day: 3,
        dateIso: '2025-10-03',
        rainfallMm: null,
        isRainyDay: null,
        bmkgCategory: null,
        rawStatus: 'blank',
      },
    ],
  }

  const csv = buildDailyBucketCsv(bucket)
  const lines = csv.split('\n')
  assert.equal(lines.length, 4)
  assert.equal(
    lines[0],
    'Tanggal,Kebun,Kode Kebun,Curah Hujan (mm),Status Hari Hujan,Kategori BMKG,Status Mentah',
  )
  assert.equal(lines[1], '2025-10-01,Kertowono,5K27,35.5,Hujan,"Sedang (20,1\u201350 mm)",valid')
  assert.equal(lines[2], '2025-10-02,Kertowono,5K27,0,Tidak Hujan,Kering (0 mm),dash')
  assert.equal(lines[3], '2025-10-03,Kertowono,5K27,,Tidak Tersedia,,blank')
  assert.equal(csv.includes('?'), false)
})
