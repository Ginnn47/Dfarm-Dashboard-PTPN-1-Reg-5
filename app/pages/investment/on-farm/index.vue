<script setup lang="ts">
import { ref, onMounted, computed, watch } from 'vue'
import {
  Plant03Icon,
  SoilMoistureFieldIcon,
  DatabaseSearchIcon,
  Database01Icon,
  ArrowUpRight01Icon,
  File01Icon,
  AlertCircleIcon,
  RefreshIcon,
  ArrowLeft01Icon,
  Settings02Icon,
} from '@hugeicons/core-free-icons'
import DataLoadingState from '~/components/dashboard/reusable/DataLoadingState.vue'
import HeaderGlobal from '~/components/dashboard/reusable/HeaderGlobal.vue'
import { HugeiconsIcon } from '@hugeicons/vue'
import { useOnFarmData } from '~/composables/useOnFarmData'
import { useDataSource } from '~/composables/useDataSource'
import FilterGlobal, { type FilterField, type FilterChip } from '~/components/dashboard/reusable/FilterGlobal.vue'
import type { AnalysisRangeSelection } from '~/components/dashboard/reusable/AnalysisRangePicker.vue'
import MetricCardGrid from '~/components/dashboard/reusable/MetricCardGrid.vue'
import type { MetricCardItem } from '~/components/dashboard/reusable/MetricCard.vue'
import { ThreeDViewIcon, Target01Icon, AnalyticsUpIcon, GitCompareIcon, MoneyExchange03Icon } from '@hugeicons/core-free-icons'
import { formatRupiahCompact, formatRupiahFull, formatPercent } from '~/utils/formatters'
import OnFarmLayerNavigation from '~/components/dashboard/onfarm/OnFarmLayerNavigation.vue'
import OnFarmReconciliationBanner from '~/components/dashboard/onfarm/OnFarmReconciliationBanner.vue'
import OnFarmMonthlyLeadBarChart from '~/components/dashboard/onfarm/OnFarmMonthlyLeadBarChart.vue'
import OnFarmScurveChart from '~/components/dashboard/onfarm/OnFarmScurveChart.vue'
import OnFarmMonthlyAbsorptionChart from '~/components/dashboard/onfarm/OnFarmMonthlyAbsorptionChart.vue'
import OnFarmEstateBarChart from '~/components/dashboard/onfarm/OnFarmEstateBarChart.vue'
import OnFarmCommodityAnalyticsCard from '~/components/dashboard/onfarm/OnFarmCommodityAnalyticsCard.vue'
import OnFarmActivitySection from '~/components/dashboard/onfarm/OnFarmActivitySection.vue'
import OnFarmTransactionTable from '~/components/dashboard/onfarm/OnFarmTransactionTable.vue'

useHead({ title: 'Investment On Farm | DFARM' })

const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

// Two-Section Navigation State: '1' (Ringkasan Eksekutif), '2' (Eksplorasi Proyek & Aktivitas)
const activeSection = ref<'1' | '2'>('1')
const activeLayer = activeSection

// Project Summary Drawer State
const isDrawerOpen = ref<boolean>(false)
const drawerProjectCode = ref<string | null>(null)
const isGlobalLedgerOpen = ref(false)

const {
  store,
  selectedPeriod,
  isManualCutoff,
  detectedPeriod,
  analysisRangePreset,
  analysisRangeStartMonth,
  analysisRangeEndMonth,
  analysisRangeLabel,
  draftAnalysisRangePreset,
  draftAnalysisRangeStartMonth,
  draftAnalysisRangeEndMonth,
  selectedEstate,
  selectedCommodity,
  selectedPhase,
  selectedAfdeling,
  selectedActivity,
  selectedProject,
  searchQuery,

  availableEstates,
  selectedEstateStatus,
  availableCommodities,
  availablePhases,
  availableAfdelings,
  availableActivities,

  filteredTransactionsAllPeriods,
  filteredBudgetPlans,
  filteredTransactionsRange,
  kpiSummary,
  monthlyTrend,
  commodityBreakdown,
  phaseBreakdown,
  estateBreakdown,
  activityBreakdown,
  costElementBreakdown,
  projectWbsSummary,

  resetFilters,
  applyAnalysisRange,
  setCutoffPeriod,
} = useOnFarmData()

