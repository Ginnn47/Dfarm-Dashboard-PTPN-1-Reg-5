import {
  GULPA_ESTATE_SHORT,
  GULPA_NORMATIVE_YIELD,
  type GulpaDataset,
  type GulpaEstate,
} from '../../../shared/api/gulpa.ts'

export const GULPA_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'] as const
export const GULPA_FULL_MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'] as const

export type GulpaMatrixLayer = 'monthly' | 'daily'
export type GulpaMonthlyMetric = 'achievement' | 'cukai' | 'gap' | 'yield'
export type GulpaDailyMetric = 'yield' | 'cukai' | 'petani'
export type GulpaMatrixSort = 'default' | 'deficit' | 'volume'
export type GulpaEstatePattern = 'Harian' | 'Berkala'

export interface GulpaScopeSummary {
  cukai: number
  petani: number
  bruto: number
  cukaiShare: number
  petaniShare: number
  rkap: number
  gap: number
  achievement: number | null
  y24: number
  yoy: number | null
  hokPenderes: number
  pohonSum: number
  avgPenderes: number
  avgPohon: number
  hanca: number | null
  yieldPerTree: number | null
  outputPerPenderes: number | null
  normativeCukai: number
  normativeGap: number
  dapur: number
  tmDideres: number
  tmTotal: number
  tbmTrees: number
}

export interface GulpaMonthlyPoint {
  key: number
  month: number
  label: string
  fullLabel: string
  cukai: number
  petani: number
  bruto: number
  rkap: number
  gap: number
  achievement: number | null
  hokPenderes: number
  pohon: number
  hanca: number | null
  yieldPerTree: number | null
  notes: string[]
  hasHolidayEvent: boolean
}

export type GulpaTrendPoint = GulpaMonthlyPoint

export interface GulpaEstateCard {
  estate: GulpaEstate
  shortName: string
  pattern: GulpaEstatePattern
  cukai: number
  petani: number
  bruto: number
  cukaiShare: number
  rkap: number
  gap: number
  achievement: number | null
  y24: number
  yoy: number | null
  hokPenderes: number
  pohonSum: number
  avgPenderes: number
  avgPohon: number
  hanca: number | null
  yieldPerTree: number | null
  outputPerPenderes: number | null
  normativeGap: number
  dapur: number
  activeDays: number
  latestDate: string | null
  isLagged: boolean
  monthlySeries: number[]
  diagnosis: string
}

export type GulpaAchievementTier = 'over' | 'near' | 'mid' | 'low' | 'very-low' | 'unplanned' | 'empty'

export interface GulpaMonthlyMatrixCell {
  estate: GulpaEstate
  month: number
  cukai: number
  petani: number
  rkap: number
  gap: number
  achievement: number | null
  penderes: number
  pohon: number
  yieldPerTree: number | null
  tier: GulpaAchievementTier
  notes: string[]
}

export type GulpaDailyStatus = 'compliant' | 'near' | 'low' | 'periodic' | 'missing' | 'zero'

export interface GulpaDailyMatrixCell {
  estate: GulpaEstate
  month: number
  day: number
  date: string
  penderes: number
  pohon: number
  cukai: number
  petani: number
  yieldPerTree: number | null
  note: string | null
  status: GulpaDailyStatus
}

export interface GulpaDailyRowTotal {
  cukai: number
  petani: number
  pohon: number
  penderes: number
  activeDays: number
  yieldPerTree: number | null
  normativeGap: number
}

export function gulpaFormat(value: number | null | undefined, digits = 0): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return value.toLocaleString('id-ID', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

export function gulpaCompactKg(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—'
  const abs = Math.abs(value)
  if (abs >= 1000) return `${gulpaFormat(value / 1000, abs >= 100_000 ? 1 : 1)} t`
  return `${gulpaFormat(value, 0)} Kg`
}

export function gulpaCompactShort(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—'
  const abs = Math.abs(value)
  if (abs >= 1000) return `${gulpaFormat(value / 1000, 1)}t`
  return gulpaFormat(value, 0)
}

export function gulpaPercent(value: number | null | undefined, digits = 1): string {
  return value == null || !Number.isFinite(value) ? '—' : `${gulpaFormat(value, digits)}%`
}

export function gulpaSigned(value: number | null | undefined, digits = 0): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return `${value > 0 ? '+' : ''}${gulpaFormat(value, digits)}`
}

export function gulpaDateLabel(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—'
  const [y, m, d] = iso.split('-').map(Number)
  return `${d} ${GULPA_MONTHS[(m ?? 1) - 1] ?? ''} ${y}`
}

