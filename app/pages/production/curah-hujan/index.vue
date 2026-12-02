<script setup lang="ts">
import { computed, ref } from 'vue'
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
  formatDateIndoShort,
  formatRainfallNumber,
  formatRainfallRangeCaption,
  getBmkgVisualMeta,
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
} = useRainfallDashboard()

const pageContainer = ref<HTMLElement | null>(null)
const rangePreset = ref<AnalysisRangePreset>('ytd')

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
  if (isLoading.value) return 'warning'
  return dashboardData.value ? 'success' : 'warning'
})

const selectedEstateLabel = computed<string | null>(() => {
  if (selectedEstate.value === 'ALL') return null
  const found = availableEstates.value.find((e) => e.estateCode === selectedEstate.value)
  return found ? `${found.estateName} (${found.estateCode})` : selectedEstate.value
})

const activeRangeCaption = computed(() =>
  formatRainfallRangeCaption(bulanAwal.value, bulanAkhir.value),
)

const activeYearCaption = computed(() => {
  if (selectedYear.value !== 'ALL') return String(selectedYear.value)
  const years = availableYears.value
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

const kpiItems = computed<MetricCardItem[]>(() => {
  const kpi = dashboardData.value?.kpi
  if (!kpi) return []

  const rainfallLabel =
    selectedEstate.value !== 'ALL'
      ? 'Total Curah Hujan'
      : agregasi.value === 'max'
        ? 'Puncak Curah Hujan'
        : 'Rata-rata Curah Hujan'

  const peakBmkg = getBmkgVisualMeta(kpi.maxDailyBmkg)
  const peakContext = kpi.maxDailyEstate
    ? `${kpi.maxDailyEstate} (${formatDateIndoShort(kpi.maxDailyDateIso)})${peakBmkg ? ` · ${peakBmkg.shortLabel}` : ''}`
    : 'Belum ada puncak harian teramati'

  const qText = kpi.schmidtQ !== null ? `${formatRainfallNumber(kpi.schmidtQ, 1)}%` : '—'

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
      context: `${activeRangeCaption.value} · ${activeYearCaption.value}`,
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
      context: `${formatRainfallNumber(kpi.rainyDaySharePct, 1)}% dari hari teramati`,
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
      id: 'max-daily',
      label: 'Puncak Harian Max',
      value: kpi.maxDailyMm,
      unit: 'mm/hr',
      icon: Alert02Icon,
      accent: 'border-t-rose-600',
      iconColor: 'text-emerald-700',
      tone: 'emerald',
      customFormatter: (v: number) => formatRainfallNumber(v, 1),
      context: peakContext,
    },
    {
      id: 'climate-type',
      label: 'Klasifikasi Iklim',
      value: `Tipe ${kpi.climateType}`,
      icon: SunCloud01Icon,
      accent: 'border-t-amber-600',
      iconColor: 'text-emerald-700',
      tone: 'emerald',
      context: `${kpi.climateLabel} · Q = ${qText} · ${kpi.reportingEstatesCount}/${kpi.totalEstatesCount} kebun`,
    },
  ]
})

const streamSourceLabel = computed(() =>
  activeSourceId.value === 'google-sheets' ? 'Google Sheets' : 'Development Data',
)

const sorotanScopeBadge = computed(() => {
  if (selectedEstateLabel.value) {
    return selectedYear.value === 'ALL'
      ? `${selectedEstate.value} · Semua Thn`
      : `${selectedEstate.value} · ${selectedYear.value}`
  }
  return selectedYear.value === 'ALL' ? 'Semua Tahun' : String(selectedYear.value)
})
</script>