const fullMonthlyTrend = computed(() => {
  const trend = []
  let runningActual = 0
  let runningBudget = 0
  const monthLabels = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]
  for (let m = 1; m <= 12; m++) {
    const monthActual = filteredTransactionsAllPeriods.value
      .filter((tx) => tx.period === m)
      .reduce((sum, tx) => sum + tx.actualCost, 0)
    runningActual += monthActual

    const monthBudget = filteredBudgetPlans.value.reduce((sum, p) => {
      const alloc = p.monthlyAllocations.find((item) => item.period === m)
      const val = alloc?.budgetCost ?? (alloc?.cumulativeBudget || 0)
      return sum + (typeof val === "number" ? val : 0)
    }, 0)
    runningBudget += monthBudget

    trend.push({
      period: m,
      monthLabel: monthLabels[m - 1],
      isAvailable: m <= selectedPeriod.value,
      actual: monthActual,
      budget: monthBudget,
      cumulativeActual: m <= selectedPeriod.value ? runningActual : null,
      cumulativeBudget: runningBudget,
    })
  }
  return trend
})

const isSingleMonthRange = computed(() => analysisRangeStartMonth.value === analysisRangeEndMonth.value)
const selectedSpotlightMonth = computed(() => {
  if (isSingleMonthRange.value) {
    return analysisRangeStartMonth.value
  }
  return null
})

function handleApplyAnalysisRange(val?: AnalysisRangeSelection) {
  if (val) {
    draftAnalysisRangePreset.value = val.preset
    draftAnalysisRangeStartMonth.value = val.startMonth
    draftAnalysisRangeEndMonth.value = val.endMonth
  }
  applyAnalysisRange()
}
function changeOnFarmRange(_id: string, value: AnalysisRangeSelection) { handleApplyAnalysisRange(value) }

