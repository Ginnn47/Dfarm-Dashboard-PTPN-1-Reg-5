<script setup lang="ts">
import {
  Plant03Icon,
  Leaf01Icon,
  AutoConversationsIcon,
  City02Icon,
  Activity04Icon,
  DatabaseSearchIcon,
  ComingSoon01Icon,
  BoxesIcon,
  MoneyBag02Icon,
  Target01Icon,
  GitCompareIcon,
  TrendingUpIcon,
  AlertCircleIcon,
  Chart02Icon,
  Calendar03Icon,
  Database01Icon,
  ArrowUpRight01Icon,
  File01Icon,
  ArrowLeft01Icon,
  Settings02Icon,
  Calendar01Icon,
  ArrowDown01Icon,
} from '@hugeicons/core-free-icons'
import DataLoadingState from '~/components/dashboard/reusable/DataLoadingState.vue'
import HeaderGlobal from '~/components/dashboard/reusable/HeaderGlobal.vue'
import FilterGlobal, { type FilterChip, type FilterField } from '~/components/dashboard/reusable/FilterGlobal.vue'
import MetricCardGrid from '~/components/dashboard/reusable/MetricCardGrid.vue'
import KayuNavigation from '~/components/dashboard/newcomodity/KayuNavigation.vue'
import type { MetricCardItem } from '~/components/dashboard/reusable/MetricCard.vue'
import { onMounted, onBeforeUnmount, computed, ref, watch, nextTick } from 'vue'
import { usePresentationMode } from '~/composables/usePresentationMode'
import { formatNumberCompact } from '~/utils/formatters'
import {
  productionMonthOptions,
  productionYearOptions,
  useProductionDashboard,
  type ProductionDashboardFilters,
} from '~/composables/useProductionDashboard'
import { aggregateMonthly } from '~/data/production/types'

useHead({ title: 'Production Monitoring | DFARM' })

const filters = ref<ProductionDashboardFilters>({
  tahun: '',
  bulan: '',
  rentangPreset: 'ytd',
  bulanAwal: '1',
  bulanAkhir: '12',
  komoditas: '',
  kebun: '',
  afdeling: '',
  tahunTanam: '',
})
const draftFilters = ref<ProductionDashboardFilters>({ ...filters.value })
const plantingYearMode = ref<'actual' | 'productivity'>('actual')
const estateChartLevel = ref<'kebun' | 'afdeling'>('kebun')
const comparisonChartLevel = ref<'kebun' | 'afdeling'>('kebun')

const {
  activeSourceId,
  activeSourceMeta,
  isAvailable,
  isNotConnected,
  isLoading,
  isError,
  sourceError,
  refreshSource,
  setActiveSource,
  filteredRecords,
  periodRecords,
  monthlyData,
  metrics,
  estateData,
  afdelingData,
  plantingYearData,
  yearOptions,
  commodityOptions,
  estateOptions,
  afdelingOptions,
  plantingYearOptions,
  comparisonAvailable,
  rkapDifferencePercent,
  peakMonth,
  leadingEstate,
  belowTargetEstates,
  selectedMonth,
  selectedRange,
} = useProductionDashboard(filters)

