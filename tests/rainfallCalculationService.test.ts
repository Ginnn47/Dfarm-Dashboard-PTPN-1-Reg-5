import test from 'node:test'
import assert from 'node:assert/strict'
import type { RainfallDailyObservation } from '../shared/api/rainfall.ts'
import { classifyDailyBmkg } from '../server/utils/rainfallMapper.ts'
import {
  BMKG_CATEGORY_META,
  classifyReportingStatus,
  classifySchmidtFerguson,
  computeRainfallDashboard,
  computeStreaks,
} from '../server/utils/rainfallCalculationService.ts'

function makeObs(
  estateCode: string,
  estateName: string,
  year: number,
  month: number,
  day: number,
  rainfallMm: number | null,
): RainfallDailyObservation {
  const mm = String(month).padStart(2, '0')
  const dd = String(day).padStart(2, '0')
  return {
    year,
    month,
    day,
    dateIso: `${year}-${mm}-${dd}`,
    estateCode,
    estateName,
    rainfallMm,
    isRainyDay: rainfallMm === null ? null : rainfallMm > 0,
    bmkgCategory: rainfallMm === null ? null : classifyDailyBmkg(rainfallMm),
    rawStatus: rainfallMm === null ? 'blank' : 'valid',
  }
}

test('Rainfall Calculation: annual total includes May (no Excel SUM bug skipping May)', () => {
  const obs: RainfallDailyObservation[] = []
  // 12 months, each month has 100mm (May has 250mm specifically to prove it is counted)
  for (let m = 1; m <= 12; m++) {
    obs.push(makeObs('5K05', 'Kalikempit', 2025, m, 1, m === 5 ? 250 : 100))
  }

  const res = computeRainfallDashboard({
    observations: obs,
    estates: [{ estateCode: '5K05', estateName: 'Kalikempit' }],
    yearsLoaded: [2025],
    sheetNames: ['Curah Hujan 2025'],
  })

  // 11 * 100 + 250 = 1350 (NOT 1100!)
  assert.equal(res.data.kpi.totalOrAvgRainfallMm, 1350)
  assert.equal(res.data.estateSummaries[0]?.totalRainfallMm, 1350)
  assert.equal(res.data.estateSummaries[0]?.monthlyTotals[4], 250) // Index 4 = Mei
  assert.equal(res.data.monthlySeries[4]?.month, 5)
  assert.equal(res.data.monthlySeries[4]?.monthLabel, 'Mei')
  assert.equal(res.data.monthlySeries[4]?.rainfallMm, 250)
})

test('Rainfall Calculation: honest regional averages divide ONLY by active reporting estates, never by 33', () => {
  const estates = [
    { estateCode: '5K01', estateName: 'Pasewaran' },   // full active
    { estateCode: '5K02', estateName: 'Kaliselogiri' }, // partial active (only Jan-Mar)
    { estateCode: '5K03', estateName: 'Sungai Lembu' }, // all-zero
    { estateCode: '5K04', estateName: 'Sumber Jambe' }, // blank
  ]

  const obs: RainfallDailyObservation[] = []
  // 5K01 reports all 12 months: 120 mm each month
  for (let m = 1; m <= 12; m++) {
    obs.push(makeObs('5K01', 'Pasewaran', 2025, m, 1, 120))
  }
  // 5K02 reports only Jan-Mar: 200 mm each month
  for (let m = 1; m <= 3; m++) {
    obs.push(makeObs('5K02', 'Kaliselogiri', 2025, m, 1, 200))
  }
  // 5K03 reports all 12 months with 0 mm (all-zero => NOT active reporting)
  for (let m = 1; m <= 12; m++) {
    obs.push(makeObs('5K03', 'Sungai Lembu', 2025, m, 1, 0))
  }
  // 5K04 is completely blank
  obs.push(makeObs('5K04', 'Sumber Jambe', 2025, 1, 1, null))

  const res = computeRainfallDashboard({
    observations: obs,
    estates,
    yearsLoaded: [2025],
    sheetNames: ['Curah Hujan 2025'],
  })

  // Reporting statuses
  assert.equal(classifyReportingStatus({ monthsReported: 12, daysReported: 365, totalRainfallMm: 1440 }), 'full')
  assert.equal(classifyReportingStatus({ monthsReported: 3, daysReported: 90, totalRainfallMm: 600 }), 'partial')
  assert.equal(classifyReportingStatus({ monthsReported: 12, daysReported: 365, totalRainfallMm: 0 }), 'all-zero')
  assert.equal(classifyReportingStatus({ monthsReported: 0, daysReported: 0, totalRainfallMm: 0 }), 'blank')

  assert.equal(res.data.kpi.reportingEstatesCount, 2)
  assert.equal(res.data.kpi.totalEstatesCount, 4)

  // Jan: (120 + 200) / 2 = 160 (NOT 320 / 4 = 80!)
  const jan = res.data.monthlySeries[0]!
  assert.equal(jan.reportingEstateCount, 2)
  assert.equal(jan.rainfallMm, 160)

  // Apr: only 5K01 reported => 120 / 1 = 120 (NOT 120 / 2 = 60, NOT 120 / 4 = 30!)
  const apr = res.data.monthlySeries[3]!
  assert.equal(apr.reportingEstateCount, 1)
  assert.equal(apr.rainfallMm, 120)

  // Verify estate summary reportingStatus
  const s1 = res.data.estateSummaries.find((e) => e.estateCode === '5K01')!
  const s2 = res.data.estateSummaries.find((e) => e.estateCode === '5K02')!
  assert.equal(s1.reportingStatus, 'full')
  assert.equal(s2.reportingStatus, 'partial')
})

