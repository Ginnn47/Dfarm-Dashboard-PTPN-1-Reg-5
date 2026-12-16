<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { usePresentationMode } from '~/composables/usePresentationMode'
import {
  Leaf01Icon,
  CloudAngledRainIcon,
  Calendar01Icon,
  RainDropIcon,
  Alert02Icon,
  SunCloud01Icon,
} from '@hugeicons/core-free-icons'
import HeaderGlobal from '~/components/dashboard/reusable/HeaderGlobal.vue'
import FilterGlobal, { type FilterChip, type FilterField } from '~/components/dashboard/reusable/FilterGlobal.vue'
import MetricCardGrid from '~/components/dashboard/reusable/MetricCardGrid.vue'
import type { MetricCardItem } from '~/components/dashboard/reusable/MetricCard.vue'
import DataLoadingState from '~/components/dashboard/reusable/DataLoadingState.vue'
import type { AnalysisRangePreset, AnalysisRangeSelection } from '~/components/dashboard/reusable/AnalysisRangePicker.vue'
import RainfallAlertStream from '~/components/dashboard/rainfall/RainfallAlertStream.vue'
import RainfallMonthlyTrendChart from '~/components/dashboard/rainfall/RainfallMonthlyTrendChart.vue'
import RainfallAnalysisHighlightCard from '~/components/dashboard/rainfall/RainfallAnalysisHighlightCard.vue'
import RainfallClimateDonutCard from '~/components/dashboard/rainfall/RainfallClimateDonutCard.vue'
import RainfallIntensityQuadrantChart from '~/components/dashboard/rainfall/RainfallIntensityQuadrantChart.vue'
import RainfallEstateRankingChart from '~/components/dashboard/rainfall/RainfallEstateRankingChart.vue'
import RainfallMonthlyMatrix from '~/components/dashboard/rainfall/RainfallMonthlyMatrix.vue'
import { useRainfallDashboard } from '~/composables/useRainfallDashboard'
import { useDashboardEntranceAnimation } from '~/composables/useDashboardEntranceAnimation'
import {
  buildTopMonthlyRainfallHighlights,
  formatDateIndoShort,
  formatRainfallNumber,
  formatRainfallRangeCaption,
  getBmkgVisualMeta,
  summarizeRainfallClimatePeriod,
} from '~/utils/rainfallPresentation'

definePageMeta({
  layout: 'default',
})

const {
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
} = useRainfallDashboard()

const pageContainer = ref<HTMLElement | null>(null)
const climateDonutRef = ref<InstanceType<typeof RainfallClimateDonutCard> | null>(null)
const estateRankingRef = ref<InstanceType<typeof RainfallEstateRankingChart> | null>(null)
const matrixRef = ref<InstanceType<typeof RainfallMonthlyMatrix> | null>(null)
const rangePreset = ref<AnalysisRangePreset>('ytd')
const initialLoading = computed(() => isLoading.value && !dashboardData.value)

const {
  isActive: isPresentationActive,
  isFilterPanelOpen,
  registerPageBridge,
} = usePresentationMode()

let unregisterPresentationBridge: (() => void) | null = null

watch(isFilterPanelOpen, async (open) => {
  if (!open || !isPresentationActive.value) return
  await nextTick()
  document.querySelector<HTMLElement>('[data-presentation-filter-host]')?.scrollIntoView({
    behavior: 'smooth',
    block: 'start',
  })
})

onMounted(() => {
  unregisterPresentationBridge = registerPageBridge('rainfall', {
    getStatus: () => {
      if (initialLoading.value) return 'loading'
      if (activeSourceId.value === 'google-sheets' && isError.value && !dashboardData.value) return 'error'
      if (!dashboardData.value) return 'empty'
      return 'ready'
    },
    getErrorMessage: () => sourceError.value,
    setViewMode: async (sceneId, modeIndex) => {
      if (sceneId === 'R3') climateDonutRef.value?.setPresentationMode(modeIndex)
      else if (sceneId === 'R5') estateRankingRef.value?.setPresentationMode(modeIndex)
      await nextTick()
    },
    runShowcase: async (sceneId, rowIndex) => {
      if (sceneId === 'R6') {
        matrixRef.value?.setPresentationRow(rowIndex)
        await nextTick()
      }
    },
    applyFilterPreset: (preset) => {
      if (preset.tahun && preset.tahun !== 'ALL') {
        selectedYear.value = Number(preset.tahun)
      }
      if (preset.agregasi === 'max' || preset.agregasi === 'avg') {
        agregasi.value = preset.agregasi
      }
    },
    resetFilterState: () => handleResetAll(),
    retryLoad: () => refresh(),
    getActiveFilterSummary: () => {
      if (!hasActiveFilters.value) return null
      return filterChips.value.map((chip) => chip.value).join(' · ')
    },
  })
})