const onFarmFilterFields = computed<FilterField[]>(() => [
  { id: 'period', kind: 'dropdown', label: 'Periode Cut-off', value: String(selectedPeriod.value), options: MONTH_NAMES.map((name, index) => ({ value: String(index + 1), label: `Bulan ${index + 1} (${name})` })) },
  { id: 'range', kind: 'range', label: 'Rentang Analisis', preset: draftAnalysisRangePreset.value, startMonth: draftAnalysisRangeStartMonth.value, endMonth: draftAnalysisRangeEndMonth.value, maxMonth: selectedPeriod.value },
  { id: 'estate', kind: 'dropdown', label: 'Kebun', value: selectedEstate.value, options: [{ value: 'ALL', label: 'Semua Kebun' }, ...availableEstates.value.map(value => ({ value, label: value.replace(/^KEBUN\s+/i, '').trim().toUpperCase() || value }))] },
  { id: 'afdeling', kind: 'dropdown', label: 'Afdeling', value: selectedAfdeling.value, options: [{ value: 'ALL', label: 'Semua Afdeling' }, ...availableAfdelings.value.map(value => ({ value, label: value }))] },
  { id: 'commodity', kind: 'dropdown', label: 'Komoditas', value: selectedCommodity.value, options: [{ value: 'ALL', label: 'Semua Komoditas' }, ...availableCommodities.value.map(value => ({ value, label: value }))] },
  { id: 'phase', kind: 'dropdown', label: 'Fase Tanam', value: selectedPhase.value, options: [{ value: 'ALL', label: 'Semua Fase Tanam' }, ...availablePhases.value.map(value => ({ value, label: value }))] },
])
const hasOnFarmFilters = computed(() => selectedEstate.value !== 'ALL' || selectedAfdeling.value !== 'ALL' || selectedCommodity.value !== 'ALL' || selectedPhase.value !== 'ALL' || isManualCutoff.value || analysisRangePreset.value !== 'ytd' || analysisRangeStartMonth.value !== 1 || analysisRangeEndMonth.value !== selectedPeriod.value)
const onFarmFilterChips = computed<FilterChip[]>(() => [
  ...(selectedEstate.value !== 'ALL' ? [{ id: 'estate', label: 'Kebun', value: selectedEstate.value.replace(/^KEBUN\s+/i, '').trim().toUpperCase() }] : []),
  ...(selectedAfdeling.value !== 'ALL' ? [{ id: 'afdeling', label: 'Afdeling', value: selectedAfdeling.value }] : []),
  ...(selectedCommodity.value !== 'ALL' ? [{ id: 'commodity', label: 'Komoditas', value: selectedCommodity.value }] : []),
  ...(selectedPhase.value !== 'ALL' ? [{ id: 'phase', label: 'Fase', value: selectedPhase.value }] : []),
  ...(isManualCutoff.value ? [{ id: 'period', label: 'Manual Cut-Off', value: `Bulan ${selectedPeriod.value}`, tone: 'warning' as const }] : []),
  ...(hasOnFarmFilters.value ? [{ id: 'range', label: 'Rentang Analisis', value: analysisRangeLabel.value, removable: false }] : []),
])
function changeOnFarmFilter(id: string, value: string) {
  switch (id) {
    case 'period': setCutoffPeriod(Number(value)); break
    case 'estate': selectedEstate.value = value; break
    case 'afdeling': selectedAfdeling.value = value; break
    case 'commodity': selectedCommodity.value = value; break
    case 'phase': selectedPhase.value = value; break
  }
}
function removeOnFarmChip(id: string) {
  if (id === 'period') setCutoffPeriod(detectedPeriod.value, false)
  else if (id === 'estate') selectedEstate.value = 'ALL'
  else if (id === 'afdeling') selectedAfdeling.value = 'ALL'
  else if (id === 'commodity') selectedCommodity.value = 'ALL'
  else if (id === 'phase') selectedPhase.value = 'ALL'
}
const onFarmKpiItems = computed<MetricCardItem[]>(() => [
  { id: 'actual', label: 'REALISASI SAP', icon: ThreeDViewIcon, accent: 'border-t-blue-600', iconColor: 'text-blue-600', value: formatRupiahCompact(kpiSummary.value.actualYtd), valueTitle: formatRupiahFull(kpiSummary.value.actualYtd), context: `${kpiSummary.value.rangeLabel} (${kpiSummary.value.transactionCount.toLocaleString('id-ID')} mutasi)` },
  { id: 'rkap', label: 'TARGET RKAP', icon: Target01Icon, accent: 'border-t-amber-500', iconColor: 'text-amber-500', value: formatRupiahCompact(kpiSummary.value.rkapYtd), valueTitle: formatRupiahFull(kpiSummary.value.rkapYtd), context: `Alokasi rentang ${kpiSummary.value.rangeLabel}` },
  { id: 'annual', label: 'PAGU TAHUNAN RKAP', icon: AnalyticsUpIcon, accent: 'border-t-blue-500', iconColor: 'text-blue-500', value: formatRupiahCompact(kpiSummary.value.annualRkap), valueTitle: formatRupiahFull(kpiSummary.value.annualRkap), context: 'Tahun Anggaran 2026 (12 Bulan)' },
  { id: 'variance', label: 'SELISIH / DEVIASI', icon: GitCompareIcon, accent: 'border-t-rose-500', iconColor: 'text-rose-500', value: formatRupiahCompact(kpiSummary.value.variance), valueTitle: formatRupiahFull(kpiSummary.value.variance), context: kpiSummary.value.variance <= 0 ? 'Hemat (Realisasi < RKAP)' : 'Defisit (Realisasi > RKAP)' },
  { id: 'absorption', label: 'SERAPAN ANGGARAN', icon: MoneyExchange03Icon, accent: 'border-t-emerald-600', iconColor: 'text-emerald-600', value: formatPercent(kpiSummary.value.absorptionYtd), context: `Rentang ${kpiSummary.value.rangeLabel} vs pagu 1 thn: ${formatPercent(kpiSummary.value.absorptionAnnual)}` },
])

const { onFarmActiveSourceId, setDomainActiveSource } = useDataSource()