test('Rainfall Calculation: Semua Tahun produces 1 combined weighted series across active years', () => {
  const obs: RainfallDailyObservation[] = [
    // 2024: 2 reporting estates in Jan: 100 and 200
    makeObs('5K01', 'Pasewaran', 2024, 1, 1, 100),
    makeObs('5K02', 'Kaliselogiri', 2024, 1, 1, 200),
    // 2025: 1 reporting estate in Jan: 300
    makeObs('5K01', 'Pasewaran', 2025, 1, 1, 300),
  ]

  const res = computeRainfallDashboard({
    observations: obs,
    estates: [
      { estateCode: '5K01', estateName: 'Pasewaran' },
      { estateCode: '5K02', estateName: 'Kaliselogiri' },
    ],
    yearsLoaded: [2024, 2025],
    sheetNames: ['Curah Hujan 2024', 'Curah Hujan 2025'],
  })

  // Always 1 combined 12-month series (not split into 24 points)
  assert.equal(res.data.monthlySeries.length, 12)
  assert.equal(res.data.polarSeries.length, 12)
  // Weighted average across 3 reporting estate-months in Jan: (100 + 200 + 300) / 3 = 200
  assert.equal(res.data.monthlySeries[0]?.reportingEstateCount, 3)
  assert.equal(res.data.monthlySeries[0]?.rainfallMm, 200)

  // Max mode picks peak estate-month (300)
  const maxRes = computeRainfallDashboard({
    observations: obs,
    estates: [
      { estateCode: '5K01', estateName: 'Pasewaran' },
      { estateCode: '5K02', estateName: 'Kaliselogiri' },
    ],
    yearsLoaded: [2024, 2025],
    sheetNames: ['Curah Hujan 2024', 'Curah Hujan 2025'],
    query: { agregasi: 'max' },
  })
  assert.equal(maxRes.data.monthlySeries[0]?.rainfallMm, 300)
})