const allMonthlyData = computed(() => aggregateMonthly(filteredRecords.value))
const productionFilterFields = computed<FilterField[]>(() => [
  { id: 'tahun', kind: 'dropdown', label: 'Tahun', value: filters.value.tahun, options: [{ value: '', label: 'Semua Tahun' }, ...yearOptions.value] },
  { id: 'range', kind: 'range', label: 'Rentang Analisis', preset: filters.value.rentangPreset || 'ytd', startMonth: Number(filters.value.bulanAwal || filters.value.bulan || 1), endMonth: Number(filters.value.bulanAkhir || filters.value.bulan || 12), maxMonth: 12 },
  { id: 'komoditas', kind: 'dropdown', label: 'Komoditas', value: filters.value.komoditas, options: [{ value: '', label: 'Semua Komoditas' }, ...commodityOptions.value] },
  { id: 'kebun', kind: 'dropdown', label: 'Kebun', value: filters.value.kebun, options: [{ value: '', label: 'Semua Kebun' }, ...estateOptions.value] },
  { id: 'afdeling', kind: 'dropdown', label: 'Afdeling', value: filters.value.afdeling, options: [{ value: '', label: 'Semua Afdeling' }, ...afdelingOptions.value] },
  { id: 'tahunTanam', kind: 'dropdown', label: 'Tahun Tanam', value: filters.value.tahunTanam, options: [{ value: '', label: 'Semua TT' }, ...plantingYearOptions.value] },
])
const hasProductionFilters = computed(() => Boolean(filters.value.tahun || filters.value.komoditas || filters.value.kebun || filters.value.afdeling || filters.value.tahunTanam || filters.value.rentangPreset !== 'ytd' || filters.value.bulanAwal !== '1' || filters.value.bulanAkhir !== '12'))
const productionFilterChips = computed<FilterChip[]>(() => {
  const chips: FilterChip[] = []
  if (filters.value.tahun) {
    chips.push({ id: 'tahun', label: 'Tahun', value: filters.value.tahun })
  }
  if (filters.value.rentangPreset !== 'ytd' || filters.value.bulanAwal !== '1' || filters.value.bulanAkhir !== '12') {
    chips.push({ id: 'range', label: 'Rentang Analisis', value: productionRangeLabel.value })
  }
  if (filters.value.komoditas) {
    const label = commodityOptions.value.find((o) => o.value === filters.value.komoditas)?.label || filters.value.komoditas
    chips.push({ id: 'komoditas', label: 'Komoditas', value: label })
  }
  if (filters.value.kebun) {
    const label = estateOptions.value.find((o) => o.value === filters.value.kebun)?.label || filters.value.kebun
    chips.push({ id: 'kebun', label: 'Kebun', value: label })
  }
  if (filters.value.afdeling) {
    const label = afdelingOptions.value.find((o) => o.value === filters.value.afdeling)?.label || filters.value.afdeling
    chips.push({ id: 'afdeling', label: 'Afdeling', value: label })
  }
  if (filters.value.tahunTanam) {
    chips.push({ id: 'tahunTanam', label: 'Tahun Tanam', value: filters.value.tahunTanam })
  }
  return chips
})
function changeProductionFilter(id: string, value: string) {
  filters.value = { ...filters.value, [id]: value }
}
function changeProductionRange(_id: string, value: { preset: ProductionDashboardFilters['rentangPreset']; startMonth: number; endMonth: number }) {
  filters.value = { ...filters.value, bulan: '', rentangPreset: value.preset, bulanAwal: String(value.startMonth), bulanAkhir: String(value.endMonth) }
}
function removeProductionChip(id: string) {
  if (id === 'range') {
    filters.value = { ...filters.value, bulan: '', rentangPreset: 'ytd', bulanAwal: '1', bulanAkhir: '12' }
    return
  }
  filters.value = { ...filters.value, [id]: '' }
}
const productionKpiItems = computed<MetricCardItem[]>(() => [
  { id: 'actual', label: 'Total Produksi', icon: BoxesIcon, tone: 'emerald', value: metrics.value.totalActual, unit: 'Kg', trend: rkapDifferencePercent.value, trendLabel: 'vs RKAP', status: metrics.value.variance != null && metrics.value.variance >= 0 ? 'positive' : 'negative', context: 'Realisasi pada konteks filter' },
  { id: 'rkap', label: 'RKAP Produksi', icon: MoneyBag02Icon, tone: 'emerald', value: metrics.value.totalRkap, unit: 'Kg', status: 'neutral', context: 'Rencana pada konteks yang sama' },
  { id: 'achievement', label: 'Pencapaian', icon: Target01Icon, tone: 'emerald', value: metrics.value.achievement == null ? null : `${metrics.value.achievement.toFixed(1).replace('.', ',')}%`, empty: metrics.value.achievement == null, status: (metrics.value.achievement || 0) >= 100 ? 'positive' : 'warning', context: 'Realisasi / RKAP' },
  { id: 'variance', label: 'Selisih', icon: GitCompareIcon, tone: 'emerald', value: metrics.value.variance, unit: 'Kg', empty: metrics.value.variance == null, status: (metrics.value.variance || 0) >= 0 ? 'positive' : 'negative', context: 'Realisasi - RKAP' },
  { id: 'productivity', label: 'Produktivitas (Protas)', icon: Plant03Icon, tone: 'emerald', value: metrics.value.productivity, unit: 'Kg/Ha', empty: metrics.value.productivity == null, status: 'positive', context: 'Rasio realisasi / luas; satuan sumber tidak tercantum' },
])

