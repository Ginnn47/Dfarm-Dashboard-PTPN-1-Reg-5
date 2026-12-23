import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  normalizeSheetName,
  normalizeEstateKey,
  parseLeadMeasureWorkbook,
} from '../app/utils/leadMeasureWorkbookParser.ts'
import {
  useLeadMeasureStore,
  LEAD_MEASURE_STORAGE_KEY,
} from '../app/data/leadmeasure/leadMeasureStore.ts'
import { createMockLeadMeasureDataset } from '../app/data/leadmeasure/mockLeadMeasureData.ts'
import { LEAD_MEASURE_METRICS } from '../app/data/leadmeasure/types.ts'
import { useLeadMeasureData } from '../app/composables/useLeadMeasureData.ts'

const WB_PATH = ['D:/Mghub PTPN/DB/DashDataDev/2026 - LEAD MEASURE KARET.xlsx', 'c:/Users/HP VICTUS/Downloads/2026 - LEAD MEASURE KARET.xlsx'].find((p) => fs.existsSync(p)) || 'c:/Users/HP VICTUS/Downloads/2026 - LEAD MEASURE KARET.xlsx'
const hasReferenceWb = fs.existsSync(WB_PATH)

function createMockStorage(initialData: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initialData))
  return {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => {
      store.set(key, String(value))
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
    clear: () => store.clear(),
    key: (index: number) => Array.from(store.keys())[index] || null,
    get length() {
      return store.size
    },
  } as Storage
}

test('Lead Measure Test 1: Sheet name normalization handles whitespace and case', () => {
  assert.equal(normalizeSheetName('EvaProKebun Feb26 '), 'EvaProKebun Feb26')
  assert.equal(normalizeSheetName('EvaProKebun Apr26  '), 'EvaProKebun Apr26')
  assert.equal(normalizeSheetName('Sheet6 '), 'Sheet6')
  assert.equal(normalizeSheetName(' Master Prod Okt26 '), 'Master Prod Okt26')
})

test('Lead Measure Test 2: Estate key normalization connects Sheet6 and EvaProKebun naming', () => {
  assert.equal(normalizeEstateKey('Pasewaran'), 'pasewaran')
  assert.equal(normalizeEstateKey('Kalikempit'), 'kalikempit')
  assert.equal(normalizeEstateKey('Kalikempit - Kase - Jatirono'), 'kalikempit')
  assert.equal(normalizeEstateKey('Kendeng Lembu'), 'kendenglembu')
  assert.equal(normalizeEstateKey('Kendenglembu'), 'kendenglembu')
  assert.equal(normalizeEstateKey('Sumber Tengah'), 'sumbertengah')
  assert.equal(normalizeEstateKey('Sumbertengah'), 'sumbertengah')
})

test('Lead Measure Test 3: Canonical data contract metrics metadata is defined and valid', () => {
  const codes = ['production_achievement_pct', 'tapping_day_achievement_pct', 'productivity_per_tapper', 'drc_pct'] as const
  for (const c of codes) {
    const meta = LEAD_MEASURE_METRICS[c]
    assert.ok(meta, `Metric ${c} must have metadata`)
    assert.ok(meta.label.length > 0, `Metric ${c} must have a label`)
    assert.ok(meta.unit.length > 0, `Metric ${c} must have a unit`)
    assert.equal(typeof meta.format(100), 'string')
    assert.equal(meta.format(null), '-')
  }
  assert.equal(LEAD_MEASURE_METRICS.productivity_per_tapper.unit, 'kg/OHK')
})

test('Lead Measure Test 4: Mock dataset conformances and state safety', () => {
  const mock = createMockLeadMeasureDataset()
  assert.equal(mock.schemaVersion, '1.0')
  assert.equal(mock.estates.length, 15)
  assert.ok(mock.observations.length > 500)
  assert.equal(mock.metadata.source, 'mock')

  // Verify none of the estates is Total Reg
  const hasTotalReg = mock.estates.some((e) => e.estateName.toLowerCase().includes('total reg'))
  assert.equal(hasTotalReg, false, 'Total Reg must never be in estates list')
})

test('Lead Measure Test 5: SSR boundary safety and Store persistence round-trip', () => {
  const mockStorage = createMockStorage()
  ;(globalThis as any).window = { localStorage: mockStorage }

  const store = useLeadMeasureStore()
  store.resetLeadMeasureData(true)
  assert.equal(store.isMock.value, true)

  const initialized = store.initLeadMeasureStore(true)
  assert.equal(initialized, true)
  assert.equal(store.estates.value.length, 15)

  // Verify mock storage key is absent until custom data is applied
  assert.equal(mockStorage.getItem(LEAD_MEASURE_STORAGE_KEY), null)
})

test('Lead Measure Test 6: Sidebar navigation includes Lead Measure Karet submenu', () => {
  const sidebarPath = path.resolve(process.cwd(), 'app/components/layout/AppSidebar.vue')
  const content = fs.readFileSync(sidebarPath, 'utf8')
  assert.ok(content.includes('Lead Measure Karet'), 'Sidebar must include Lead Measure Karet')
  assert.ok(content.includes('/production/lead-measure-karet'), 'Sidebar must link to /production/lead-measure-karet')
})

test('Lead Measure Test 7: Dedicated dashboard page and required components exist', () => {
  const pagePath = path.resolve(process.cwd(), 'app/pages/production/lead-measure-karet/index.vue')
  assert.ok(fs.existsSync(pagePath), 'Dedicated page must exist')

  const components = [
    'app/components/dashboard/leadmeasure/LeadMeasureFilterBar.vue',
    'app/components/dashboard/leadmeasure/LeadMeasureTrendChart.vue',
    'app/components/dashboard/leadmeasure/LeadMeasureEstateBarChart.vue',
    'app/components/dashboard/leadmeasure/LeadMeasureDetailTable.vue',
  ]

  for (const rel of components) {
    const full = path.resolve(process.cwd(), rel)
    assert.ok(fs.existsSync(full), `Component ${rel} must exist`)
    const fileContent = fs.readFileSync(full, 'utf8')
    assert.ok(fileContent.length > 200, `Component ${rel} must not be empty`)
  }
})

