import { computed, ref, watch } from 'vue'
import type {
  RainfallAggregationMode,
  RainfallDailyMonthBucket,
  RainfallDashboardMeta,
  RainfallDashboardPayload,
  RainfallDashboardQuery,
} from '../../shared/api/rainfall.ts'
import type { RainfallDashboardV2Success } from '../../shared/api/rainfallV2.ts'
import { buildRainfallDailyExtremeAlerts, sortRainfallDashboardAlerts } from '../../shared/rainfall/alerts.ts'
import { BMKG_CATEGORY_META, computeRainfallDashboard, summarizeRainfallEstatesByPeriod } from '../../shared/rainfall/calculator.ts'
import { useDataSource } from './useDataSource.ts'
import { useRainfallStore } from '../data/rainfall/rainfallStore.ts'

const BMKG_LABEL_MAP = new Map(BMKG_CATEGORY_META.map((item) => [item.category, item.label]))

function presentV2Dashboard(response: RainfallDashboardV2Success): RainfallDashboardPayload {
  const { monthly, daily } = response.data
  const peaks = new Map(daily.estatePeaks.map((peak) => [`${peak.estateCode}|${peak.year}`, peak]))
  const withDailyPeak = (summary: typeof monthly.estateSummaries[number]) => {
    const peak = peaks.get(`${summary.estateCode}|${summary.year}`)
    return {
      ...summary,
      // Legacy presentation components still accept this shape. The v2 API itself
      // keeps unavailable daily values out of the monthly contract.
      maxDailyMm: peak?.maxDailyMm ?? 0,
      maxDailyDateIso: peak?.maxDailyDateIso ?? null,
      maxDailyBmkg: peak?.maxDailyBmkg ?? null,
    }
  }
  const dailyCategories = daily.climateDailyBmkg?.categories ?? BMKG_CATEGORY_META.map(({ category, label }) => ({
    category,
    label,
    days: 0,
    percentage: 0,
  }))
  const totalValidDays = daily.climateDailyBmkg?.totalValidDays ?? 0
  const rainyDaySharePct = totalValidDays > 0
    ? Math.round((dailyCategories.filter((item) => item.category !== 'kering').reduce((sum, item) => sum + item.days, 0) / totalValidDays) * 1000) / 10
    : 0

  return {
    source: { ...monthly.source, connectionStatus: 'available' },
    kpi: {
      ...monthly.kpi,
      climateType: monthly.kpi.climateType ?? 'N/A',
      climateLabel: monthly.kpi.climateLabel ?? 'Bervariasi menurut kebun dan tahun',
      rainyDaySharePct,
      maxDailyMm: daily.peak?.maxDailyMm ?? 0,
      maxDailyEstate: daily.peak?.estateName ?? null,
      maxDailyDateIso: daily.peak?.dateIso ?? null,
      maxDailyBmkg: daily.peak?.bmkgCategory ?? null,
    },
    highlights: {
      peakWetMonth: monthly.highlights.peakWetMonth,
      extremeMonths: { thresholdMm: null, months: [], labelList: 'Tidak ada' },
    },
    alerts: sortRainfallDashboardAlerts([...monthly.alerts, ...(daily.alerts ?? [])]),
    monthlySeries: monthly.monthlySeries,
    polarSeries: monthly.polarSeries,
    climateMonthly: {
      ...monthly.climateMonthly,
      climateType: monthly.climateMonthly.climateType ?? 'N/A',
      climateLabel: monthly.climateMonthly.climateLabel ?? 'Bervariasi menurut kebun dan tahun',
    },
    climateMonthlyDistribution: monthly.climateMonthlyDistribution,
    climateDailyBmkg: { totalValidDays, categories: dailyCategories },
    quadrantEstates: monthly.quadrantEstates.map(withDailyPeak),
    estateSummaries: monthly.estateSummaries.map(withDailyPeak),
    dailyBuckets: daily.buckets,
  }
}

