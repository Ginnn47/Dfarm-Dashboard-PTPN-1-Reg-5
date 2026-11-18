<script setup lang="ts">
import { computed, ref } from 'vue'
import { useProductionDashboard, type ProductionDashboardFilters } from '~/composables/useProductionDashboard'
import FilterGlobal, { type FilterField } from '~/components/dashboard/reusable/FilterGlobal.vue'
import MetricCardGrid from '~/components/dashboard/reusable/MetricCardGrid.vue'
import MetricCard, { type MetricCardItem } from '~/components/dashboard/reusable/MetricCard.vue'

useHead({ title: 'Component Lab | DFARM' })

const filters = ref<ProductionDashboardFilters>({ tahun: '', bulan: '', komoditas: '', kebun: '', afdeling: '', tahunTanam: '' })
const {
  activeSourceMeta,
  filteredRecords,
  monthlyData,
  metrics: kpis,
  estateData,
  afdelingData,
  plantingYearData,
  commodityOptions,
  estateOptions,
  afdelingOptions,
  plantingYearOptions,
  rkapDifferencePercent,
} = useProductionDashboard(filters)

const labEstateLevel = ref<'kebun' | 'afdeling'>('kebun')
const labComparisonLevel = ref<'kebun' | 'afdeling'>('kebun')

const labEstateChartData = computed(() =>
  labEstateLevel.value === 'afdeling' ? afdelingData.value : estateData.value
)
const labComparisonChartData = computed(() =>
  labComparisonLevel.value === 'afdeling' ? afdelingData.value : estateData.value
)

const demoState = ref<'loading' | 'empty' | 'error' | 'unavailable' | 'populated'>('loading')
const stateOptions = [
  { value: 'loading', label: 'Loading' },
  { value: 'empty', label: 'Empty' },
  { value: 'error', label: 'Error' },
  { value: 'unavailable', label: 'Unavailable' },
  { value: 'populated', label: 'Populated' },
] as const
const labMetricItems = computed<MetricCardItem[]>(() => [
  { id: 'actual', label: 'Total Produksi', icon: 'trend', value: kpis.value.totalActual, trend: rkapDifferencePercent.value, trendLabel: 'vs RKAP', status: kpis.value.variance != null && kpis.value.variance >= 0 ? 'positive' : 'negative', context: 'Realisasi agregat fixture' },
  { id: 'rkap', label: 'RKAP', icon: 'target', value: kpis.value.totalRkap, status: 'neutral', context: 'Rencana dari blok RKAP' },
  { id: 'achievement', label: 'Achievement', icon: 'achievement', value: kpis.value.achievement == null ? null : `${kpis.value.achievement.toFixed(1)}%`, empty: kpis.value.achievement == null, status: (kpis.value.achievement || 0) >= 100 ? 'positive' : 'warning', context: 'Realisasi / RKAP' },
  { id: 'variance', label: 'Variance', icon: 'variance', value: kpis.value.variance, empty: kpis.value.variance == null, status: (kpis.value.variance || 0) >= 0 ? 'positive' : 'negative', context: 'Realisasi - RKAP' },
  { id: 'productivity', label: 'Produktivitas (Protas)', icon: 'sprout', value: kpis.value.productivity, empty: kpis.value.productivity == null, status: 'neutral', context: 'Rasio realisasi / luas; satuan sumber tidak tercantum' },
])
const labFilterFields = computed<FilterField[]>(() => [
  { id: 'tahun', kind: 'dropdown', label: 'Tahun', value: filters.value.tahun, options: [{ value: '', label: 'Semua Tahun' }, { value: '2025', label: '2025 (konteks nama workbook)' }] },
  { id: 'range', kind: 'range', label: 'Rentang Analisis', preset: filters.value.rentangPreset || 'ytd', startMonth: Number(filters.value.bulanAwal || 1), endMonth: Number(filters.value.bulanAkhir || 12), maxMonth: 12 },
  { id: 'komoditas', kind: 'dropdown', label: 'Komoditas', value: filters.value.komoditas, options: [{ value: '', label: 'Semua Komoditas' }, ...commodityOptions.value] },
  { id: 'kebun', kind: 'dropdown', label: 'Kebun', value: filters.value.kebun, options: [{ value: '', label: 'Semua Kebun' }, ...estateOptions.value] },
  { id: 'afdeling', kind: 'dropdown', label: 'Afdeling', value: filters.value.afdeling, options: [{ value: '', label: 'Semua Afdeling' }, ...afdelingOptions.value] },
  { id: 'tahunTanam', kind: 'dropdown', label: 'Tahun Tanam', value: filters.value.tahunTanam, options: [{ value: '', label: 'Semua TT' }, ...plantingYearOptions.value] },
])
function changeLabFilter(id: string, value: string) { filters.value = { ...filters.value, [id]: value } }
function changeLabRange(_id: string, value: { preset: ProductionDashboardFilters['rentangPreset']; startMonth: number; endMonth: number }) {
  filters.value = { ...filters.value, bulan: '', rentangPreset: value.preset, bulanAwal: String(value.startMonth), bulanAkhir: String(value.endMonth) }
}
function resetLabFilters() { filters.value = { tahun: '', bulan: '', komoditas: '', kebun: '', afdeling: '', tahunTanam: '', rentangPreset: 'ytd', bulanAwal: '1', bulanAkhir: '12' } }
</script>