test('Lead Measure Test 8: Reference workbook parsing and reconciliation validation', async () => {
  if (!hasReferenceWb) {
    console.log('Reference workbook not found, skipping real workbook test.')
    return
  }

  const buf = fs.readFileSync(WB_PATH).buffer
  const dataset = await parseLeadMeasureWorkbook(buf, 2026)

  // 1. Estate validation
  assert.equal(dataset.estates.length, 15, 'Must extract exactly 15 estates from Sheet6')
  const hasTotalReg = dataset.estates.some((e) => e.estateName.toLowerCase().includes('total reg'))
  assert.equal(hasTotalReg, false, 'Total Reg row 19 must be excluded from estate observations')

  // 2. Observations
  assert.ok(dataset.observations.length > 1000, 'Must extract comprehensive observations')
  const monthlyObs = dataset.observations.filter((o) => o.periodType === 'monthly')
  const dailyObs = dataset.observations.filter((o) => o.periodType === 'daily')
  assert.ok(monthlyObs.length > 0, 'Must have monthly observations')
  assert.ok(dailyObs.length > 0, 'Must have daily observations')
  assert.ok(dailyObs.every((observation) => observation.sourceSheet.startsWith('Master Prod')), 'Daily observations must come from Master Prod')

  // 3. Four Metrics Contextual Mapping
  const metricsFound = new Set(dataset.observations.map((o) => o.metricCode))
  assert.ok(metricsFound.has('production_achievement_pct'), 'Must map % Produksi')
  assert.ok(metricsFound.has('tapping_day_achievement_pct'), 'Must map % HKD Sadap')
  assert.ok(metricsFound.has('productivity_per_tapper'), 'Must map Per Tapper')
  assert.ok(metricsFound.has('drc_pct'), 'Must map DRC')

  // 4. Reconciliation
  assert.ok(dataset.reconciliation, 'Must include reconciliation report')
  assert.ok(dataset.reconciliation.comparedItems >= 200, 'Must reconcile Per Tapper and DRC across all 15 estates')
  assert.equal(dataset.reconciliation.discrepancies.length, 0, 'Must match Sheet6 recap with 0 discrepancies on reference workbook')
})

test('Lead Measure Test 9: Combined monthly trend chart has 4 series, dual Y-axes (% & kg/OHK), and no continuous lines across missing values', () => {
  const { combinedTrendChartOption } = useLeadMeasureData()
  const opt = combinedTrendChartOption.value

  assert.ok(opt, 'combinedTrendChartOption must be defined')
  assert.equal(opt.series.length, 4, 'Must contain exactly 4 series in one combined chart')

  // Check Series Names
  const seriesNames = opt.series.map((s: any) => s.name)
  assert.deepEqual(seriesNames, ['% Produksi', '% HKD Sadap', 'Per Tapper', 'DRC'])

  // Check Dual Y-Axes: Left (%) and Right (kg/OHK)
  assert.equal(opt.yAxis.length, 2, 'Must have dual Y-axes')
  assert.equal(opt.yAxis[0].name, '%', 'Left Y-axis must be percentage')
  assert.equal(opt.yAxis[1].name, 'kg/OHK', 'Right Y-axis must be kg/OHK')
  assert.equal(opt.yAxis[1].position, 'right', 'Right Y-axis must be positioned on the right')

  // Check Y-Axis index assignment: % Produksi, % HKD, DRC on axis 0, Per Tapper on axis 1
  assert.equal(opt.series[0].yAxisIndex, 0, '% Produksi must use left axis 0')
  assert.equal(opt.series[1].yAxisIndex, 0, '% HKD Sadap must use left axis 0')
  assert.equal(opt.series[2].yAxisIndex, 1, 'Per Tapper must use right axis 1')
  assert.equal(opt.series[3].yAxisIndex, 0, 'DRC must use left axis 0')

  // Check connectNulls is false so missing values are not falsely drawn as continuous
  for (const s of opt.series) {
    assert.equal(s.connectNulls, false, `Series ${s.name} must have connectNulls: false`)
  }
})

test('Lead Measure Test 9b: Monthly chart preserves the full trend while daily chart follows the focus month', () => {
  const { viewMode, selectedMonth, combinedTrendChartOption } = useLeadMeasureData()

  viewMode.value = 'monthly'
  selectedMonth.value = 8
  const august = combinedTrendChartOption.value
  selectedMonth.value = 9
  const september = combinedTrendChartOption.value

  assert.ok(august.xAxis.data.length > 1, 'Monthly chart must show a trend, not one focused point')
  assert.deepEqual(august.xAxis.data, september.xAxis.data)
  assert.deepEqual(
    august.series.map((series: any) => series.data),
    september.series.map((series: any) => series.data),
  )

  viewMode.value = 'daily'
  assert.ok(combinedTrendChartOption.value.xAxis.data.length > 0)
  viewMode.value = 'monthly'
})

