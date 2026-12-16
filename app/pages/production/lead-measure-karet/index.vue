<script setup lang="ts">
import { onMounted, onBeforeUnmount, computed, ref, watch, nextTick } from 'vue'
import { usePresentationMode } from '~/composables/usePresentationMode'
import { useLeadMeasureStore } from '~/data/leadmeasure/leadMeasureStore'
import { useLeadMeasureData } from '~/composables/useLeadMeasureData'
import { useDataSource } from '~/composables/useDataSource'
import LeadMeasureFilterBar from '~/components/dashboard/leadmeasure/LeadMeasureFilterBar.vue'
import LeadMeasureTrendChart from '~/components/dashboard/leadmeasure/LeadMeasureTrendChart.vue'
import LeadMeasureObservationNotes from '~/components/dashboard/leadmeasure/LeadMeasureObservationNotes.vue'
import LeadMeasureEstateBarChart from '~/components/dashboard/leadmeasure/LeadMeasureEstateBarChart.vue'
import LeadMeasureDetailTable from '~/components/dashboard/leadmeasure/LeadMeasureDetailTable.vue'
import LeadMeasureEstateDetailSection from '~/components/dashboard/leadmeasure/LeadMeasureEstateDetailSection.vue'
import DataLoadingState from '~/components/dashboard/reusable/DataLoadingState.vue'
import HeaderGlobal from '~/components/dashboard/reusable/HeaderGlobal.vue'
import {
  AlertCircleIcon,
  SoilMoistureFieldIcon,
  ArrowLeft01Icon,
  Settings02Icon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/vue'
import { useLeadMeasureNotes } from '~/composables/useLeadMeasureNotes'

definePageMeta({
  title: 'Lead Measure Karet — DFARM',
})

const store = useLeadMeasureStore()
const { activeSourceId, activeSourceMeta, setActiveSource } = useDataSource()
const { isLoading, isError, sourceError, loadRemoteLeadMeasureData, initLeadMeasureStore } = store
const {
  selectedEstate,
  selectedYear,
  viewMode,
  metricCards,
  selectedMonth,
  selectedDay,
  availableDaysInSelectedMonth,
  activePeriodIndex,
  selectedMetric,
  highlightedEstateId,
  estates,
  currentSelectedEstate,
  estateOptions,
  availableMonths,
  metricOptions,
  combinedTrendChartOption,
  estateBarOption,
  estateTableRows,
  estateDetailMetrics,
  isMock,
  isCustom,
  reconciliation,
} = useLeadMeasureData()

const {
  noteContent,
  currentNote,
  monthlyNotes,
  isLoadingDaily: isNotesLoadingDaily,
  isLoadingMonthly: isNotesLoadingMonthly,
  isSaving: isNoteSaving,
  errorMessage: notesErrorMessage,
  successMessage: notesSuccessMessage,
  hasUnsavedChanges: hasUnsavedNoteChanges,
  selectedDateLabel: noteSelectedDateLabel,
  selectedMonthLabel: noteSelectedMonthLabel,
  cancelNoteEdit,
  saveNote,
} = useLeadMeasureNotes({
  viewMode,
  selectedYear,
  selectedMonth,
  activePeriodIndex,
  selectedEstate,
})

async function refreshLeadMeasureSource() {
  if (activeSourceId.value === 'google-sheets') {
    try {
      await loadRemoteLeadMeasureData()
    } catch {
      // Retains honest error state
    }
  } else {
    initLeadMeasureStore(true)
  }
}

const awaitingMount = ref(true)
onMounted(() => {
  awaitingMount.value = false
  void refreshLeadMeasureSource()
})

watch(activeSourceId, () => {
  void refreshLeadMeasureSource()
})

function onTrendSelectDay(day: number, metricCode?: any) {
  viewMode.value = 'daily'
  selectedDay.value = day
  if (metricCode) {
    selectedMetric.value = metricCode
  }
}

function onTrendSelectMonth(month: number) {
  selectedMonth.value = month
  viewMode.value = 'daily'
}

const selectedEstateName = computed(() => {
  if (selectedEstate.value === 'ALL') return 'Regional (Semua Kebun)'
  const found = estates.value.find((e) => e.estateId === selectedEstate.value)
  return found?.estateName || selectedEstate.value
})

const selectedEstateDetailName = computed(() => {
  if (!currentSelectedEstate.value) return ''
  const name = currentSelectedEstate.value.estateName
  return name.toLowerCase().startsWith('kebun ') ? name : `Kebun ${name}`
})

const INDO_MONTH_NAMES = [
  '',
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
]

const detailPeriodLabel = computed(() => {
  const mName = INDO_MONTH_NAMES[selectedMonth.value] || 'September'
  if (viewMode.value === 'monthly') {
    return `${mName} ${selectedYear.value}`
  }
  return `Tgl ${activePeriodIndex.value} ${mName} ${selectedYear.value}`
})

const activeSourceFilename = computed(() => {
  if (store.isCustom.value && store.dataset.value.metadata?.fileName) {
    return store.dataset.value.metadata.fileName
  }
  return 'Lead Measure Karet 2026.xlsx'
})

const INDO_MONTH_SHORT_NAMES = [
  '',
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Ags',
  'Sep',
  'Okt',
  'Nov',
  'Des',
]

const activePeriodLabel = computed(() => {
  const mLabel = INDO_MONTH_SHORT_NAMES[selectedMonth.value]
    || availableMonths.value.find((x) => x.monthIndex === selectedMonth.value)?.monthLabel
    || 'Sep'
  if (viewMode.value === 'monthly') {
    return `Bulan ${mLabel} ${selectedYear.value}`
  }
  return `Tgl ${activePeriodIndex.value} ${mLabel} ${selectedYear.value}`
})
const pageContainer = ref<HTMLElement | null>(null)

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
  unregisterPresentationBridge = registerPageBridge('lead-measure', {
    getStatus: () => {
      if (awaitingMount.value || isLoading.value) return 'loading'
      if (isError.value) return 'error'
      if (!store.dataset.value) return 'empty'
      return 'ready'
    },
    getErrorMessage: () => sourceError.value,
    setViewMode: (sceneId, modeIndex) => {
      if (sceneId === 'L1') viewMode.value = modeIndex === 0 ? 'monthly' : 'daily'
    },
    applyFilterPreset: (preset) => {
      if (preset.viewMode === 'daily' || preset.viewMode === 'monthly') {
        viewMode.value = preset.viewMode
      }
    },
    resetFilterState: () => {
      selectedEstate.value = 'ALL'
      viewMode.value = 'monthly'
    },
    retryLoad: () => refreshLeadMeasureSource(),
    getActiveFilterSummary: () => {
      const parts: string[] = []
      if (selectedEstate.value !== 'ALL') parts.push(selectedEstateName.value)
      if (viewMode.value === 'daily') parts.push('Mode Harian')
      return parts.length ? parts.join(' · ') : null
    },
  })
})