onBeforeUnmount(() => {
  unregisterPresentationBridge?.()
  unregisterPresentationBridge = null
})

useDashboardEntranceAnimation(pageContainer, {
  isReady: computed(() => !isLoading.value && Boolean(dashboardData.value)),
})

const headerSourceName = computed(() =>
  activeSourceId.value === 'google-sheets' ? 'sheets' : 'DataDev',
)

const headerSourceDetail = computed(() => {
  if (activeSourceId.value === 'google-sheets') {
    if (isError.value) return 'Google Sheets Curah Hujan gagal dimuat'
    const sheets = dashboardData.value?.source.sheetNames ?? []
    if (sheets.length > 0) return sheets.join(', ')
    return 'Google Sheets Curah Hujan Regional 5'
  }
  return (
    dashboardData.value?.source.label ||
    (isCustomLocalData.value
      ? 'Workbook Excel Lokal (Curah Hujan)'
      : 'Data Contoh Lokal (Development Baseline)')
  )
})

const headerSourceTone = computed<'success' | 'warning' | 'error' | 'neutral'>(() => {
  if (activeSourceId.value !== 'google-sheets') return 'neutral'
  if (isError.value) return 'error'
  return dashboardData.value ? 'success' : 'warning'
})

function estateLabel(code: string): string | null {
  if (code === 'ALL') return null
  const found = availableEstates.value.find((e) => e.estateCode === code)
  return found ? `${found.estateName} (${found.estateCode})` : code
}

const selectedEstateLabel = computed(() => estateLabel(selectedEstate.value))

const displayedFilters = computed(() => {
  const applied = dashboardMeta.value?.appliedFilters
  return {
    year: applied ? applied.tahun ?? 'ALL' as const : selectedYear.value,
    estate: applied ? applied.kebun ?? 'ALL' : selectedEstate.value,
    startMonth: applied?.bulanAwal ?? bulanAwal.value,
    endMonth: applied?.bulanAkhir ?? bulanAkhir.value,
    agregasi: applied?.agregasi ?? agregasi.value,
  }
})
const displayedEstateLabel = computed(() => estateLabel(displayedFilters.value.estate))
const displayedRangeCaption = computed(() =>
  formatRainfallRangeCaption(displayedFilters.value.startMonth, displayedFilters.value.endMonth),
)

const activeRangeCaption = computed(() =>
  formatRainfallRangeCaption(bulanAwal.value, bulanAkhir.value),
)

const activeYearCaption = computed(() => {
  if (displayedFilters.value.year !== 'ALL') return String(displayedFilters.value.year)
  const years = dashboardData.value?.source.yearsLoaded ?? availableYears.value
  if (years.length >= 2) {
    const sorted = [...years].sort((a, b) => a - b)
    return `Semua Tahun (${sorted[0]}–${sorted[sorted.length - 1]})`
  }
  if (years.length === 1) return String(years[0])
  return 'Semua Tahun'
})