test('Lead Measure Test 10: Hover-only area emphasis on % Produksi', () => {
  const { combinedTrendChartOption } = useLeadMeasureData()
  const opt = combinedTrendChartOption.value

  const prodSeries = opt.series[0]
  assert.equal(prodSeries.name, '% Produksi')

  // Default normal state must NOT have areaStyle
  assert.equal(prodSeries.areaStyle, undefined, '% Produksi must NOT have a persistent areaStyle in normal state')

  // Emphasis state must have areaStyle defined
  assert.ok(prodSeries.emphasis?.areaStyle, '% Produksi must have areaStyle in emphasis state for hover-only fill')

  // Other 3 series must NOT have areaStyle in emphasis state
  for (let i = 1; i < 4; i++) {
    const s = opt.series[i]
    assert.equal(s.emphasis?.areaStyle, undefined, `Series ${s.name} must NOT have areaStyle under emphasis`)
  }
})

test('Lead Measure Test 11: Shared metric selection synchronizes both comparison bar chart and detail table', () => {
  const { selectedMetric, estateBarOption, estateTableRows } = useLeadMeasureData()

  // Initially: production_achievement_pct
  selectedMetric.value = 'production_achievement_pct'
  assert.equal(estateBarOption.value.series[0].name, '% Produksi')
  assert.ok(estateTableRows.value.length > 0)
  const topProdEstate = estateTableRows.value[0]
  assert.ok(topProdEstate.prodVal !== null)

  // Switch to Per Tapper
  selectedMetric.value = 'productivity_per_tapper'
  assert.equal(estateBarOption.value.series[0].name, 'Per Tapper')

  // Table rows must now be ranked by Per Tapper
  const topTapperEstate = estateTableRows.value[0]
  assert.equal(topTapperEstate.rank, 1)
  assert.ok(topTapperEstate.tapperVal !== null)

  // Switch to DRC
  selectedMetric.value = 'drc_pct'
  assert.equal(estateBarOption.value.series[0].name, 'DRC')
  assert.equal(estateTableRows.value[0].rank, 1)
})

test('Lead Measure Test 11b: Metric selector colors match the four trend line identities', () => {
  const componentPath = path.resolve(process.cwd(), 'app/components/dashboard/leadmeasure/LeadMeasureEstateBarChart.vue')
  const chartPath = path.resolve(process.cwd(), 'app/components/dashboard/leadmeasure/LeadMeasureTrendChart.vue')
  const component = fs.readFileSync(componentPath, 'utf8')
  const chart = fs.readFileSync(chartPath, 'utf8')

  assert.ok(component.includes('bg-[#0284C7]'), 'Production selector must use the production line color')
  assert.ok(component.includes('bg-[#C8D266]'), 'HKD selector must use the HKD line color')
  assert.ok(component.includes('bg-[#D97706]'), 'Tapper selector must use the tapper line color')
  assert.ok(component.includes('bg-[#6366F1]'), 'DRC selector must use the DRC line color')
  assert.ok(chart.includes("dot: 'bg-[#0284C7]'"), 'Production summary must use the production line color')
  assert.ok(chart.includes("dot: 'bg-[#C8D266]'"), 'HKD summary must use the HKD line color')
  assert.ok(chart.includes("dot: 'bg-[#D97706]'"), 'Tapper summary must use the tapper line color')
  assert.ok(chart.includes("dot: 'bg-[#6366F1]'"), 'DRC summary must use the DRC line color')
})

test('Lead Measure Test 12: Estate table rows contain all 15 estates with all 4 metrics, and highlighting reacts to highlightedEstateId', () => {
  const { estateTableRows, highlightedEstateId, estateBarOption } = useLeadMeasureData()

  assert.equal(estateTableRows.value.length, 15, 'Must contain all 15 estates')
  for (const row of estateTableRows.value) {
    assert.ok(row.estateId.length > 0)
    assert.ok(row.estateName.length > 0)
    assert.ok(row.rank >= 1 && row.rank <= 15)
    // Check that all 4 metric fields exist
    assert.ok('prodVal' in row)
    assert.ok('hkdVal' in row)
    assert.ok('tapperVal' in row)
    assert.ok('drcVal' in row)
  }

  // Test Highlight Synchronization
  const targetEstate = estateTableRows.value[0].estateId
  highlightedEstateId.value = targetEstate

  const bars = estateBarOption.value.series[0].data
  const highlightedBar = bars.find((b: any) => b.estateId === targetEstate)
  assert.ok(highlightedBar, 'Highlighted bar must exist')
  assert.equal(highlightedBar.itemStyle.borderWidth, 2, 'Highlighted bar must have borderWidth: 2')
})

test('Lead Measure Test 13: Redesigned filter controls - Twelve month selection and state update', () => {
  const { selectedMonth, availableMonths, estateTableRows, metricCards } = useLeadMeasureData()

  // Verify selecting across 1 to 12 updates active month
  for (let m = 1; m <= 12; m++) {
    selectedMonth.value = m
    assert.equal(selectedMonth.value, m)
  }

  // Set to September (month 9)
  selectedMonth.value = 9
  assert.equal(selectedMonth.value, 9)
  assert.ok(estateTableRows.value.length > 0)
  assert.equal(metricCards.value.length, 4)
})

test('Lead Measure Test 14: Redesigned filter controls - Daily mode and date availability', () => {
  const { viewMode, selectedMonth, selectedDay, availableDaysInSelectedMonth, activePeriodIndex } = useLeadMeasureData()

  // Switch to Daily Mode
  viewMode.value = 'daily'
  assert.equal(viewMode.value, 'daily')

  // Check days availability in selected month
  selectedMonth.value = 9
  const days = availableDaysInSelectedMonth.value
  assert.ok(days.length > 0, 'Must have available days in daily mode')

  // Pick specific day
  selectedDay.value = days[0]
  assert.equal(activePeriodIndex.value, days[0])

  // A month without published daily observations must not show fabricated days.
  selectedMonth.value = 8
  assert.deepEqual(availableDaysInSelectedMonth.value, [])

  // Reset to monthly mode
  viewMode.value = 'monthly'
  selectedMonth.value = 9
  assert.equal(activePeriodIndex.value, selectedMonth.value)
})

