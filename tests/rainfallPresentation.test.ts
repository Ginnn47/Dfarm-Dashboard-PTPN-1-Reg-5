import assert from 'node:assert/strict'
import test from 'node:test'
import type { RainfallDailyMonthBucket, RainfallEstateSummary } from '../shared/api/rainfall.ts'
import {
  BMKG_VISUAL_MAP,
  buildMonthlyCalendarGrid,
  buildTopExtremeHighlights,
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
  selectQuadrantLandmarkKeys,
  sortRainfallRanking,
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
  assert.equal(q2.name, 'Badai Ekstrem Singkat')
  assert.equal(q2.badgeColor, '#b23a3a')
  assert.match(q2.riskNote, /banjir kilat/i)

  const q3 = classifyRainfallQuadrant(1750, 155, 120, 2000)
  assert.equal(q3.id, 'hujan_merata')
  assert.equal(q3.name, 'Gerimis Merata')
  assert.equal(q3.badgeColor, '#2e8540')
  assert.match(q3.riskNote, /vegetatif/i)

  const q4 = classifyRainfallQuadrant(950, 55, 120, 2000)
  assert.equal(q4.id, 'kering_defisit')
  assert.equal(q4.name, 'Relatif Kering / Parsial')
  assert.equal(q4.badgeColor, '#c68a2b')
  assert.match(q4.riskNote, /defisit air tanah/i)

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

test('Rainfall Presentation: buildTopExtremeHighlights deduplicates unique estates in regional mode and returns top 5 dates in single-estate mode', () => {
  const summaries: RainfallEstateSummary[] = [
    makeSummary({ estateCode: '5K15', estateName: 'Blawan', year: 2025, maxDailyMm: 349, maxDailyDateIso: '2025-01-21', maxDailyBmkg: 'ekstrem', totalRainfallMm: 4100 }),
    makeSummary({ estateCode: '5K15', estateName: 'Blawan', year: 2024, maxDailyMm: 220, maxDailyDateIso: '2024-02-11', maxDailyBmkg: 'ekstrem', totalRainfallMm: 3900 }),
    makeSummary({ estateCode: '5K21', estateName: 'Kertowono', year: 2025, maxDailyMm: 182.5, maxDailyDateIso: '2025-03-04', maxDailyBmkg: 'ekstrem', totalRainfallMm: 4400 }),
    makeSummary({ estateCode: '5K08', estateName: 'Kalisepanjang', year: 2024, maxDailyMm: 165, maxDailyDateIso: '2024-12-19', maxDailyBmkg: 'ekstrem', totalRainfallMm: 3500 }),
    makeSummary({ estateCode: '5K10', estateName: 'Jatirono', year: 2025, maxDailyMm: 140, maxDailyDateIso: '2025-02-09', maxDailyBmkg: 'sangat_lebat', totalRainfallMm: 2900 }),
    makeSummary({ estateCode: '5K03', estateName: 'Bantaran', year: 2025, maxDailyMm: 118, maxDailyDateIso: '2025-11-15', maxDailyBmkg: 'sangat_lebat', totalRainfallMm: 2600 }),
    makeSummary({ estateCode: '5K04', estateName: 'Kalibakar', year: 2025, maxDailyMm: 92, maxDailyDateIso: '2025-04-02', maxDailyBmkg: 'lebat', totalRainfallMm: 2100 }),
  ]

  const regional = buildTopExtremeHighlights({
    estateSummaries: summaries,
    dailyBuckets: {},
    selectedEstate: 'ALL',
    selectedYear: 'ALL',
  })

  assert.equal(regional.mode, 'regional')
  assert.equal(regional.items.length, 5)
  assert.deepEqual(
    regional.items.map((i) => i.estateCode),
    ['5K15', '5K21', '5K08', '5K10', '5K03'],
  )
  assert.equal(regional.items[0]?.rainfallMm, 349)
  assert.equal(regional.items[0]?.dateIso, '2025-01-21')
  assert.equal(regional.items[3]?.bmkgShortLabel, 'Sgt Lebat')

  const buckets: Record<string, RainfallDailyMonthBucket> = {
    '5K15|2025|1': {
      estateCode: '5K15',
      estateName: 'Blawan',
      year: 2025,
      month: 1,
      totalRainfallMm: 610,
      rainyDays: 5,
      validDaysCount: 6,
      calendarDaysCount: 31,
      maxDailyMm: 349,
      maxDailyDay: 21,
      maxWetStreak: 3,
      maxDryStreak: 1,
      days: [
        { day: 1, dateIso: '2025-01-01', rainfallMm: 0, isRainyDay: false, bmkgCategory: 'kering', rawStatus: 'valid' },
        { day: 4, dateIso: '2025-01-04', rainfallMm: 45, isRainyDay: true, bmkgCategory: 'sedang', rawStatus: 'valid' },
        { day: 10, dateIso: '2025-01-10', rainfallMm: 112, isRainyDay: true, bmkgCategory: 'sangat_lebat', rawStatus: 'valid' },
        { day: 15, dateIso: '2025-01-15', rainfallMm: 78.5, isRainyDay: true, bmkgCategory: 'lebat', rawStatus: 'valid' },
        { day: 21, dateIso: '2025-01-21', rainfallMm: 349, isRainyDay: true, bmkgCategory: 'ekstrem', rawStatus: 'valid' },
        { day: 27, dateIso: '2025-01-27', rainfallMm: 25.5, isRainyDay: true, bmkgCategory: 'sedang', rawStatus: 'valid' },
      ],
    },
    '5K15|2025|2': {
      estateCode: '5K15',
      estateName: 'Blawan',
      year: 2025,
      month: 2,
      totalRainfallMm: 210,
      rainyDays: 2,
      validDaysCount: 2,
      calendarDaysCount: 28,
      maxDailyMm: 155,
      maxDailyDay: 8,
      maxWetStreak: 2,
      maxDryStreak: 0,
      days: [
        { day: 8, dateIso: '2025-02-08', rainfallMm: 155, isRainyDay: true, bmkgCategory: 'ekstrem', rawStatus: 'valid' },
        { day: 14, dateIso: '2025-02-14', rainfallMm: 55, isRainyDay: true, bmkgCategory: 'lebat', rawStatus: 'valid' },
      ],
    },
    '5K15|2025|7': {
      estateCode: '5K15',
      estateName: 'Blawan',
      year: 2025,
      month: 7,
      totalRainfallMm: 400,
      rainyDays: 1,
      validDaysCount: 1,
      calendarDaysCount: 31,
      maxDailyMm: 400,
      maxDailyDay: 3,
      maxWetStreak: 1,
      maxDryStreak: 0,
      days: [
        { day: 3, dateIso: '2025-07-03', rainfallMm: 400, isRainyDay: true, bmkgCategory: 'ekstrem', rawStatus: 'valid' },
      ],
    },
  }

  const single = buildTopExtremeHighlights({
    estateSummaries: summaries,
    dailyBuckets: buckets,
    selectedEstate: '5K15',
    selectedYear: 2025,
    bulanAwal: 1,
    bulanAkhir: 6,
  })

  assert.equal(single.mode, 'single-estate')
  assert.equal(single.estateName, 'Blawan')
  assert.equal(single.items.length, 5)
  // Month 7 (400 mm) must be excluded because bulanAkhir = 6
  assert.deepEqual(
    single.items.map((i) => i.dateIso),
    ['2025-01-21', '2025-02-08', '2025-01-10', '2025-01-15', '2025-02-14'],
  )
  assert.deepEqual(
    single.items.map((i) => i.rainfallMm),
    [349, 155, 112, 78.5, 55],
  )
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

  // Active rows sorted before unreported rows
  const firstUnreportedIdx = consolidatedAll.findIndex((r) => r.reportingStatus === 'blank')
  assert.equal(firstUnreportedIdx, 28)

  // Specific year 2025 returns only 2025 rows
  const only2025 = consolidateRainfallMatrixEstates(summaries66, 2025)
  assert.equal(only2025.length, 33)
  assert.ok(only2025.every((r) => r.primarySummary.year === 2025))
  const k21In2025 = only2025.find((r) => r.estateCode === '5K21')!
  assert.equal(k21In2025.reportingStatus, 'blank')
  assert.deepEqual(k21In2025.trackedYears, [])
})