const activeWorkbookName = computed(() => {
  if (onFarmActiveSourceId.value === 'google-sheets') {
    return 'Spreadsheets LM 19 Biaya Investasi'
  }
  return store.metadata.value?.fileName || 'LM 19 Biaya Investasi Tanpok 2026.xlsx'
})
const onFarmUpdatedAt = computed(() => store.metadata.value?.uploadedAt ?? null)

onMounted(() => {
  if (onFarmActiveSourceId.value === 'google-sheets') {
    store.loadRemoteOnFarmData().catch(() => {})
  } else {
    store.initOnFarmStore()
  }
})

watch(onFarmActiveSourceId, (newSource) => {
  if (newSource === 'google-sheets') {
    store.loadRemoteOnFarmData().catch(() => {})
  } else if (newSource === 'development') {
    store.activateDevelopmentData()
  }
})

async function retryOnFarmRemote() {
  try {
    await store.loadRemoteOnFarmData()
  } catch {}
}

function switchToDevelopment() {
  store.activateDevelopmentData()
  setDomainActiveSource('investment-on-farm', 'development')
}

// Drawer Actions
function openDrawer(projectCode: string) {
  drawerProjectCode.value = projectCode
  isDrawerOpen.value = true
}

function closeDrawer() {
  isDrawerOpen.value = false
}

function handleViewTransactions(payload: string | { projectCode: string; wbsElement?: string }) {
  const code = typeof payload === 'string' ? payload : payload.projectCode
  selectedProject.value = code
  if (typeof payload === 'object' && payload.wbsElement) {
    searchQuery.value = payload.wbsElement
  }
  isGlobalLedgerOpen.value = true
  if (typeof document !== 'undefined') {
    setTimeout(() => {
      const el = document.getElementById('section2-transaction-ledger')
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' })
      }
    }, 100)
  }
}

function clearProjectFilter() {
  selectedProject.value = null
}
const pageContainer = ref<HTMLElement | null>(null)

useDashboardEntranceAnimation(pageContainer, {
  isReady: computed(() => !store.isLoadingRemote.value),
})
</script>