<template>
  <div class="space-y-10 pb-10">
    <section class="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-5 sm:px-7">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div class="flex items-center gap-2">
            <span class="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold tracking-wide text-amber-800">DEV</span>
            <p class="text-sm font-semibold text-slate-700">Development / Internal Preview</p>
          </div>
          <h1 class="mt-2 text-2xl font-bold tracking-tight text-slate-950">Component Lab</h1>
          <p class="mt-1 max-w-2xl text-sm leading-6 text-slate-600">Reusable visual components using a local, workbook-derived fixture. This is not live data or a production dashboard.</p>
        </div>
        <div class="rounded-xl border border-amber-200 bg-white/70 px-4 py-3 text-xs leading-5 text-slate-600">
          <p class="font-semibold text-slate-800">{{ activeSourceMeta.name }}</p>
          <p>Source: {{ activeSourceMeta.workbook }}</p>
          <p>Status: {{ activeSourceMeta.statusLabel }}</p>
        </div>
      </div>
    </section>

    <!-- SECTION 1: METRICS -->
    <section>
      <div class="mb-4 flex items-end justify-between gap-4">
        <div><p class="text-sm font-semibold text-sky-700">01 / METRICS</p><h2 class="text-xl font-bold text-slate-900">Production context</h2></div>
        <p class="text-xs text-slate-500">{{ filteredRecords.length.toLocaleString('id-ID') }} detail records</p>
      </div>
      <MetricCardGrid :items="labMetricItems" aria-label="Component Lab KPI" />
    </section>

    <!-- SECTION 2: FILTERS -->
    <section>
      <div class="mb-4"><p class="text-sm font-semibold text-sky-700">02 / FILTERS</p><h2 class="text-xl font-bold text-slate-900">Local fixture filters</h2></div>
      <FilterGlobal :fields="labFilterFields" :show-reset="true" @change="changeLabFilter" @range-change="changeLabRange" @reset="resetLabFilters" />
    </section>

    <!-- SECTION 3: CHARTS -->
    <section class="grid gap-6 xl:grid-cols-2">
      <DashboardReusableChartCard title="Tren Produksi Bulanan" description="Realisasi dibandingkan RKAP dalam urutan bulan sumber." :state="filteredRecords.length ? 'populated' : 'empty'" :footer="`Development Data · ${activeSourceMeta.workbook}`">
        <DashboardProdProductionTrendChart :data="monthlyData" />
      </DashboardReusableChartCard>

      <DashboardReusableChartCard
        :title="labEstateLevel === 'afdeling' ? 'Produksi per Afdeling' : 'Produksi per Kebun'"
        :description="labEstateLevel === 'afdeling' ? 'Peringkat afdeling berdasarkan realisasi agregat.' : 'Peringkat kebun berdasarkan realisasi agregat.'"
        :state="labEstateChartData.length ? 'populated' : 'empty'"
        :footer="`Menampilkan ${labEstateLevel === 'afdeling' ? 'Top 12 Afdeling' : 'Kebun'} · ${activeSourceMeta.workbook}`"
      >
        <template #actions>
          <DashboardReusableViewLevelToggle v-model="labEstateLevel" />
        </template>
        <DashboardProdProductionByEstateChart :data="labEstateChartData" :view-level="labEstateLevel" :max-items="5" />
      </DashboardReusableChartCard>

      <DashboardReusableChartCard
        :title="labComparisonLevel === 'afdeling' ? 'Realisasi vs RKAP per Afdeling' : 'Realisasi vs RKAP per Kebun'"
        :description="labComparisonLevel === 'afdeling' ? 'Perbandingan target dan realisasi per afdeling.' : 'Perbandingan target dan realisasi per kebun.'"
        :state="labComparisonChartData.length ? 'populated' : 'empty'"
        :footer="`Menampilkan ${labComparisonLevel === 'afdeling' ? 'Top 12 Afdeling' : 'Kebun'} · ${activeSourceMeta.workbook}`"
      >
        <template #actions>
          <DashboardReusableViewLevelToggle v-model="labComparisonLevel" />
        </template>
        <DashboardProdProductionActualVsRKAPChart :data="labComparisonChartData" :view-level="labComparisonLevel" :max-items="12" />
      </DashboardReusableChartCard>

      <DashboardReusableChartCard
        title="Produksi per Tahun Tanam (Layered Shadow Bar)"
        description="Target RKAP ditampilkan sebagai shadow bar amber di belakang realisasi hijau dengan persentase pencapaian."
        :state="plantingYearData.length ? 'populated' : 'empty'"
        :footer="`Development Data · ${activeSourceMeta.workbook}`"
      >
        <DashboardProdProductionByPlantingYearChart :data="plantingYearData" />
      </DashboardReusableChartCard>
    </section>

    <!-- PRODUCTION DATA STREAM -->
    <section>
      <div class="mb-3">
        <p class="text-sm font-semibold text-sky-700">STREAM / PASSIVE ATTENTION</p>
        <h2 class="text-xl font-bold text-slate-900">Production Data Stream</h2>
      </div>
      <DashboardProdProductionDataStream :records="filteredRecords" />
    </section>

    <!-- SECTION 4: DETAIL TABLE -->
    <section>
      <div class="mb-4"><p class="text-sm font-semibold text-sky-700">03 / DETAIL</p><h2 class="text-xl font-bold text-slate-900">Production records</h2></div>
      <DashboardReusableChartCard title="Detail per Kebun, Afdeling, dan Tahun Tanam" description="Baris detail sumber dengan pencarian, filter lokal, sorting, dan pagination." :state="filteredRecords.length ? 'populated' : 'empty'" :footer="`Source sheet: ${activeSourceMeta.sheet}`">
        <DashboardProdProductionTable :data="filteredRecords" :page-size="12" />
      </DashboardReusableChartCard>
    </section>

    <!-- SECTION 5: VISUALIZATION STATES -->
    <section>
      <div class="mb-4"><p class="text-sm font-semibold text-sky-700">04 / STATES</p><h2 class="text-xl font-bold text-slate-900">Visualization state QA</h2></div>
      <div class="mb-4 flex flex-wrap gap-2">
        <button v-for="option in stateOptions" :key="option.value" class="rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors" :class="demoState === option.value ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'" @click="demoState = option.value">{{ option.label }}</button>
      </div>
      <div class="grid gap-4 lg:grid-cols-2">
        <DashboardReusableChartCard title="Chart state" :state="demoState"><div class="flex h-48 items-center justify-center text-sm text-slate-500">Populated chart content</div></DashboardReusableChartCard>
        <MetricCard label="Metric state" :loading="demoState === 'loading'" :empty="demoState === 'empty' || demoState === 'unavailable'" :value="demoState === 'populated' ? 42500 : null" unit="kg" :status="demoState === 'error' ? 'negative' : 'neutral'" context="Controlled QA example" />
      </div>
    </section>
  </div>
</template>