const filterFields = computed<FilterField[]>(() => [
  {
    id: 'tahun',
    kind: 'dropdown',
    label: 'Tahun',
    value: selectedYear.value === 'ALL' ? 'ALL' : String(selectedYear.value),
    options: [
      { value: 'ALL', label: 'Semua Tahun' },
      ...availableYears.value.map((y) => ({ value: String(y), label: String(y) })),
    ],
  },
  {
    id: 'rentang',
    kind: 'range',
    label: 'Rentang Analisis',
    preset: rangePreset.value,
    startMonth: bulanAwal.value,
    endMonth: bulanAkhir.value,
    maxMonth: 12,
  },
  {
    id: 'kebun',
    kind: 'dropdown',
    label: 'Kebun',
    value: selectedEstate.value,
    options: [
      { value: 'ALL', label: 'Semua Kebun Regional 5' },
      ...availableEstates.value.map((e) => ({
        value: e.estateCode,
        label: `${e.estateName} (${e.estateCode})`,
      })),
    ],
  },
  {
    id: 'agregasi',
    kind: 'dropdown',
    label: 'Mode Agregasi',
    value: agregasi.value,
    options: [
      { value: 'avg', label: 'Rata-rata Kebun Melapor' },
      { value: 'max', label: 'Puncak Tertinggi' },
    ],
  },
])

const hasActiveFilters = computed(
  () =>
    selectedYear.value !== 'ALL' ||
    bulanAwal.value !== 1 ||
    bulanAkhir.value !== 12 ||
    selectedEstate.value !== 'ALL' ||
    agregasi.value !== 'avg',
)

const filterChips = computed<FilterChip[]>(() => {
  const chips: FilterChip[] = []
  if (selectedYear.value !== 'ALL') {
    chips.push({ id: 'tahun', label: 'Tahun', value: String(selectedYear.value) })
  }
  if (bulanAwal.value !== 1 || bulanAkhir.value !== 12) {
    chips.push({ id: 'rentang', label: 'Rentang', value: activeRangeCaption.value })
  }
  if (selectedEstate.value !== 'ALL') {
    chips.push({
      id: 'kebun',
      label: 'Kebun',
      value: selectedEstateLabel.value ?? selectedEstate.value,
    })
  }
  if (agregasi.value !== 'avg') {
    chips.push({ id: 'agregasi', label: 'Agregasi', value: 'Puncak Tertinggi' })
  }
  return chips
})

const filterStatusText = computed(() => {
  const kpi = dashboardData.value?.kpi
  if (!kpi) return ''
  return `${kpi.reportingEstatesCount} / ${kpi.totalEstatesCount} Kebun Aktif Melapor`
})

function handleFilterChange(id: string, value: string) {
  if (id === 'tahun') {
    selectedYear.value = value === 'ALL' ? 'ALL' : Number(value)
  } else if (id === 'kebun') {
    selectedEstate.value = value || 'ALL'
  } else if (id === 'agregasi') {
    agregasi.value = value === 'max' ? 'max' : 'avg'
  }
}

function handleRangeChange(_id: string, selection: AnalysisRangeSelection) {
  rangePreset.value = selection.preset
  bulanAwal.value = selection.startMonth
  bulanAkhir.value = selection.endMonth
}

function handleRemoveChip(id: string) {
  if (id === 'tahun') selectedYear.value = 'ALL'
  else if (id === 'rentang') {
    rangePreset.value = 'ytd'
    bulanAwal.value = 1
    bulanAkhir.value = 12
  } else if (id === 'kebun') selectedEstate.value = 'ALL'
  else if (id === 'agregasi') agregasi.value = 'avg'
}

function handleResetAll() {
  rangePreset.value = 'ytd'
  resetFilters()
}

const topMonthlyPeaks = computed(() => {
  const { year, estate, startMonth, endMonth } = displayedFilters.value
  return buildTopMonthlyRainfallHighlights({
    estateSummaries: dashboardData.value?.estateSummaries ?? [],
    selectedEstate: estate,
    selectedYear: year,
    bulanAwal: startMonth,
    bulanAkhir: endMonth,
  })
})

