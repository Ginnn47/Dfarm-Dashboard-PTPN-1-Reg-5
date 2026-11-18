<script setup lang="ts">
import { onMounted, computed, ref, watch } from 'vue'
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

onMounted(() => {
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
      v-if="isLoading"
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
        <button
          type="button"
          class="inline-flex items-center gap-2 rounded-xl bg-[#00875a] hover:bg-[#00704a] text-white px-5 py-2.5 text-xs sm:text-sm font-semibold shadow-xs transition-colors cursor-pointer"
          @click="setActiveSource('development')"
        >
          <HugeiconsIcon :icon="ArrowLeft01Icon" :size="16" />
          <span>Kembali ke Development Data</span>
        </button>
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

    <!-- 1. Redesigned Filter Controls (Popup Menu, Segmented Switch, 12 Month Chips, Reporting Year) -->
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

    <!-- Combined 4-Series Trend Chart -->
    <LeadMeasureTrendChart
      data-animate-section
      :trend-option="combinedTrendChartOption"
      :cards="metricCards"
      :view-mode="viewMode"
      :selected-estate-name="selectedEstateName"
      @select-day="onTrendSelectDay"
      @select-month="onTrendSelectMonth"
    >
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

    <!-- Bottom Section: Adaptive View -->
    <!-- Case A: All Estates / Regional Scope -> Comparison Bar Chart + Detail Table -->
    <div v-if="selectedEstate === 'ALL'" data-animate-section class="space-y-4">
      <div class="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <!-- Kiri: Komparasi Antar Kebun (Barchart dengan filter 4 metrik) -->
        <div class="lg:col-span-6 flex flex-col">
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

        <!-- Kanan: Tabel Rincian Antar Kebun (Menyorot Kolom Terpilih) -->
        <div class="lg:col-span-6 flex flex-col">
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
    <div v-else data-animate-section class="pt-2">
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