test('Lead Measure Test 15: Detail Kinerja Kebun component structure and header labels', () => {
  const compPath = path.resolve(process.cwd(), 'app/components/dashboard/leadmeasure/LeadMeasureEstateDetailSection.vue')
  assert.ok(fs.existsSync(compPath), 'LeadMeasureEstateDetailSection.vue must exist')

  const content = fs.readFileSync(compPath, 'utf8')
  // Verify Header: Title 'Detail Kinerja Kebun'
  assert.ok(content.includes('Detail Kinerja Kebun'), 'Must have title Detail Kinerja Kebun')
  // Exactly two compact labels side by side in header
  assert.ok(content.includes('{{ estateName }}'), 'Must display estate name')
  assert.ok(content.includes('{{ periodLabel }}'), 'Must display period label')

  // Prohibited elements: no subtitle, no separate Bulanan/Harian badge, no Asal Data section
  assert.equal(content.includes('Asal Data'), false, 'Must NOT contain Asal Data section')
  assert.equal(content.includes('Curah Hujan'), false, 'Must NOT contain Curah Hujan section')

  // Verify page index.vue imports and uses LeadMeasureEstateDetailSection
  const pagePath = path.resolve(process.cwd(), 'app/pages/production/lead-measure-karet/index.vue')
  const pageContent = fs.readFileSync(pagePath, 'utf8')
  assert.ok(pageContent.includes('LeadMeasureEstateDetailSection'), 'index.vue must use LeadMeasureEstateDetailSection')
  assert.ok(pageContent.includes("selectedEstate === 'ALL'"), 'index.vue must conditionally render based on estate selection')
})

test('Lead Measure Test 16: Single-estate scope adaptively activates detail metrics for all 4 Lead Measures', () => {
  const { selectedEstate, currentSelectedEstate, estateDetailMetrics } = useLeadMeasureData()

  // Initially: selectedEstate = 'ALL' -> currentSelectedEstate is null, estateDetailMetrics is null
  selectedEstate.value = 'ALL'
  assert.equal(currentSelectedEstate.value, null)
  assert.equal(estateDetailMetrics.value, null)

  // Switch to Kalikempit
  selectedEstate.value = 'kalikempit'
  assert.ok(currentSelectedEstate.value !== null)
  assert.equal(currentSelectedEstate.value?.estateName, 'Kalikempit')
  assert.ok(estateDetailMetrics.value !== null)

  // Exactly four components: production, tapping, tapper, drc
  const keys = Object.keys(estateDetailMetrics.value!)
  assert.equal(keys.length, 4, 'Must have exactly 4 Lead Measure detail components')
  assert.ok('production' in estateDetailMetrics.value!)
  assert.ok('tapping' in estateDetailMetrics.value!)
  assert.ok('tapper' in estateDetailMetrics.value!)
  assert.ok('drc' in estateDetailMetrics.value!)
})

test('Lead Measure Test 17: Detail metrics provide direct source breakdown for HKE and Hari Minggu/Libur with verified units', () => {
  const { selectedEstate, estateDetailMetrics } = useLeadMeasureData()
  selectedEstate.value = 'kalikempit'

  const details = estateDetailMetrics.value!
  // 1. Produksi
  assert.equal(details.production.title, 'Produksi')
  assert.equal(details.production.targetLabel, 'Target: ≥ 100%')
  assert.ok(details.production.formula.includes('Formula:'))
  assert.ok(details.production.components.some((c: any) => c.label.includes('HKE') && c.basis === 'Working Day'))
  assert.ok(details.production.components.some((c: any) => c.label.includes('Minggu') && c.basis === 'Weekend / Libur'))

  // 2. HKO Sadap
  assert.equal(details.tapping.title, 'HKO Sadap')
  assert.equal(details.tapping.targetLabel, 'Target: ≥ 100%')
  assert.ok(details.tapping.formula.includes('Formula:'))
  assert.ok(details.tapping.components.some((c: any) => c.unit.includes('Hanca')))

  // 3. Per Tapper
  assert.equal(details.tapper.title, 'Per Tapper')
  assert.equal(details.tapper.targetLabel, 'Target: ≥ 10 kg/OHK')
  assert.ok(details.tapper.formula.includes('Formula:'))
  assert.ok(details.tapper.components.some((c: any) => c.unit === 'kg/OHK'))

  // 4. DRC
  assert.equal(details.drc.title, 'DRC')
  assert.equal(details.drc.targetLabel, 'Target: ≥ 25%')
  assert.ok(details.drc.formula.includes('Formula:'))
  assert.ok(details.drc.components.some((c: any) => c.unit === '% KKK'))
})

test('Lead Measure Test 18: Neutral default state and established metric interaction highlights', () => {
  const compPath = path.resolve(process.cwd(), 'app/components/dashboard/leadmeasure/LeadMeasureEstateDetailSection.vue')
  const content = fs.readFileSync(compPath, 'utf8')

  // Neutral default: must have bg-white by default
  assert.ok(content.includes('bg-white'), 'Must have neutral bg-white for default state')

  // Established metric colors: sky for production, red for tapping, amber for tapper, indigo for drc
  assert.ok(content.includes('border-sky-500'), 'Must use sky for production')
  assert.ok(content.includes('border-[#C8D266]'), 'Must use lime for tapping')
  assert.ok(content.includes('border-amber-500'), 'Must use amber for tapper')
  assert.ok(content.includes('border-indigo-500'), 'Must use indigo for drc')

  // Selection retention and aria attributes
  assert.ok(content.includes(':aria-pressed'), 'Must have aria-pressed attribute for accessibility')
  assert.ok(content.includes('@mouseenter'), 'Must have mouseenter handler for hover highlight')
  assert.ok(content.includes('@mouseleave'), 'Must have mouseleave handler to restore state')
})