const productionRangeLabel = computed(() => {
  const start = productionMonthOptions[selectedRange.value.start - 1]?.label || ''
  const end = productionMonthOptions[selectedRange.value.end - 1]?.label || ''
  return start === end ? start : `${start}–${end}`
})

function applyProductionFilters() {
  filters.value = { ...filters.value }
}

function resetProductionFilters() {
  filters.value = { tahun: '', bulan: '', rentangPreset: 'ytd', bulanAwal: '1', bulanAkhir: '12', komoditas: '', kebun: '', afdeling: '', tahunTanam: '' }
  draftFilters.value = { ...filters.value }
}

const currentEstateChartData = computed(() =>
  estateChartLevel.value === 'afdeling' ? afdelingData.value : estateData.value
)
const estateChartTitle = computed(() =>
  estateChartLevel.value === 'afdeling' ? 'Kontribusi Produksi per Afdeling' : 'Kontribusi Produksi per Kebun'
)
const estateChartDescription = computed(() =>
  estateChartLevel.value === 'afdeling'
    ? 'Proporsi produksi berdasarkan afdeling (Top 5 & Lainnya).'
    : 'Proporsi produksi berdasarkan kebun (Top 5 & Lainnya).'
)
const estateChartFooter = computed(() =>
  estateChartLevel.value === 'afdeling'
    ? `Top 5 afdeling terbesar + Lainnya (${afdelingData.value.length} total afdeling)`
    : `Top 5 kebun terbesar + Lainnya (${estateData.value.length} total kebun)`
)

const currentComparisonChartData = computed(() =>
  comparisonChartLevel.value === 'afdeling' ? afdelingData.value : estateData.value
)
const comparisonChartTitle = computed(() =>
  comparisonChartLevel.value === 'afdeling' ? 'Realisasi vs RKAP per Afdeling' : 'Realisasi vs RKAP'
)
const comparisonChartDescription = computed(() =>
  comparisonChartLevel.value === 'afdeling'
    ? 'Perbandingan target dan realisasi per afdeling dalam cakupan data yang sama.'
    : 'Perbandingan target dan realisasi per kebun dalam cakupan data yang sama.'
)
const comparisonChartFooter = computed(() =>
  comparisonChartLevel.value === 'afdeling'
    ? `${afdelingData.value.length} afdeling terdata · Menampilkan Top 7 (drag/scroll mouse untuk melihat seluruhnya)`
    : comparisonAvailable.value
      ? estateData.value.length > 7
        ? `${estateData.value.length} kebun terdata · Menampilkan Top 7 (drag/scroll mouse untuk melihat seluruhnya)`
        : 'Realisasi = Hijau · RKAP = Amber'
      : 'RKAP tidak tersedia untuk kombinasi filter ini.'
)

const tableDescription = computed(() =>
  selectedMonth.value
    ? `Nilai realisasi dan RKAP ditampilkan untuk ${productionMonthOptions[selectedMonth.value - 1]?.label}.`
    : 'Baris detail per kebun, afdeling, dan tahun tanam dengan filter, sorting, dan pencarian.'
)

