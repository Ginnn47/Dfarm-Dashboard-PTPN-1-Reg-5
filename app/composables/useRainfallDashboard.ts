import { computed, ref, watch } from 'vue'
import type {
  RainfallAggregationMode,
  RainfallDailyMonthBucket,
  RainfallDashboardMeta,
  RainfallDashboardPayload,
  RainfallDashboardQuery,
  RainfallDashboardSuccess,
} from '../../shared/api/rainfall.ts'
import { BMKG_CATEGORY_META, computeRainfallDashboard } from '../../shared/rainfall/calculator.ts'
import { useDataSource } from './useDataSource.ts'
import { useRainfallStore } from '../data/rainfall/rainfallStore.ts'

const BMKG_LABEL_MAP = new Map(BMKG_CATEGORY_META.map((item) => [item.category, item.label]))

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

  store.initRainfallStore()

  const selectedYear = ref<'ALL' | number>('ALL')
  const bulanAwal = ref<number>(1)
  const bulanAkhir = ref<number>(12)
  const selectedEstate = ref<string>('ALL')
  const agregasi = ref<RainfallAggregationMode>('avg')

  const scopedRemoteResponse = ref<RainfallDashboardSuccess | null>(null)
  const localLoading = ref(false)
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

  async function fetchRemoteNow(): Promise<void> {
    if (activeSourceId.value !== 'google-sheets') return
    const seq = ++requestSequence
    localLoading.value = true
    localError.value = false
    localSourceError.value = null

    try {
      const response = await store.loadRemoteRainfallDashboard(buildActiveQuery())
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
        localLoading.value = false
      }
    }
  }

  function scheduleRemoteFetch(immediate = false) {
    if (debounceTimer) {
      clearTimeout(debounceTimer)
      debounceTimer = null
    }
    if (activeSourceId.value !== 'google-sheets') return
    if (immediate) {
      void fetchRemoteNow()
      return
    }
    debounceTimer = setTimeout(() => {
      debounceTimer = null
      void fetchRemoteNow()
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
      return scopedRemoteResponse.value?.data ?? null
    }
    return localComputed.value.data
  })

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

  const isLoading = computed(() =>
    activeSourceId.value === 'google-sheets' ? localLoading.value || store.isLoading.value : false,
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
      await fetchRemoteNow()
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
        localLoading.value = false
        localError.value = false
        localSourceError.value = null
      }
    },
    { immediate: true },
  )

  watch(
    [selectedYear, bulanAwal, bulanAkhir, selectedEstate, agregasi],
    () => {
      if (activeSourceId.value === 'google-sheets') {
        scheduleRemoteFetch(false)
      }
    },
  )

  return {
    selectedYear,
    bulanAwal,
    bulanAkhir,
    selectedEstate,
    agregasi,
    dashboardData,
    dashboardMeta,
    availableYears,
    availableEstates,
    activeSourceId,
    isLoading,
    isError,
    sourceError,
    isCustomLocalData,
    refresh,
    resetFilters,
    buildDailyBucketCsv,
  }
}