test('Lead Measure Test 19: Compact serialization and cold rehydration persistence under localStorage quota', async () => {
  const mockStorageMap = new Map<string, string>()
  const mockStorage = {
    getItem: (k: string) => mockStorageMap.get(k) ?? null,
    setItem: (k: string, v: string) => {
      // Browser 5MB quota simulation
      if (v.length > 5 * 1024 * 1024) throw new Error('QuotaExceededError')
      mockStorageMap.set(k, String(v))
    },
    removeItem: (k: string) => { mockStorageMap.delete(k) },
    clear: () => { mockStorageMap.clear() },
  } as unknown as Storage
  ;(globalThis as any).window = { localStorage: mockStorage }

  if (!hasReferenceWb) return

  const buf = fs.readFileSync(WB_PATH).buffer
  const dataset = await parseLeadMeasureWorkbook(buf, 2026)

  const store = useLeadMeasureStore()
  store.applyParsedData(dataset)

  const storedRaw = mockStorage.getItem(LEAD_MEASURE_STORAGE_KEY)
  assert.ok(storedRaw !== null, 'Dataset must be persisted to localStorage')
  assert.ok(storedRaw.length < 2 * 1024 * 1024, 'Stored payload must be well below 2MB (under browser 5MB quota)')

  // Simulate cold refresh
  store.resetLeadMeasureData(false)
  assert.equal(store.isCustom.value, false)

  const hydrated = store.initLeadMeasureStore(true)
  assert.equal(hydrated, true, 'Hydration must succeed')
  assert.equal(store.isCustom.value, true, 'isCustom must be true after refresh')
  assert.equal(store.isMock.value, false, 'isMock must be false after refresh')
  assert.equal(store.estates.value.length, 15, 'Must have 15 estates')
  assert.ok(store.observations.value.length > 1000, 'Must preserve all observations')
})