export function gulpaAchievementTier(cukai: number, rkap: number): GulpaAchievementTier {
  if (rkap <= 0) return cukai > 0 ? 'unplanned' : 'empty'
  const pct = (cukai / rkap) * 100
  if (pct >= 100) return 'over'
  if (pct >= 85) return 'near'
  if (pct >= 65) return 'mid'
  if (pct >= 45) return 'low'
  return 'very-low'
}

function estatePattern(activeDays: number, maxRegionalDays: number): GulpaEstatePattern {
  if (maxRegionalDays <= 0) return 'Harian'
  return activeDays < maxRegionalDays * 0.45 ? 'Berkala' : 'Harian'
}

export function buildGulpaEstateCards(dataset: GulpaDataset): GulpaEstateCard[] {
  const latestTs = dataset.latestInputDate ? Date.parse(dataset.latestInputDate) : null
  const activeDayCounts = new Map<GulpaEstate, number>()
  const latestDateByEstate = new Map<GulpaEstate, string>()

  for (const r of dataset.records) {
    if (r.penderes > 0 || r.pohon > 0 || r.cukai > 0 || r.petani > 0) {
      activeDayCounts.set(r.estate, (activeDayCounts.get(r.estate) ?? 0) + 1)
      const prev = latestDateByEstate.get(r.estate)
      if (!prev || r.date > prev) latestDateByEstate.set(r.estate, r.date)
    }
  }
  const maxDays = Math.max(1, ...activeDayCounts.values())

  return dataset.estates.map((estate) => {
    const recs = dataset.records.filter(r => r.estate === estate)
    const profile = dataset.profiles.find(p => p.estate === estate)
    const rkap = dataset.rkapMonthly.filter(r => r.estate === estate).reduce((s, r) => s + r.rkap, 0)

    let cukai = 0
    let petani = 0
    let hokPenderes = 0
    let pohonSum = 0
    const monthlySeries = Array<number>(12).fill(0)

    for (const r of recs) {
      cukai += r.cukai
      petani += r.petani
      hokPenderes += r.penderes
      pohonSum += r.pohon
      monthlySeries[r.month - 1]! += r.cukai
    }

    const bruto = cukai + petani
    const cukaiShare = bruto > 0 ? (cukai / bruto) * 100 : 0
    const gap = cukai - rkap
    const achievement = rkap > 0 ? (cukai / rkap) * 100 : null
    const y24 = profile?.realisasi2024 ?? 0
    const yoy = y24 > 0 ? ((cukai - y24) / y24) * 100 : null
    const activeDays = activeDayCounts.get(estate) ?? 0
    const avgPenderes = activeDays > 0 ? hokPenderes / activeDays : 0
    const avgPohon = activeDays > 0 ? pohonSum / activeDays : 0
    const hanca = hokPenderes > 0 ? pohonSum / hokPenderes : null
    const yieldPerTree = pohonSum > 0 ? cukai / pohonSum : null
    const outputPerPenderes = hokPenderes > 0 ? bruto / hokPenderes : null
    const normativeGap = cukai - pohonSum * GULPA_NORMATIVE_YIELD
    const pattern = estatePattern(activeDays, maxDays)
    const latestDate = latestDateByEstate.get(estate) ?? null
    const lagDays = latestTs && latestDate ? Math.round((latestTs - Date.parse(latestDate)) / 86_400_000) : 0
    const isLagged = pattern === 'Harian' && lagDays >= 2

    // Concise factual auto-diagnosis tailored to Gulpa operations
    const diagParts: string[] = []
    if (achievement == null) diagParts.push('Produksi aktif di luar target RKAP')
    else if (achievement >= 150) diagParts.push(`Lampaui RKAP ${gulpaPercent(achievement, 0)}`)
    else if (achievement < 70) diagParts.push(`Defisit ${gulpaPercent(achievement - 100, 1)} vs RKAP`)
    else diagParts.push(`Capaian ${gulpaPercent(achievement, 1)}`)

    if (pattern === 'Berkala') diagParts.push(`pola setor berkala (${activeDays} hr)`)
    else if (yieldPerTree != null && yieldPerTree < GULPA_NORMATIVE_YIELD - 0.005) {
      diagParts.push(`yield ${gulpaFormat(yieldPerTree, 3)} (< 0,15)`)
    } else if (yieldPerTree != null && yieldPerTree >= 0.2) {
      diagParts.push(`yield tinggi ${gulpaFormat(yieldPerTree, 3)} Kg/ph`)
    } else {
      diagParts.push('patuh standar 0,15')
    }

    if (isLagged && latestDate) diagParts.push(`putus lapor >${gulpaDateLabel(latestDate)}`)
    else if ((profile?.tbmTrees ?? 0) > 0) diagParts.push(`${gulpaFormat(profile!.tbmTrees, 0)} ph TBM`)
    else if (outputPerPenderes != null && outputPerPenderes >= 24) diagParts.push(`output ${gulpaFormat(outputPerPenderes, 1)} Kg/org`)

    return {
      estate,
      shortName: GULPA_ESTATE_SHORT[estate] ?? estate,
      pattern,
      cukai,
      petani,
      bruto,
      cukaiShare,
      rkap,
      gap,
      achievement,
      y24,
      yoy,
      hokPenderes,
      pohonSum,
      avgPenderes,
      avgPohon,
      hanca,
      yieldPerTree,
      outputPerPenderes,
      normativeGap,
      dapur: profile?.dapur ?? 0,
      activeDays,
      latestDate,
      isLagged,
      monthlySeries,
      diagnosis: diagParts.join(' · '),
    }
  }).sort((a, b) => b.cukai - a.cukai)
}

