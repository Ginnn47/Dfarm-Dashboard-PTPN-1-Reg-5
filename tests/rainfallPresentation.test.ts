import assert from 'node:assert/strict'
import test from 'node:test'
import type { RainfallDailyMonthBucket, RainfallEstateSummary } from '../shared/api/rainfall.ts'
import {
  BMKG_VISUAL_MAP,
  buildMonthlyCalendarGrid,
  buildTopMonthlyRainfallHighlights,
  consolidateRainfallMatrixEstates,
  classifyRainfallQuadrant,
  computeQuadrantBubbleSize,
  computeQuadrantThresholds,
  countRainfallMatrixStatuses,
  filterRainfallMatrixRows,
  formatRainfallShortRangeBadge,
  getMonthlyHeatCellClass,
  getPolarVolumeTier,
  getQuadrantBmkgColor,
  pickDefaultDrawerMonth,
  pickDefaultDrawerYearForMonth,
  QUADRANT_BUBBLE_PALETTE,
  RAINFALL_CLIMATE_TYPES,
  selectQuadrantLandmarkKeys,
  sortRainfallRanking,
  summarizeAnnualRainfallClimateComposition,
  summarizeRainfallClimatePeriod,
} from '../app/utils/rainfallPresentation.ts'

function makeSummary(overrides: Partial<RainfallEstateSummary>): RainfallEstateSummary {
  return {
    estateCode: '5K15',
    estateName: 'Blawan',
    year: 2025,
    totalRainfallMm: 2500,
    totalRainyDays: 140,
    intensityMmPerDay: 17.9,
    maxDailyMm: 80,
    maxDailyDateIso: '2025-01-12',
    maxDailyBmkg: 'lebat',
    bulanBasah: 8,
    bulanLembap: 2,
    bulanKering: 2,
    schmidtQ: 25,
    climateType: 'B',
    climateLabel: 'Basah',
    monthsReported: 12,
    daysReported: 365,
    reportingStatus: 'full',
    monthlyTotals: [300, 280, 260, 220, 150, 120, 80, 50, 45, 195, 350, 450],
    ...overrides,
  }
}

test('Rainfall climate composition counts each estate once per observed year in the active range', () => {
  const months = (january: number | null, february: number | null, april: number | null = null) =>
    [january, february, null, april, ...Array<null>(8).fill(null)]
  const summaries = [
    makeSummary({ estateCode: '5K01', year: 2024, climateType: 'A', monthlyTotals: months(120, 120) }),
    makeSummary({ estateCode: '5K01', year: 2025, climateType: 'E', monthlyTotals: months(140, 40) }),
    makeSummary({ estateCode: '5K02', year: 2024, climateType: 'N/A', totalRainfallMm: 60, monthlyTotals: months(0, 60) }),
    makeSummary({ estateCode: '5K03', year: 2025, climateType: 'E', monthlyTotals: months(150, 50) }),
    makeSummary({ estateCode: '5K06', year: 2025, climateType: 'A', monthlyTotals: months(null, 120) }),
    makeSummary({ estateCode: '5K07', year: 2025, climateType: 'A', monthlyTotals: months(180, null) }),
    makeSummary({ estateCode: '5K04', year: 2026, climateType: 'A', monthlyTotals: months(null, null, 130) }),
  ]

  const allYears = summarizeAnnualRainfallClimateComposition(summaries, 'ALL', 1, 3)
  assert.deepEqual(allYears.map(({ year, totalEstates }) => [year, totalEstates]), [[2024, 2], [2025, 4]])
  assert.equal(allYears[0]?.counts['N/A'], 1)
  assert.deepEqual(allYears[0]?.leadingTypes, ['A'])
  assert.equal(allYears[1]?.counts.E, 2)
  assert.deepEqual(allYears[1]?.leadingTypes, ['A', 'E'])

  const selectedYear = summarizeAnnualRainfallClimateComposition(summaries, 2024, 1, 1)
  assert.deepEqual(selectedYear, [allYears[0]])
  assert.deepEqual(summarizeAnnualRainfallClimateComposition(summaries, 2026, 1, 3), [])
  const onlyUnclassified = summarizeAnnualRainfallClimateComposition([summaries[2]!], 2024, 1, 1)
  assert.equal(onlyUnclassified[0]?.totalEstates, 1)
  assert.equal(onlyUnclassified[0]?.counts['N/A'], 1)
  assert.deepEqual(onlyUnclassified[0]?.leadingTypes, [])
})