const kpiItems = computed<MetricCardItem[]>(() => {
  const data = dashboardData.value
  if (!data) return []
  const { kpi } = data
  const hasDailyObservations = data.climateDailyBmkg.totalValidDays > 0
  const { year, estate, startMonth, endMonth } = displayedFilters.value

  const rainfallLabel =
    displayedFilters.value.estate !== 'ALL'
      ? 'Total Curah Hujan'
      : displayedFilters.value.agregasi === 'max'
        ? 'Puncak Curah Hujan'
        : 'Rata-rata Curah Hujan'

  const peakBmkg = getBmkgVisualMeta(kpi.maxDailyBmkg)
  const peakContext = kpi.maxDailyEstate
    ? `${kpi.maxDailyEstate} (${formatDateIndoShort(kpi.maxDailyDateIso)})${peakBmkg ? ` · ${peakBmkg.shortLabel}` : ''}`
    : 'Belum ada puncak harian teramati'

  const climate = summarizeRainfallClimatePeriod(data.estateSummaries, year, estate, startMonth, endMonth)
  const { leadingTypes, selectedEstateRow } = climate
  const leadingLabel = leadingTypes.length ? `Tipe ${leadingTypes.join(' / ')}` : undefined
  const leadingType = leadingTypes[0]
  const monthlyPeakMm = topMonthlyPeaks.value[0]?.rainfallMm ?? null
  let climateContext = climate.totalEstates > 0
    ? 'Tipe iklim belum terklasifikasi'
    : 'Belum ada catatan bulanan'
  if (selectedEstateRow && selectedEstateRow.schmidtQ !== null) {
    climateContext = `${selectedEstateRow.climateLabel} · Q = ${formatRainfallNumber(selectedEstateRow.schmidtQ, 1)}%`
  } else if (estate === 'ALL' && leadingType) {
    const count = climate.counts[leadingType]
    climateContext = `${leadingTypes.length > 1 ? 'Seri · masing-masing' : 'Tipe terbanyak ·'} ${count} dari ${climate.totalEstates} kebun teramati`
  }

  return [
    {
      id: 'rainfall-volume',
      label: rainfallLabel,
      value: kpi.totalOrAvgRainfallMm,
      unit: 'mm',
      icon: CloudAngledRainIcon,
      accent: 'border-t-sky-600',
      iconColor: 'text-emerald-700',
      tone: 'sky',
      customFormatter: (v: number) => formatRainfallNumber(v, 1),
      context: `${displayedRangeCaption.value} · ${activeYearCaption.value}`,
    },
    {
      id: 'rainy-days',
      label: 'Hari Hujan (HH)',
      value: kpi.rainyDays,
      unit: 'hari',
      icon: Calendar01Icon,
      accent: 'border-t-emerald-600',
      iconColor: 'text-emerald-700',
      tone: 'emerald',
      customFormatter: (v: number) => formatRainfallNumber(v, 1),
      context: hasDailyObservations
        ? `${formatRainfallNumber(kpi.rainyDaySharePct, 1)}% dari hari teramati`
        : `Rekap HH bulanan · ${activeYearCaption.value}`,
    },
    {
      id: 'rainfall-intensity',
      label: 'Intensitas Hujan',
      value: kpi.intensityMmPerDay,
      unit: 'mm/HH',
      empty: kpi.intensityMmPerDay === null,
      icon: RainDropIcon,
      accent: 'border-t-teal-600',
      iconColor: 'text-emerald-700',
      tone: 'emerald',
      customFormatter: (v: number) => formatRainfallNumber(v, 1),
      context: 'Rata-rata volume per hari hujan',
    },
    {
      id: 'rainfall-peak',
      label: hasDailyObservations ? 'Puncak Harian Maks' : 'Puncak Bulanan Maks',
      value: hasDailyObservations ? kpi.maxDailyMm : monthlyPeakMm,
      unit: hasDailyObservations ? 'mm/hari' : monthlyPeakMm !== null ? 'mm' : undefined,
      icon: Alert02Icon,
      accent: 'border-t-rose-600',
      iconColor: 'text-emerald-700',
      tone: 'emerald',
      customFormatter: (v: number) => formatRainfallNumber(v, 1),
      context: hasDailyObservations ? peakContext : monthlyPeakMm === null ? 'Belum ada data bulanan' : undefined,
    },
    {
      id: 'climate-type',
      label: 'Klasifikasi Iklim',
      value: leadingTypes.length > 3 ? `Seri ${leadingTypes.length} tipe` : leadingLabel ?? 'N/A',
      valueTitle: leadingLabel,
      icon: SunCloud01Icon,
      accent: 'border-t-amber-600',
      iconColor: 'text-emerald-700',
      tone: 'emerald',
      context: climateContext,
    },
  ]
})