export function summarizeGulpaScope(dataset: GulpaDataset, selectedEstate: GulpaEstate | null): GulpaScopeSummary {
  const cards = buildGulpaEstateCards(dataset)
  const scopedCards = selectedEstate ? cards.filter(c => c.estate === selectedEstate) : cards
  const scopedProfiles = selectedEstate ? dataset.profiles.filter(p => p.estate === selectedEstate) : dataset.profiles

  const cukai = scopedCards.reduce((s, c) => s + c.cukai, 0)
  const petani = scopedCards.reduce((s, c) => s + c.petani, 0)
  const bruto = cukai + petani
  const rkap = scopedCards.reduce((s, c) => s + c.rkap, 0)
  const y24 = scopedCards.reduce((s, c) => s + c.y24, 0)
  const hokPenderes = scopedCards.reduce((s, c) => s + c.hokPenderes, 0)
  const pohonSum = scopedCards.reduce((s, c) => s + c.pohonSum, 0)
  const avgPenderes = scopedCards.reduce((s, c) => s + c.avgPenderes, 0)
  const avgPohon = scopedCards.reduce((s, c) => s + c.avgPohon, 0)
  const dapur = scopedProfiles.reduce((s, p) => s + p.dapur, 0)
  const tmDideres = scopedProfiles.reduce((s, p) => s + p.tmDideres, 0)
  const tmTotal = scopedProfiles.reduce((s, p) => s + p.tmDideres + p.tmDibuahkan + p.tmNonProd, 0)
  const tbmTrees = scopedProfiles.reduce((s, p) => s + p.tbmTrees, 0)
  const normativeCukai = pohonSum * GULPA_NORMATIVE_YIELD

  return {
    cukai,
    petani,
    bruto,
    cukaiShare: bruto > 0 ? (cukai / bruto) * 100 : 0,
    petaniShare: bruto > 0 ? (petani / bruto) * 100 : 0,
    rkap,
    gap: cukai - rkap,
    achievement: rkap > 0 ? (cukai / rkap) * 100 : null,
    y24,
    yoy: y24 > 0 ? ((cukai - y24) / y24) * 100 : null,
    hokPenderes,
    pohonSum,
    avgPenderes,
    avgPohon,
    hanca: hokPenderes > 0 ? pohonSum / hokPenderes : null,
    yieldPerTree: pohonSum > 0 ? cukai / pohonSum : null,
    outputPerPenderes: hokPenderes > 0 ? bruto / hokPenderes : null,
    normativeCukai,
    normativeGap: cukai - normativeCukai,
    dapur,
    tmDideres,
    tmTotal,
    tbmTrees,
  }
}

export function buildGulpaMonthlyTrend(dataset: GulpaDataset, selectedEstate: GulpaEstate | null): GulpaMonthlyPoint[] {
  return GULPA_MONTHS.map((label, idx) => {
    const month = idx + 1
    const recs = dataset.records.filter(r => r.month === month && (!selectedEstate || r.estate === selectedEstate))
    const rkap = dataset.rkapMonthly
      .filter(r => r.month === month && (!selectedEstate || r.estate === selectedEstate))
      .reduce((s, r) => s + r.rkap, 0)

    let cukai = 0
    let petani = 0
    let hokPenderes = 0
    let pohon = 0
    const noteSet = new Set<string>()

    for (const r of recs) {
      cukai += r.cukai
      petani += r.petani
      hokPenderes += r.penderes
      pohon += r.pohon
      if (r.note) noteSet.add(r.note)
    }

    const notes = [...noteSet]
    const bruto = cukai + petani
    return {
      key: month,
      month,
      label,
      fullLabel: GULPA_FULL_MONTHS[idx]!,
      cukai,
      petani,
      bruto,
      rkap,
      gap: cukai - rkap,
      achievement: rkap > 0 ? (cukai / rkap) * 100 : null,
      hokPenderes,
      pohon,
      hanca: hokPenderes > 0 ? pohon / hokPenderes : null,
      yieldPerTree: pohon > 0 ? cukai / pohon : null,
      notes,
      hasHolidayEvent: notes.some(n => /bebas\s*cukai|idul|lebaran|raya/i.test(n)),
    }
  })
}