test('Rainfall climate KPI uses each estate’s matrix type for the selected period', () => {
  const months = (january: number | null, february: number | null) =>
    [january, february, ...Array<null>(10).fill(null)]
  const summaries = [
    makeSummary({ estateCode: '5K01', year: 2024, climateType: 'D', monthlyTotals: months(240, 20) }),
    makeSummary({ estateCode: '5K01', year: 2025, climateType: 'D', monthlyTotals: months(20, 240) }),
    makeSummary({ estateCode: '5K02', year: 2025, climateType: 'A', monthlyTotals: months(140, 140) }),
    makeSummary({ estateCode: '5K03', year: 2025, climateType: 'B', monthlyTotals: months(140, 140) }),
    makeSummary({ estateCode: '5K04', year: 2025, climateType: 'N/A', monthlyTotals: months(0, null) }),
  ]

  const allYears = summarizeRainfallClimatePeriod(summaries, 'ALL', 'ALL', 1, 2)
  assert.equal(allYears.totalEstates, 4)
  assert.equal(allYears.counts.A, 2)
  assert.equal(allYears.counts['N/A'], 1)
  assert.deepEqual(allYears.leadingTypes, ['A'])

  const singleYear = summarizeRainfallClimatePeriod(summaries, 2025, 'ALL', 1, 2)
  assert.deepEqual(singleYear.leadingTypes, ['A', 'B', 'D'])

  const selectedEstate = summarizeRainfallClimatePeriod(summaries, 'ALL', '5K01', 1, 2)
  assert.equal(selectedEstate.totalEstates, 1)
  assert.equal(selectedEstate.selectedEstateRow?.schmidtQ, 0)
  assert.deepEqual(selectedEstate.leadingTypes, ['A'])

  const unclassified = summarizeRainfallClimatePeriod(summaries, 'ALL', '5K04', 1, 2)
  assert.equal(unclassified.totalEstates, 1)
  assert.deepEqual(unclassified.leadingTypes, [])
  assert.equal(summarizeRainfallClimatePeriod(summaries, 'ALL', 'ALL', 3, 3).totalEstates, 0)
})