<template>
  <div ref="pageContainer" class="min-w-0 space-y-7 pb-16">
    <HeaderGlobal data-animate-section
      :breadcrumbs="[{ label: 'Investment', to: '/investment/on-farm', icon: SoilMoistureFieldIcon }, { label: 'On Farm' }]"
      title="Investment On Farm"
      source-link="/data-source?domain=investment-on-farm" source-link-label="Pusat Data Source"
      :source-name="onFarmActiveSourceId === 'google-sheets' ? 'sheets' : 'DataDev'"
      :source-detail="activeWorkbookName"
      :source-tone="onFarmActiveSourceId !== 'google-sheets' ? 'neutral' : store.isRemoteError.value ? 'error' : store.isLoadingRemote.value || !store.isLoaded.value || store.activeSourceType.value !== 'google-sheets' ? 'warning' : 'success'"
      :updated-at="onFarmUpdatedAt"
      :source-loading="store.isLoadingRemote.value" />

    <!-- Remote Source Loading State -->
    <DataLoadingState
      v-if="store.isLoadingRemote.value"
      status="loading"
      title="Memuat Data Investasi On-Farm"
      description="Dashboard sedang mengambil data tervalidasi dari Google Sheets melalui backend Nitro."
      badge-text="Google Sheets (On-Farm 2026) · Memuat data..."
    />

    <!-- Remote Source Error / Not-Configured State -->
    <DataLoadingState
      v-else-if="onFarmActiveSourceId === 'google-sheets' && store.isRemoteError.value"
      status="error"
      title="Data Investasi On-Farm Gagal Dimuat"
      :description="store.remoteErrorMessage.value || 'Respons sumber Google Sheets tidak dapat diproses.\nPeriksa koneksi, izin akses, atau coba muat ulang data.'"
      badge-text="Google Sheets (On-Farm 2026) · Gagal terhubung"
      :show-retry="true"
      retry-text="Coba Lagi"
      @retry="retryOnFarmRemote"
    >
      <template #actions>
        <button
          type="button"
          class="inline-flex items-center gap-2 rounded-xl bg-[#00875a] hover:bg-[#00704a] text-white px-5 py-2.5 text-xs sm:text-sm font-semibold shadow-xs transition-colors cursor-pointer"
          @click="switchToDevelopment"
        >
          <HugeiconsIcon :icon="ArrowLeft01Icon" :size="16" />
          <span>Kembali ke Development Data</span>
        </button>
        <NuxtLink
          to="/data-source?domain=investment-on-farm"
          class="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 px-5 py-2.5 text-xs sm:text-sm font-semibold shadow-2xs transition-colors cursor-pointer"
        >
          <HugeiconsIcon :icon="Settings02Icon" :size="16" />
          <span>Kelola Pengaturan Sumber Data</span>
        </NuxtLink>
      </template>
    </DataLoadingState>

    <!-- Empty / Not Loaded State -->
    <div
      v-else-if="!store.isLoaded.value"
      class="flex min-h-[500px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-xs"
    >
      <div class="flex size-16 items-center justify-center rounded-2xl bg-sky-50 text-sky-600">
        <HugeiconsIcon :icon="Plant03Icon" :size="32" :stroke-width="2.2" />
      </div>
      <h2 class="mt-4 text-xl font-bold text-slate-900">
        Belum Ada Data Investasi On-Farm
      </h2>
      <p class="mt-2 max-w-md text-sm text-slate-500">
        Data workbook investasi tanaman pokok belum diunggah atau belum dimuat. Silakan buka halaman Pusat Pengaturan Sumber Data untuk mengunggah berkas Excel LM 19 2026.
      </p>
      <div class="mt-6 flex flex-wrap items-center gap-3">
        <NuxtLink
          to="/data-source"
          class="rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-800 transition-colors"
        >
          Buka Pengaturan Sumber Data →
        </NuxtLink>
      </div>
    </div>

    <!-- Active Populated Dashboard -->
    <template v-else>


      <!-- Global Filter Bar (Preserved Across All Sections) -->
      <FilterGlobal data-animate-section :fields="onFarmFilterFields" :chips="onFarmFilterChips" :show-reset="hasOnFarmFilters"
        :status-text="`Cut-off: s/d Bln ${selectedPeriod} · ${isManualCutoff ? 'Manual Override' : 'Auto Real-Time'}`"
        :status-tone="isManualCutoff ? 'warning' : 'default'" tone="sky" aria-label="Filter Parameter Analisis"
        @change="changeOnFarmFilter" @range-change="changeOnFarmRange" @remove-chip="removeOnFarmChip" @reset="resetFilters">
        <template v-if="isManualCutoff" #actions>
          <button type="button" class="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100" @click="setCutoffPeriod(detectedPeriod, false)">↺ Auto (Bln {{ detectedPeriod }})</button>
        </template>
      </FilterGlobal>

      <!-- Two-Section Navigation Switcher -->
      <OnFarmLayerNavigation
        data-animate-section
        v-model="activeSection"
        :transaction-count="filteredTransactionsRange.length"
        :project-count="projectWbsSummary.length"
      />

      <!-- ========================================================== -->
      <!-- SECTION 1: RINGKASAN EKSEKUTIF                             -->
      <!-- ========================================================== -->
      <div v-show="activeSection === '1'" class="space-y-6">
        <div>
          <p class="text-xs font-bold uppercase tracking-[0.14em] text-sky-700">Section 1 · Ringkasan Eksekutif</p>
          <h2 class="mt-1 text-xl font-bold text-slate-900">Kondisi Belanja Investasi</h2>
          <p class="mt-0.5 text-xs text-slate-500">
            Bagaimana kondisi belanja investasi saat ini? Ringkasan pagu RKAP, serapan riil SAP, dan akumulasi belanja berjalan tahun 2026.
          </p>
        </div>

        <div
          v-if="kpiSummary.transactionCount === 0"
          class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
        >
          Tidak ada mutasi SAP yang cocok untuk rentang <strong>{{ analysisRangeLabel }}</strong> dan filter aktif. Ini berbeda dari data belum tersedia: data SAP saat ini tersedia hingga Bulan {{ selectedPeriod }}.
        </div>

        <!-- Status Badge Banner Khusus Kebun RKAP Only atau Realisasi Rp 0 -->
        <div
          v-if="selectedEstate !== 'ALL' && (selectedEstateStatus === 'rkap_only' || selectedEstateStatus === 'zero_netted')"
          class="rounded-2xl border p-4 text-xs shadow-2xs flex items-start gap-3.5 transition-all"
          :class="selectedEstateStatus === 'rkap_only'
            ? 'border-amber-200 bg-amber-50/80 text-amber-950'
            : 'border-slate-200 bg-slate-50 text-slate-900'"
        >
          <div
            class="flex size-9 shrink-0 items-center justify-center rounded-xl"
            :class="selectedEstateStatus === 'rkap_only' ? 'bg-amber-100 text-amber-700' : 'bg-slate-200 text-slate-700'"
          >
            <HugeiconsIcon :icon="Plant03Icon" :size="20" :stroke-width="2.2" />
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span
                class="rounded-full px-2 py-0.5 text-[10px] font-bold tracking-tight uppercase"
                :class="selectedEstateStatus === 'rkap_only'
                  ? 'bg-amber-200/80 text-amber-900'
                  : 'bg-slate-200 text-slate-800'"
              >
                {{ selectedEstateStatus === 'rkap_only' ? 'RKAP Only' : 'Realisasi Rp 0' }}
              </span>
              <h4 class="font-bold text-sm">
                {{ selectedEstateStatus === 'rkap_only' ? 'Realisasi Fisik Belum Dimulai (Serapan 0%)' : 'Biaya Debet Netted Melalui Jurnal Koreksi Kredit' }}
              </h4>
            </div>
            <p class="mt-1 leading-relaxed text-xs opacity-90">
              <template v-if="selectedEstateStatus === 'rkap_only'">
                Unit <strong>{{ selectedEstate }}</strong> memiliki rencana kerja anggaran RKAP 2026 sebesar <strong>Rp {{ kpiSummary.rkapYtd.toLocaleString('id-ID') }}</strong> untuk rentang <strong>{{ analysisRangeLabel }}</strong>, namun belum ada transaksi realisasi fisik yang dibukukan pada buku besar SAP ZESTHLE152. Diagram komoditas dan kurva belanja otomatis menyajikan alokasi pagu untuk rentang tersebut.
              </template>
              <template v-else>
                Unit <strong>{{ selectedEstate }}</strong> memiliki {{ kpiSummary.transactionCount }} catatan mutasi transaksi pada SAP, namun seluruh biaya debet telah dijurnal pembalik (kredit) dalam periode berjalan sehingga saldo biaya neto bernilai Rp 0.
              </template>
            </p>
          </div>
        </div>

        <!-- SECTION 1: Five KPI Metrics -->
        <div data-animate-section>
          <MetricCardGrid :items="onFarmKpiItems" aria-label="Ringkasan Indikator Kinerja Utama Belanja On-Farm" />
        </div>

        <!-- SECTION 2: Primary Lead Visualization: Rekapitulasi RKAP vs SAP Bulanan (Full Width) -->
        <OnFarmMonthlyLeadBarChart
          data-animate-section
          :monthly-trend="monthlyTrend"
          :cut-off-period="selectedPeriod"
          :analysis-range-label="analysisRangeLabel"
        />

        <!-- SECTION 3: Two-Column Row directly below Lead Chart (Kurva S & Serapan per Bulan) -->
        <div data-animate-section class="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <!-- Kiri: Kurva S Kumulatif -->
          <OnFarmScurveChart
            :monthly-trend="monthlyTrend"
            :full-monthly-trend="fullMonthlyTrend"
            :selected-month="selectedSpotlightMonth"
            :cut-off-period="selectedPeriod"
            :analysis-range-label="analysisRangeLabel"
          />

          <!-- Kanan: Serapan Anggaran per Bulan -->
          <OnFarmMonthlyAbsorptionChart
            :monthly-trend="monthlyTrend"
            :cut-off-period="selectedPeriod"
            :analysis-range-label="analysisRangeLabel"
          />
        </div>

        <!-- SECTION 4: Komparasi Realisasi SAP vs RKAP per Kebun (Barchart Biasa) -->
        <OnFarmEstateBarChart
          data-animate-section
          :estate-data="estateBreakdown"
          :analysis-range-label="analysisRangeLabel"
        />

        <!-- SECTION 5: Analisis Anggaran per Komoditas & Fase Tanam (Donut + Interactive Inline Drawer) -->
        <OnFarmCommodityAnalyticsCard
          data-animate-section
          :commodity-data="commodityBreakdown"
          :phase-data="phaseBreakdown"
          :analysis-range-label="analysisRangeLabel"
        />
      </div>

      <!-- ========================================================== -->
      <!-- SECTION 2: EKSPLORASI PROYEK & AKTIVITAS                   -->
      <!-- ========================================================== -->
      <div v-show="activeSection === '2'" class="space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-4 pb-1 border-b border-slate-100">
          <div>
            <p class="text-xs font-bold uppercase tracking-[0.14em] text-sky-700">Section 2 · Eksplorasi Proyek & Aktivitas</p>
            <h2 class="mt-1 text-xl font-bold text-slate-900">Detail Sumber Belanja & Struktur Proyek WBS</h2>
            <p class="mt-0.5 text-xs text-slate-500">
              Lihat aktivitas dan proyek yang membentuk realisasi belanja, lalu klik proyek untuk membuka ringkasan dan jurnal transaksi.
            </p>
          </div>

          <!-- Compact Reconciliation Status Badge -->
          <OnFarmReconciliationBanner
            :reconciliation="store.reconciliation.value"
          />
        </div>


        <!-- Penelusuran Aktivitas Lapangan & Proyek SAP (Inline Downward Drawer) -->
        <OnFarmActivitySection
          :activities="activityBreakdown"
          :cost-elements="costElementBreakdown"
          :selected-activity="selectedActivity"
          :selected-project="selectedProject"
          :project-summaries="projectWbsSummary"
          :transactions="filteredTransactionsRange"
          :budget-plans="store.budgetPlans.value"
          :cut-off-period="selectedPeriod"
          :analysis-range-start-period="analysisRangeStartMonth"
          :analysis-range-end-period="analysisRangeEndMonth"
          @select-activity="selectedActivity = $event"
          @select-project="selectedProject = $event"
          @view-transactions="handleViewTransactions"
        />

        <!-- Jurnal Transaksi Penuh (Halaman Terpisah / Section 2 Ledger - Collapsed by default) -->
        <div id="section2-transaction-ledger" class="pt-2 border-t border-slate-200/80">
          <div class="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200">
            <div>
              <h4 class="text-xs font-bold text-slate-900">
                Jurnal Mutasi Transaksi SAP Global
              </h4>
              <p class="text-[11px] text-slate-500 mt-0.5">
                Audit ledger transaksi ZESTHLE152 untuk seluruh proyek dan kebun pada rentang {{ analysisRangeLabel }} ({{ filteredTransactionsRange.length.toLocaleString('id-ID') }} baris).
              </p>
            </div>
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all shadow-2xs cursor-pointer"
              :class="isGlobalLedgerOpen
                ? 'bg-slate-200 text-slate-800 hover:bg-slate-300'
                : 'bg-sky-600 text-white hover:bg-sky-700'"
              @click="isGlobalLedgerOpen = !isGlobalLedgerOpen"
            >
              <HugeiconsIcon :icon="DatabaseSearchIcon" :size="14" />
              <span>{{ isGlobalLedgerOpen ? 'Sembunyikan Jurnal Global' : 'Tampilkan Jurnal Global' }}</span>
              <span>{{ isGlobalLedgerOpen ? '▲' : '▼' }}</span>
            </button>
          </div>

          <div v-if="isGlobalLedgerOpen" class="mt-4">
            <OnFarmTransactionTable
              :transactions="filteredTransactionsRange"
              :search-query="searchQuery"
              :selected-project="selectedProject"
              @update:search-query="searchQuery = $event"
              @clear-project-filter="clearProjectFilter"
            />
          </div>
        </div>
      </div>


    </template>
  </div>
</template>