export function buildGulpaDailyTrend(
  dataset: GulpaDataset,
  month: number,
  selectedEstate: GulpaEstate | null,
): GulpaTrendPoint[] {
  const daysInMonth = new Date(dataset.reportingYear, month, 0).getDate()
  const monthRecs = dataset.records.filter(r => r.month === month && (!selectedEstate || r.estate === selectedEstate))
  const rkapRows = dataset.rkapMonthly.filter(r => r.month === month && (!selectedEstate || r.estate === selectedEstate))
  const dailyRkap = rkapRows.reduce((s, r) => s + (r.effectiveDays > 0 ? r.rkap / r.effectiveDays : 0), 0)

  let latestActiveDay = 0
  for (const r of monthRecs) {
    if ((r.penderes > 0 || r.pohon > 0 || r.cukai > 0 || r.petani > 0) && r.day > latestActiveDay) {
      latestActiveDay = r.day
    }
  }
  const displayDays = latestActiveDay > 0 ? latestActiveDay : daysInMonth
  const mShort = GULPA_MONTHS[month - 1] ?? ''

  return Array.from({ length: displayDays }, (_, idx) => {
    const day = idx + 1
    const dayRecs = monthRecs.filter(r => r.day === day)
    let cukai = 0
    let petani = 0
    let hokPenderes = 0
    let pohon = 0
    const noteSet = new Set<string>()
    for (const r of dayRecs) {
      cukai += r.cukai
      petani += r.petani
      hokPenderes += r.penderes
      pohon += r.pohon
      if (r.note) noteSet.add(r.note)
    }
    const notes = [...noteSet]
    const bruto = cukai + petani
    const rkap = Math.round(dailyRkap * 100) / 100
    return {
      key: day,
      month,
      label: String(day),
      fullLabel: `${day} ${mShort} ${dataset.reportingYear}`,
      cukai,
      petani,
      bruto,
      rkap,
      gap: cukai - rkap,
      achievement: rkap > 0 ? (cukai / rkap) * 100 : null,
      hokPenderes,
      pohon,
      hanca: hokPenderes > 0 ? pohon / hokPenderes : null,
      yieldPerTree: pohon > 0 ? cukai / pohon : null,
      notes,
      hasHolidayEvent: notes.some(n => /bebas\s*cukai|idul|lebaran|raya/i.test(n)),
    }
  })
}

export function buildGulpaMonthlyMatrix(dataset: GulpaDataset) {
  const cells = new Map<string, GulpaMonthlyMatrixCell>()
  const monthTotals = new Map<number, { cukai: number; petani: number; rkap: number; pohon: number; penderes: number; achievement: number | null }>()

  for (let m = 1; m <= 12; m++) {
    let mCukai = 0
    let mPetani = 0
    let mRkap = 0
    let mPohon = 0
    let mPend = 0

    for (const estate of dataset.estates) {
      const recs = dataset.records.filter(r => r.month === m && r.estate === estate)
      const rkap = dataset.rkapMonthly.find(r => r.month === m && r.estate === estate)?.rkap ?? 0
      let cukai = 0
      let petani = 0
      let penderes = 0
      let pohon = 0
      const noteSet = new Set<string>()
      for (const r of recs) {
        cukai += r.cukai
        petani += r.petani
        penderes += r.penderes
        pohon += r.pohon
        if (r.note) noteSet.add(r.note)
      }
      mCukai += cukai
      mPetani += petani
      mRkap += rkap
      mPohon += pohon
      mPend += penderes

      cells.set(`${estate}:${m}`, {
        estate,
        month: m,
        cukai,
        petani,
        rkap,
        gap: cukai - rkap,
        achievement: rkap > 0 ? (cukai / rkap) * 100 : null,
        penderes,
        pohon,
        yieldPerTree: pohon > 0 ? cukai / pohon : null,
        tier: gulpaAchievementTier(cukai, rkap),
        notes: [...noteSet],
      })
    }

    monthTotals.set(m, {
      cukai: mCukai,
      petani: mPetani,
      rkap: mRkap,
      pohon: mPohon,
      penderes: mPend,
      achievement: mRkap > 0 ? (mCukai / mRkap) * 100 : null,
    })
  }

  return { cells, monthTotals }
}