test('Rainfall Calculation: Schmidt-Ferguson Q% and all climate types A-H + N/A', () => {
  assert.equal(classifySchmidtFerguson(null).climateType, 'N/A')
  assert.equal(classifySchmidtFerguson(0).climateType, 'A')
  assert.equal(classifySchmidtFerguson(14.2).climateType, 'A')
  assert.equal(classifySchmidtFerguson(14.3).climateType, 'B')
  assert.equal(classifySchmidtFerguson(33.2).climateType, 'B')
  assert.equal(classifySchmidtFerguson(33.3).climateType, 'C')
  assert.equal(classifySchmidtFerguson(59.9).climateType, 'C')
  assert.equal(classifySchmidtFerguson(60).climateType, 'D')
  assert.equal(classifySchmidtFerguson(99.9).climateType, 'D')
  assert.equal(classifySchmidtFerguson(100).climateType, 'E')
  assert.equal(classifySchmidtFerguson(166.9).climateType, 'E')
  assert.equal(classifySchmidtFerguson(167).climateType, 'F')
  assert.equal(classifySchmidtFerguson(299.9).climateType, 'F')
  assert.equal(classifySchmidtFerguson(300).climateType, 'G')
  assert.equal(classifySchmidtFerguson(699.9).climateType, 'G')
  assert.equal(classifySchmidtFerguson(700).climateType, 'H')

  // End-to-end: 8 wet (>100), 2 humid (60..100), 2 dry (<60) => Q = (2 / 8) * 100 = 25% => Tipe B
  const obs: RainfallDailyObservation[] = []
  const monthlyVals = [200, 180, 150, 120, 110, 80, 60, 40, 30, 130, 160, 190]
  monthlyVals.forEach((val, idx) => {
    obs.push(makeObs('5K05', 'Kalikempit', 2025, idx + 1, 1, val))
  })
  const res = computeRainfallDashboard({
    observations: obs,
    estates: [{ estateCode: '5K05', estateName: 'Kalikempit' }],
    yearsLoaded: [2025],
    sheetNames: ['Curah Hujan 2025'],
  })
  assert.equal(res.data.climateMonthly.bulanBasah, 8)
  assert.equal(res.data.climateMonthly.bulanLembap, 2)
  assert.equal(res.data.climateMonthly.bulanKering, 2)
  assert.equal(res.data.climateMonthly.schmidtQ, 25)
  assert.equal(res.data.climateMonthly.climateType, 'B')
  assert.equal(res.data.kpi.climateType, 'B')
})

test('Rainfall Calculation: all 6 BMKG daily categories and Wet/Dry Streaks broken on null', () => {
  assert.equal(classifyDailyBmkg(0), 'kering')
  assert.equal(classifyDailyBmkg(0.5), 'ringan')
  assert.equal(classifyDailyBmkg(20), 'ringan')
  assert.equal(classifyDailyBmkg(20.1), 'sedang')
  assert.equal(classifyDailyBmkg(50), 'sedang')
  assert.equal(classifyDailyBmkg(50.1), 'lebat')
  assert.equal(classifyDailyBmkg(100), 'lebat')
  assert.equal(classifyDailyBmkg(100.1), 'sangat_lebat')
  assert.equal(classifyDailyBmkg(150), 'sangat_lebat')
  assert.equal(classifyDailyBmkg(150.1), 'ekstrem')

  // Streak broken on null:
  // wet: [10, 15, null, 5, 8, 12] => maxWetStreak = 3 (NOT 5!)
  // dry: [0, 0, 0, null, 0, 0] => maxDryStreak = 3 (NOT 5!)
  const streaks = computeStreaks([
    { rainfallMm: 10 },
    { rainfallMm: 15 },
    { rainfallMm: null },
    { rainfallMm: 5 },
    { rainfallMm: 8 },
    { rainfallMm: 12 },
    { rainfallMm: 0 },
    { rainfallMm: 0 },
    { rainfallMm: 0 },
    { rainfallMm: null },
    { rainfallMm: 0 },
    { rainfallMm: 0 },
  ])
  assert.equal(streaks.maxWetStreak, 3)
  assert.equal(streaks.maxDryStreak, 3)

  // Verify BMKG buckets & dailyBuckets streaks end-to-end
  const obs: RainfallDailyObservation[] = [
    makeObs('5K05', 'Kalikempit', 2025, 1, 1, 0),
    makeObs('5K05', 'Kalikempit', 2025, 1, 2, 10),
    makeObs('5K05', 'Kalikempit', 2025, 1, 3, 35),
    makeObs('5K05', 'Kalikempit', 2025, 1, 4, null), // breaks wet streak!
    makeObs('5K05', 'Kalikempit', 2025, 1, 5, 75),
    makeObs('5K05', 'Kalikempit', 2025, 1, 6, 120),
    makeObs('5K05', 'Kalikempit', 2025, 1, 7, 165),
  ]

  const res = computeRainfallDashboard({
    observations: obs,
    estates: [{ estateCode: '5K05', estateName: 'Kalikempit' }],
    yearsLoaded: [2025],
    sheetNames: ['Curah Hujan 2025'],
  })

  assert.equal(res.data.climateDailyBmkg.totalValidDays, 6)
  for (const cat of res.data.climateDailyBmkg.categories) {
    assert.equal(cat.days, 1, `Category ${cat.category} should have 1 day`)
  }
  const bucket = res.data.dailyBuckets['5K05|2025|1']!
  assert.ok(bucket)
  assert.equal(bucket.calendarDaysCount, 31)
  assert.equal(bucket.validDaysCount, 6)
  assert.equal(bucket.maxWetStreak, 3) // days 5,6,7 (broken at day 4 null)
  assert.equal(bucket.maxDryStreak, 1) // day 1
  assert.equal(bucket.maxDailyMm, 165)
  assert.equal(bucket.maxDailyDay, 7)
})

