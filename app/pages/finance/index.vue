<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { usePresentationMode } from '~/composables/usePresentationMode'
import { HugeiconsIcon } from '@hugeicons/vue'
import { Wallet01Icon } from '@hugeicons/core-free-icons'
import DataLoadingState from '~/components/dashboard/reusable/DataLoadingState.vue'
import HeaderGlobal from '~/components/dashboard/reusable/HeaderGlobal.vue'
import FilterGlobal, { type FilterField, type FilterChip } from '~/components/dashboard/reusable/FilterGlobal.vue'
import type { AnalysisRangeSelection } from '~/components/dashboard/reusable/AnalysisRangePicker.vue'
import FinanceSectionNavigation from '~/components/dashboard/finance/FinanceSectionNavigation.vue'
import FinanceSectionSetting from '~/components/dashboard/finance/FinanceSectionSetting.vue'
import { DEFAULT_FINANCE_FILTERS, FINANCE_COMMODITIES, FINANCE_MONTHS, useFinanceDashboard, type FinanceFilters, type FinanceSection } from '~/composables/useFinanceDashboard'
import { FINANCE_MAX_CUTOFF_MONTH, type FinanceSummaryData } from '../../../shared/api/finance.ts'

useHead({ title: 'Finance | DFARM' })

const activeSection = ref<FinanceSection>('summary')
const appliedFilters = ref<FinanceFilters>({ ...DEFAULT_FINANCE_FILTERS })
const selectedFilters = ref<FinanceFilters>({ ...DEFAULT_FINANCE_FILTERS })
const initialLoading = ref(true)
const refreshing = ref(false)
let loadRequestId = 0

const {
  summary,
  julySummary,
  marqueeEstates,
  marqueeError,
  cashCost,
  sunburstCashCost,
  sunburstCostError,
  loadingSection,
  summaryError,
  cashCostError,
  fetchJulySummary,
  refreshDashboard,
} = useFinanceDashboard(selectedFilters)

const activeSource = computed(() => activeSection.value === 'cash-cost'
  ? cashCost.value?.data.source
  : summary.value?.data.source)