function csvEscape(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  const str = String(value)
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function buildDailyBucketCsv(bucket: RainfallDailyMonthBucket): string {
  const header = [
    'Tanggal',
    'Kebun',
    'Kode Kebun',
    'Curah Hujan (mm)',
    'Status Hari Hujan',
    'Kategori BMKG',
    'Status Mentah',
  ].join(',')

  const lines = bucket.days.map((day) => {
    const chVal = day.rainfallMm === null ? '' : day.rainfallMm
    const rainyStatus =
      day.isRainyDay === null ? 'Tidak Tersedia' : day.isRainyDay ? 'Hujan' : 'Tidak Hujan'
    const bmkgLabel = day.bmkgCategory ? (BMKG_LABEL_MAP.get(day.bmkgCategory) ?? day.bmkgCategory) : ''

    return [
      csvEscape(day.dateIso),
      csvEscape(bucket.estateName),
      csvEscape(bucket.estateCode),
      csvEscape(chVal),
      csvEscape(rainyStatus),
      csvEscape(bmkgLabel),
      csvEscape(day.rawStatus),
    ].join(',')
  })

  return [header, ...lines].join('\n')
}

export function useRainfallDashboard() {
  const { activeSourceId } = useDataSource()
  const store = useRainfallStore()


  const selectedYear = ref<'ALL' | number>('ALL')
  const bulanAwal = ref<number>(1)
  const bulanAkhir = ref<number>(12)
  const selectedEstate = ref<string>('ALL')
  const agregasi = ref<RainfallAggregationMode>('avg')

  const scopedRemoteResponse = ref<RainfallDashboardV2Success | null>(null)
  const pendingRequest = ref<'load' | 'filter' | null>(null)
  const localError = ref(false)
  const localSourceError = ref<string | null>(null)

  let requestSequence = 0
  let debounceTimer: ReturnType<typeof setTimeout> | null = null

  function buildActiveQuery(): RainfallDashboardQuery {
    return {
      tahun: selectedYear.value === 'ALL' ? undefined : selectedYear.value,
      bulanAwal: bulanAwal.value,
      bulanAkhir: bulanAkhir.value,
      kebun: selectedEstate.value === 'ALL' ? undefined : selectedEstate.value,
      agregasi: agregasi.value,
    }
  }

  function cancelScheduledFetch() {
    if (debounceTimer === null) return
    clearTimeout(debounceTimer)
    debounceTimer = null
  }

  async function fetchRemoteNow(reason: 'load' | 'filter', refreshSource = false): Promise<void> {
    if (activeSourceId.value !== 'google-sheets') return
    cancelScheduledFetch()
    const seq = ++requestSequence
    pendingRequest.value = reason
    localError.value = false
    localSourceError.value = null
    // Keep the previous response visible until the new filter request resolves.

    try {
      const response = await store.loadRemoteRainfallDashboard(buildActiveQuery(), refreshSource)
      if (seq !== requestSequence) return
      scopedRemoteResponse.value = response
      localError.value = false
      localSourceError.value = null
    } catch {
      if (seq !== requestSequence) return
      scopedRemoteResponse.value = null
      localError.value = true
      localSourceError.value = store.sourceError.value || 'Gagal memuat data Google Sheets Curah Hujan.'
    } finally {
      if (seq === requestSequence) {
        pendingRequest.value = null
      }
    }
  }

  function scheduleRemoteFetch(immediate = false) {
    cancelScheduledFetch()
    if (activeSourceId.value !== 'google-sheets') return
    if (immediate) {
      void fetchRemoteNow('load')
      return
    }
    requestSequence++
    pendingRequest.value = 'filter'
    debounceTimer = setTimeout(() => {
      debounceTimer = null
      void fetchRemoteNow('filter')
    }, 120)
  }

  const localComputed = computed(() => {
    const dataset = store.localDataset.value
    return computeRainfallDashboard({
      observations: dataset.observations,
      estates: dataset.estates,
      yearsLoaded: dataset.yearsLoaded,
      availableYears: dataset.yearsLoaded,
      sheetNames: dataset.sheetNames,
      source: {
        id: 'development',
        label: dataset.metadata.label,
        connectionStatus: 'available',
      },
      query: buildActiveQuery(),
      qualityDiagnostics: dataset.qualityDiagnostics,
    })
  })

  const dashboardData = computed<RainfallDashboardPayload | null>(() => {
    if (activeSourceId.value === 'google-sheets') {
      return scopedRemoteResponse.value ? presentV2Dashboard(scopedRemoteResponse.value) : null
    }
    const data = localComputed.value.data
    return {
      ...data,
      alerts: sortRainfallDashboardAlerts([
        ...data.alerts.filter(({ severity }) => severity !== 'EXTREME'),
        ...buildRainfallDailyExtremeAlerts(data.dailyBuckets),
      ]),
    }
  })

  const rankedEstateOverviews = computed(() => summarizeRainfallEstatesByPeriod(dashboardData.value?.estateSummaries ?? []))
  const quadrantEstateOverviews = computed(() => summarizeRainfallEstatesByPeriod(dashboardData.value?.quadrantEstates ?? []))

  const dashboardMeta = computed<RainfallDashboardMeta | null>(() => {
    if (activeSourceId.value === 'google-sheets') {
      return scopedRemoteResponse.value?.meta ?? null
    }
    return localComputed.value.meta
  })

  const availableYears = computed<number[]>(() => {
    if (activeSourceId.value === 'google-sheets') {
      return scopedRemoteResponse.value?.meta.availableYears ?? []
    }
    return localComputed.value.meta.availableYears
  })

  const availableEstates = computed<Array<{ estateCode: string; estateName: string }>>(() => {
    if (activeSourceId.value === 'google-sheets') {
      return scopedRemoteResponse.value?.meta.availableEstates ?? []
    }
    return localComputed.value.meta.availableEstates
  })

  const dailyAnalytics = computed(() =>
    activeSourceId.value === 'google-sheets'
      ? (() => {
          const daily = scopedRemoteResponse.value?.data.daily
          return daily
            ? {
                available: daily.availability !== 'unavailable',
                availability: daily.availability,
                coverageYears: daily.coverageYears,
                historicalYears: scopedRemoteResponse.value?.meta.historicalCoverage.map(({ year }) => year) ?? [],
                message: daily.message,
              }
            : { available: false, availability: 'unavailable' as const, coverageYears: [], historicalYears: [], message: null }
        })()
      : {
          available: true,
          availability: 'available' as const,
          coverageYears: [...new Set(Object.values(localComputed.value.data.dailyBuckets).map(({ year }) => year))].sort((a, b) => a - b),
          historicalYears: [],
          message: null,
        },
  )

  const isLoading = computed(() =>
    activeSourceId.value === 'google-sheets' && (pendingRequest.value !== null || store.isLoading.value),
  )
  const isApplyingFilters = computed(() =>
    activeSourceId.value === 'google-sheets' && pendingRequest.value === 'filter' && scopedRemoteResponse.value !== null,
  )

  const isError = computed(() =>
    activeSourceId.value === 'google-sheets' ? localError.value : false,
  )

  const sourceError = computed(() =>
    activeSourceId.value === 'google-sheets' ? localSourceError.value : null,
  )

  const isCustomLocalData = computed(() => store.isCustom.value)

  async function refresh(): Promise<void> {
    if (activeSourceId.value === 'google-sheets') {
      await fetchRemoteNow('load', true)
    } else {
      store.initRainfallStore(true)
    }
  }

  function resetFilters() {
    selectedYear.value = 'ALL'
    bulanAwal.value = 1
    bulanAkhir.value = 12
    selectedEstate.value = 'ALL'
    agregasi.value = 'avg'
  }

  watch(bulanAwal, (val) => {
    if (val < 1) bulanAwal.value = 1
    else if (val > 12) bulanAwal.value = 12
    else if (val > bulanAkhir.value) bulanAkhir.value = val
  })

  watch(bulanAkhir, (val) => {
    if (val < 1) bulanAkhir.value = 1
    else if (val > 12) bulanAkhir.value = 12
    else if (val < bulanAwal.value) bulanAwal.value = val
  })

  watch(
    activeSourceId,
    (nextSource) => {
      if (nextSource === 'google-sheets') {
        scheduleRemoteFetch(true)
      } else {
        requestSequence++
        cancelScheduledFetch()
        pendingRequest.value = null
        localError.value = false
        localSourceError.value = null
      }
    },
    { immediate: !import.meta.server && typeof window !== 'undefined' },
  )

  watch(
    [selectedYear, bulanAwal, bulanAkhir, selectedEstate, agregasi],
    () => {
      if (activeSourceId.value === 'google-sheets') {
        scheduleRemoteFetch(false)
      }
    },
  )

  watch([availableYears, availableEstates], ([years, estates]) => {
    if (activeSourceId.value !== 'google-sheets' || !scopedRemoteResponse.value) return
    if (selectedYear.value !== 'ALL' && !years.includes(selectedYear.value)) selectedYear.value = 'ALL'
    if (selectedEstate.value !== 'ALL' && !estates.some((estate) => estate.estateCode === selectedEstate.value)) {
      selectedEstate.value = 'ALL'
    }
  })

  return {
    selectedYear,
    bulanAwal,
    bulanAkhir,
    selectedEstate,
    agregasi,
    dashboardData,
    rankedEstateOverviews,
    quadrantEstateOverviews,
    dashboardMeta,
    availableYears,
    availableEstates,
    dailyAnalytics,
    activeSourceId,
    isLoading,
    isApplyingFilters,
    isError,
    sourceError,
    isCustomLocalData,
    refresh,
    resetFilters,
    buildDailyBucketCsv,
  }
}