<template>
  <main ref="pageContainer" class="space-y-6 pb-12">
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
      :source-loading="isLoading"
      :updated-at="dashboardMeta?.generatedAt ?? null"
    />

    <!-- INITIAL REMOTE LOADING STATE -->
    <DataLoadingState
      v-if="activeSourceId === 'google-sheets' && isLoading && !dashboardData"
      status="loading"
      title="Memuat Data Rainfall"
      description="Dashboard sedang mengambil data curah hujan harian tervalidasi dari Google Sheets melalui backend Nitro."
      badge-text="Google Sheets · Memuat data..."
    />

    <!-- HONEST REMOTE ERROR STATE (ZERO SILENT FALLBACK) -->
    <DataLoadingState
      v-else-if="activeSourceId === 'google-sheets' && isError && !dashboardData"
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
    <template v-else-if="dashboardData">
      <!-- ONE SINGLE FILTER GLOBAL BAR -->
      <FilterGlobal
        data-animate-section
        tone="emerald"
        :columns="4"
        :fields="filterFields"
        :chips="filterChips"
        :status-text="filterStatusText"
        :status-loading="isLoading"
        status-loading-text="Menyelaraskan data..."
        progress-placement="footer"
        :show-reset="hasActiveFilters"
        @change="handleFilterChange"
        @range-change="handleRangeChange"
        @remove-chip="handleRemoveChip"
        @reset="handleResetAll"
      />

      <!-- 5 KPI CARDS -->
      <section data-animate-section aria-labelledby="rainfall-kpi-heading">
        <div class="mb-3.5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p class="text-xs font-bold uppercase tracking-[0.14em] text-sky-700">Ringkasan</p>
            <h2 id="rainfall-kpi-heading" class="mt-0.5 text-xl font-bold text-slate-900">
              Kondisi Curah Hujan &amp; Iklim
            </h2>
          </div>
          <p class="text-xs font-medium text-slate-500">
            Rentang: <strong class="text-slate-700">{{ activeRangeCaption }}</strong> · {{ activeYearCaption }}
            <template v-if="selectedEstateLabel"> · Fokus: <strong class="text-emerald-700">{{ selectedEstateLabel }}</strong></template>
          </p>
        </div>
        <MetricCardGrid :items="kpiItems" aria-label="Ringkasan KPI Rainfall" />
      </section>

      <!-- RAINFALL ALERT STREAM (DARK BOTANICAL TICKER) -->
      <div data-animate-section>
        <RainfallAlertStream
          :alerts="dashboardData.alerts"
          :source-label="streamSourceLabel"
        />
      </div>

      <!-- LAYER 1: HERO ROW (8 / 4 SPLIT) -->
      <section data-animate-section class="grid grid-cols-1 gap-6 xl:grid-cols-12 items-stretch">
        <div class="xl:col-span-8 min-w-0">
          <RainfallMonthlyTrendChart
            :series="dashboardData.monthlySeries"
            :selected-year="selectedYear"
            :selected-estate-label="selectedEstateLabel"
            :agregasi="agregasi"
            :source-footer="headerSourceDetail"
          />
        </div>
        <div class="xl:col-span-4 min-w-0">
          <RainfallAnalysisHighlightCard
            :highlights="dashboardData.highlights"
            :polar-series="dashboardData.polarSeries"
            :estate-summaries="dashboardData.estateSummaries"
            :daily-buckets="dashboardData.dailyBuckets"
            :selected-estate="selectedEstate"
            :selected-year="selectedYear"
            :bulan-awal="bulanAwal"
            :bulan-akhir="bulanAkhir"
            :scope-badge="sorotanScopeBadge"
          />
        </div>
      </section>

      <!-- LAYER 2: ANALYTICAL PAIR (50% | 50%) -->
      <section data-animate-section class="grid grid-cols-1 gap-6 lg:grid-cols-2 items-stretch">
        <RainfallClimateDonutCard
          :climate-monthly="dashboardData.climateMonthly"
          :climate-daily-bmkg="dashboardData.climateDailyBmkg"
        />
        <RainfallIntensityQuadrantChart
          :quadrant-estates="dashboardData.quadrantEstates"
          :selected-estate="selectedEstate"
          :selected-year="selectedYear"
          :bulan-awal="bulanAwal"
          :bulan-akhir="bulanAkhir"
        />
      </section>

      <!-- LAYER 3: FULL-WIDTH ESTATE RANKING -->
      <section data-animate-section>
        <RainfallEstateRankingChart
          :estate-summaries="dashboardData.estateSummaries"
          :selected-year="selectedYear"
        />
      </section>

      <!-- LAYER 4: FULL-WIDTH MONTHLY MATRIX + ANTI-REDUNDANT INLINE DAILY DRAWER -->
      <section data-animate-section>
        <RainfallMonthlyMatrix
          :estate-summaries="dashboardData.estateSummaries"
          :daily-buckets="dashboardData.dailyBuckets"
          :selected-year="selectedYear"
          :bulan-awal="bulanAwal"
          :bulan-akhir="bulanAkhir"
        />
      </section>
    </template>
  </main>
</template>