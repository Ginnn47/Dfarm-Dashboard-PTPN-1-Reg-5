import type { GulpaDashboardResponse, GulpaDataset, GulpaEstate } from '../../shared/api/gulpa'
import {
  buildGulpaDailyMatrix,
  buildGulpaDailyTrend,
  buildGulpaEstateCards,
  buildGulpaMonthlyMatrix,
  buildGulpaMonthlyTrend,
  summarizeGulpaScope,
  type GulpaMatrixLayer,
} from '~/data/gulpa/analytics'

export function useGulpaDashboard() {
  const { data, status, error, refresh } = useFetch<GulpaDashboardResponse>('/api/v1/dashboard/gulpa', {
    query: { source: 'google-sheets' },
    server: false,
    lazy: true,
    deep: false,
    dedupe: 'defer',
    timeout: 90_000,
    retry: 0,
  })

  const lastSuccessful = shallowRef<GulpaDataset | null>(null)
  watch(data, (response) => {
    if (response?.data) lastSuccessful.value = response.data
  }, { immediate: true, flush: 'sync' })

  const dataset = computed(() => data.value?.data ?? lastSuccessful.value)
  const selectedEstate = ref<GulpaEstate | null>(null)
  const matrixLayer = ref<GulpaMatrixLayer>('monthly')
  const activeMonth = ref<number>(12)
  const trendMonth = ref<number | null>(null)
  const trendDay = ref<number | null>(null)

  // Automatically default activeMonth to the latest month present in dataset
  watch(() => dataset.value?.latestInputDate, (latest) => {
    if (latest && /^\d{4}-\d{2}-\d{2}$/.test(latest)) {
      const m = Number(latest.slice(5, 7))
      if (m >= 1 && m <= 12) activeMonth.value = m
    }
  }, { immediate: true })

  const estateCards = computed(() => dataset.value ? buildGulpaEstateCards(dataset.value) : [])
  const cardsByEstate = computed(() => new Map(estateCards.value.map(c => [c.estate, c])))
  const summary = computed(() => dataset.value ? summarizeGulpaScope(dataset.value, selectedEstate.value) : null)
  const monthlyTrend = computed(() => dataset.value ? buildGulpaMonthlyTrend(dataset.value, selectedEstate.value) : [])
  const trendPoints = computed(() => {
    if (!dataset.value) return []
    return trendMonth.value == null
      ? monthlyTrend.value
      : buildGulpaDailyTrend(dataset.value, trendMonth.value, selectedEstate.value)
  })
  const monthlyMatrix = computed(() => dataset.value ? buildGulpaMonthlyMatrix(dataset.value) : null)
  const dailyMatrix = computed(() => dataset.value ? buildGulpaDailyMatrix(dataset.value, activeMonth.value, cardsByEstate.value) : null)

  function toggleEstate(estate: GulpaEstate | null) {
    selectedEstate.value = estate && selectedEstate.value === estate ? null : estate
  }

  function diveIntoMonth(month: number) {
    if (month < 1 || month > 12) return
    activeMonth.value = month
    matrixLayer.value = 'daily'
  }

  function riseToMonthly() {
    matrixLayer.value = 'monthly'
  }

  function selectTrendPeriod(key: number) {
    if (trendMonth.value == null) {
      if (key >= 1 && key <= 12) {
        trendMonth.value = key
        trendDay.value = null
      }
      return
    }
    trendDay.value = trendDay.value === key ? null : key
  }

  function backToMonthlyTrend() {
    trendMonth.value = null
    trendDay.value = null
  }

  function clearTrendDay() {
    trendDay.value = null
  }

  function resetAll() {
    selectedEstate.value = null
    matrixLayer.value = 'monthly'
    trendMonth.value = null
    trendDay.value = null
    if (dataset.value?.latestInputDate) {
      const m = Number(dataset.value.latestInputDate.slice(5, 7))
      if (m >= 1 && m <= 12) activeMonth.value = m
    }
  }

  return {
    dataset,
    status,
    error,
    refresh,
    selectedEstate,
    matrixLayer,
    activeMonth,
    trendMonth,
    trendDay,
    estateCards,
    cardsByEstate,
    summary,
    monthlyTrend,
    trendPoints,
    monthlyMatrix,
    dailyMatrix,
    toggleEstate,
    diveIntoMonth,
    riseToMonthly,
    selectTrendPeriod,
    backToMonthlyTrend,
    clearTrendDay,
    resetAll,
  }
}
