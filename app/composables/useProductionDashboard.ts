import { computed, onMounted, watch, type Ref } from 'vue'
import { useDataSource } from '~/composables/useDataSource'
import {
  aggregateByAfdeling,
  aggregateByEstate,
  aggregateByPlantingYear,
  aggregateMonthly,
  BULAN_LABELS,
  computeKpis,
  sumAvailable,
  type AfdelingAggregate,
  type EstateAggregate,
  type PlantingYearAggregate,
  type ProductionRecord,
} from '~/data/production/types'

export interface ProductionDashboardFilters {
  tahun: string
  bulan: string
  rentangPreset?: 'ytd' | 'q1' | 'q2' | 'q3' | 'q4' | 'sem1' | 'sem2' | 'custom'
  bulanAwal?: string
  bulanAkhir?: string
  komoditas: string
  kebun: string
  afdeling: string
  tahunTanam: string
}

export const productionMonthOptions = BULAN_LABELS.map((label, index) => ({
  value: String(index + 1),
  label,
}))

export const productionYearOptions = [
  { value: '2026', label: '2026' },
  { value: '2025', label: '2025' },
]

export function useProductionDashboard(
  filters: Ref<ProductionDashboardFilters>,
  options: { immediate?: boolean } = {},
) {
  const { activeSourceId, activeSource, activeMeta, isAvailable, isNotConnected, setActiveSource } = useDataSource()

  const sourceError = computed(() => activeSource.value.getError?.() || null)
  const isLoading = computed(() => activeSource.value.getStatus() === 'loading')
  const isError = computed(() => activeSource.value.getStatus() === 'error')

  async function refreshSource() {
    if (activeSourceId.value !== 'google-sheets' || !activeSource.value.loadRecords) return
    try {
      await activeSource.value.loadRecords()
    } catch {
      // The source stores a safe user-facing error; dashboard rendering remains on the error state.
    }
  }

  onMounted(() => {
    if (options.immediate !== false) void refreshSource()
  })

  // Retrieve raw records from the active source abstraction
  const sourceRecords = computed<ProductionRecord[]>(() => {
    return activeSource.value.getRecords()
  })

  // Dynamic reporting year options based on the actual active dataset records
  const yearOptions = computed(() => {
    const years = Array.from(new Set(sourceRecords.value.map((record) => record.reportingYear)))
      .filter(Boolean)
      .sort((a, b) => b - a)
    return years.map((year) => ({ value: String(year), label: String(year) }))
  })

  const filteredRecords = computed(() => sourceRecords.value.filter((record) => {
    if (filters.value.tahun && String(record.reportingYear) !== filters.value.tahun) return false
    if (filters.value.komoditas && record.commodity !== filters.value.komoditas) return false
    if (filters.value.kebun && record.estateCode !== filters.value.kebun) return false
    if (filters.value.afdeling && record.afdeling !== filters.value.afdeling) return false
    if (filters.value.tahunTanam && String(record.plantingYear) !== filters.value.tahunTanam) return false
    return true
  }))

  const selectedRange = computed(() => {
    const month = Number(filters.value.bulan)
    if (month >= 1 && month <= 12) return { start: month, end: month }

    const start = Math.max(1, Math.min(12, Number(filters.value.bulanAwal || 1)))
    const end = Math.max(start, Math.min(12, Number(filters.value.bulanAkhir || 12)))
    return { start, end }
  })

  const selectedMonth = computed(() => selectedRange.value.start === selectedRange.value.end ? selectedRange.value.start : null)

  // Preserve source attributes while scoping production values to the selected period.
  const periodRecords = computed<ProductionRecord[]>(() => {
    return filteredRecords.value.map((record) => {
      const periods = record.months.slice(selectedRange.value.start - 1, selectedRange.value.end)
      return {
        ...record,
        actual: sumAvailable(periods.map((period) => period?.actual)),
        rkap: sumAvailable(periods.map((period) => period?.rkap)),
      }
    })
  })

  // Dynamic filter options generated from active source records
  const commodityOptions = computed(() => {
    return Array.from(new Set(sourceRecords.value.map((record) => record.commodity)))
      .sort()
      .map((value) => ({ value, label: value }))
  })

  const estateOptions = computed(() => {
    return Array.from(new Map(sourceRecords.value.map((record) => [record.estateCode, record.estate])), ([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'id'))
  })

  const afdelingOptions = computed(() => {
    let source = sourceRecords.value
    if (filters.value.komoditas) {
      source = source.filter((r) => r.commodity === filters.value.komoditas)
    }
    if (filters.value.kebun) {
      source = source.filter((r) => r.estateCode === filters.value.kebun)
    }
    return Array.from(new Set(source.map((r) => r.afdeling)))
      .sort((a, b) => a.localeCompare(b, 'id'))
      .map((value) => ({ value, label: value }))
  })

  const plantingYearOptions = computed(() => {
    return Array.from(new Set(sourceRecords.value.map((record) => record.plantingYear)))
      .sort((a, b) => a - b)
      .map((year) => ({ value: String(year), label: String(year) }))
  })

  watch(activeSourceId, (sourceId, previousSourceId) => {
    if (sourceId === previousSourceId) return

    // A source switch starts a fresh request and avoids carrying incompatible filters.
    filters.value.komoditas = ''
    filters.value.kebun = ''
    filters.value.afdeling = ''
    filters.value.tahunTanam = ''
    void refreshSource()
  })

  const monthlyData = computed(() => {
    const monthly = aggregateMonthly(filteredRecords.value)
    return monthly.filter((item) => item.month >= selectedRange.value.start && item.month <= selectedRange.value.end)
  })

  const metrics = computed(() => computeKpis(periodRecords.value))
  const estateData = computed(() => aggregateByEstate(periodRecords.value))
  const afdelingData = computed(() => aggregateByAfdeling(periodRecords.value))
  const plantingYearData = computed(() => aggregateByPlantingYear(periodRecords.value))
  const comparisonAvailable = computed(() => metrics.value.totalRkap != null && metrics.value.totalRkap > 0)
  const rkapDifferencePercent = computed(() => metrics.value.achievement == null ? null : metrics.value.achievement - 100)
  const peakMonth = computed(() => [...monthlyData.value]
    .sort((a, b) => (b.actual ?? Number.NEGATIVE_INFINITY) - (a.actual ?? Number.NEGATIVE_INFINITY))[0] || null)
  const leadingEstate = computed(() => estateData.value[0] || null)
  const belowTargetEstates = computed(() => estateData.value.filter((item) => item.variance != null && item.variance < 0).length)

  return {
    activeSourceId,
    activeSourceMeta: activeMeta,
    isAvailable,
    isNotConnected,
    isLoading,
    isError,
    sourceError,
    refreshSource,
    setActiveSource,
    sourceRecords,
    filteredRecords,
    periodRecords,
    selectedRange,
    selectedMonth,
    monthlyData,
    metrics,
    estateData,
    afdelingData,
    plantingYearData,
    comparisonAvailable,
    rkapDifferencePercent,
    peakMonth,
    leadingEstate,
    belowTargetEstates,
    yearOptions,
    commodityOptions,
    estateOptions,
    afdelingOptions,
    plantingYearOptions,
  }
}