const activeError = computed(() => activeSection.value === 'cash-cost' ? cashCostError.value : summaryError.value)
const lastEstateOptions = ref<FinanceSummaryData['estateOptions']>([])
const lastAvailableMonths = ref<number[]>([])
const estateOptions = computed(() => summary.value?.data.payload.estateOptions ?? lastEstateOptions.value)
const availableMonths = computed(() => summary.value?.meta.reportingPeriod.completeness.availableMonths ?? lastAvailableMonths.value)
const defaultCutOffPeriod = FINANCE_MAX_CUTOFF_MONTH
const rangeLabel = (filter: FinanceFilters) => `${filter.rangePreset === 'ytd' ? 'YTD' : filter.rangePreset === 'custom' ? 'Kustom' : filter.rangePreset.replace('sem', 'Sem ').toUpperCase()} (${FINANCE_MONTHS[filter.rangeStart - 1]}–${FINANCE_MONTHS[filter.rangeEnd - 1]})`
const financeFilterFields = computed<FilterField[]>(() => [
  { id: 'period', kind: 'dropdown', label: 'Periode Cut-off', value: String(selectedFilters.value.period), options: FINANCE_MONTHS.slice(0, defaultCutOffPeriod).map((label, index) => ({ value: String(index + 1), label: `Bulan ${index + 1} (${label})`, disabled: index + 1 !== defaultCutOffPeriod && availableMonths.value.length > 0 && !availableMonths.value.includes(index + 1) })) },
  { id: 'range', kind: 'range', label: 'Rentang Analisis', preset: selectedFilters.value.rangePreset, startMonth: selectedFilters.value.rangeStart, endMonth: selectedFilters.value.rangeEnd, maxMonth: selectedFilters.value.period },
  { id: 'commodity', kind: 'dropdown', label: 'Komoditas', value: selectedFilters.value.commodity, options: FINANCE_COMMODITIES },
  { id: 'estate', kind: 'dropdown', label: 'Kebun', value: selectedFilters.value.estate, disabled: !estateOptions.value.length, options: [{ value: 'all', label: 'Semua Kebun' }, ...estateOptions.value.filter((option) => selectedFilters.value.commodity === 'all' || option.commodities.includes(selectedFilters.value.commodity)).map((option) => ({ value: option.estateCode, label: option.estateName }))] },
])
const financeFilterChips = computed<FilterChip[]>(() => [
  ...(selectedFilters.value.commodity !== 'all' ? [{ id: 'commodity', label: 'Komoditas', value: FINANCE_COMMODITIES.find((option) => option.value === selectedFilters.value.commodity)?.label ?? selectedFilters.value.commodity }] : []),
  ...(selectedFilters.value.estate !== 'all' ? [{ id: 'estate', label: 'Kebun', value: estateOptions.value.find((option) => option.estateCode === selectedFilters.value.estate)?.estateName ?? selectedFilters.value.estate }] : []),
  ...(selectedFilters.value.period !== defaultCutOffPeriod ? [{ id: 'period', label: 'Cut-off', value: FINANCE_MONTHS[selectedFilters.value.period - 1] ?? '' }] : []),
  ...(selectedFilters.value.rangeStart !== 1 || selectedFilters.value.rangeEnd !== selectedFilters.value.period ? [{ id: 'range', label: 'Rentang Analisis', value: rangeLabel(selectedFilters.value) }] : []),
])
const hasFinanceFilters = computed(() => selectedFilters.value.period !== defaultCutOffPeriod || selectedFilters.value.rangeStart !== 1 || selectedFilters.value.rangeEnd !== selectedFilters.value.period || selectedFilters.value.commodity !== 'all' || selectedFilters.value.estate !== 'all')
const filterStatus = computed(() => {
  const current = `Cut-off: ${FINANCE_MONTHS[appliedFilters.value.period - 1]} 2026 · ${rangeLabel(appliedFilters.value)}`
  if (activeError.value && summary.value) return `${current} · Pembaruan gagal; data sebelumnya ditampilkan`
  return current
})
function changeFinanceFilter(id: string, value: string) {
  const next = { ...selectedFilters.value }
  if (id === 'period') {
    const period = Number(value)
    if (!Number.isInteger(period) || period < 1 || period > defaultCutOffPeriod) return
    next.period = period
    if (next.rangePreset === 'ytd') next.rangeEnd = next.period
    else if (next.rangeEnd > next.period) {
      next.rangeEnd = next.period
      next.rangeStart = Math.min(next.rangeStart, next.rangeEnd)
      next.rangePreset = 'custom'
    }
  }
  else if (id === 'commodity') {
    next.commodity = value as FinanceFilters['commodity']
    if (next.estate !== 'all' && !estateOptions.value.some((option) => option.estateCode === next.estate && (value === 'all' || option.commodities.some((commodity) => commodity === next.commodity)))) next.estate = 'all'
  } else if (id === 'estate') next.estate = value
  updateFilters(next)
}
function changeFinanceRange(id: string, value: AnalysisRangeSelection) {
  if (id !== 'range') return
  updateFilters({ ...selectedFilters.value, rangePreset: value.preset, rangeStart: value.startMonth, rangeEnd: value.endMonth })
}
function removeFinanceChip(id: string) {
  if (id === 'period') {
    updateFilters({ ...selectedFilters.value, period: defaultCutOffPeriod, rangePreset: 'ytd', rangeStart: 1, rangeEnd: defaultCutOffPeriod })
  }
  else if (id === 'range') updateFilters({ ...selectedFilters.value, rangePreset: 'ytd', rangeStart: 1, rangeEnd: selectedFilters.value.period })
  else changeFinanceFilter(id, 'all')
}
watch(summary, (response) => {
  if (response) {
    lastEstateOptions.value = response.data.payload.estateOptions
    lastAvailableMonths.value = response.meta.reportingPeriod.completeness.availableMonths
  }
})

async function loadSummaryData() {
  const requestId = ++loadRequestId
  refreshing.value = true
  try {
    const summaryLoaded = await refreshDashboard()
    if (requestId !== loadRequestId) return
    if (summaryLoaded) {
      appliedFilters.value = { ...selectedFilters.value }
      void fetchJulySummary()
    }
  } finally {
    if (requestId === loadRequestId) { initialLoading.value = false; refreshing.value = false }
  }
}

function updateFilters(next: FinanceFilters) {
  if (Object.keys(next).every((key) => next[key as keyof FinanceFilters] === selectedFilters.value[key as keyof FinanceFilters])) return
  selectedFilters.value = { ...next }
  void loadSummaryData()
}

function resetFilters() {
  updateFilters({
    ...DEFAULT_FINANCE_FILTERS,
    period: defaultCutOffPeriod,
    rangeEnd: defaultCutOffPeriod,
  })
}

function setSection(section: FinanceSection) {
  activeSection.value = section
}

watch(activeSection, (section) => {
  if (section === 'summary' && !summary.value && !refreshing.value) void loadSummaryData()
  if (section === 'cash-cost' && !cashCost.value && !refreshing.value) void loadSummaryData()
})

const summarySectionRef = ref<InstanceType<typeof FinanceSectionSetting> | null>(null)
const cashCostSectionRef = ref<InstanceType<typeof FinanceSectionSetting> | null>(null)
const profitLossSectionRef = ref<InstanceType<typeof FinanceSectionSetting> | null>(null)