function formatCompact(value: number | null | undefined) {
  if (value == null) return 'Tidak tersedia'
  return formatNumberCompact(value)
}
const pageContainer = ref<HTMLElement | null>(null)
const {
  isActive: isPresentationActive,
  isFilterPanelOpen,
  registerPageBridge,
} = usePresentationMode()

let unregisterPresentationBridge: (() => void) | null = null

const PRESET_MONTH_BOUNDS: Record<string, [string, string]> = {
  ytd: ['1', '12'],
  q1: ['1', '3'],
  q2: ['4', '6'],
  q3: ['7', '9'],
  q4: ['10', '12'],
  sem1: ['1', '6'],
  sem2: ['7', '12'],
}

watch(isFilterPanelOpen, async (open) => {
  if (!open || !isPresentationActive.value) return
  await nextTick()
  document.querySelector<HTMLElement>('[data-presentation-filter-host]')?.scrollIntoView({
    behavior: 'smooth',
    block: 'start',
  })
})

useDashboardEntranceAnimation(pageContainer, {
  isReady: computed(() => !isLoading.value),
})
const awaitingMount = ref(true)
onMounted(() => {
  awaitingMount.value = false
  unregisterPresentationBridge = registerPageBridge('production', {
    getStatus: () => {
      if (awaitingMount.value || isLoading.value) return 'loading'
      if (isNotConnected.value || isError.value) return 'error'
      if (filteredRecords.value.length === 0) return 'empty'
      return 'ready'
    },
    getErrorMessage: () => sourceError.value,
    setViewMode: async (sceneId, modeIndex) => {
      if (sceneId === 'P3') estateChartLevel.value = modeIndex === 1 ? 'afdeling' : 'kebun'
      else if (sceneId === 'P4') comparisonChartLevel.value = modeIndex === 1 ? 'afdeling' : 'kebun'
      else if (sceneId === 'P5') plantingYearMode.value = modeIndex === 1 ? 'productivity' : 'actual'
      await nextTick()
    },
    applyFilterPreset: (preset) => {
      const next = { ...filters.value }
      if (typeof preset.tahun === 'string') next.tahun = preset.tahun
      if (preset.rentangPreset && PRESET_MONTH_BOUNDS[preset.rentangPreset]) {
        const [start, end] = PRESET_MONTH_BOUNDS[preset.rentangPreset]!
        next.bulan = ''
        next.rentangPreset = preset.rentangPreset as ProductionDashboardFilters['rentangPreset']
        next.bulanAwal = start
        next.bulanAkhir = end
      }
      filters.value = next
    },
    resetFilterState: () => resetProductionFilters(),
    retryLoad: () => refreshSource(),
    getActiveFilterSummary: () => {
      if (!hasProductionFilters.value) return null
      return productionFilterChips.value.map((chip) => chip.value).join(' · ')
    },
  })
})
onBeforeUnmount(() => {
  unregisterPresentationBridge?.()
  unregisterPresentationBridge = null
})
</script>

