import {
  REGIONAL5_RAINFALL_ESTATES,
  classifyDailyBmkg,
  daysInCalendarMonth,
} from '../../../shared/rainfall/mapper.ts'
import type { RainfallDailyObservation, RainfallLocalDataset } from './types.ts'

interface EstateRainProfile {
  estateCode: string
  baseFactor: number
  wetThreshold: number
  months2024: number
  months2025: number
  allZero2025?: boolean
  extremeDays?: Array<{ year: number; month: number; day: number; mm: number }>
  dashDays?: Array<{ year: number; month: number; day: number }>
}

const MONTHLY_SEASONALITY: readonly number[] = [
  1.45,
  1.35,
  1.15,
  0.85,
  0.55,
  0.32,
  0.18,
  0.15,
  0.22,
  0.58,
  1.05,
  1.38,
] as const

const ACTIVE_PROFILES: readonly EstateRainProfile[] = [
  {
    estateCode: '5K27',
    baseFactor: 1.32,
    wetThreshold: 0.44,
    months2024: 12,
    months2025: 12,
    dashDays: [
      { year: 2025, month: 10, day: 4 },
      { year: 2025, month: 10, day: 11 },
      { year: 2025, month: 11, day: 2 },
    ],
  },
  {
    estateCode: '5K31',
    baseFactor: 1.18,
    wetThreshold: 0.46,
    months2024: 12,
    months2025: 12,
    dashDays: [
      { year: 2025, month: 10, day: 9 },
      { year: 2025, month: 11, day: 6 },
    ],
  },
  {
    estateCode: '5K15',
    baseFactor: 1.26,
    wetThreshold: 0.45,
    months2024: 12,
    months2025: 12,
    extremeDays: [
      { year: 2024, month: 1, day: 18, mm: 164.5 },
      { year: 2025, month: 1, day: 14, mm: 172.0 },
      { year: 2025, month: 2, day: 9, mm: 158.5 },
    ],
  },
  {
    estateCode: '5K16',
    baseFactor: 1.15,
    wetThreshold: 0.48,
    months2024: 12,
    months2025: 12,
    extremeDays: [
      { year: 2024, month: 2, day: 21, mm: 156.0 },
      { year: 2025, month: 3, day: 12, mm: 161.2 },
    ],
  },
  {
    estateCode: '5K06',
    baseFactor: 1.22,
    wetThreshold: 0.45,
    months2024: 12,
    months2025: 12,
  },
  {
    estateCode: '5K09',
    baseFactor: 1.12,
    wetThreshold: 0.47,
    months2024: 12,
    months2025: 12,
  },
  {
    estateCode: '5K08',
    baseFactor: 0.94,
    wetThreshold: 0.52,
    months2024: 12,
    months2025: 12,
  },
  {
    estateCode: '5K07',
    baseFactor: 0.88,
    wetThreshold: 0.55,
    months2024: 12,
    months2025: 12,
  },
  {
    estateCode: '5K28',
    baseFactor: 0.96,
    wetThreshold: 0.50,
    months2024: 8,
    months2025: 7,
  },
  {
    estateCode: '5K01',
    baseFactor: 0.72,
    wetThreshold: 0.58,
    months2024: 12,
    months2025: 12,
    allZero2025: true,
  },
] as const

function deterministicHash(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453
  return x - Math.floor(x)
}

export function createMockRainfallDataset(): RainfallLocalDataset {
  const estates = REGIONAL5_RAINFALL_ESTATES.map(({ estateCode, estateName }) => ({
    estateCode,
    estateName,
  }))
  const estateNameMap = new Map(estates.map((e) => [e.estateCode, e.estateName]))
  const observations: RainfallDailyObservation[] = []
  let dashNormalizedCount = 0

  const years = [2024, 2025]

  for (const year of years) {
    for (let pIdx = 0; pIdx < ACTIVE_PROFILES.length; pIdx++) {
      const profile = ACTIVE_PROFILES[pIdx]!
      const estateName = estateNameMap.get(profile.estateCode) ?? profile.estateCode
      const maxMonth = year === 2024 ? profile.months2024 : profile.months2025

      for (let month = 1; month <= maxMonth; month++) {
        const totalDays = daysInCalendarMonth(year, month)
        const seasonal = MONTHLY_SEASONALITY[month - 1]!
        const mmStr = String(month).padStart(2, '0')

        for (let day = 1; day <= totalDays; day++) {
          const ddStr = String(day).padStart(2, '0')
          const dateIso = `${year}-${mmStr}-${ddStr}`

          const isDash = profile.dashDays?.some(
            (d) => d.year === year && d.month === month && d.day === day,
          )
          if (isDash) {
            dashNormalizedCount++
            observations.push({
              year,
              month,
              day,
              dateIso,
              estateCode: profile.estateCode,
              estateName,
              rainfallMm: 0,
              isRainyDay: false,
              bmkgCategory: 'kering',
              rawStatus: 'dash',
            })
            continue
          }

          if (year === 2025 && profile.allZero2025) {
            observations.push({
              year,
              month,
              day,
              dateIso,
              estateCode: profile.estateCode,
              estateName,
              rainfallMm: 0,
              isRainyDay: false,
              bmkgCategory: 'kering',
              rawStatus: 'valid',
            })
            continue
          }

          const extreme = profile.extremeDays?.find(
            (e) => e.year === year && e.month === month && e.day === day,
          )
          if (extreme) {
            observations.push({
              year,
              month,
              day,
              dateIso,
              estateCode: profile.estateCode,
              estateName,
              rainfallMm: extreme.mm,
              isRainyDay: true,
              bmkgCategory: classifyDailyBmkg(extreme.mm),
              rawStatus: 'valid',
            })
            continue
          }

          const seed = year * 10000 + (pIdx + 1) * 500 + month * 37 + day
          const roll = deterministicHash(seed)
          const rainProbability = Math.min(0.75, Math.max(0.08, seasonal * (1 - profile.wetThreshold + 0.12)))

          let rainfallMm = 0
          if (roll < rainProbability) {
            const intensityRoll = deterministicHash(seed + 997)
            let rawMm: number
            if (intensityRoll > 0.96 && seasonal >= 1.0) {
              rawMm = 102 + intensityRoll * 38
            } else if (intensityRoll > 0.80) {
              rawMm = 52 + (intensityRoll - 0.80) * 210
            } else if (intensityRoll > 0.45) {
              rawMm = 21 + (intensityRoll - 0.45) * 80
            } else {
              rawMm = 2 + intensityRoll * 38
            }
            rainfallMm = Math.round(rawMm * profile.baseFactor * Math.max(0.55, seasonal) * 10) / 10
          }

          observations.push({
            year,
            month,
            day,
            dateIso,
            estateCode: profile.estateCode,
            estateName,
            rainfallMm,
            isRainyDay: rainfallMm > 0,
            bmkgCategory: classifyDailyBmkg(rainfallMm),
            rawStatus: 'valid',
          })
        }
      }
    }
  }

  return {
    schemaVersion: '1.0',
    metadata: {
      source: 'development-baseline',
      label: 'Data Contoh Lokal (Development Baseline)',
      fileNames: ['Baseline Curah Hujan Regional 5 (2024–2025)'],
      updatedAt: '2025-12-31T00:00:00.000Z',
    },
    yearsLoaded: [2024, 2025],
    sheetNames: ['Curah Hujan 2024 (Baseline)', 'Curah Hujan 2025 (Baseline)'],
    estates,
    observations,
    qualityDiagnostics: {
      dashNormalizedCount,
      invalidDateSkippedCount: 0,
      invalidValueCount: 0,
      warnings: [],
    },
  }
}