const {
  isActive: isPresentationActive,
  isFilterPanelOpen,
  registerPageBridge,
} = usePresentationMode()

let unregisterPresentationBridge: (() => void) | null = null

const FINANCE_PRESET_BOUNDS: Record<string, [number, number]> = {
  q1: [1, 3],
  q2: [4, 6],
  q3: [7, 9],
  q4: [10, 12],
  sem1: [1, 6],
  sem2: [7, 12],
}

watch(isFilterPanelOpen, async (open) => {
  if (!open || !isPresentationActive.value) return
  await nextTick()
  document.querySelector<HTMLElement>('[data-presentation-filter-host]')?.scrollIntoView({
    behavior: 'smooth',
    block: 'start',
  })
})

onMounted(() => {
  void loadSummaryData()
  unregisterPresentationBridge = registerPageBridge('finance', {
    getStatus: () => {
      if (initialLoading.value || refreshing.value) return 'loading'
      if (!summary.value && !cashCost.value && (summaryError.value || cashCostError.value)) return 'error'
      if (!summary.value && !cashCost.value) return 'empty'
      return 'ready'
    },
    getErrorMessage: () => activeError.value?.message ?? summaryError.value?.message ?? cashCostError.value?.message ?? null,
    setSection: async (sectionId) => {
      if (sectionId === 'summary' || sectionId === 'cash-cost' || sectionId === 'profit-loss') {
        activeSection.value = sectionId
        await nextTick()
      }
    },
    setViewMode: async (sceneId, modeIndex) => {
      if (activeSection.value === 'cash-cost') {
        cashCostSectionRef.value?.runPresentationViewMode(sceneId, modeIndex)
      } else if (activeSection.value === 'profit-loss') {
        profitLossSectionRef.value?.runPresentationViewMode(sceneId, modeIndex)
      } else {
        summarySectionRef.value?.runPresentationViewMode(sceneId, modeIndex)
      }
      await nextTick()
    },
    runShowcase: async (sceneId, rowIndex) => {
      if (activeSection.value === 'cash-cost') {
        cashCostSectionRef.value?.runPresentationShowcase(sceneId, rowIndex)
      } else if (activeSection.value === 'profit-loss') {
        profitLossSectionRef.value?.runPresentationShowcase(sceneId, rowIndex)
      } else {
        summarySectionRef.value?.runPresentationShowcase(sceneId, rowIndex)
      }
      await nextTick()
    },
    applyFilterPreset: (preset) => {
      const next = { ...selectedFilters.value }
      if (preset.period && preset.period !== 'AUTO') {
        const p = Number(preset.period)
        if (Number.isInteger(p) && p >= 1 && p <= defaultCutOffPeriod) {
          next.period = p
          next.rangeEnd = Math.min(next.rangeEnd, p)
        }
      }
      if (preset.rangePreset && preset.rangePreset !== 'ytd' && FINANCE_PRESET_BOUNDS[preset.rangePreset]) {
        const [start, end] = FINANCE_PRESET_BOUNDS[preset.rangePreset]!
        next.rangePreset = preset.rangePreset as FinanceFilters['rangePreset']
        next.rangeStart = Math.min(start, next.period)
        next.rangeEnd = Math.min(end, next.period)
      }
      if (preset.commodity && preset.commodity !== 'all') {
        next.commodity = preset.commodity as FinanceFilters['commodity']
      }
      updateFilters(next)
    },
    resetFilterState: () => resetFilters(),
    retryLoad: () => loadSummaryData(),
    getActiveFilterSummary: () => {
      if (!hasFinanceFilters.value) return null
      return financeFilterChips.value.map((chip) => chip.value).join(' · ')
    },
  })
})

onBeforeUnmount(() => {
  unregisterPresentationBridge?.()
  unregisterPresentationBridge = null
})
</script>