test('Rainfall Calculation: multi-month extremeMonths (>150, fallback >100, fallback Tidak ada)', () => {
  // Case 1: Multiple months > 150 mm
  const obsExtreme = [
    makeObs('5K01', 'Pasewaran', 2025, 1, 10, 160),
    makeObs('5K01', 'Pasewaran', 2025, 2, 12, 180),
    makeObs('5K01', 'Pasewaran', 2025, 3, 5, 155),
    makeObs('5K01', 'Pasewaran', 2025, 4, 5, 90),
  ]
  const res1 = computeRainfallDashboard({
    observations: obsExtreme,
    estates: [{ estateCode: '5K01', estateName: 'Pasewaran' }],
    yearsLoaded: [2025],
    sheetNames: ['Curah Hujan 2025'],
  })
  assert.equal(res1.data.highlights.extremeMonths.thresholdMm, 150)
  assert.equal(res1.data.highlights.extremeMonths.months.length, 3)
  assert.equal(res1.data.highlights.extremeMonths.labelList, 'Januari, Februari, Maret')

  // Case 2: None > 150, fallback to > 100
  const obs100 = [
    makeObs('5K01', 'Pasewaran', 2025, 1, 10, 115),
    makeObs('5K01', 'Pasewaran', 2025, 11, 8, 130),
    makeObs('5K01', 'Pasewaran', 2025, 6, 3, 40),
  ]
  const res2 = computeRainfallDashboard({
    observations: obs100,
    estates: [{ estateCode: '5K01', estateName: 'Pasewaran' }],
    yearsLoaded: [2025],
    sheetNames: ['Curah Hujan 2025'],
  })
  assert.equal(res2.data.highlights.extremeMonths.thresholdMm, 100)
  assert.equal(res2.data.highlights.extremeMonths.labelList, 'Januari, November')

  // Case 3: None > 100 => null / Tidak ada
  const obsMild = [makeObs('5K01', 'Pasewaran', 2025, 5, 1, 45)]
  const res3 = computeRainfallDashboard({
    observations: obsMild,
    estates: [{ estateCode: '5K01', estateName: 'Pasewaran' }],
    yearsLoaded: [2025],
    sheetNames: ['Curah Hujan 2025'],
  })
  assert.equal(res3.data.highlights.extremeMonths.thresholdMm, null)
  assert.deepEqual(res3.data.highlights.extremeMonths.months, [])
  assert.equal(res3.data.highlights.extremeMonths.labelList, 'Tidak ada')
})