onBeforeUnmount(() => {
  unregisterPresentationBridge?.()
  unregisterPresentationBridge = null
})

useDashboardEntranceAnimation(pageContainer, {
  isReady: computed(() => !isLoading.value && !!store.dataset.value),
})
</script>

<template>
  <main ref="pageContainer" class="space-y-6 pb-12">
    <HeaderGlobal data-animate-section
      :breadcrumbs="[{ label: 'Production', to: '/production', icon: SoilMoistureFieldIcon }, { label: 'Lead Measure Karet' }]"
      title="Lead Measure Karet"
      source-link="/data-source?tab=lead-measure" source-link-label="Pusat Data Source"
      :source-name="activeSourceId === 'google-sheets' ? 'sheets' : 'DataDev'"
      :source-detail="activeSourceId === 'google-sheets' ? 'Spreadsheets Lead Measure Karet' : activeSourceFilename"
      :source-tone="activeSourceId !== 'google-sheets' ? 'neutral' : isError || activeSourceMeta.connectionStatus === 'failed' ? 'error' : isLoading || activeSourceMeta.connectionStatus !== 'connected' ? 'warning' : 'success'"
      :source-loading="isLoading"
      :updated-at="activeSourceId === 'google-sheets' ? store.dataset.value?.metadata.parsedAt : null"
      tone="sky" />

    <!-- Remote Source Loading State -->
    <DataLoadingState
      v-if="awaitingMount || isLoading"
      status="loading"
      title="Memuat Data Lead Measure Karet"
      description="Dashboard sedang mengambil data tervalidasi dari Google Sheets melalui backend Nitro."
      :badge-text="`${activeSourceMeta.name} · Memuat data...`"
    />

    <!-- Remote Source Error / Not-Configured State -->
    <DataLoadingState
      v-else-if="isError"
      status="error"
      title="Data Lead Measure Karet Gagal Dimuat"
      :description="sourceError || 'Respons sumber Google Sheets tidak dapat diproses.\nPeriksa koneksi, izin akses, atau coba muat ulang data.'"
      :badge-text="`${activeSourceMeta.name} · Gagal terhubung`"
      :show-retry="true"
      retry-text="Coba Lagi"
      @retry="refreshLeadMeasureSource"
    >
      <template #actions>

        <NuxtLink
          to="/data-source?tab=lead-measure"
          class="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 px-5 py-2.5 text-xs sm:text-sm font-semibold shadow-2xs transition-colors cursor-pointer"
        >
          <HugeiconsIcon :icon="Settings02Icon" :size="16" />
          <span>Kelola Pengaturan Sumber Data</span>
        </NuxtLink>
      </template>
    </DataLoadingState>

    <!-- FULL DASHBOARD CONTENT (WHEN DATA IS LOADED) -->
    <template v-else-if="store.dataset.value">
    <!-- Reconciliation Warning Banner (if discrepancies exist) -->
    <div
      v-if="reconciliation && reconciliation.discrepancies.length > 0"
      class="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-xs text-amber-900 flex items-start gap-3 shadow-2xs"
    >
      <HugeiconsIcon :icon="AlertCircleIcon" :size="20" class="shrink-0 text-amber-600 mt-0.5" />
      <div class="space-y-1">
        <span class="font-bold block">Peringatan Rekonsiliasi Data:</span>
        <p class="leading-relaxed">
          Terdapat {{ reconciliation.discrepancies.length }} catatan selisih antara sheet evaluasi detail (EvaProKebun) dan sheet rekapitulasi (Sheet6). Nilai detail tetap dipertahankan sesuai sumber authoritative.
        </p>
      </div>
    </div>

    <!-- 1. Redesigned Filter Controls (Hidden automatically during TV Mode unless Filter trigger is opened) -->
    <div
      v-show="!isPresentationActive || isFilterPanelOpen"
      data-presentation-ui
      data-presentation-filter-host
    >
      <LeadMeasureFilterBar
        data-animate-section
        v-model:selected-estate="selectedEstate"
        v-model:view-mode="viewMode"
        v-model:selected-month="selectedMonth"
        v-model:selected-day="selectedDay"
        v-model:selected-year="selectedYear"
        :estate-options="estateOptions"
        :available-months="availableMonths"
        :available-days="availableDaysInSelectedMonth"
        :active-period-index="activePeriodIndex"
        :is-mock="isMock"
        :is-custom="isCustom"
      />
    </div>

    <!-- SCENE L1: Combined 4-Series Trend Chart + Notes -->
    <div data-presentation-scene="lm-trend" data-presentation-stage="chart">
      <LeadMeasureTrendChart
        data-animate-section
        :trend-option="combinedTrendChartOption"
        :cards="metricCards"
        :view-mode="viewMode"
        :selected-estate-name="selectedEstateName"
        @select-day="onTrendSelectDay"
        @select-month="onTrendSelectMonth"
      >
        <template #actions>
          <div v-if="isPresentationActive" class="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold" role="group" aria-label="Periode tren Lead Measure">
            <button
              v-for="mode in ['monthly', 'daily'] as const"
              :key="mode"
              type="button"
              class="rounded-lg px-3 py-1.5 focus-visible:outline-2 focus-visible:outline-emerald-600"
              :class="viewMode === mode ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'"
              :aria-pressed="viewMode === mode"
              @click="viewMode = mode"
            >
              {{ mode === 'monthly' ? 'Bulanan' : 'Harian' }}
            </button>
          </div>
        </template>
        <template #notes>
          <LeadMeasureObservationNotes
            v-model:content="noteContent"
            :view-mode="viewMode"
            :selected-date-label="noteSelectedDateLabel"
            :selected-month-label="noteSelectedMonthLabel"
            :garden-label="selectedEstateName"
            :note="currentNote"
            :monthly-notes="monthlyNotes"
            :is-loading-daily="isNotesLoadingDaily"
            :is-loading-monthly="isNotesLoadingMonthly"
            :is-saving="isNoteSaving"
            :has-unsaved-changes="hasUnsavedNoteChanges"
            :error-message="notesErrorMessage"
            :success-message="notesSuccessMessage"
            @save="saveNote"
            @cancel="cancelNoteEdit"
          />
        </template>
      </LeadMeasureTrendChart>
    </div>

    <!-- Bottom Section: Adaptive View -->
    <!-- Case A: All Estates / Regional Scope -> Comparison Bar Chart + Detail Table -->
    <div v-if="selectedEstate === 'ALL'" data-animate-section data-presentation-scene-group class="space-y-4">
      <div data-presentation-scene-group class="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <!-- SCENE L2: Komparasi Antar Kebun -->
        <div data-presentation-scene="lm-estate-bar" data-presentation-stage="chart" class="lg:col-span-6 flex flex-col">
          <LeadMeasureEstateBarChart
            v-model:selected-metric="selectedMetric"
            :bar-option="estateBarOption"
            :metric-options="metricOptions"
            :period-label="activePeriodLabel"
            :selected-estate="selectedEstate"
            :selected-estate-name="selectedEstateName"
            :highlighted-estate-id="highlightedEstateId"
            class="h-full"
            @estate-hover="(id) => highlightedEstateId = id"
            @estate-leave="() => highlightedEstateId = null"
            @reset-estate-filter="selectedEstate = 'ALL'"
          />
        </div>

        <!-- SCENE L3: Tabel Rincian Antar Kebun -->
        <div data-presentation-scene="lm-estate-table" data-presentation-stage="detail" class="lg:col-span-6 flex flex-col">
          <LeadMeasureDetailTable
            :rows="estateTableRows"
            :selected-metric="selectedMetric"
            :highlighted-estate-id="highlightedEstateId"
            :selected-estate="selectedEstate"
            :period-label="activePeriodLabel"
            class="h-full"
            @estate-hover="(id) => highlightedEstateId = id"
            @estate-leave="() => highlightedEstateId = null"
            @reset-estate-filter="selectedEstate = 'ALL'"
          />
        </div>
      </div>
    </div>

    <!-- Case B: Single Estate Selected -> Centered Detail Kinerja Kebun View -->
    <div v-else data-animate-section data-presentation-scene="lm-estate-bar" data-presentation-stage="detail" class="pt-2">
      <LeadMeasureEstateDetailSection
        v-model:selected-metric="selectedMetric"
        :estate-name="selectedEstateDetailName"
        :period-label="detailPeriodLabel"
        :estate="currentSelectedEstate"
        :detail-data="estateDetailMetrics"
      />
    </div>
    </template>
  </main>
</template>