<template>
  <div class="finance-page min-w-0 space-y-7 pb-16">
    <HeaderGlobal
      :icon-stroke-width="2"
      :breadcrumbs="[{ label: 'Finance', to: '/finance', icon: Wallet01Icon }, { label: activeSection === 'summary' ? 'Summary' : activeSection === 'cash-cost' ? 'Cash Cost' : 'Profit & Loss' }]"
      :title="`Finance ${activeSection === 'summary' ? 'Summary' : activeSection === 'cash-cost' ? 'Cash Cost' : 'Profit & Loss'}`"
      source-link="/data-source" source-link-label="Pusat Data Source" source-name="sheets"
      source-detail="Spreadsheets Eva Laba Rugi + LM 13"
      :source-tone="activeError ? 'error' : refreshing || initialLoading ? 'warning' : activeSource?.connectionStatus === 'available' ? 'success' : 'neutral'"
      :source-loading="refreshing || initialLoading" :updated-at="summary?.meta.generatedAt || cashCost?.meta.generatedAt" tone="orange" />
    <DataLoadingState v-if="initialLoading" status="loading" title="Memuat Finance Dashboard" description="Dashboard sedang mengambil data Finance dari Google Sheets melalui backend Nitro." badge-text="Finance API · Memuat data..." />
    <div v-else class="space-y-5">
    <div
      v-show="!isPresentationActive || isFilterPanelOpen"
      data-presentation-ui
      data-presentation-filter-host
    >
      <FilterGlobal :fields="financeFilterFields" :chips="financeFilterChips" :show-reset="hasFinanceFilters" :columns="4" tone="orange" :icon-stroke-width="2" aria-label="Filter Parameter Finance"
        :status-text="filterStatus" :status-tone="activeError ? 'warning' : 'default'"
        :status-loading="refreshing" status-loading-text="Menerapkan filter" progress-placement="footer"
        @change="changeFinanceFilter" @range-change="changeFinanceRange" @remove-chip="removeFinanceChip" @reset="resetFilters" />
    </div>
    <div data-presentation-hide>
      <FinanceSectionNavigation :model-value="activeSection" @update:model-value="setSection" />
    </div>

    <div class="relative" :aria-busy="refreshing">
    <div>
    <div v-if="activeSection === 'summary'">
      <FinanceSectionSetting
        v-if="summary?.data.payload"
        ref="summarySectionRef"
        :view="{
          kind: 'summary', data: summary.data.payload, marqueeEstates, marqueeError,
          meta: summary.meta.reportingPeriod, costData: cashCost?.data.payload,
          julySummary,
          sunburstCostData: cashCost?.data.payload,
          sunburstCostError,
        }"
      />
      <DataLoadingState
        v-else-if="refreshing || loadingSection === 'summary'"
        status="loading"
        title="Memuat Finance Summary"
        description="Dashboard sedang mengambil data Summary Finance dari Google Sheets melalui backend Nitro."
        badge-text="Finance API · Memuat data..."
      />
      <DataLoadingState
        v-else
        status="error"
        title="Finance Summary gagal dimuat"
        :description="summaryError?.message || 'Response Summary belum tersedia dari backend.'"
        badge-text="Finance API · Gagal terhubung"
        :show-retry="Boolean(summaryError?.retryable)"
        retry-text="Coba Lagi"
        data-source-to="/data-source"
        @retry="loadSummaryData"
      />
    </div>

    <div v-else-if="activeSection === 'cash-cost'">
      <FinanceSectionSetting v-if="cashCost?.data.payload" ref="cashCostSectionRef" :view="{ kind: 'cash-cost', data: cashCost.data.payload, year: cashCost.meta.reportingPeriod.year, basis: cashCost.meta.reportingPeriod.periodBasis, period: cashCost.meta.reportingPeriod }" />
      <DataLoadingState
        v-else-if="refreshing || loadingSection === 'cash-cost'"
        status="loading"
        title="Memuat Finance Cash Cost"
        description="Dashboard sedang mengambil data Cash Cost Finance dari Google Sheets melalui backend Nitro."
        badge-text="Finance API · Memuat data..."
      />
      <DataLoadingState
        v-else
        status="error"
        title="Finance Cash Cost gagal dimuat"
        :description="cashCostError?.message || 'Response Cash Cost belum tersedia dari backend.'"
        badge-text="Finance API · Gagal terhubung"
        :show-retry="Boolean(cashCostError?.retryable)"
        retry-text="Coba Lagi"
        data-source-to="/data-source"
        @retry="loadSummaryData"
      />
    </div>

    <div v-else-if="summary?.data.payload && summary.data.payload.profitLoss">
      <FinanceSectionSetting ref="profitLossSectionRef" :view="{ kind: 'profit-loss', data: summary.data.payload, meta: summary.meta.reportingPeriod }" />
    </div>
    <DataLoadingState
      v-else-if="refreshing || loadingSection === 'summary'"
      status="loading"
      title="Memuat Finance Profit & Loss"
      description="Dashboard sedang mengambil data Profit & Loss EVA Finance dari Google Sheets melalui backend Nitro."
      badge-text="Finance API · Memuat data..."
    />
    <DataLoadingState
      v-else
      status="error"
      title="Finance Profit & Loss gagal dimuat"
      :description="summaryError?.message || 'Response Summary belum menyediakan model Profit & Loss.'"
      badge-text="Finance API · Gagal terhubung"
      :show-retry="Boolean(summaryError?.retryable)"
      retry-text="Coba Lagi"
      data-source-to="/data-source"
      @retry="loadSummaryData"
    />
    </div>
    </div>

    </div>
  </div>
</template>

<style scoped>
.finance-page { --finance-accent: #FF6900; --finance-accent-hover: #d95900; }
</style>