export function buildGulpaDailyMatrix(dataset: GulpaDataset, month: number, cardsByEstate: Map<GulpaEstate, GulpaEstateCard>) {
  const monthRecs = dataset.records.filter(r => r.month === month)
  const daysInMonth = new Date(dataset.reportingYear, month, 0).getDate()

  // Show up to latest populated day in this month so ongoing months (e.g. Dec s.d. 27) don't clutter with future blank days
  let latestActiveDay = 0
  const lastDayByEstate = new Map<GulpaEstate, number>()
  const recByKey = new Map<string, typeof monthRecs[number]>()

  for (const r of monthRecs) {
    recByKey.set(`${r.estate}:${r.day}`, r)
    if (r.penderes > 0 || r.pohon > 0 || r.cukai > 0 || r.petani > 0) {
      if (r.day > latestActiveDay) latestActiveDay = r.day
      const prev = lastDayByEstate.get(r.estate) ?? 0
      if (r.day > prev) lastDayByEstate.set(r.estate, r.day)
    }
  }

  const displayDays = latestActiveDay > 0 ? latestActiveDay : daysInMonth
  const days = Array.from({ length: displayDays }, (_, i) => i + 1)
  const cells = new Map<string, GulpaDailyMatrixCell>()
  const rowTotals = new Map<GulpaEstate, GulpaDailyRowTotal>()
  const dayTotals = new Map<number, { cukai: number; petani: number; penderes: number; pohon: number }>()

  for (const d of days) dayTotals.set(d, { cukai: 0, petani: 0, penderes: 0, pohon: 0 })

  for (const estate of dataset.estates) {
    const pattern = cardsByEstate.get(estate)?.pattern ?? 'Harian'
    const estateLastDay = lastDayByEstate.get(estate) ?? 0
    let tCukai = 0
    let tPetani = 0
    let tPohon = 0
    let tPend = 0
    let activeDays = 0

    for (const day of days) {
      const rec = recByKey.get(`${estate}:${day}`)
      const penderes = rec?.penderes ?? 0
      const pohon = rec?.pohon ?? 0
      const cukai = rec?.cukai ?? 0
      const petani = rec?.petani ?? 0
      const note = rec?.note ?? null
      const yieldPerTree = pohon > 0 ? cukai / pohon : null
      const hasActivity = cukai > 0 || petani > 0 || penderes > 0 || pohon > 0

      let status: GulpaDailyStatus = 'zero'
      if (hasActivity) {
        activeDays++
        if (pattern === 'Berkala') status = 'periodic'
        else if (yieldPerTree != null && yieldPerTree >= GULPA_NORMATIVE_YIELD - 0.002) status = 'compliant'
        else if (yieldPerTree != null && yieldPerTree >= 0.13) status = 'near'
        else status = 'low'
      } else if (pattern === 'Harian' && estateLastDay > 0 && day > estateLastDay && displayDays - estateLastDay >= 2) {
        status = 'missing'
      }

      tCukai += cukai
      tPetani += petani
      tPohon += pohon
      tPend += penderes
      const dt = dayTotals.get(day)!
      dt.cukai += cukai
      dt.petani += petani
      dt.penderes += penderes
      dt.pohon += pohon

      cells.set(`${estate}:${day}`, {
        estate,
        month,
        day,
        date: rec?.date ?? `${dataset.reportingYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        penderes,
        pohon,
        cukai,
        petani,
        yieldPerTree,
        note,
        status,
      })
    }

    rowTotals.set(estate, {
      cukai: tCukai,
      petani: tPetani,
      pohon: tPohon,
      penderes: tPend,
      activeDays,
      yieldPerTree: tPohon > 0 ? tCukai / tPohon : null,
      normativeGap: tCukai - tPohon * GULPA_NORMATIVE_YIELD,
    })
  }

  return { days, displayDays, daysInMonth, cells, rowTotals, dayTotals }
}

export function sortGulpaEstates(
  cards: GulpaEstateCard[],
  sortBy: GulpaMatrixSort,
): GulpaEstateCard[] {
  const list = [...cards]
  if (sortBy === 'deficit') {
    return list.sort((a, b) => a.gap - b.gap)
  }
  if (sortBy === 'volume') {
    return list.sort((a, b) => b.cukai - a.cukai)
  }
  return list
}