const streamSourceLabel = computed(() =>
  activeSourceId.value === 'google-sheets' ? 'Google Sheets' : 'Development Data',
)

const alertMonthlyYears = computed(() => [...new Set(
  dashboardData.value?.estateSummaries.filter(({ monthsReported }) => monthsReported > 0).map(({ year }) => year),
)].sort((a, b) => a - b))

const sorotanScopeBadge = computed(() => {
  const { year, estate } = displayedFilters.value
  if (estate !== 'ALL') {
    return year === 'ALL' ? `${estate} · Semua Thn` : `${estate} · ${year}`
  }
  return year === 'ALL' ? 'Semua Tahun' : String(year)
})
</script>

<template>
  <main ref="pageContainer" class="relative space-y-6 pb-12">
    <!-- HEADER GLOBAL -->
    <HeaderGlobal
      data-animate-section
      :breadcrumbs="[{ label: 'Production', to: '/production', icon: Leaf01Icon }, { label: 'Rainfall' }]"
      title="Rainfall"
      source-link="/data-source?tab=curah-hujan"
      source-link-label="Kelola Sumber Data"
      tone="emerald"
      :source-name="headerSourceName"
      :source-detail="headerSourceDetail"
      :source-tone="headerSourceTone"
      :updated-at="dashboardMeta?.generatedAt ?? null"
    />

    <DataLoadingState
      v-if="initialLoading"
      status="loading"
      title="Memuat Data Curah Hujan"
      description="Dashboard sedang mengambil data curah hujan tervalidasi dari Google Sheets melalui backend Nitro."
      badge-text="Google Sheets · Memuat data..."
    />

    <div
      v-else
      v-show="!isPresentationActive || isFilterPanelOpen"
      data-presentation-ui
      data-presentation-filter-host
    >
      <FilterGlobal
        data-animate-section
        tone="emerald"
        :columns="4"
        :fields="filterFields"
        :chips="filterChips"
        :status-text="filterStatusText"
        :status-loading="isApplyingFilters"
        status-loading-text="Menerapkan filter"
        progress-placement="footer"
        :show-reset="hasActiveFilters"
        @change="handleFilterChange"
        @range-change="handleRangeChange"
        @remove-chip="handleRemoveChip"
        @reset="handleResetAll"
      />
    </div>

    <!-- HONEST REMOTE ERROR STATE (ZERO SILENT FALLBACK) -->
    <DataLoadingState
      v-if="activeSourceId === 'google-sheets' && isError && !dashboardData"
      status="error"
      title="Data Rainfall Gagal Dimuat"
      :description="sourceError || 'Respons sumber Google Sheets Curah Hujan tidak dapat diproses.\nPeriksa koneksi, izin akses, atau coba muat ulang data.'"
      badge-text="Google Sheets · Gagal terhubung"
      :show-retry="true"
      retry-text="Coba Muat Ulang"
      data-source-to="/data-source?tab=curah-hujan"
      data-source-text="Kelola Sumber Data"
      @retry="refresh"
    />

    <!-- UNIFIED V6.3 SINGLE-PAGE DASHBOARD (ALL 4 LAYERS CONTINUOUSLY VISIBLE) -->
    <UApp v-else-if="dashboardData" :toaster="null">
      <!-- SCENE R1: 5 KPI CARDS + RAINFALL ALERT STREAM -->
      <div data-presentation-scene="rain-kpi" data-presentation-stage="kpi" class="space-y-6">
        <section data-animate-section aria-labelledby="rainfall-kpi-heading">
          <div class="mb-3.5 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p class="text-xs font-bold uppercase tracking-[0.14em] text-sky-700">Ringkasan</p>
              <h2 id="rainfall-kpi-heading" class="mt-0.5 text-xl font-bold text-slate-900">
                Kondisi Curah Hujan &amp; Iklim
              </h2>
            </div>
            <p class="text-xs font-medium text-slate-500">
              Rentang: <strong class="text-slate-700">{{ displayedRangeCaption }}</strong> · {{ activeYearCaption }}
              <template v-if="displayedEstateLabel"> · Fokus: <strong class="text-emerald-700">{{ displayedEstateLabel }}</strong></template>
            </p>
          </div>
          <MetricCardGrid :items="kpiItems" ariaLabel="Ringkasan KPI Rainfall" />
        </section>

        <!-- RAINFALL ALERT STREAM -->
        <div data-animate-section>
          <RainfallAlertStream
            :alerts="dashboardData.alerts"
            :source-label="streamSourceLabel"
            :daily-years="dailyAnalytics.coverageYears"
            :monthly-years="alertMonthlyYears"
          />
        </div>
      </div>

      <!-- SCENE R2: LAYER 1 HERO ROW (8 / 4 SPLIT) -->
      <section data-animate-section data-presentation-scene="rain-trend" data-presentation-stage="chart" class="grid grid-cols-1 gap-6 xl:grid-cols-12 items-stretch">
        <div class="xl:col-span-8 min-w-0">
          <RainfallMonthlyTrendChart
            :series="dashboardData.monthlySeries"
            :selected-year="displayedFilters.year"
            :selected-estate-label="displayedEstateLabel"
            :agregasi="displayedFilters.agregasi"
            :source-footer="headerSourceDetail"
          />
        </div>
        <div class="xl:col-span-4 min-w-0">
          <RainfallAnalysisHighlightCard
            :highlights="dashboardData.highlights"
            :polar-series="dashboardData.polarSeries"
            :monthly-peaks="topMonthlyPeaks"
            :selected-estate="displayedFilters.estate"
            :scope-badge="sorotanScopeBadge"
          />
        </div>
      </section>

      <!-- SCENE R3 & R4: LAYER 2 ANALYTICAL PAIR -->
      <section data-animate-section data-presentation-scene-group class="grid grid-cols-1 gap-6 lg:grid-cols-2 items-stretch">
        <div data-presentation-scene="rain-climate" data-presentation-stage="chart" class="min-w-0">
          <RainfallClimateDonutCard
            ref="climateDonutRef"
            :climate-monthly="dashboardData.climateMonthly"
            :climate-daily-bmkg="dashboardData.climateDailyBmkg"
            :estate-summaries="dashboardData.estateSummaries"
            :daily-available="dailyAnalytics.available"
            :selected-year="displayedFilters.year"
            :selected-estate="displayedFilters.estate"
            :bulan-awal="displayedFilters.startMonth"
            :bulan-akhir="displayedFilters.endMonth"
          />
        </div>
        <div data-presentation-scene="rain-quadrant" data-presentation-stage="chart" class="min-w-0">
          <RainfallIntensityQuadrantChart
            :quadrant-estates="quadrantEstateOverviews"
            :selected-estate="displayedFilters.estate"
            :selected-year="displayedFilters.year"
            :bulan-awal="displayedFilters.startMonth"
            :bulan-akhir="displayedFilters.endMonth"
          />
        </div>
      </section>

      <!-- SCENE R5: LAYER 3 FULL-WIDTH ESTATE RANKING -->
      <section data-animate-section data-presentation-scene="rain-ranking" data-presentation-stage="chart">
        <RainfallEstateRankingChart
          ref="estateRankingRef"
          :estate-summaries="rankedEstateOverviews"
          :selected-year="displayedFilters.year"
        />
      </section>

      <!-- SCENE R6: LAYER 4 FULL-WIDTH MONTHLY MATRIX + TOP-3 INLINE DAILY DRAWER -->
      <section data-animate-section data-presentation-scene="rain-matrix" data-presentation-stage="detail">
        <RainfallMonthlyMatrix
          ref="matrixRef"
          :estate-summaries="dashboardData.estateSummaries"
          :daily-buckets="dashboardData.dailyBuckets"
          :selected-year="displayedFilters.year"
          :bulan-awal="displayedFilters.startMonth"
          :bulan-akhir="displayedFilters.endMonth"
          :daily-available="dailyAnalytics.available"
          :daily-available-years="dailyAnalytics.coverageYears"
          :historical-years="dailyAnalytics.historicalYears"
        />
      </section>
    </UApp>
  </main>
</template>