test('Rainfall Calculation: single-estate filter keeps full regional quadrantEstates and availableEstates', () => {
  const estates = [
    { estateCode: '5K01', estateName: 'Pasewaran' },
    { estateCode: '5K05', estateName: 'Kalikempit' },
    { estateCode: '5K10', estateName: 'Jatirono' },
  ]
  const obs: RainfallDailyObservation[] = [
    makeObs('5K01', 'Pasewaran', 2025, 1, 1, 100),
    makeObs('5K05', 'Kalikempit', 2025, 1, 1, 250),
    makeObs('5K10', 'Jatirono', 2025, 1, 1, 180),
  ]

  const res = computeRainfallDashboard({
    observations: obs,
    estates,
    yearsLoaded: [2025],
    sheetNames: ['Curah Hujan 2025'],
    query: { kebun: '5K05' },
  })

  // Filtered views show ONLY Kalikempit
  assert.equal(res.data.estateSummaries.length, 1)
  assert.equal(res.data.estateSummaries[0]?.estateCode, '5K05')
  assert.equal(res.data.kpi.totalOrAvgRainfallMm, 250)
  assert.deepEqual(Object.keys(res.data.dailyBuckets), ['5K05|2025|1'])

  // Context views STILL return all 3 regional reporting estates for Quadrant & filter dropdown
  assert.equal(res.data.quadrantEstates.length, 3)
  assert.equal(res.meta.availableEstates.length, 3)
})

test('Rainfall Calculation: BMKG_CATEGORY_META labels are clean UTF-8 with en-dashes and zero "?" artifacts', () => {
  const expectedLabels = [
    'Kering (0 mm)',
    'Ringan (0,1–20 mm)',
    'Sedang (20,1–50 mm)',
    'Lebat (50,1–100 mm)',
    'Sangat Lebat (100,1–150 mm)',
    'Ekstrem (>150 mm)',
  ]

  assert.equal(BMKG_CATEGORY_META.length, 6)
  BMKG_CATEGORY_META.forEach((meta, idx) => {
    assert.equal(meta.label.includes('?'), false, `Label "${meta.label}" must not contain "?"`)
    assert.equal(meta.label, expectedLabels[idx])
  })
})

test('Rainfall Calculation: estateSummaries retains all-zero and blank estates while regional averages and quadrant exclude them', () => {
  const estates = [
    { estateCode: '5K01', estateName: 'Pasewaran' },
    { estateCode: '5K02', estateName: 'Kaliselogiri' },
    { estateCode: '5K03', estateName: 'Sungai Lembu' },
    { estateCode: '5K04', estateName: 'Sumber Jambe' },
  ]

  const obs: RainfallDailyObservation[] = []
  // 5K02 active full (higher total)
  for (let m = 1; m <= 12; m++) {
    obs.push(makeObs('5K02', 'Kaliselogiri', 2025, m, 1, 150))
  }
  // 5K01 active partial (lower total)
  for (let m = 1; m <= 3; m++) {
    obs.push(makeObs('5K01', 'Pasewaran', 2025, m, 1, 100))
  }
  // 5K03 all-zero
  obs.push(makeObs('5K03', 'Sungai Lembu', 2025, 1, 1, 0))
  // 5K04 blank (no non-null observations)

  const res = computeRainfallDashboard({
    observations: obs,
    estates,
    yearsLoaded: [2025],
    sheetNames: ['Curah Hujan 2025'],
  })

  // estateSummaries includes ALL 4 estates in deterministic order:
  // Active reporting by totalRainfallMm desc (5K02=1800, 5K01=300), then all-zero (5K03), then blank (5K04)
  assert.deepEqual(
    res.data.estateSummaries.map((e) => [e.estateCode, e.reportingStatus]),
    [
      ['5K02', 'full'],
      ['5K01', 'partial'],
      ['5K03', 'all-zero'],
      ['5K04', 'blank'],
    ],
  )

  // quadrantEstates and KPI reportingEstatesCount EXCLUDE all-zero & blank
  assert.deepEqual(
    res.data.quadrantEstates.map((e) => e.estateCode),
    ['5K02', '5K01'],
  )
  assert.equal(res.data.kpi.reportingEstatesCount, 2)
  assert.equal(res.data.kpi.totalEstatesCount, 4)

  // Jan regional average divides by 2 active estates: (150 + 100) / 2 = 125
  assert.equal(res.data.monthlySeries[0]?.reportingEstateCount, 2)
  assert.equal(res.data.monthlySeries[0]?.rainfallMm, 125)

  // Alerts never trigger for blank/all-zero estates
  assert.equal(
    res.data.alerts.some((a) => a.estateCode === '5K03' || a.estateCode === '5K04'),
    false,
  )
})