test('Rainfall climate type descriptions include the exact Q intervals and typical vegetation', () => {
  const types = Object.values(RAINFALL_CLIMATE_TYPES)
  assert.deepEqual(types.map(({ type }) => type), ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'])
  assert.equal(RAINFALL_CLIMATE_TYPES.B.range, '14,3 ≤ Q < 33,3')
  assert.equal(RAINFALL_CLIMATE_TYPES.H.range, 'Q ≥ 700,0')
  assert.equal(RAINFALL_CLIMATE_TYPES.G.vegetation, 'Padang ilalang')
  assert.match(RAINFALL_CLIMATE_TYPES.H.vegetation, /^Padang ilalang/)
})

test('Rainfall Presentation: Polar Rose Green -> Yellow -> Orange -> Red tiers cover all 5 thresholds', () => {
  assert.equal(getPolarVolumeTier(0).color, '#4ade80')
  assert.equal(getPolarVolumeTier(99.9).tier, 'low')

  assert.equal(getPolarVolumeTier(100).color, '#a3e635')
  assert.equal(getPolarVolumeTier(199.9).tier, 'normal')

  assert.equal(getPolarVolumeTier(200).color, '#facc15')
  assert.equal(getPolarVolumeTier(349.9).tier, 'alert')

  assert.equal(getPolarVolumeTier(350).color, '#fb923c')
  assert.equal(getPolarVolumeTier(500).tier, 'high')

  assert.equal(getPolarVolumeTier(500.1).color, '#ef4444')
  assert.equal(getPolarVolumeTier(720).tier, 'very_high')
})

test('Rainfall Presentation: Quadrant uses exact requested 5-color bubble palette and 4 reference quadrant definitions', () => {
  assert.deepEqual([...QUADRANT_BUBBLE_PALETTE], [
    '#9e2a2b',
    '#fff3b0',
    '#e09f3e',
    '#335c67',
    '#540b0e',
  ])
  assert.equal(getQuadrantBmkgColor('ringan'), '#9e2a2b')
  assert.equal(getQuadrantBmkgColor('kering'), '#9e2a2b')
  assert.equal(getQuadrantBmkgColor('sedang'), '#fff3b0')
  assert.equal(getQuadrantBmkgColor('lebat'), '#e09f3e')
  assert.equal(getQuadrantBmkgColor('sangat_lebat'), '#335c67')
  assert.equal(getQuadrantBmkgColor('ekstrem'), '#540b0e')

  const q1 = classifyRainfallQuadrant(3100, 165, 120, 2000)
  assert.equal(q1.id, 'basah_intensif')
  assert.equal(q1.name, 'Basah Intensif')
  assert.equal(q1.badgeColor, '#0284c7')
  assert.match(q1.riskNote, /drainase/i)

  const q2 = classifyRainfallQuadrant(2600, 60, 120, 2000)
  assert.equal(q2.id, 'hujan_ekstrem_singkat')
  assert.equal(q2.name, 'CH Tinggi, HH Rendah')
  assert.equal(q2.badgeColor, '#b23a3a')
  assert.match(q2.riskNote, /diverifikasi terpisah/i)

  const q3 = classifyRainfallQuadrant(1750, 155, 120, 2000)
  assert.equal(q3.id, 'hujan_merata')
  assert.equal(q3.name, 'CH Rendah, HH Tinggi')
  assert.equal(q3.badgeColor, '#2e8540')
  assert.match(q3.riskNote, /tidak otomatis/i)

  const q4 = classifyRainfallQuadrant(950, 55, 120, 2000)
  assert.equal(q4.id, 'kering_defisit')
  assert.equal(q4.name, 'CH & HH Rendah')
  assert.equal(q4.badgeColor, '#c68a2b')
  assert.match(q4.riskNote, /cakupan sumber/i)

  const sample = [
    makeSummary({ estateCode: '5K15', estateName: 'Blawan', totalRainfallMm: 4200, totalRainyDays: 62, maxDailyMm: 349 }),
    makeSummary({ estateCode: '5K21', estateName: 'Kertowono', totalRainfallMm: 4500, totalRainyDays: 220, maxDailyMm: 144 }),
    makeSummary({ estateCode: '5K08', estateName: 'Kalisepanjang', totalRainfallMm: 3842, totalRainyDays: 184, maxDailyMm: 82.5 }),
    makeSummary({ estateCode: '5K10', estateName: 'Jatirono', totalRainfallMm: 1650, totalRainyDays: 188, maxDailyMm: 50 }),
  ]

  const thresholds = computeQuadrantThresholds([
    makeSummary({ estateCode: '5K01', totalRainfallMm: 1000, totalRainyDays: 80 }),
    makeSummary({ estateCode: '5K02', totalRainfallMm: 2000, totalRainyDays: 120 }),
    makeSummary({ estateCode: '5K03', totalRainfallMm: 3000, totalRainyDays: 160 }),
  ])
  assert.equal(thresholds.xThreshold, 120)
  assert.equal(thresholds.yThreshold, 2000)

  const landmarks = selectQuadrantLandmarkKeys(sample, 125, 2750)
  assert.ok(landmarks.has('5K15|2025'))
  assert.ok(landmarks.has('5K21|2025'))
  assert.ok(landmarks.has('5K08|2025'))
  assert.ok(landmarks.has('5K10|2025'))

  assert.equal(computeQuadrantBubbleSize(0), 12)
  assert.equal(computeQuadrantBubbleSize(350), 38)
  assert.equal(formatRainfallShortRangeBadge(1, 12, 2025), 'YTD Jan – Des 2025')
  assert.equal(formatRainfallShortRangeBadge(1, 6, 'ALL'), 'Jan – Jun Semua Tahun')
})

test('Rainfall Presentation: Mon-Sun calendar grid handles leap Feb 2024 (29d) vs non-leap Feb 2025 (28d) & peak flag', () => {
  const feb2024Bucket: RainfallDailyMonthBucket = {
    estateCode: '5K15',
    estateName: 'Blawan',
    year: 2024,
    month: 2,
    totalRainfallMm: 210,
    rainyDays: 2,
    validDaysCount: 29,
    calendarDaysCount: 29,
    maxDailyMm: 160,
    maxDailyDay: 4,
    maxWetStreak: 2,
    maxDryStreak: 20,
    days: [
      {
        day: 4,
        dateIso: '2024-02-04',
        rainfallMm: 160,
        isRainyDay: true,
        bmkgCategory: 'ekstrem',
        rawStatus: 'valid',
      },
      {
        day: 29,
        dateIso: '2024-02-29',
        rainfallMm: 50,
        isRainyDay: true,
        bmkgCategory: 'sedang',
        rawStatus: 'valid',
      },
    ],
  }

  const grid2024 = buildMonthlyCalendarGrid(2024, 2, feb2024Bucket)
  assert.equal(grid2024.daysInMonth, 29)
  assert.equal(grid2024.leadingBlanks, 3)
  assert.equal(grid2024.cells.length, 29)
  assert.equal(grid2024.cells[3]?.isSunday, true)
  assert.equal(grid2024.cells[3]?.isPeak, true)
  assert.equal(grid2024.cells[28]?.dateIso, '2024-02-29')
  assert.equal(grid2024.cells[28]?.rainfallMm, 50)

  const grid2025 = buildMonthlyCalendarGrid(2025, 2, null)
  assert.equal(grid2025.daysInMonth, 28)
  assert.equal(grid2025.leadingBlanks, 5)
  assert.equal(grid2025.cells.length, 28)
  assert.equal(grid2025.cells[1]?.isSunday, true)
  assert.equal(grid2025.cells[1]?.rainfallMm, null)
})

test('Rainfall Presentation: Ranking sorts Terbasah, Terkering, and Puncak Ekstrem while excluding blank/all-zero estates', () => {
  const sample: RainfallEstateSummary[] = [
    makeSummary({ estateCode: '5K21', estateName: 'Kertowono', totalRainfallMm: 5308, maxDailyMm: 144 }),
    makeSummary({ estateCode: '5K15', estateName: 'Blawan', totalRainfallMm: 4167, maxDailyMm: 349, reportingStatus: 'partial', monthsReported: 3 }),
    makeSummary({ estateCode: '5K12', estateName: 'Malangsari', totalRainfallMm: 1790, maxDailyMm: 55 }),
    makeSummary({ estateCode: '5K01', estateName: 'Banyuwangi Zero', totalRainfallMm: 0, maxDailyMm: 0, reportingStatus: 'all-zero', monthsReported: 0 }),
    makeSummary({ estateCode: '5K02', estateName: 'Kosong Blank', totalRainfallMm: 0, maxDailyMm: 0, reportingStatus: 'blank', monthsReported: 0 }),
  ]

  const wettest = sortRainfallRanking(sample, 'wettest')
  assert.deepEqual(wettest.map((e) => e.estateCode), ['5K21', '5K15', '5K12'])

  const driest = sortRainfallRanking(sample, 'driest')
  assert.deepEqual(driest.map((e) => e.estateCode), ['5K12', '5K15', '5K21'])

  const extreme = sortRainfallRanking(sample, 'extreme')
  assert.deepEqual(extreme.map((e) => e.estateCode), ['5K15', '5K21', '5K12'])
})

test('Rainfall Presentation: Matrix status filters, counts, search, heat classes, and default drawer month picker', () => {
  const sample: RainfallEstateSummary[] = [
    makeSummary({ estateCode: '5K21', estateName: 'Kertowono', reportingStatus: 'full', maxDailyMm: 144 }),
    makeSummary({ estateCode: '5K15', estateName: 'Blawan', reportingStatus: 'partial', maxDailyMm: 349, monthlyTotals: [980, 1200, 1987, null, null, null, null, null, null, null, null, null] }),
    makeSummary({ estateCode: '5K01', estateName: 'Kebun Nol', reportingStatus: 'all-zero', totalRainfallMm: 0, maxDailyMm: 0 }),
    makeSummary({ estateCode: '5K02', estateName: 'Kebun Blank', reportingStatus: 'blank', totalRainfallMm: 0, maxDailyMm: 0 }),
  ]

  const counts = countRainfallMatrixStatuses(sample)
  assert.deepEqual(counts, {
    ALL: 4,
    FULL: 1,
    PARTIAL: 1,
    EXTREME: 1,
    UNREPORTED: 2,
  })

  assert.equal(filterRainfallMatrixRows(sample, { status: 'FULL' }).length, 1)
  assert.equal(filterRainfallMatrixRows(sample, { status: 'PARTIAL' }).length, 1)
  assert.equal(filterRainfallMatrixRows(sample, { status: 'EXTREME' })[0]?.estateCode, '5K15')
  assert.equal(filterRainfallMatrixRows(sample, { status: 'UNREPORTED' }).length, 2)
  assert.equal(filterRainfallMatrixRows(sample, { search: 'blawan' }).length, 1)
  assert.equal(filterRainfallMatrixRows(sample, { search: '5K21' }).length, 1)

  assert.equal(pickDefaultDrawerMonth(sample[1]!, 1, 12), 3)
  assert.equal(pickDefaultDrawerMonth(sample[1]!, 1, 2), 2)

  assert.match(getMonthlyHeatCellClass(45), /amber/)
  assert.match(getMonthlyHeatCellClass(80), /teal/)
  assert.match(getMonthlyHeatCellClass(220), /sky/)
  assert.match(getMonthlyHeatCellClass(410), /blue/)

  for (const meta of Object.values(BMKG_VISUAL_MAP)) {
    assert.ok(!meta.fullLabel.includes('?'), `Unexpected '?' in ${meta.fullLabel}`)
    assert.ok(!meta.fullLabel.includes('\uFFFD'), `Unexpected replacement char in ${meta.fullLabel}`)
  }
})

test('Monthly highlights keep the highest recorded month per estate within the selected scope', () => {
  const estateSummaries = [
    makeSummary({ estateCode: '5K01', year: 2024, monthlyTotals: [600, 800, 999] }),
    makeSummary({ estateCode: '5K01', year: 2025, monthlyTotals: [800, 750, null] }),
    makeSummary({ estateCode: '5K02', year: 2025, monthlyTotals: [null, 700, null] }),
    makeSummary({ estateCode: '5K03', year: 2020, monthlyTotals: [null, 900, null] }),
    makeSummary({ estateCode: '5K04', year: 2025, monthlyTotals: [null, null] }),
    makeSummary({ estateCode: '5K05', year: 2025, monthlyTotals: [0] }),
    makeSummary({ estateCode: '5K06', year: 2025, monthlyTotals: [100] }),
    makeSummary({ estateCode: '5K07', year: 2025, monthlyTotals: [200] }),
  ]
  const filters = { estateSummaries, selectedEstate: 'ALL', selectedYear: 'ALL', bulanAwal: 1, bulanAkhir: 2 } as const
  const regional = buildTopMonthlyRainfallHighlights(filters)
  assert.deepEqual(regional.map(({ estateCode, year, month, rainfallMm }) => [estateCode, year, month, rainfallMm]), [
    ['5K03', 2020, 2, 900], ['5K01', 2025, 1, 800], ['5K02', 2025, 2, 700],
    ['5K07', 2025, 1, 200], ['5K06', 2025, 1, 100],
  ])
  assert.deepEqual(buildTopMonthlyRainfallHighlights({ ...filters, selectedYear: 2024 }).map(({ rainfallMm }) => rainfallMm), [800])

  const single = buildTopMonthlyRainfallHighlights({ ...filters, selectedEstate: '5K01' })
  assert.deepEqual(single.map(({ year, month, rainfallMm }) => [year, month, rainfallMm]), [
    [2025, 1, 800], [2024, 2, 800], [2025, 2, 750], [2024, 1, 600],
  ])
  assert.equal(buildTopMonthlyRainfallHighlights({ ...filters, selectedEstate: '5K05' })[0]?.rainfallMm, 0)
  assert.deepEqual(buildTopMonthlyRainfallHighlights({ ...filters, selectedEstate: '5K04' }), [])
})

test('Rainfall Presentation: consolidateRainfallMatrixEstates collapses 66 records (33x2) into 33 unique estates for ALL and preserves exact year filtering', () => {
  const summaries66: RainfallEstateSummary[] = []

  for (let i = 1; i <= 33; i++) {
    const code = `5K${String(i).padStart(2, '0')}`
    const name = `Kebun ${i}`

    if (i === 1) {
      // Active in BOTH 2024 and 2025 -> should average cleanly and track [2025, 2024]
      summaries66.push(
        makeSummary({
          estateCode: code,
          estateName: name,
          year: 2024,
          totalRainfallMm: 2000,
          totalRainyDays: 120,
          maxDailyMm: 95,
          maxDailyDateIso: '2024-02-10',
          maxDailyBmkg: 'lebat',
          monthlyTotals: [200, 200, 200, 200, 200, 200, 100, 100, 100, 100, 200, 200],
        }),
        makeSummary({
          estateCode: code,
          estateName: name,
          year: 2025,
          totalRainfallMm: 3000,
          totalRainyDays: 160,
          maxDailyMm: 180,
          maxDailyDateIso: '2025-01-14',
          maxDailyBmkg: 'ekstrem',
          monthlyTotals: [400, 300, 300, 300, 200, 200, 100, 100, 100, 200, 400, 400],
        }),
      )
    } else if (i <= 20) {
      // Active ONLY in 2025, blank in 2024
      summaries66.push(
        makeSummary({
          estateCode: code,
          estateName: name,
          year: 2024,
          totalRainfallMm: 0,
          totalRainyDays: 0,
          maxDailyMm: 0,
          maxDailyDateIso: null,
          maxDailyBmkg: null,
          monthsReported: 0,
          daysReported: 0,
          reportingStatus: 'blank',
          climateType: 'N/A',
          climateLabel: 'Belum Tersedia',
          schmidtQ: null,
          monthlyTotals: Array(12).fill(null),
        }),
        makeSummary({
          estateCode: code,
          estateName: name,
          year: 2025,
          totalRainfallMm: 2200 + i * 10,
        }),
      )
    } else if (i <= 28) {
      // Active ONLY in 2024, blank in 2025
      summaries66.push(
        makeSummary({
          estateCode: code,
          estateName: name,
          year: 2024,
          totalRainfallMm: 1800 + i * 10,
        }),
        makeSummary({
          estateCode: code,
          estateName: name,
          year: 2025,
          totalRainfallMm: 0,
          totalRainyDays: 0,
          maxDailyMm: 0,
          maxDailyDateIso: null,
          maxDailyBmkg: null,
          monthsReported: 0,
          daysReported: 0,
          reportingStatus: 'blank',
          climateType: 'N/A',
          climateLabel: 'Belum Tersedia',
          schmidtQ: null,
          monthlyTotals: Array(12).fill(null),
        }),
      )
    } else {
      // Unreported in both years
      summaries66.push(
        makeSummary({
          estateCode: code,
          estateName: name,
          year: 2024,
          totalRainfallMm: 0,
          totalRainyDays: 0,
          maxDailyMm: 0,
          maxDailyDateIso: null,
          maxDailyBmkg: null,
          monthsReported: 0,
          daysReported: 0,
          reportingStatus: 'blank',
          climateType: 'N/A',
          climateLabel: 'Belum Tersedia',
          schmidtQ: null,
          monthlyTotals: Array(12).fill(null),
        }),
        makeSummary({
          estateCode: code,
          estateName: name,
          year: 2025,
          totalRainfallMm: 0,
          totalRainyDays: 0,
          maxDailyMm: 0,
          maxDailyDateIso: null,
          maxDailyBmkg: null,
          monthsReported: 0,
          daysReported: 0,
          reportingStatus: 'blank',
          climateType: 'N/A',
          climateLabel: 'Belum Tersedia',
          schmidtQ: null,
          monthlyTotals: Array(12).fill(null),
        }),
      )
    }
  }

  assert.equal(summaries66.length, 66)

  const consolidatedAll = consolidateRainfallMatrixEstates(summaries66, 'ALL')
  assert.equal(consolidatedAll.length, 33)
  const expectedCodes = Array.from({ length: 33 }, (_, index) => `5K${String(index + 1).padStart(2, '0')}`)
  assert.deepEqual(consolidatedAll.map((row) => row.estateCode), expectedCodes)

  const k01 = consolidatedAll.find((r) => r.estateCode === '5K01')!
  assert.deepEqual(k01.trackedYears, [2025, 2024])
  assert.equal(k01.isMultiYearAverage, true)
  assert.equal(k01.totalRainfallMm, 2500)
  assert.equal(k01.monthlyTotals[0], 300) // avg(200, 400)
  assert.equal(k01.maxDailyMm, 180)
  assert.equal(pickDefaultDrawerYearForMonth(k01, 1), 2025)

  const k02 = consolidatedAll.find((r) => r.estateCode === '5K02')!
  assert.deepEqual(k02.trackedYears, [2025])
  assert.equal(k02.isMultiYearAverage, false)

  const k21 = consolidatedAll.find((r) => r.estateCode === '5K21')!
  assert.deepEqual(k21.trackedYears, [2024])
  assert.equal(k21.primarySummary.year, 2024)

  const k33 = consolidatedAll.find((r) => r.estateCode === '5K33')!
  assert.deepEqual(k33.trackedYears, [])
  assert.equal(k33.reportingStatus, 'blank')

  // Specific year 2025 returns only 2025 rows
  const only2025 = consolidateRainfallMatrixEstates(summaries66, 2025)
  assert.equal(only2025.length, 33)
  assert.deepEqual(only2025.map((row) => row.estateCode), expectedCodes)
  assert.ok(only2025.every((r) => r.primarySummary.year === 2025))
  const k21In2025 = only2025.find((r) => r.estateCode === '5K21')!
  assert.equal(k21In2025.reportingStatus, 'blank')
  assert.deepEqual(k21In2025.trackedYears, [])
})