test('Lead Measure Test 20: Authoritative regional consolidation matches PTPN I Reg 5 benchmark', async () => {
  if (!hasReferenceWb) return

  const buf = fs.readFileSync(WB_PATH).buffer
  const dataset = await parseLeadMeasureWorkbook(buf, 2026)

  const store = useLeadMeasureStore()
  store.applyParsedData(dataset)

  const { selectedEstate, viewMode, selectedMonth, combinedTrendChartOption } = useLeadMeasureData()
  selectedEstate.value = 'ALL'
  viewMode.value = 'monthly'

  // Benchmark matches PTPN I Reg 5 row 536 of EvaProKebun:
  // Jan=103, Feb=84, Mar=87, Apr=90, Mei=87, Jun=93, Jul=76, Ags=80, Sep=74
  const expected = [103, 84, 87, 90, 87, 93, 76, 80, 74]
  expected.forEach((value, index) => {
    const monthIndex = index + 1
    selectedMonth.value = monthIndex
    const chart = combinedTrendChartOption.value
    const dataIndex = chart.xAxis.data.findIndex((label: string) => label === ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep'][index])
    assert.ok(dataIndex >= 0, `Month ${monthIndex} must exist in the monthly trend`)
    assert.equal(Math.round(chart.series[0].data[dataIndex]), value, `Month ${monthIndex} % Produksi Regional must be ${value}%`)
  })
  selectedMonth.value = 9
})

test('Lead Measure Test 21: Grouped October header and independent expand/collapse table structure', () => {
  const compPath = path.resolve(process.cwd(), 'app/components/dashboard/leadmeasure/LeadMeasureEstateDetailSection.vue')
  const content = fs.readFileSync(compPath, 'utf8')

  // Grouped headers
  assert.ok(content.includes('Average (Bulan Oktober)'), 'Must include grouped header Average (Bulan Oktober)')
  assert.ok(content.includes('colspan="2"'), 'Must have colspan 2 for grouped header')
  assert.ok(content.includes('rowspan="2"'), 'Must have rowspan 2 for main headers')
  assert.ok(content.includes('Minggu 1'), 'Must include Minggu 1 subcolumn')
  assert.ok(content.includes('Minggu 2'), 'Must include Minggu 2 subcolumn')
  assert.ok(content.includes('Terbaru'), 'Must highlight Minggu 2 with Terbaru indicator')
  assert.ok(content.includes('Target sumber jika relevan'), 'Must include target source column')
  assert.ok(content.includes('Parameter / Satuan'), 'Must include parameter / satuan column')

  // Independent expansion
  assert.ok(content.includes('expandedMetrics'), 'Must have independent expansion state')
  assert.ok(content.includes('toggleExpand'), 'Must have toggleExpand function')
  assert.ok(content.includes('toggleAllExpanded'), 'Must support expand/collapse all')

  // Prohibited elements: formula text blocks removed
  assert.equal(content.includes('Methodology:'), false, 'Must NOT contain verbose methodology block')
})

test('Lead Measure Test 22: October weekly breakdown from EvaProKebun mapping', () => {
  const { selectedEstate, estateDetailMetrics } = useLeadMeasureData()
  selectedEstate.value = 'kalikempit'

  const details = estateDetailMetrics.value!
  assert.ok(details.production.components.length >= 4, 'Must have at least 4 production components')

  // Check component properties: label, param, target, mg1, mg2
  const kuantumHke = details.production.components.find((c: any) => c.label.includes('Kuantum') && c.basis === 'Working Day')
  assert.ok(kuantumHke, 'Must have Kuantum HKE')
  assert.equal(kuantumHke.param, 'kg')
  assert.ok(kuantumHke.target != null, 'Must have target')
  assert.ok(kuantumHke.mg1 != null, 'Must have mg1')
  assert.ok(kuantumHke.mg2 != null, 'Must have mg2')
})

test('Lead Measure: weekly view keeps published weeks and derives missing weeks from available daily records', () => {
  const store = useLeadMeasureStore()
  const dataset = createMockLeadMeasureDataset()
  const original = dataset.observations.find(obs => obs.estateId === 'kalikempit' && obs.periodType === 'daily')!
  for (const [month, week, value] of [[9, 1, 105], [9, 2, 87], [10, 1, 92], [10, 2, 104]] as const) {
    const key = `2026-${String(month).padStart(2, '0')}-W${week}`
    dataset.observations.push({
      ...original, id: key, periodType: 'weekly', periodKey: key,
      periodIndex: week, periodLabel: `MG-${week}`, value,
    })
  }
  dataset.observations = dataset.observations.filter(obs =>
    obs.estateId !== 'kalikempit' || obs.periodType !== 'daily' || obs.periodIndex !== 10,
  )
  // Simulate month 10 having daily observations on day 1 and days 15-16 (e.g. H-1 of MG-3)
  dataset.observations.push(
    { ...original, id: '2026-10-01-daily', periodKey: '2026-10-01', periodIndex: 1, value: 90 },
    { ...original, id: '2026-10-15-daily', periodKey: '2026-10-15', periodIndex: 15, value: 98 },
    { ...original, id: '2026-10-16-daily', periodKey: '2026-10-16', periodIndex: 16, value: 102 },
  )
  store.applyParsedData(dataset)

  try {
    const data = useLeadMeasureData()
    data.selectedEstate.value = 'kalikempit'
    data.selectedMonth.value = 9
    data.viewMode.value = 'weekly'
    // Published MG-1 & MG-2 preserved, MG-3..5 derived from Sept daily observations
    assert.deepEqual(data.availableWeeks.value, [1, 2, 3, 4, 5])
    const weeklyChart = data.combinedTrendChartOption.value
    assert.equal(weeklyChart.series[0]?.data?.[0], 105)
    assert.equal(weeklyChart.series[0]?.data?.[1], 87)
    assert.equal(typeof weeklyChart.series[0]?.data?.[2], 'number')
    const bars = weeklyChart.series.filter(series => series.type === 'bar')
    assert.equal(bars.length, 4)
    assert.equal(bars[0]?.data?.[0], 105)
    assert.equal(bars[0]?.data?.[1], 87)
    assert.equal(bars[2]?.yAxisIndex, 1)
    assert.equal(weeklyChart.xAxis.axisLabel.formatter('MG-1', 0), 'MG-1\n1–7')
    assert.equal(weeklyChart.xAxis.axisLabel.formatter('MG-5', 4), '{active|MG-5}\n29–30')
    assert.equal(data.formatWeekRange(5), '29–30')
    data.selectedWeek.value = 2
    assert.deepEqual(data.weeklyDailyRows.value.map(row => row.day), [8, 9, 11, 12, 13, 14])
    data.selectedWeek.value = 1
    assert.deepEqual(data.weeklyDailyRows.value.map(row => row.day), [1, 2, 3, 4, 5, 6, 7])

    // Month 10: published MG-1 (92) & MG-2 (104) + derived MG-3 from days 15-16 avg (98+102)/2 = 100
    data.selectedMonth.value = 10
    assert.deepEqual(data.availableWeeks.value, [1, 2, 3])
    assert.deepEqual(data.combinedTrendChartOption.value.series[0]?.data, [92, 104, 100])
    assert.deepEqual(data.weeklyDailyRows.value.map(row => row.day), [15, 16])
    data.selectedWeek.value = 1
    assert.deepEqual(data.weeklyDailyRows.value.map(row => row.day), [1])
    data.selectedWeek.value = 2
    assert.deepEqual(data.weeklyDailyRows.value, [])

    // Regional ('ALL') also derives available weeks from available daily/weekly data
    data.selectedEstate.value = 'ALL'
    assert.deepEqual(data.availableWeeks.value, [1, 2, 3])
    assert.deepEqual(data.combinedTrendChartOption.value.series[0]?.data, [92, 104, 100])
  } finally {
    store.resetLeadMeasureData(false)
  }
})

test('Lead Measure Test 23: Dynamic daily categories in combinedTrendChartOption adapt to available days', () => {
  const { viewMode, selectedMonth, combinedTrendChartOption, availableDaysInSelectedMonth } = useLeadMeasureData()

  // Switch to Daily Mode
  viewMode.value = 'daily'
  selectedMonth.value = 9 // September in Development fixture has 30 days

  const chartOption = combinedTrendChartOption.value
  assert.ok(chartOption, 'Chart option must be generated')
  assert.equal(chartOption.xAxis.type, 'category')
  assert.ok(chartOption.xAxis.data.length > 0, 'Categories must have entries')
  assert.equal(chartOption.xAxis.data.length, availableDaysInSelectedMonth.value.length, 'X-axis categories must match availableDaysInSelectedMonth length')

  // Verify series have non-empty data arrays matching categories length
  assert.equal(chartOption.series.length, 4, 'Must have 4 series in combined trend chart')
  for (const s of chartOption.series) {
    assert.equal(s.data.length, chartOption.xAxis.data.length, 'Each series data length must match categories length')
  }

  // Reset to monthly
  viewMode.value = 'monthly'
})

test('Lead Measure Test 24: Mode switching and focused month change reset selectedDay and update activePeriodIndex', () => {
  const { viewMode, selectedMonth, selectedDay, activePeriodIndex, metricCards, estateTableRows } = useLeadMeasureData()

  // 1. Monthly mode
  viewMode.value = 'monthly'
  selectedMonth.value = 9
  assert.equal(activePeriodIndex.value, 9, 'Monthly activePeriodIndex must be selectedMonth')

  // Change month in monthly mode
  selectedMonth.value = 8
  assert.equal(activePeriodIndex.value, 8)
  assert.ok(metricCards.value.length === 4, 'Must compute metricCards for month 8')
  assert.ok(estateTableRows.value.length === 15, 'Must compute estateTableRows for month 8')
  const augustProduction = metricCards.value.find((card) => card.code === 'production_achievement_pct')?.value

  // 2. Switch to daily mode
  viewMode.value = 'daily'
  selectedMonth.value = 9
  viewMode.value = 'monthly'
  const septemberProduction = metricCards.value.find((card) => card.code === 'production_achievement_pct')?.value
  assert.notEqual(septemberProduction, augustProduction, 'Changing month must change the selected monthly observation')
  viewMode.value = 'daily'
  selectedDay.value = 15
  assert.equal(activePeriodIndex.value, 15)

  // Changing selectedMonth must reset selectedDay to null
  selectedMonth.value = 8
  assert.equal(selectedDay.value, null, 'selectedDay must reset to null on month change')

  // Reset
  viewMode.value = 'monthly'
  selectedMonth.value = 9
})

test('Lead Measure Test 25: Full calendar X-axis coverage for monthly (12 months) and daily modes (full month days)', () => {
  const { viewMode, selectedMonth, combinedTrendChartOption, availableDaysInSelectedMonth } = useLeadMeasureData()

  // 1. Monthly mode: X-axis MUST display full 12 months (Jan-Des)
  viewMode.value = 'monthly'
  const monthlyOpt = combinedTrendChartOption.value
  assert.equal(monthlyOpt.xAxis.data.length, 12, 'Monthly trend chart X-axis must show all 12 calendar months')
  assert.deepEqual(
    monthlyOpt.xAxis.data,
    ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'],
    'Monthly trend X-axis categories must match canonical 12 month labels'
  )
  for (const s of monthlyOpt.series) {
    assert.equal(s.data.length, 12, `Series ${s.name} data array must have length 12`)
  }

  // 2. Daily mode for October (Month 10): X-axis MUST display all 31 days (1..31)
  viewMode.value = 'daily'
  selectedMonth.value = 10
  const octOpt = combinedTrendChartOption.value
  assert.equal(octOpt.xAxis.data.length, 31, 'October daily trend chart X-axis must display all 31 calendar days')
  assert.equal(octOpt.xAxis.data[0], '1')
  assert.equal(octOpt.xAxis.data[30], '31')
  for (const s of octOpt.series) {
    assert.equal(s.data.length, 31, `October series ${s.name} must have 31 points (null for unfilled days)`)
  }

  // 3. Daily mode for November (Month 11): X-axis MUST display all 30 days (1..30)
  selectedMonth.value = 11
  const novOpt = combinedTrendChartOption.value
  assert.equal(novOpt.xAxis.data.length, 30, 'November daily trend chart X-axis must display 30 calendar days')
  assert.equal(novOpt.xAxis.data[29], '30')

  // 4. Daily mode for February 2026: X-axis MUST display 28 days
  selectedMonth.value = 2
  const febOpt = combinedTrendChartOption.value
  assert.equal(febOpt.xAxis.data.length, 28, 'February 2026 daily trend chart X-axis must display 28 calendar days')

  // Reset
  viewMode.value = 'monthly'
  selectedMonth.value = 9
})

test('Lead Measure Test 26: Daily notes follow the existing global period context', () => {
  const componentPath = path.resolve(process.cwd(), 'app/components/dashboard/leadmeasure/LeadMeasureObservationNotes.vue')
  const pagePath = path.resolve(process.cwd(), 'app/pages/production/lead-measure-karet/index.vue')
  const component = fs.readFileSync(componentPath, 'utf8')
  const page = fs.readFileSync(pagePath, 'utf8')

  assert.ok(component.includes('viewMode === \'daily\''), 'Daily mode must render the observation editor')
  assert.ok(component.includes('Belum ada catatan untuk tanggal ini.'), 'Empty state must stay compact')
  assert.ok(component.includes('Tambahkan Catatan'), 'Empty state must provide an add action')
  assert.ok(component.includes('Tersimpan'), 'Saved state must show persistence status')
  assert.ok(component.includes('Edit'), 'Saved state must provide an edit action')
  assert.ok(component.includes('Batal'), 'Editing state must provide a cancel action')
  assert.ok(component.includes('Catatan Kinerja Bulanan'), 'Monthly mode must render the notes summary')
  assert.ok(component.includes('Tuliskan catatan anomali atau perubahan kinerja...'), 'The editor must use the approved compact placeholder')
  assert.ok(component.includes('maxlength="500"'), 'The notes editor must enforce the 500-character limit')
  assert.ok(component.includes('Lihat Catatan Bulanan'), 'Monthly notes must be inspectable')
  assert.ok(page.includes('useLeadMeasureNotes'), 'The page must initialize the notes composable')
  assert.ok(page.includes(':note="currentNote"'), 'The page must pass the persisted note to the UI')
  assert.ok(page.includes('@cancel="cancelNoteEdit"'), 'The page must wire cancel to the notes composable')
  assert.ok(page.includes('activePeriodIndex'), 'Notes must use the existing active period state')
  assert.ok(page.includes('v-model:content="noteContent"'), 'The page must bind the notes editor to the composable')
})

test('Lead Measure Test 27: Interactive chart point clicking on any metric line applies the daily date filter', () => {
  const chartPath = 'app/components/dashboard/leadmeasure/LeadMeasureTrendChart.vue'
  const pagePath = 'app/pages/production/lead-measure-karet/index.vue'
  const chartCode = fs.readFileSync(chartPath, 'utf8')
  const pageCode = fs.readFileSync(pagePath, 'utf8')

  // 1. Component template and emits contract
  assert.ok(chartCode.includes("select-day"), 'LeadMeasureTrendChart must declare select-day emit')
  assert.ok(chartCode.includes("select-month"), 'LeadMeasureTrendChart must declare select-month emit')
  assert.ok(chartCode.includes('@click="handleChartClick"'), 'v-chart must listen to click events')
  assert.ok(chartCode.includes('@zr:click="handleZrClick"'), 'v-chart must listen to zr click events')

  // 2. Page template event binding
  assert.ok(pageCode.includes('@select-day="onTrendSelectDay"'), 'Page must bind select-day event')
  assert.ok(pageCode.includes('@select-month="onTrendSelectMonth"'), 'Page must bind select-month event')
  assert.ok(pageCode.includes("function onTrendSelectDay"), 'Page must implement onTrendSelectDay handler')

  // 3. Functional behavior via useLeadMeasureData
  const { viewMode, selectedMonth, selectedDay, activePeriodIndex, metricCards, combinedTrendChartOption } = useLeadMeasureData()

  // Development fixture includes daily records for September.
  viewMode.value = 'daily'
  selectedMonth.value = 9

  // Click day 15 on any of the 4 metric lines
  selectedDay.value = 15
  assert.equal(activePeriodIndex.value, 15, 'Active period index must immediately switch to day 15')
  assert.equal(metricCards.value.length, 4, 'Must have 4 metric containers')

  // Verify markPoint on trend chart highlights active day 15 with bracket and thick green dot (no blue markLine)
  const chartOpt15 = combinedTrendChartOption.value
  const activeSeries15 = chartOpt15.series.find((s: any) => s.markPoint)
  assert.ok(activeSeries15?.markPoint, 'Active day markPoint must exist in daily mode')
  assert.equal(activeSeries15.markPoint.data[0].coord[0], '15', 'MarkPoint must highlight day 15')
  assert.equal(activeSeries15.markPoint.data[1].symbol, 'circle', 'MarkPoint must render thick green dot')
  assert.equal(activeSeries15.markPoint.data[1].itemStyle.color, '#166534', 'Dot must be dark green')
  assert.ok(!activeSeries15.markLine, 'Must not use blue markLine')

  // Click day 20
  selectedDay.value = 20
  assert.equal(activePeriodIndex.value, 20, 'Active period index must immediately switch to day 20')
  const chartOpt20 = combinedTrendChartOption.value
  const activeSeries20 = chartOpt20.series.find((s: any) => s.markPoint)
  assert.equal(activeSeries20.markPoint.data[0].coord[0], '20', 'MarkPoint must highlight day 20')

  // Reset
  viewMode.value = 'monthly'
  selectedMonth.value = 9
  selectedDay.value = null
})

test('Lead Measure Test 28: Defaults to daily view and auto-aligns to latest month (December) after remote load', async () => {
  const store = useLeadMeasureStore()
  store.resetLeadMeasureData(false)

  const { viewMode, selectedMonth, activePeriodIndex } = useLeadMeasureData()
  assert.equal(viewMode.value, 'daily', 'Dashboard must default to daily view mode')
  assert.equal(selectedMonth.value, 9, 'With mock data (daily up to Sep), initial focus month is 9')

  const decDataset = {
    schemaVersion: '1.0' as const,
    reportingYear: 2026,
    availableYears: [2026],
    availableMonths: [
      { monthIndex: 11, monthKey: '2026-11', monthLabel: 'Nov', isAuthoritativeAverage: true, hasDailyObservations: true, dailyCount: 30 },
      { monthIndex: 12, monthKey: '2026-12', monthLabel: 'Des', isAuthoritativeAverage: false, hasDailyObservations: true, dailyCount: 6 },
    ],
    metadata: { parsedAt: new Date().toISOString(), source: 'excel' as const, sheetCount: 25, authoritativeSheet: 'EvaProKebun Des26  ' },
    estates: [{ estateId: 'pasewaran', estateName: 'Pasewaran' }],
    observations: [
      {
        id: 'ALL-production_achievement_pct-2026-12-06-daily',
        estateId: 'ALL',
        estateName: 'PTPN 1 Reg 5',
        reportingYear: 2026,
        metricCode: 'production_achievement_pct' as const,
        periodType: 'daily' as const,
        periodKey: '2026-12-06',
        periodIndex: 6,
        periodLabel: '6 Des',
        value: 88,
        unit: '%',
        measurementBasis: 'working_day' as const,
        sourceSheet: 'Master Prod Des26 ',
        dataStatus: 'valid' as const,
      },
    ],
    validationIssues: [],
  }

  ;(globalThis as any).$fetch = async () => ({
    apiVersion: 'v1',
    requestId: 'req_dec',
    data: {
      source: {
        id: 'google-sheets',
        type: 'remote',
        selection: 'google-sheets',
        connectionStatus: 'available',
        validationStatus: 'valid',
        freshness: { status: 'current', retrievedAt: new Date().toISOString(), sourceUpdatedAt: null },
      },
      dataset: decDataset,
      validation: { status: 'valid', estateCount: 1, observationCount: 1, discrepancyCount: 0, warningCount: 0 },
    },
    meta: { estateCount: 1, observationCount: 1, generatedAt: new Date().toISOString() },
  })

  await store.loadRemoteLeadMeasureData()
  await Promise.resolve()

  assert.equal(viewMode.value, 'daily', 'View mode must remain daily after remote load')
  assert.equal(selectedMonth.value, 12, 'Focus month must auto-align to latest daily month (December)')
  assert.equal(activePeriodIndex.value, 6, 'Active day must align to latest valid day in December')

  store.resetLeadMeasureData(false)
})