<template>
  <div ref="pageContainer" class="space-y-7 pb-10">
    <HeaderGlobal data-animate-section
      :breadcrumbs="[{ label: 'Production', to: '/production', icon: Leaf01Icon }, { label: 'Production Monitoring' }]"
      title="Production Monitoring"
      source-link="/data-source" source-link-label="Pusat Data Source" tone="emerald"
      :source-name="activeSourceId === 'google-sheets' ? 'sheets' : 'DataDev'"
      :source-detail="activeSourceId === 'google-sheets' ? 'Spreadsheets Tahun Tanam' : activeSourceMeta.workbook || 'Data Produksi 2026.xlsx'"
      :source-tone="activeSourceId !== 'google-sheets' ? 'neutral' : isLoading ? 'warning' : activeSourceMeta.connectionStatus === 'failed' || activeSourceMeta.dataStatus === 'invalid' || activeSourceMeta.dataStatus === 'error' ? 'error' : activeSourceMeta.connectionStatus === 'connected' && activeSourceMeta.dataStatus === 'success' ? 'success' : 'warning'"
      :updated-at="activeSourceId === 'google-sheets' ? activeSourceMeta.lastSuccessful || activeSourceMeta.lastUpdated : null"
      :source-loading="isLoading" />

    <!-- Remote source loading state -->
    <DataLoadingState
      v-if="awaitingMount || isLoading"
      status="loading"
      title="Memuat Data Production"
      description="Dashboard sedang mengambil data tervalidasi dari Google Sheets melalui backend Nitro."
      :badge-text="`${activeSourceMeta.name} · Memuat data...`"
    />

    <!-- NOT-CONNECTED/ERROR STATE FOR REMOTE SOURCES -->
    <DataLoadingState
      v-else-if="isNotConnected || isError"
      status="error"
      :title="isError ? 'Data Production Gagal Dimuat' : 'Data Produksi Belum Tersedia'"
      :description="sourceError || `Respons sumber ${activeSourceMeta.name} tidak dapat diproses.\nPeriksa koneksi, izin akses, atau coba muat ulang data.`"
      :badge-text="`${activeSourceMeta.name} · ${isError ? 'Gagal terhubung' : activeSourceMeta.statusLabel}`"
      :show-retry="isError"
      retry-text="Coba Lagi"
      @retry="refreshSource"
    >
      <template #actions>

        <NuxtLink
          to="/data-source"
          class="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 px-5 py-2.5 text-xs sm:text-sm font-semibold shadow-2xs transition-colors cursor-pointer"
        >
          <HugeiconsIcon :icon="Settings02Icon" :size="16" />
          <span>Kelola Pengaturan Sumber Data</span>
        </NuxtLink>
      </template>
    </DataLoadingState>

    <!-- FULL PHASE 2.6 DASHBOARD (RENDERED WHEN SOURCE IS AVAILABLE) -->
    <template v-else>
      <div
        v-show="!isPresentationActive || isFilterPanelOpen"
        data-presentation-ui
        data-presentation-filter-host
      >
        <FilterGlobal data-animate-section :fields="productionFilterFields" :chips="productionFilterChips" :show-reset="hasProductionFilters" :loading="isLoading" tone="emerald"
          :status-text="`${filteredRecords.length.toLocaleString('id-ID')} Record Detail`"
          @change="changeProductionFilter" @range-change="changeProductionRange" @remove-chip="removeProductionChip" @reset="resetProductionFilters" />
      </div>

      <!-- SCENE P1: KPI Grid + Production Data Stream -->
      <div data-presentation-scene="prod-kpi" data-presentation-stage="kpi" class="space-y-6">
        <section data-animate-section aria-labelledby="metric-summary">
          <div class="mb-4 flex items-end justify-between gap-4">
            <div><p class="text-xs font-bold uppercase tracking-[0.14em] text-sky-700">Ringkasan</p><h2 id="metric-summary" class="mt-1 text-xl font-bold text-slate-900">Kondisi produksi</h2></div>
            <p class="text-xs font-medium text-slate-500">Rentang: {{ productionRangeLabel }} {{ filters.tahun || '(Semua Tahun)' }}</p>
          </div>
          <MetricCardGrid :items="productionKpiItems" aria-label="Production KPI" />
        </section>
        <!-- Production Data Stream as passive attention layer -->
        <section data-animate-section aria-label="Production stream ticker">
          <DashboardProdProductionDataStream
            :records="periodRecords"
            :source-label="activeSourceId === 'google-sheets' ? 'Google Sheets' : 'Development Data'"
          />
        </section>
      </div>

      <!-- SCENE P2: Tren Produksi + Sorotan Analisis -->
      <section
        data-animate-section data-presentation-scene="prod-trend" data-presentation-stage="chart"
        class="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_220px]"
      >
        <DashboardReusableChartCard
          title="Tren Produksi"
          :icon="Chart02Icon"
          :icon-tone="selectedMonth ? 'emerald' : 'emerald'"
          :description="selectedMonth ? ('Realisasi vs RKAP · Spotlight: ' + (productionMonthOptions[selectedMonth - 1]?.label || '') + ' ' + (filters.tahun || '2026')) : 'Realisasi dan RKAP bulanan dari sumber Production aktif.'"
          :state="monthlyData.length ? 'populated' : 'empty'"
          :footer="activeSourceMeta.workbook ? `${activeSourceMeta.name} · ${activeSourceMeta.workbook}` : activeSourceMeta.name"
        >
          <template #actions>
            <div
              v-if="selectedMonth"
              class="inline-flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 shadow-2xs"
            >
              <HugeiconsIcon :icon="Calendar01Icon" class="size-4 text-slate-700" />
              <span>{{ productionMonthOptions[selectedMonth - 1]?.label }} {{ filters.tahun || '2026' }}</span>
              <HugeiconsIcon :icon="ArrowDown01Icon" class="size-3.5 text-slate-500" />
            </div>
          </template>
          <DashboardProdProductionTrendChart
            :data="monthlyData"
            :full-data="allMonthlyData"
            :selected-month="selectedMonth"
          />
        </DashboardReusableChartCard>
        
        <aside
          class="overflow-hidden rounded-xl border border-emerald-800 bg-[#006e2d] p-4 text-white shadow-sm"
          style="background-image: linear-gradient(135deg, rgba(0, 62, 28, 0.78), rgba(0, 83, 41, 0.48)), url('/images/emerald-gold-botanical-waves.png'); background-position: 22% center; background-size: cover"
          aria-label="Analytical highlights"
        >
          <div class="flex items-center gap-2"><HugeiconsIcon :icon="Activity04Icon" :size="20" :stroke-width="2.2" class="text-amber-200 shrink-0" /><p class="text-[11px] font-bold uppercase tracking-[0.12em] text-amber-200">Sorotan analisis</p></div>
          <dl class="mt-4 space-y-4">
            <div class="border-b border-white/15 pb-4"><dt class="flex items-center gap-1.5 text-xs text-amber-200/75"><HugeiconsIcon :icon="TrendingUpIcon" :size="15" :stroke-width="2.2" class="text-amber-200 shrink-0" />Puncak produksi</dt><dd class="mt-1 text-base font-semibold">{{ peakMonth?.monthLabel || 'Tidak tersedia' }}</dd><p class="mt-0.5 text-[11px] text-emerald-100/75">{{ formatCompact(peakMonth?.actual) }} realisasi</p></div>
            <div class="border-b border-white/15 pb-4"><dt class="flex items-center gap-1.5 text-xs text-amber-200/75"><HugeiconsIcon :icon="City02Icon" :size="15" :stroke-width="2.2" class="text-amber-200 shrink-0" />Kebun teratas</dt><dd class="mt-1 text-base font-semibold leading-snug">{{ leadingEstate?.estate || 'Tidak tersedia' }}</dd><p class="mt-0.5 text-[11px] text-emerald-100/75">{{ formatCompact(leadingEstate?.actual) }} realisasi</p></div>
            <div><dt class="flex items-center gap-1.5 text-xs text-amber-200/75"><HugeiconsIcon :icon="AlertCircleIcon" :size="15" :stroke-width="2.2" class="text-amber-200 shrink-0" />Perlu ditinjau</dt><dd class="mt-1 text-base font-semibold">{{ belowTargetEstates }} kebun</dd><p class="mt-0.5 text-[11px] leading-relaxed text-emerald-100/75">Memiliki selisih negatif terhadap RKAP pada konteks filter.</p></div>
          </dl>
        </aside>
      </section>

      <section data-animate-section data-presentation-scene-group class="grid gap-6 2xl:grid-cols-2">
        <!-- SCENE P3: Produksi per Kebun / Afdeling -->
        <div data-presentation-scene="prod-estate" data-presentation-stage="chart" class="min-w-0">
          <DashboardReusableChartCard
            :title="estateChartTitle"
            :icon="City02Icon"
            :description="estateChartDescription"
            :state="currentEstateChartData.length ? 'populated' : 'empty'"
            :footer="estateChartFooter"
          >
            <template #actions>
              <DashboardReusableViewLevelToggle v-model="estateChartLevel" />
            </template>
            <DashboardProdProductionByEstateChart
              :data="currentEstateChartData"
              :view-level="estateChartLevel"
              :max-items="5"
            />
          </DashboardReusableChartCard>
        </div>

        <!-- SCENE P4: Realisasi vs RKAP -->
        <div data-presentation-scene="prod-rkap" data-presentation-stage="chart" class="min-w-0">
          <DashboardReusableChartCard
            :title="comparisonChartTitle"
            :icon="AutoConversationsIcon"
            :description="comparisonChartDescription"
            :state="currentComparisonChartData.length ? 'populated' : 'empty'"
            :footer="comparisonChartFooter"
          >
            <template #actions>
              <DashboardReusableViewLevelToggle v-model="comparisonChartLevel" />
            </template>
            <DashboardProdProductionActualVsRKAPChart
              v-if="comparisonAvailable"
              :data="currentComparisonChartData"
              :view-level="comparisonChartLevel"
              :max-items="7"
            />
          </DashboardReusableChartCard>
        </div>
      </section>

      <!-- SCENE P5: Produksi berdasarkan Tahun Tanam -->
      <section data-animate-section data-presentation-scene="prod-planting-year" data-presentation-stage="chart">
        <DashboardReusableChartCard
          title="Produksi berdasarkan Tahun Tanam"
          :icon="Calendar03Icon"
          icon-tone="emerald"
          description="Tahun tanam analitis; tidak sama dengan tahun pelaporan. Menampilkan target acuan RKAP (shadow bar) dan realisasi dengan label persentase capaian."
          :state="plantingYearData.length ? 'populated' : 'empty'"
          :footer="plantingYearMode === 'actual' ? 'Layer bayangan amber = Target RKAP · Bar hijau = Realisasi · Angka di atas bar = % Pencapaian' : 'Produktivitas adalah rasio realisasi terhadap luas; satuan sumber tidak tercantum.'"
        >
          <template #actions>
            <div class="inline-flex rounded-lg bg-slate-100 p-0.5" aria-label="Planting year analysis mode">
              <button
                class="rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors"
                :class="plantingYearMode === 'actual' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'"
                @click="plantingYearMode = 'actual'"
              >
                Produksi (vs RKAP)
              </button>
              <button
                class="rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors"
                :class="plantingYearMode === 'productivity' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'"
                @click="plantingYearMode = 'productivity'"
              >
                Produktivitas
              </button>
            </div>
          </template>
          <DashboardProdProductionByPlantingYearChart
            :data="plantingYearData"
            :mode="plantingYearMode"
            :records="filteredRecords"
            :selected-range="selectedRange"
          />
        </DashboardReusableChartCard>
      </section>

      <section data-animate-section data-presentation-scene="prod-table" data-presentation-stage="detail">
        <div class="mb-4"><p class="text-xs font-bold uppercase tracking-[0.14em] text-sky-700">Detail</p><h2 class="mt-1 text-xl font-bold text-slate-900">Detail Produksi</h2></div>
        <DashboardReusableChartCard title="Detail kebun dan tahun tanam" :icon="DatabaseSearchIcon" :description="tableDescription" :state="periodRecords.length ? 'populated' : 'empty'" :footer="activeSourceMeta.sheet ? `Source sheet: ${activeSourceMeta.sheet}` : activeSourceMeta.name">
          <DashboardProdProductionTable :data="periodRecords" :page-size="12" />
        </DashboardReusableChartCard>
      </section>
    </template>
    <KayuNavigation data-animate-section v-if="!isPresentationActive" />
  </div>
</template>
