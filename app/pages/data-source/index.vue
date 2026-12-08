<script setup lang="ts">
import { computed, ref, onMounted, watch } from 'vue'

import { useDataSource } from '~/composables/useDataSource'
import type { DashboardDomainId } from '~/data/sources'
import { useOnFarmStore } from '~/data/onfarm/onFarmStore'

import type { OnFarmParseResult } from '~/data/onfarm/types'
import { formatRupiahCompact } from '~/utils/formatters'
import { useLeadMeasureStore } from '~/data/leadmeasure/leadMeasureStore'

import type { LeadMeasureDataset } from '~/data/leadmeasure/types'
import { useRainfallStore } from '~/data/rainfall/rainfallStore'
import type { FinanceSummaryResponse } from '../../../shared/api/finance'


import { Leaf01Icon, Wallet01Icon, SoilMoistureFieldIcon, WarehouseIcon, RefreshIcon, AlertCircleIcon, ChartBarStackedIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/vue'
import DataSourceDirectorySection from '~/components/dashboard/datasource/DataSourceDirectorySection.vue'


useHead({ title: 'Pusat Pengaturan Sumber Data | DFARM' })

const domainIcons: Record<DashboardDomainId, any> = {
  production: Leaf01Icon,
  finance: Wallet01Icon,
  'investment-on-farm': SoilMoistureFieldIcon,
  'investment-off-farm': WarehouseIcon,
}

const {
  domains,
  activeDomainId,
  activeDomain,
  currentDomainActiveSourceId: activeSourceId,
  currentDomainSource: activeSource,
  currentDomainSourceMeta: activeSourceMeta,
  availableSources,
  domainSources,
  onFarmActiveSourceId,
  setActiveDomain,
  setActiveSource,
  setDomainActiveSource,
} = useDataSource()

const onFarmStore = useOnFarmStore()
const leadMeasureStore = useLeadMeasureStore()
const route = useRoute()

const leadMeasureParseResult = ref<LeadMeasureDataset | null>(null)
const leadMeasureFileName = ref<string | null>(null)

const leadMeasureFileInputRef = ref<HTMLInputElement | null>(null)
const rainfallStore = useRainfallStore()








const isCheckingLeadMeasure = ref(false)
const isCheckingRainfall = ref(false)
const isCheckingFinance = ref(false)
const financeSummaryResponse = ref<FinanceSummaryResponse | null>(null)
const financeError = ref<string | null>(null)
const financeLastCheckedAt = ref<string | null>(null)

function formatCheckTime(iso: string | null | undefined): string {
  if (!iso) return 'Belum diperiksa pada sesi ini'
  try {
    return `${new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    }).format(new Date(iso))} WIB`
  } catch {
    return iso
  }
}

async function verifyLeadMeasureGoogleSheets() {
  isCheckingLeadMeasure.value = true
  try {
    await leadMeasureStore.loadRemoteLeadMeasureData()
    showToast('Data Lead Measure Karet berhasil diperiksa dari Google Sheets.', 'success')
  } catch {
    showToast(leadMeasureStore.sourceError.value || 'Pemeriksaan Lead Measure Karet gagal.', 'warning')
  } finally {
    isCheckingLeadMeasure.value = false
  }
}

async function verifyRainfallGoogleSheets() {
  isCheckingRainfall.value = true
  try {
    const res = await rainfallStore.verifyRemoteConnection()
    showToast(res.message, res.ok ? 'success' : 'warning')
  } finally {
    isCheckingRainfall.value = false
  }
}

async function verifyFinanceGoogleSheets() {
  isCheckingFinance.value = true
  financeError.value = null
  try {
    const res = await $fetch<FinanceSummaryResponse>('/api/v1/dashboard/finance/summary', {
      query: {
        period: '10',
        basis: 'cumulative',
        commodity: 'all',
        estate: 'all',
        comparison: 'rkap',
        source: 'google-sheets',
      },
    })
    financeSummaryResponse.value = res
    financeLastCheckedAt.value = res.meta.generatedAt || new Date().toISOString()
    showToast('Data Keuangan (EVA Laba Rugi & LM13) berhasil diperiksa dari Google Sheets.', 'success')
  } catch (err: any) {
    const apiMessage = err?.data?.error?.message || err?.message || 'Pemeriksaan Google Sheets Keuangan gagal.'
    financeError.value = apiMessage
    showToast(apiMessage, 'warning')
  } finally {
    isCheckingFinance.value = false
  }
}

const financeAuditStats = computed(() => {
  const res = financeSummaryResponse.value
  const diag = res?.meta.diagnostics
  const completeness = res?.meta.reportingPeriod.completeness
  const warningList = diag?.warnings ?? []
  return {
    isLoaded: Boolean(res),
    totalRowsRead: diag?.totalRowsRead ?? 0,
    evaRowsRead: diag?.evaRowsRead ?? 0,
    lm13RowsRead: diag?.lm13RowsRead ?? 0,
    evaSheetsRead: diag?.evaSheetsRead ?? 0,
    evaSheetsConfigured: diag?.evaSheetsConfigured ?? 5,
    lm13SheetsRead: diag?.lm13SheetsRead ?? 0,
    lm13SheetsConfigured: diag?.lm13SheetsConfigured ?? 6,
    lm13RecordCount: diag?.lm13RecordCount ?? 0,
    commoditiesCount: diag?.commoditiesDetected.length ?? 0,
    estatesCount: diag?.estatesDetected ?? 0,
    evaStatus: diag?.evaStatus ?? 'ok',
    evaReadError: diag?.evaReadError ?? null,
    truncationRiskSheets: diag?.truncationRiskSheets ?? [],
    warnings: warningList.slice(0, 6),
    warningCount: warningList.length,
    completeMonthsCount: completeness?.completeMonths.length ?? 0,
    partialMonthsCount: completeness?.partialMonths.length ?? 0,
    availableMonthsLabel: completeness?.availableMonths.length
      ? `Bulan ${completeness.availableMonths[0]}–${completeness.availableMonths[completeness.availableMonths.length - 1]}`
      : '—',
    retrievedAt: res?.data.source.freshness.retrievedAt || financeLastCheckedAt.value,
  }
})

const onFarmAuditStats = computed(() => {
  const val = onFarmStore.remoteValidation.value
  const meta = onFarmStore.metadata.value
  const recon = onFarmStore.reconciliation.value
  const truncationRisk = val?.issues?.find((i) => i.code === 'RANGE_TRUNCATION_RISK') || null
  const warningIssues = val?.issues?.filter((i) => i.severity === 'warning' || i.severity === 'error') || []
  return {
    totalRowsRead: val?.totalRowsRead ?? 0,
    acceptedRows: val?.acceptedRows ?? 0,
    rejectedRows: val?.rejectedRows ?? 0,
    warningCount: val?.warningCount ?? 0,
    sapCount: meta?.sapTransactionCount ?? onFarmStore.transactionCount.value,
    mappedCount: meta?.mappedTransactionCount ?? 0,
    unmappedCount: meta?.unmappedTransactionCount ?? 0,
    rkapCount: meta?.rkapRecordCount ?? onFarmStore.budgetPlanCount.value,
    hasDiscrepancy: recon?.hasDiscrepancy ?? false,
    signedDifference: recon?.signedDifference ?? 0,
    cutOffPeriod: meta?.detectedActivePeriod ?? null,
    extractedAt: meta?.extractedAt ?? null,
    truncationRisk,
    warningIssues: warningIssues.slice(0, 5),
  }
})

const prodSubTab = ref<'masterfield' | 'lead-measure' | 'curah-hujan'>('masterfield')

function syncFromRouteQuery() {
  if (route.query.domain === 'investment-on-farm' || route.query.tab === 'on-farm') {
    setActiveDomain('investment-on-farm')
  } else if (route.query.domain === 'finance' || route.query.tab === 'finance') {
    setActiveDomain('finance')
  } else if (route.query.tab === 'lead-measure') {
    setActiveDomain('production')
    prodSubTab.value = 'lead-measure'
  } else if (route.query.tab === 'curah-hujan') {
    setActiveDomain('production')
    prodSubTab.value = 'curah-hujan'
  } else if (route.query.domain === 'production' || route.query.tab === 'masterfield') {
    setActiveDomain('production')
    prodSubTab.value = 'masterfield'
  }
}

onMounted(() => {
  syncFromRouteQuery()
})

watch(
  () => [route.query.domain, route.query.tab],
  () => {
    syncFromRouteQuery()
  }
)

// Top-level computed unwraps for safe SSR template access
const googleSheetsMeta = computed(() => availableSources.find((source) => source.id === 'google-sheets')!)

const activeConnectionStatus = computed(() => activeSourceMeta.value.connectionStatus)
const activeDataStatus = computed(() => activeSourceMeta.value.dataStatus)
const activeStatusLabel = computed(() => {
  if (activeConnectionStatus.value === 'checking') return 'Memeriksa koneksi'
  if (activeConnectionStatus.value === 'not-checked') return 'Belum diverifikasi'
  if (activeDataStatus.value === 'invalid') return 'Terhubung · Data tidak valid'
  if (activeDataStatus.value === 'empty') return 'Terhubung · Data kosong'
  if (activeConnectionStatus.value === 'failed') return 'Koneksi gagal'
  return activeSourceMeta.value.statusLabel
})

const activeStatusTone = computed(() => {
  if (activeConnectionStatus.value === 'connected' && activeDataStatus.value !== 'invalid') return 'success'
  if (activeConnectionStatus.value === 'failed' || activeDataStatus.value === 'invalid') return 'error'
  if (activeConnectionStatus.value === 'checking') return 'loading'
  return 'neutral'
})

const activeStatusMessage = computed(() => {
  if (activeDataStatus.value === 'invalid') return activeSourceMeta.value.note || 'Koneksi berhasil, tetapi data perlu diperbaiki.'
  if (activeConnectionStatus.value === 'failed') return activeSourceMeta.value.errorMessage || activeSourceMeta.value.note || 'Koneksi belum berhasil diverifikasi.'
  if (activeConnectionStatus.value === 'not-checked') return 'Sumber dipilih, tetapi belum ada pemeriksaan live pada sesi ini.'
  if (activeDataStatus.value === 'empty') return 'Koneksi berhasil, tetapi belum ada record Production yang dikembalikan.'
  return activeSourceMeta.value.note || 'Data Production berhasil diverifikasi.'
})



const googleLastCheckedLabel = computed(() => {
  const timestamp = googleSheetsMeta.value.lastChecked || googleSheetsMeta.value.lastSuccessful
  if (!timestamp) return 'Belum ada pemeriksaan live'
  try {
    return `Terakhir dicek ${new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(timestamp))}`
  } catch {
    return `Terakhir dicek ${timestamp}`
  }
})

const isCheckingActiveSource = computed(() => activeSource.value.getStatus() === 'loading')

function sourceStatusLabel(source: { connectionStatus: string; dataStatus: string; statusLabel: string }): string {
  if (source.connectionStatus === 'checking') return 'Memeriksa'
  if (source.connectionStatus === 'not-checked') return 'Belum dicek'
  if (source.dataStatus === 'invalid') return 'Data tidak valid'
  if (source.connectionStatus === 'failed') return 'Gagal'
  if (source.dataStatus === 'empty') return 'Terhubung · Kosong'
  return source.statusLabel
}

function sourceStatusClasses(source: { connectionStatus: string; dataStatus: string }): string {
  if (source.connectionStatus === 'connected' && source.dataStatus !== 'invalid') return 'bg-emerald-50 text-emerald-700 border-emerald-200'
  if (source.connectionStatus === 'failed' || source.dataStatus === 'invalid') return 'bg-rose-50 text-rose-700 border-rose-200'
  if (source.connectionStatus === 'checking') return 'bg-amber-50 text-amber-700 border-amber-200'
  return 'bg-slate-100 text-slate-600 border-slate-200'
}

async function verifyActiveSource() {
  if (activeDomainId.value !== 'production' || !activeSource.value.loadRecords) return
  try {
    await activeSource.value.loadRecords()
    showToast('Status Google Sheets berhasil diperbarui dari endpoint Production.', 'success')
  } catch {
    showToast(activeSourceMeta.value.errorMessage || 'Pemeriksaan sumber gagal.', 'warning')
  }
}



// Excel & 2026 Import State





























// ==========================================
// ON-FARM EXCEL (LM 19 2026) IMPORT STATE
// ==========================================

const onFarmParseResult = ref<OnFarmParseResult | null>(null)
const onFarmFileName = ref<string | null>(null)
const onFarmFileInputRef = ref<HTMLInputElement | null>(null)









function resetOnFarmData() {
  onFarmStore.resetOnFarmData()
  onFarmParseResult.value = null
  onFarmFileName.value = null
  if (onFarmFileInputRef.value) onFarmFileInputRef.value.value = ''
  showToast('Data Investasi On-Farm berhasil dikosongkan.', 'info')
}









function resetLeadMeasureData() {
  leadMeasureStore.resetLeadMeasureData(true)
  leadMeasureParseResult.value = null
  leadMeasureFileName.value = null
  if (leadMeasureFileInputRef.value) leadMeasureFileInputRef.value.value = ''
  showToast('Data Lead Measure Karet dikembalikan ke data contoh (mock sample).', 'info')
}





















const toastMessage = ref<string | null>(null)
const toastType = ref<'success' | 'info' | 'warning'>('success')

function showToast(message: string, type: 'success' | 'info' | 'warning' = 'success') {
  toastMessage.value = message
  toastType.value = type
  setTimeout(() => {
    if (toastMessage.value === message) {
      toastMessage.value = null
    }
  }, 4000)
}

const isOnFarmConnecting = ref(false)

async function handleSelectOnFarmSource(sourceId: 'google-sheets') {

  // Google Sheets: Load remote data FIRST before committing
  isOnFarmConnecting.value = true
  try {
    await onFarmStore.loadRemoteOnFarmData()
    setDomainActiveSource('investment-on-farm', 'google-sheets')
    showToast('Sumber data Investasi On-Farm berhasil terhubung ke Google Sheets.', 'success')
  } catch (err: any) {
    // DO NOT commit source. Retain previous source.
    const message = onFarmStore.remoteErrorMessage.value || err?.message || 'Gagal menghubungkan ke Google Sheets On-Farm.'
    showToast(message, 'warning')
  } finally {
    isOnFarmConnecting.value = false
  }
}

async function verifyOnFarmGoogleSheets() {
  isOnFarmConnecting.value = true
  try {
    await onFarmStore.loadRemoteOnFarmData()
    showToast('Data Google Sheets On-Farm berhasil diperiksa dan diperbarui.', 'success')
  } catch (err: any) {
    const message = onFarmStore.remoteErrorMessage.value || err?.message || 'Pemeriksaan Google Sheets On-Farm gagal.'
    showToast(message, 'warning')
  } finally {
    isOnFarmConnecting.value = false
  }
}

function handleSelectSource(sourceId: 'google-sheets') {
  if (activeDomainId.value === 'production') {
    setActiveSource(sourceId)
      showToast('Google Sheets dipilih. Jalankan pemeriksaan untuk mendapatkan status koneksi terbaru.', 'info')

  } else if (activeDomainId.value === 'investment-on-farm') {
    handleSelectOnFarmSource(sourceId)
  } else {
    setDomainActiveSource(activeDomainId.value, sourceId)
    showToast(`Pengaturan sumber untuk ${activeDomain.value.name} diperbarui.`, 'info')
  }
}
</script>

<template>
  <div class="min-w-0 space-y-8 pb-16">
    <!-- 1. PAGE HEADER -->
    <header class="overflow-hidden rounded-2xl border border-[#E5EBE8] bg-white p-5 shadow-xs sm:p-6">
      <div class="flex flex-wrap items-start justify-between gap-6">
        <div class="max-w-2xl">
          <div class="flex items-center gap-2">
            <span class="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200/80">
              Data Source
            </span>
            <span class="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
              Phase 2.7 · Terkonsentrasi
            </span>
          </div>
          <h1 class="mt-2 text-2xl font-bold tracking-tight text-[#26312D] sm:text-3xl">
            Kelola sumber data
          </h1>
          <p class="mt-1.5 text-sm leading-6 text-[#5E6A65]">
            Pilih sumber yang digunakan modul dan verifikasi koneksi hanya saat diperlukan.
          </p>
        </div>

        <!-- Quick Status Badge in Header -->
        <div class="flex items-center gap-3 rounded-xl border border-[#E5EBE8] bg-[#F7F9F8] px-4 py-3 text-xs">
          <div
            class="size-2.5 rounded-full"
            :class="activeStatusTone === 'success' ? 'bg-emerald-500' : activeStatusTone === 'error' ? 'bg-rose-500' : activeStatusTone === 'loading' ? 'bg-amber-500 animate-pulse' : 'bg-slate-400'"
          />
          <div>
            <p class="font-bold text-[#26312D]">
              {{ activeSourceMeta.name }} · {{ activeStatusLabel }}
            </p>
            <p class="text-[11px] text-[#5E6A65]">
              Modul: {{ activeDomain.name }}
            </p>
          </div>
        </div>
      </div>
    </header>

    <!-- Notification Toast -->
    <transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0 -translate-y-2"
      enter-to-class="opacity-100 translate-y-0"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="opacity-100 translate-y-0"
      leave-to-class="opacity-0 -translate-y-2"
    >
      <div
        v-if="toastMessage"
        class="flex items-center justify-between rounded-xl border p-4 text-xs font-semibold shadow-xs"
        :class="{
          'border-emerald-300 bg-emerald-50 text-emerald-900': toastType === 'success',
          'border-sky-300 bg-sky-50 text-sky-900': toastType === 'info',
          'border-amber-300 bg-amber-50 text-amber-900': toastType === 'warning',
        }"
      >
        <div class="flex items-center gap-2.5">
          <span
            class="size-2 rounded-full"
            :class="{
              'bg-[#1DC82B]': toastType === 'success',
              'bg-[#47A5DE]': toastType === 'info',
              'bg-[#FAB33D]': toastType === 'warning',
            }"
          />
          {{ toastMessage }}
        </div>
        <button
          type="button"
          class="text-xs font-bold hover:underline"
          @click="toastMessage = null"
        >
          Tutup
        </button>
      </div>
    </transition>

    <!-- A. DOMAIN / MODUL BISNIS -->
    <section aria-labelledby="domain-heading" class="space-y-3">
      <div class="flex items-center justify-between">
        <h2 id="domain-heading" class="text-sm font-bold uppercase tracking-wider text-[#5E6A65]">
          Domain / Modul Bisnis
        </h2>
        <span class="text-xs text-[#808D87]">
          Pilih modul untuk melihat sumber data terkait
        </span>
      </div>

      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <button
          v-for="domain in domains"
          :key="domain.id"
          type="button"
          class="relative flex flex-col items-start rounded-2xl border p-4 text-left transition-all duration-200"
          :class="activeDomainId === domain.id
            ? 'border-[#1DC82B] bg-white ring-2 ring-[#1DC82B]/15 shadow-xs'
            : 'border-[#E5EBE8] bg-[#F7F9F8] hover:border-slate-300 hover:bg-white'"
          @click="setActiveDomain(domain.id)"
        >
          <div class="flex w-full items-center justify-between">
            <span
              class="flex size-8 items-center justify-center rounded-lg transition-colors"
              :class="activeDomainId === domain.id ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'"
              :title="domain.name"
            >
              <HugeiconsIcon
                v-if="domainIcons[domain.id]"
                :icon="domainIcons[domain.id]"
                :size="18"
                :stroke-width="2.2"
              />
              <span v-else class="text-xs font-bold">{{ domain.code }}</span>
            </span>

            <span
              class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
              :class="domain.isAvailable
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-slate-100 text-slate-500 border border-slate-200'"
            >
              <span
                class="size-1.5 rounded-full"
                :class="domain.isAvailable ? 'bg-[#1DC82B]' : 'bg-slate-400'"
              />
              {{ domain.statusLabel }}
            </span>
          </div>

          <p class="mt-3 text-sm font-bold text-[#26312D]">
            {{ domain.shortTitle }}
          </p>
          <p class="mt-0.5 text-[11px] text-[#5E6A65] line-clamp-1">
            {{ domain.isAvailable ? 'Tersedia & Siap Digunakan' : 'Tahap Pengembangan Selanjutnya' }}
          </p>
        </button>
      </div>
    </section>

    <!-- NOTICE WHEN INACTIVE DOMAIN IS SELECTED -->
    <section
      v-if="!activeDomain.isAvailable"
      class="rounded-2xl border border-slate-200 bg-[#F7F9F8] p-8 text-center"
    >
      <div class="mx-auto flex size-12 items-center justify-center rounded-2xl bg-slate-200 text-slate-600">
        <HugeiconsIcon :icon="AlertCircleIcon" :size="24" :stroke-width="2.2" />
      </div>
      <h3 class="mt-3 text-lg font-bold text-[#26312D]">
        Modul {{ activeDomain.name }} Belum Tersedia
      </h3>
      <p class="mx-auto mt-1 max-w-md text-xs leading-5 text-[#5E6A65]">
        Modul ini direncanakan untuk tahap integrasi berikutnya. Saat ini pengaturan sumber data terverifikasi difokuskan pada modul Produksi Perkebunan.
      </p>
      <div class="mt-5">
        <button
          type="button"
          class="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
          @click="setActiveDomain('production')"
        >
          ← Kembali ke Modul Produksi
        </button>
      </div>
    </section>

    <!-- MAIN ACTIVE DOMAIN AREA -->
    <div v-else class="space-y-8">
      <!-- ========================================================== -->
      <!-- 1. DOMAIN: PRODUKSI PERKEBUNAN                           -->
      <!-- ========================================================== -->
      <div v-if="activeDomainId === 'production'" class="space-y-8">
      <!-- B. SUMBER DATA AKTIF (PRIMARY SPOTLIGHT) -->
      <section aria-labelledby="active-source-heading">
        <div class="overflow-hidden rounded-2xl border-2 border-[#1DC82B] bg-white p-6 shadow-xs sm:p-7">
          <div class="flex flex-wrap items-start justify-between gap-5">
            <div class="max-w-2xl">
              <div class="flex items-center gap-2">
                <span class="text-[11px] font-bold uppercase tracking-wider text-[#5E6A65]">
                  Sumber Data Aktif Saat Ini
              </span>
                <span
                  class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold"
                  :class="activeStatusTone === 'success' ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : activeStatusTone === 'error' ? 'bg-rose-100 text-rose-800 border border-rose-300' : 'bg-amber-100 text-amber-800 border border-amber-300'"
              >
                  <span
                    class="size-2 rounded-full"
                    :class="activeStatusTone === 'success' ? 'bg-[#1DC82B]' : activeStatusTone === 'error' ? 'bg-rose-500' : 'bg-[#FAB33D] animate-pulse'"
              />
                  {{ activeStatusLabel }}
              </span>
              </div>

              <h2 id="active-source-heading" class="mt-2 text-2xl font-bold tracking-tight text-[#26312D]">
                {{ activeSourceMeta.name }}
              </h2>

              <p class="mt-2 text-sm leading-6 text-[#5E6A65]">
                <template>
                  {{ activeStatusMessage }}
                </template>
              </p>

              <div class="mt-4 flex flex-wrap items-center gap-6 text-xs text-[#5E6A65]">
                <div>
                  <span class="text-[#808D87]">Tipe Sumber:</span>
                  <strong class="ml-1 text-[#26312D]">{{ activeSourceMeta.type === 'local' ? 'Data lokal' : 'Cloud spreadsheet' }}</strong>
                </div>
                <div>
                  <span class="text-[#808D87]">Cakupan:</span>
                  <strong class="ml-1 text-[#26312D]">{{ activeSourceMeta.recordCount || 0 }} record</strong>
                </div>
                <div>
                  <span class="text-[#808D87]">Status Sistem:</span>
                  <strong class="ml-1" :class="activeStatusTone === 'success' ? 'text-emerald-700' : activeStatusTone === 'error' ? 'text-rose-700' : 'text-amber-700'">
                    {{ activeStatusLabel }}
                  </strong>
                </div>
              </div>
            </div>

            <div class="flex flex-col items-end gap-2">
              <NuxtLink
                to="/production"
                class="inline-flex items-center gap-2 rounded-xl bg-[#47A5DE] px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-sky-600 transition-colors"
            >
                Buka Dashboard Produksi →
              </NuxtLink>
              <button
                v-if="activeSourceId === 'google-sheets'"
                type="button"
                class="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
                :disabled="isCheckingActiveSource"
                @click="verifyActiveSource"
              >
                <HugeiconsIcon :icon="RefreshIcon" :size="14" :class="isCheckingActiveSource ? 'animate-spin' : ''" />
                {{ isCheckingActiveSource ? 'Memeriksa...' : 'Periksa koneksi' }}
              </button>
              <span class="text-[11px] text-[#808D87]">
                Perubahan langsung diterapkan
            </span>
            </div>
          </div>
        </div>
      </section>

      <!-- C. PILIHAN SUMBER DATA (SIDE-BY-SIDE CARDS) -->
      <section aria-labelledby="options-heading" class="space-y-4">
        <div>
          <h3 id="options-heading" class="text-lg font-bold text-[#26312D]">
            Pilihan Sumber Data
          </h3>
          <p class="text-xs text-[#5E6A65]">
            Pilih sumber data yang ingin dihubungkan ke dashboard Produksi Perkebunan.
          </p>
        </div>

        <div class="grid gap-6 md:grid-cols-2">
          <!-- Card 2: Google Sheets -->
          <div
            class="flex flex-col justify-between rounded-2xl border bg-white p-6 transition-all duration-200"
            :class="activeSourceId === 'google-sheets'
              ? 'border-amber-500 ring-2 ring-amber-500/10 shadow-xs'
              : 'border-[#E5EBE8] hover:border-slate-300'"
          >
            <div>
              <div class="flex items-start justify-between gap-3">
                <div class="flex items-center gap-3">
                  <span class="flex size-10 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                    <HugeiconsIcon :icon="ChartBarStackedIcon" :size="20" :stroke-width="2.2" />
                </span>
                  <div>
                    <div class="flex items-center gap-1.5">
                      <h4 class="text-base font-bold text-[#26312D]">Google Sheets</h4>
                      <span class="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">Cloud</span>
                    </div>
                    <p class="text-[11px] text-[#808D87]">Integrasi spreadsheet online</p>
                  </div>
                </div>

                <span
                  class="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                  :class="sourceStatusClasses(googleSheetsMeta)"
              >
                  <span class="size-1.5 rounded-full" :class="googleSheetsMeta.connectionStatus === 'connected' && googleSheetsMeta.dataStatus !== 'invalid' ? 'bg-emerald-500' : googleSheetsMeta.connectionStatus === 'failed' || googleSheetsMeta.dataStatus === 'invalid' ? 'bg-rose-500' : googleSheetsMeta.connectionStatus === 'checking' ? 'bg-amber-500 animate-pulse' : 'bg-slate-400'" />
                  {{ sourceStatusLabel(googleSheetsMeta) }}
              </span>
              </div>

              <p class="mt-4 text-xs leading-5 text-[#5E6A65]">
                {{ googleSheetsMeta.note || 'Sumber Production terpusat melalui Google Sheets API.' }}
              </p>

              <dl class="mt-4 space-y-2 rounded-xl bg-[#F7F9F8] p-3 text-xs text-[#5E6A65]">
                <div class="flex justify-between">
                  <dt class="text-[#808D87]">Status Integrasi:</dt>
                  <dd class="font-semibold" :class="googleSheetsMeta.connectionStatus === 'connected' ? 'text-emerald-700' : googleSheetsMeta.connectionStatus === 'failed' || googleSheetsMeta.dataStatus === 'invalid' ? 'text-rose-700' : 'text-amber-700'">
                    {{ sourceStatusLabel(googleSheetsMeta) }}
                  </dd>
                </div>
                <div class="flex justify-between">
                  <dt class="text-[#808D87]">Target Tahapan:</dt>
                  <dd class="font-medium text-[#26312D]">{{ googleLastCheckedLabel }}</dd>
                </div>
              </dl>
            </div>

            <div class="mt-6 border-t border-[#E5EBE8] pt-4">
              <button
                type="button"
                class="w-full rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors"
                :class="activeSourceId === 'google-sheets'
                  ? 'bg-amber-100 text-amber-800 cursor-default font-bold'
                  : 'bg-slate-900 text-white hover:bg-slate-800 shadow-xs'"
                @click="handleSelectSource('google-sheets')"
            >
                {{ activeSourceId === 'google-sheets' ? 'Sumber aktif' : 'Pilih Google Sheets' }}
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- C. AUDIT KONSOLIDASI & VALIDASI DATA (MODUL PRODUKSI) -->
      <section aria-labelledby="prod-audit-heading" class="rounded-2xl border border-slate-200 bg-white p-6 space-y-5 shadow-xs">
        <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 id="prod-audit-heading" class="text-base font-bold text-slate-900">
              Audit Konsolidasi &amp; Kelengkapan Data · Modul Produksi
            </h3>
            <p class="mt-0.5 text-xs text-slate-500">
              Pantau jumlah baris terbaca vs record valid terkonversi dari Google Sheets pada setiap sub-modul Produksi.
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <NuxtLink to="/production/lead-measure-karet" class="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-700 hover:bg-emerald-100">
              Lead Measure Karet →
            </NuxtLink>
            <NuxtLink to="/production/curah-hujan" class="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-700 hover:bg-emerald-100">
              Curah Hujan →
            </NuxtLink>
          </div>
        </div>

        <div class="grid gap-4 lg:grid-cols-3">
          <!-- 1. Production Masterfield -->
          <div class="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-[#F7F9F8] p-4 space-y-3">
            <div class="space-y-2">
              <div class="flex items-center justify-between gap-2">
                <h4 class="text-xs font-bold text-slate-900">1. Panen &amp; Masterfield</h4>
                <span class="rounded-full border px-2 py-0.5 text-[10px] font-bold" :class="sourceStatusClasses(googleSheetsMeta)">
                  {{ sourceStatusLabel(googleSheetsMeta) }}
                </span>
              </div>
              <dl class="space-y-1.5 text-xs">
                <div class="flex justify-between">
                  <dt class="text-slate-500">Baris Terbaca:</dt>
                  <dd class="font-semibold tabular-nums text-slate-800">{{ googleSheetsMeta.validationSummary?.totalRows?.toLocaleString('id-ID') ?? '—' }}</dd>
                </div>
                <div class="flex justify-between">
                  <dt class="text-slate-500">Record Valid:</dt>
                  <dd class="font-bold tabular-nums text-emerald-700">{{ googleSheetsMeta.validationSummary?.acceptedRows?.toLocaleString('id-ID') ?? (googleSheetsMeta.recordCount || '—') }}</dd>
                </div>
                <div class="flex justify-between">
                  <dt class="text-slate-500">Ditolak / Diabaikan:</dt>
                  <dd class="font-semibold tabular-nums text-slate-700">{{ googleSheetsMeta.validationSummary?.rejectedRows?.toLocaleString('id-ID') ?? '—' }}</dd>
                </div>
                <div class="flex justify-between">
                  <dt class="text-slate-500">Cek Terakhir:</dt>
                  <dd class="font-medium text-slate-600">{{ formatCheckTime(googleSheetsMeta.lastChecked) }}</dd>
                </div>
              </dl>
            </div>
            <button
              type="button"
              class="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
              :disabled="isCheckingActiveSource"
              @click="verifyActiveSource"
            >
              <HugeiconsIcon :icon="RefreshIcon" :size="13" :class="isCheckingActiveSource ? 'animate-spin' : ''" />
              <span>{{ isCheckingActiveSource ? 'Memeriksa...' : 'Cek Record Terbaru' }}</span>
            </button>
          </div>

          <!-- 2. Lead Measure Karet -->
          <div class="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-[#F7F9F8] p-4 space-y-3">
            <div class="space-y-2">
              <div class="flex items-center justify-between gap-2">
                <h4 class="text-xs font-bold text-slate-900">2. Lead Measure Karet</h4>
                <span
                  class="rounded-full border px-2 py-0.5 text-[10px] font-bold"
                  :class="leadMeasureStore.isError.value ? 'border-rose-200 bg-rose-50 text-rose-700' : leadMeasureStore.isLoaded.value ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-100 text-slate-600'"
                >
                  {{ leadMeasureStore.isError.value ? 'Gagal' : leadMeasureStore.isLoaded.value ? 'Terhubung' : 'Belum dicek' }}
                </span>
              </div>
              <dl class="space-y-1.5 text-xs">
                <div class="flex justify-between">
                  <dt class="text-slate-500">Kebun Terdeteksi:</dt>
                  <dd class="font-semibold tabular-nums text-slate-800">{{ leadMeasureStore.isLoaded.value ? leadMeasureStore.estates.value.length : '—' }}</dd>
                </div>
                <div class="flex justify-between">
                  <dt class="text-slate-500">Total Observasi:</dt>
                  <dd class="font-bold tabular-nums text-emerald-700">{{ leadMeasureStore.isLoaded.value ? leadMeasureStore.observations.value.length.toLocaleString('id-ID') : '—' }}</dd>
                </div>
                <div class="flex justify-between">
                  <dt class="text-slate-500">Isu / Diskrepansi:</dt>
                  <dd class="font-semibold tabular-nums" :class="(leadMeasureStore.reconciliation.value?.discrepancies.length ?? 0) > 0 ? 'text-amber-700' : 'text-slate-700'">
                    {{ leadMeasureStore.isLoaded.value ? `${leadMeasureStore.validationIssues.value.length} isu · ${leadMeasureStore.reconciliation.value?.discrepancies.length ?? 0} selisih` : '—' }}
                  </dd>
                </div>
                <div class="flex justify-between">
                  <dt class="text-slate-500">Cek Terakhir:</dt>
                  <dd class="font-medium text-slate-600">{{ formatCheckTime(leadMeasureStore.dataset.value?.metadata?.uploadedAt) }}</dd>
                </div>
              </dl>
            </div>
            <button
              type="button"
              class="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
              :disabled="isCheckingLeadMeasure || leadMeasureStore.isLoading.value"
              @click="verifyLeadMeasureGoogleSheets"
            >
              <HugeiconsIcon :icon="RefreshIcon" :size="13" :class="(isCheckingLeadMeasure || leadMeasureStore.isLoading.value) ? 'animate-spin' : ''" />
              <span>{{ (isCheckingLeadMeasure || leadMeasureStore.isLoading.value) ? 'Memeriksa...' : 'Cek Record Terbaru' }}</span>
            </button>
          </div>

          <!-- 3. Curah Hujan (Rainfall) -->
          <div class="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-[#F7F9F8] p-4 space-y-3">
            <div class="space-y-2">
              <div class="flex items-center justify-between gap-2">
                <h4 class="text-xs font-bold text-slate-900">3. Curah Hujan (2020–2025)</h4>
                <span
                  class="rounded-full border px-2 py-0.5 text-[10px] font-bold"
                  :class="rainfallStore.connectionError.value ? 'border-rose-200 bg-rose-50 text-rose-700' : rainfallStore.connectionVerified.value ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-100 text-slate-600'"
                >
                  {{ rainfallStore.connectionError.value ? 'Gagal' : rainfallStore.connectionVerified.value ? 'Terhubung' : 'Belum dicek' }}
                </span>
              </div>
              <dl class="space-y-1.5 text-xs">
                <div class="flex justify-between">
                  <dt class="text-slate-500">Tahun Termuat:</dt>
                  <dd class="font-semibold tabular-nums text-slate-800">{{ rainfallStore.remoteResponse.value?.meta.availableYears.join(', ') || '—' }}</dd>
                </div>
                <div class="flex justify-between">
                  <dt class="text-slate-500">Kebun Aktif:</dt>
                  <dd class="font-bold tabular-nums text-emerald-700">
                    {{ rainfallStore.remoteResponse.value ? `${rainfallStore.remoteResponse.value.data.monthly.kpi.reportingEstatesCount} / ${rainfallStore.remoteResponse.value.data.monthly.kpi.totalEstatesCount} kebun` : '—' }}
                  </dd>
                </div>
                <div class="flex justify-between">
                  <dt class="text-slate-500">Anomali / Skip:</dt>
                  <dd class="font-semibold tabular-nums text-slate-700">
                    {{ rainfallStore.remoteResponse.value ? `${rainfallStore.remoteResponse.value.meta.qualityDiagnostics.dashNormalizedCount} "-" · ${rainfallStore.remoteResponse.value.meta.qualityDiagnostics.invalidDateSkippedCount} tgl invalid` : '—' }}
                  </dd>
                </div>
                <div class="flex justify-between">
                  <dt class="text-slate-500">Cek Terakhir:</dt>
                  <dd class="font-medium text-slate-600">{{ formatCheckTime(rainfallStore.lastCheckedAt.value) }}</dd>
                </div>
              </dl>
            </div>
            <button
              type="button"
              class="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
              :disabled="isCheckingRainfall || rainfallStore.isVerifyingConnection.value"
              @click="verifyRainfallGoogleSheets"
            >
              <HugeiconsIcon :icon="RefreshIcon" :size="13" :class="(isCheckingRainfall || rainfallStore.isVerifyingConnection.value) ? 'animate-spin' : ''" />
              <span>{{ (isCheckingRainfall || rainfallStore.isVerifyingConnection.value) ? 'Memeriksa...' : 'Cek Record Terbaru' }}</span>
            </button>
          </div>
        </div>
      </section>


      </div>

      <!-- ========================================================== -->
      <!-- 2. DOMAIN: KEUANGAN & LABA RUGI (FINANCE)                  -->
      <!-- ========================================================== -->
      <div v-else-if="activeDomainId === 'finance'" class="space-y-8">
        <!-- B. SUMBER DATA AKTIF FINANCE (PRIMARY SPOTLIGHT) -->
        <section aria-labelledby="active-source-finance-heading">
          <div class="overflow-hidden rounded-2xl border-2 border-[#1DC82B] bg-white p-6 shadow-xs sm:p-7">
            <div class="flex flex-wrap items-start justify-between gap-5">
              <div class="max-w-2xl">
                <div class="flex items-center gap-2">
                  <span class="text-[11px] font-bold uppercase tracking-wider text-[#5E6A65]">
                    Sumber Data Aktif Saat Ini
                  </span>
                  <span
                    class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold"
                    :class="financeError
                      ? 'bg-rose-100 text-rose-800 border border-rose-300'
                      : isCheckingFinance
                        ? 'bg-amber-100 text-amber-800 border border-amber-300'
                        : financeAuditStats.isLoaded
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-slate-100 text-slate-700 border border-slate-300'"
                  >
                    <span
                      class="size-2 rounded-full"
                      :class="financeError
                        ? 'bg-rose-600'
                        : isCheckingFinance
                          ? 'bg-amber-500 animate-pulse'
                          : financeAuditStats.isLoaded
                            ? 'bg-emerald-600'
                            : 'bg-slate-400'"
                    />
                    {{
                      financeError
                        ? 'Gagal Terhubung'
                        : isCheckingFinance
                          ? 'Memeriksa Koneksi...'
                          : financeAuditStats.isLoaded
                            ? 'Terhubung & Terverifikasi'
                            : 'Siap Diverifikasi'
                    }}
                  </span>
                </div>

                <h2 id="active-source-finance-heading" class="mt-2 text-2xl font-bold tracking-tight text-[#26312D]">
                  Google Sheets (Finance EVA &amp; LM13 2026)
                </h2>

                <p class="mt-2 text-sm leading-6 text-[#5E6A65]">
                  {{
                    financeError
                      ? financeError
                      : 'Orkestrasi 2 workbook Google Sheets server-side: EVA Laba Rugi (FORMAT EVA, REAL SD, RKAP) dan LM13 Biaya Produksi (6 komoditas inti, tanpa Rakyat).'
                  }}
                </p>

                <div class="mt-4 flex flex-wrap items-center gap-6 text-xs text-[#5E6A65]">
                  <div>
                    <span class="text-[#808D87]">Tipe Sumber:</span>
                    <strong class="ml-1 text-[#26312D]">Google Sheets API (Multi-Workbook)</strong>
                  </div>
                  <div>
                    <span class="text-[#808D87]">Cakupan:</span>
                    <strong class="ml-1 text-[#26312D]">
                      {{
                        financeAuditStats.isLoaded
                          ? `${financeAuditStats.commoditiesCount} Komoditas · ${financeAuditStats.estatesCount} Kebun`
                          : 'EVA Laba Rugi + 6 Sheet LM13'
                      }}
                    </strong>
                  </div>
                  <div>
                    <span class="text-[#808D87]">Status Sistem:</span>
                    <strong
                      class="ml-1"
                      :class="financeError ? 'text-rose-700' : financeAuditStats.isLoaded ? 'text-emerald-700' : 'text-slate-700'"
                    >
                      {{
                        financeError
                          ? 'Koneksi Gagal'
                          : isCheckingFinance
                            ? 'Memuat Data...'
                            : financeAuditStats.isLoaded
                              ? (financeAuditStats.evaStatus === 'degraded' ? 'Terhubung (EVA Degraded)' : 'Operasional Penuh')
                              : 'Belum Diperiksa'
                      }}
                    </strong>
                  </div>
                </div>
              </div>

              <div class="flex flex-col items-end gap-2">
                <NuxtLink
                  to="/finance"
                  class="inline-flex items-center gap-2 rounded-xl bg-[#47A5DE] px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-sky-600 transition-colors"
                >
                  Buka Dashboard Finance →
                </NuxtLink>
                <button
                  type="button"
                  class="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60 cursor-pointer"
                  :disabled="isCheckingFinance"
                  @click="verifyFinanceGoogleSheets"
                >
                  <HugeiconsIcon :icon="RefreshIcon" :size="14" :class="isCheckingFinance ? 'animate-spin' : ''" />
                  {{ isCheckingFinance ? 'Memeriksa...' : 'Periksa Koneksi' }}
                </button>
                <span class="text-[11px] text-[#808D87]">
                  Cek terakhir: {{ formatCheckTime(financeAuditStats.retrievedAt) }}
                </span>
              </div>
            </div>
          </div>
        </section>

        <!-- C. PILIHAN SUMBER DATA KEUANGAN -->
        <section aria-labelledby="options-finance-heading" class="space-y-4">
          <div>
            <h3 id="options-finance-heading" class="text-lg font-bold text-[#26312D]">
              Pilihan Sumber Data Keuangan &amp; Laba Rugi
            </h3>
            <p class="text-xs text-[#5E6A65]">
              Kanal integrasi resmi untuk laporan laba rugi (EVA) dan biaya produksi / cash cost (LM13).
            </p>
          </div>

          <div class="grid gap-6 md:grid-cols-2">
            <div
              class="flex flex-col justify-between rounded-2xl border bg-white p-6 shadow-xs transition-all duration-200"
              :class="financeError ? 'border-rose-400 ring-2 ring-rose-400/10' : 'border-emerald-500 ring-2 ring-emerald-500/10'"
            >
              <div class="space-y-3">
                <div class="flex items-center justify-between">
                  <div class="flex items-center gap-2">
                    <span class="flex size-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800">
                      <HugeiconsIcon :icon="Wallet01Icon" :size="18" :stroke-width="2.2" />
                    </span>
                    <div>
                      <h4 class="text-base font-bold text-[#26312D]">Google Sheets</h4>
                      <p class="text-[11px] text-[#808D87]">EVA Laba Rugi + LM13 Biaya Produksi</p>
                    </div>
                  </div>
                  <span
                    class="rounded-full px-2.5 py-0.5 text-xs font-bold"
                    :class="financeError
                      ? 'bg-rose-100 text-rose-800 border border-rose-300'
                      : isCheckingFinance
                        ? 'bg-amber-100 text-amber-800 border border-amber-300'
                        : 'bg-emerald-100 text-emerald-800 border border-emerald-300'"
                  >
                    {{ financeError ? 'Gagal' : isCheckingFinance ? 'Memeriksa...' : '● Aktif' }}
                  </span>
                </div>
                <p class="text-xs leading-5 text-[#5E6A65]">
                  Sumber data terpusat Google Sheets API dengan validasi skema server-side pada 2 workbook terpisah (EVA Laba Rugi &amp; LM13 6 komoditas inti).
                </p>
                <dl class="space-y-1.5 rounded-xl bg-[#F7F9F8] p-3 text-xs text-[#5E6A65]">
                  <div class="flex justify-between">
                    <dt class="text-[#808D87]">Workbook EVA:</dt>
                    <dd class="font-medium text-[#26312D]">FORMAT EVA · REAL SD · RKAP</dd>
                  </div>
                  <div class="flex justify-between">
                    <dt class="text-[#808D87]">Workbook LM13:</dt>
                    <dd class="font-medium text-[#26312D]">6 Sheet Komoditas Inti</dd>
                  </div>
                </dl>
              </div>

              <div class="mt-6 border-t border-[#E5EBE8] pt-4">
                <button
                  type="button"
                  class="w-full rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                  :class="financeError
                    ? 'bg-rose-600 text-white hover:bg-rose-700'
                    : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'"
                  :disabled="isCheckingFinance"
                  @click="verifyFinanceGoogleSheets"
                >
                  <HugeiconsIcon v-if="isCheckingFinance" :icon="RefreshIcon" :size="14" class="animate-spin" />
                  <span>{{ isCheckingFinance ? 'Memeriksa...' : financeError ? 'Coba Lagi' : 'Periksa Ulang Koneksi' }}</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- D. AUDIT KONSOLIDASI & KELENGKAPAN DATA FINANCE -->
        <section aria-labelledby="finance-audit-heading" class="rounded-2xl border border-[#E5EBE8] bg-white p-6 shadow-xs space-y-5">
          <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 id="finance-audit-heading" class="text-base font-bold text-[#26312D]">
                Audit Konsolidasi &amp; Kelengkapan Data · Modul Keuangan (EVA · LM13)
              </h3>
              <p class="mt-0.5 text-xs text-[#5E6A65]">
                Memastikan seluruh sheet EVA Laba Rugi dan 6 komoditas inti LM13 terbaca utuh tanpa terpotong batas range.
              </p>
            </div>
            <div class="flex items-center gap-2">
              <span class="text-[11px] text-[#5E6A65]">
                Update terakhir: <strong>{{ formatCheckTime(financeAuditStats.retrievedAt) }}</strong>
              </span>
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                :disabled="isCheckingFinance"
                @click="verifyFinanceGoogleSheets"
              >
                <HugeiconsIcon :icon="RefreshIcon" :size="13" :class="{ 'animate-spin': isCheckingFinance }" />
                <span>{{ isCheckingFinance ? 'Memeriksa...' : 'Cek Record Terbaru' }}</span>
              </button>
            </div>
          </div>

          <div
            v-if="financeAuditStats.truncationRiskSheets.length > 0"
            class="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950"
          >
            <strong>Peringatan Batas Range Terdeteksi:</strong>
            Sheet berikut mencapai batas baris range konfigurasi: {{ financeAuditStats.truncationRiskSheets.join(', ') }}.
          </div>

          <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div class="rounded-xl border border-[#E5EBE8] bg-[#F7F9F8] p-3.5">
              <span class="text-[11px] text-[#808D87]">Total Baris Terbaca (EVA + LM13)</span>
              <p class="mt-1 text-base font-bold tabular-nums text-[#26312D]">
                {{ financeAuditStats.isLoaded ? financeAuditStats.totalRowsRead.toLocaleString('id-ID') : '—' }}
              </p>
            </div>
            <div class="rounded-xl border border-[#E5EBE8] bg-[#F7F9F8] p-3.5">
              <span class="text-[11px] text-[#808D87]">Sheet Terkonsolidasi</span>
              <p class="mt-1 text-base font-bold tabular-nums text-emerald-700">
                {{
                  financeAuditStats.isLoaded
                    ? `EVA ${financeAuditStats.evaSheetsRead}/${financeAuditStats.evaSheetsConfigured} · LM13 ${financeAuditStats.lm13SheetsRead}/${financeAuditStats.lm13SheetsConfigured}`
                    : '—'
                }}
              </p>
            </div>
            <div class="rounded-xl border border-[#E5EBE8] bg-[#F7F9F8] p-3.5">
              <span class="text-[11px] text-[#808D87]">Cakupan Komoditas &amp; Kebun</span>
              <p class="mt-1 text-base font-bold tabular-nums text-[#26312D]">
                {{
                  financeAuditStats.isLoaded
                    ? `${financeAuditStats.commoditiesCount} Komoditas · ${financeAuditStats.estatesCount} Kebun`
                    : '—'
                }}
              </p>
            </div>
            <div class="rounded-xl border border-[#E5EBE8] bg-[#F7F9F8] p-3.5">
              <span class="text-[11px] text-[#808D87]">Kelengkapan Periode</span>
              <p class="mt-1 text-base font-bold tabular-nums text-emerald-700">
                {{
                  financeAuditStats.isLoaded
                    ? `${financeAuditStats.availableMonthsLabel} (${financeAuditStats.completeMonthsCount} penuh)`
                    : 'Belum diperiksa'
                }}
              </p>
            </div>
          </div>

          <div class="grid gap-4 md:grid-cols-2">
            <!-- 1. EVA Laba Rugi -->
            <div class="rounded-xl border border-slate-200/90 bg-[#F7F9F8] p-4 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <h4 class="text-xs font-bold text-slate-900">1. Workbook EVA Laba Rugi</h4>
                <span
                  class="rounded-full border px-2 py-0.5 text-[10px] font-bold"
                  :class="!financeAuditStats.isLoaded
                    ? 'border-slate-200 bg-slate-100 text-slate-600'
                    : financeAuditStats.evaStatus === 'degraded'
                      ? 'border-amber-200 bg-amber-50 text-amber-700'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700'"
                >
                  {{ !financeAuditStats.isLoaded ? 'Belum dicek' : financeAuditStats.evaStatus === 'degraded' ? 'Degraded' : 'Terhubung' }}
                </span>
              </div>
              <dl class="space-y-1.5 text-xs">
                <div class="flex justify-between">
                  <dt class="text-slate-500">Baris Terbaca:</dt>
                  <dd class="font-semibold tabular-nums text-slate-800">{{ financeAuditStats.isLoaded ? financeAuditStats.evaRowsRead.toLocaleString('id-ID') : '—' }}</dd>
                </div>
                <div class="flex justify-between">
                  <dt class="text-slate-500">Sheet Aktif:</dt>
                  <dd class="font-semibold tabular-nums text-emerald-700">{{ financeAuditStats.isLoaded ? `${financeAuditStats.evaSheetsRead} / ${financeAuditStats.evaSheetsConfigured} sheet` : '—' }}</dd>
                </div>
              </dl>
            </div>

            <!-- 2. LM13 Biaya Produksi -->
            <div class="rounded-xl border border-slate-200/90 bg-[#F7F9F8] p-4 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <h4 class="text-xs font-bold text-slate-900">2. Workbook LM13 Biaya Produksi</h4>
                <span
                  class="rounded-full border px-2 py-0.5 text-[10px] font-bold"
                  :class="financeError
                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                    : financeAuditStats.isLoaded
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-slate-100 text-slate-600'"
                >
                  {{ financeError ? 'Gagal' : financeAuditStats.isLoaded ? 'Terhubung' : 'Belum dicek' }}
                </span>
              </div>
              <dl class="space-y-1.5 text-xs">
                <div class="flex justify-between">
                  <dt class="text-slate-500">Baris Terbaca:</dt>
                  <dd class="font-semibold tabular-nums text-slate-800">{{ financeAuditStats.isLoaded ? financeAuditStats.lm13RowsRead.toLocaleString('id-ID') : '—' }}</dd>
                </div>
                <div class="flex justify-between">
                  <dt class="text-slate-500">Record Kebun-Bulan Valid:</dt>
                  <dd class="font-bold tabular-nums text-emerald-700">{{ financeAuditStats.isLoaded ? financeAuditStats.lm13RecordCount.toLocaleString('id-ID') : '—' }}</dd>
                </div>
              </dl>
            </div>
          </div>

          <div v-if="financeAuditStats.warnings.length > 0" class="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-1.5">
            <p class="font-bold text-slate-800">
              Catatan Validasi Terbaru ({{ financeAuditStats.warningCount }} peringatan):
            </p>
            <ul class="list-disc pl-5 space-y-1 text-[11px] text-slate-600">
              <li v-for="(msg, idx) in financeAuditStats.warnings" :key="idx">
                {{ msg }}
              </li>
            </ul>
          </div>
        </section>
      </div>

      <!-- ========================================================== -->
      <!-- 3. DOMAIN: INVESTASI ON-FARM                             -->
      <!-- ========================================================== -->
      <div v-else-if="activeDomainId === 'investment-on-farm'" class="space-y-8">
        <!-- B. SUMBER DATA AKTIF ON-FARM (PRIMARY SPOTLIGHT) -->
        <section aria-labelledby="active-source-onfarm-heading">
          <div class="overflow-hidden rounded-2xl border-2 border-sky-500 bg-white p-6 shadow-xs sm:p-7">
            <div class="flex flex-wrap items-start justify-between gap-5">
              <div class="max-w-2xl">
                <div class="flex items-center gap-2">
                  <span class="text-[11px] font-bold uppercase tracking-wider text-[#5E6A65]">
                    Sumber Data Aktif Saat Ini
                  </span>
                  <span
                    class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold"
                    :class="onFarmActiveSourceId === 'google-sheets'
                      ? (onFarmStore.isRemoteError.value
                          ? 'bg-rose-100 text-rose-800 border border-rose-300'
                          : onFarmStore.isLoadingRemote.value
                            ? 'bg-amber-100 text-amber-800 border border-amber-300'
                            : 'bg-emerald-100 text-emerald-800 border border-emerald-300')
                      : (onFarmStore.isLoaded.value
                          ? 'bg-sky-100 text-sky-800 border border-sky-300'
                          : 'bg-amber-100 text-amber-800 border border-amber-300')"
                  >
                    <span
                      class="size-2 rounded-full"
                      :class="onFarmActiveSourceId === 'google-sheets'
                        ? (onFarmStore.isRemoteError.value
                            ? 'bg-rose-600'
                            : onFarmStore.isLoadingRemote.value
                              ? 'bg-amber-500 animate-pulse'
                              : 'bg-emerald-600')
                        : (onFarmStore.isLoaded.value ? 'bg-sky-600' : 'bg-amber-500 animate-pulse')"
                    />
                    {{
                      onFarmActiveSourceId === 'google-sheets'
                        ? (onFarmStore.isRemoteError.value
                            ? 'Gagal Terhubung'
                            : onFarmStore.isLoadingRemote.value
                              ? 'Memeriksa Koneksi...'
                              : 'Terhubung & Aktif')
                        : (onFarmStore.isLoaded.value ? 'Terpasang & Aktif' : 'Belum Ada Data')
                    }}
                  </span>
                </div>

                <h2 id="active-source-onfarm-heading" class="mt-2 text-2xl font-bold tracking-tight text-[#26312D]">
                  {{ 'Google Sheets (Investment On-Farm 2026)' }}
                </h2>

                <p class="mt-2 text-sm leading-6 text-[#5E6A65]">
                  {{
                    onFarmActiveSourceId === 'google-sheets'
                      ? 'Monitoring realisasi belanja investasi tanaman pokok perkebunan · Konsolidasi transaksi SAP CO/PS terhadap Target RKAP 2026 via Google Sheets API terpusat.'
                      : 'Monitoring realisasi belanja investasi tanaman pokok perkebunan · Konsolidasi transaksi SAP CO/PS (ZESTHLE152) terhadap Target RKAP 2026 dan Lembar Rekap.'
                  }}
                </p>

                <div class="mt-4 flex flex-wrap items-center gap-6 text-xs text-[#5E6A65]">
                  <div>
                    <span class="text-[#808D87]">Tipe Sumber:</span>
                    <strong class="ml-1 text-[#26312D]">
                      {{ onFarmActiveSourceId === 'google-sheets' ? 'Google Sheets API (Cloud / Read-Only)' : 'Workbook Excel Multi-Sheet (Lokal / Browser)' }}
                    </strong>
                  </div>
                  <div>
                    <span class="text-[#808D87]">Cakupan:</span>
                    <strong class="ml-1 text-[#26312D]">
                      {{ onFarmStore.transactionCount.value.toLocaleString('id-ID') }} Transaksi SAP · {{ onFarmStore.budgetPlanCount.value }} Program RKAP
                    </strong>
                  </div>
                  <div>
                    <span class="text-[#808D87]">Total Biaya SAP:</span>
                    <strong class="ml-1 text-sky-900 font-mono font-bold">
                      {{ formatRupiahCompact(onFarmStore.totalActualCost.value) }}
                    </strong>
                  </div>
                  <div>
                    <span class="text-[#808D87]">Status Sistem:</span>
                    <strong
                      class="ml-1"
                      :class="onFarmActiveSourceId === 'google-sheets'
                        ? (onFarmStore.isRemoteError.value ? 'text-rose-700' : 'text-emerald-700')
                        : (onFarmStore.isLoaded.value ? 'text-sky-700' : 'text-amber-700')"
                    >
                      {{
                        onFarmActiveSourceId === 'google-sheets'
                          ? (onFarmStore.isRemoteError.value ? 'Koneksi Gagal' : onFarmStore.isLoadingRemote.value ? 'Memuat Data...' : 'Operasional Penuh')
                          : (onFarmStore.isLoaded.value ? 'Operasional Penuh' : 'Menunggu Berkas')
                      }}
                    </strong>
                  </div>
                </div>
              </div>

              <div class="flex flex-col items-end gap-2">
                <NuxtLink
                  to="/investment/on-farm"
                  class="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-sky-800 transition-colors"
                >
                  Buka Dashboard On-Farm →
                </NuxtLink>
                <button
                  v-if="onFarmActiveSourceId === 'google-sheets'"
                  type="button"
                  class="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50 cursor-pointer"
                  :disabled="isOnFarmConnecting || onFarmStore.isLoadingRemote.value"
                  @click="verifyOnFarmGoogleSheets"
                >
                  <HugeiconsIcon :icon="RefreshIcon" :size="13" :class="{ 'animate-spin': isOnFarmConnecting || onFarmStore.isLoadingRemote.value }" />
                  <span>{{ isOnFarmConnecting || onFarmStore.isLoadingRemote.value ? 'Memeriksa...' : 'Periksa Ulang' }}</span>
                </button>
                <span class="text-[11px] text-[#808D87]">
                  Cut-off aktif: Bulan {{ onFarmStore.metadata.value?.detectedActivePeriod || 9 }}
                </span>
              </div>
            </div>
          </div>
        </section>

        <!-- C. PILIHAN SUMBER DATA ON-FARM -->
        <section aria-labelledby="options-onfarm-heading" class="space-y-4">
          <div>
            <h3 id="options-onfarm-heading" class="text-lg font-bold text-[#26312D]">
              Pilihan Sumber Data Investasi On-Farm
            </h3>
            <p class="text-xs text-[#5E6A65]">
              Pilih kanal integrasi data belanja investasi tanaman pokok.
            </p>
          </div>

          <div class="grid gap-6 md:grid-cols-2">
          <!-- Card 2: Google Sheets (Investment On-Farm 2026) -->
            <div
              class="flex flex-col justify-between rounded-2xl border bg-white p-6 shadow-xs transition-all duration-200"
              :class="onFarmActiveSourceId === 'google-sheets'
                ? (onFarmStore.isRemoteError.value
                    ? 'border-rose-400 ring-2 ring-rose-400/10'
                    : 'border-emerald-500 ring-2 ring-emerald-500/10')
                : 'border-[#E5EBE8] hover:border-slate-300'"
            >
              <div class="space-y-3">
                <div class="flex items-center justify-between">
                  <div class="flex items-center gap-2">
                    <span class="flex size-7 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800 font-bold text-xs">
                      <HugeiconsIcon :icon="Leaf01Icon" :size="16" />
                    </span>
                    <h4 class="text-base font-bold text-[#26312D]">
                      Google Sheets
                    </h4>
                  </div>
                  <span
                    class="rounded-full px-2.5 py-0.5 text-xs font-bold"
                    :class="onFarmActiveSourceId === 'google-sheets'
                      ? (onFarmStore.isRemoteError.value
                          ? 'bg-rose-100 text-rose-800 border border-rose-300'
                          : onFarmStore.isLoadingRemote.value
                            ? 'bg-amber-100 text-amber-800 border border-amber-300'
                            : 'bg-emerald-100 text-emerald-800 border border-emerald-300')
                      : 'bg-slate-100 text-slate-600'"
                  >
                    {{
                      onFarmActiveSourceId === 'google-sheets'
                        ? (onFarmStore.isRemoteError.value
                            ? 'Gagal Terhubung'
                            : onFarmStore.isLoadingRemote.value
                              ? 'Memeriksa...'
                              : '● Aktif')
                        : 'Tersedia'
                    }}
                  </span>
                </div>
                <p class="text-xs leading-5 text-[#5E6A65]">
                  Sumber data terpusat Google Sheets API untuk 3 lembar kerja: RKAP 2026, ZESTHLE152, dan Lembar Rekap yang divalidasi oleh backend Nitro.
                </p>
                <dl class="space-y-1.5 rounded-xl bg-[#F7F9F8] p-3 text-xs text-[#5E6A65]">
                  <div class="flex justify-between">
                    <dt class="text-[#808D87]">Status:</dt>
                    <dd
                      class="font-semibold"
                      :class="onFarmActiveSourceId === 'google-sheets'
                        ? (onFarmStore.isRemoteError.value ? 'text-rose-700' : 'text-emerald-700')
                        : 'text-slate-600'"
                    >
                      {{
                        onFarmActiveSourceId === 'google-sheets'
                          ? (onFarmStore.isRemoteError.value ? 'Koneksi Gagal' : onFarmStore.isLoadingRemote.value ? 'Memuat Data...' : 'Terhubung')
                          : 'Siap Dihubungkan'
                      }}
                    </dd>
                  </div>
                  <div class="flex justify-between">
                    <dt class="text-[#808D87]">Cakupan:</dt>
                    <dd class="font-medium text-[#26312D]">3 Lembar Kerja</dd>
                  </div>
                </dl>
              </div>

              <div class="mt-6 border-t border-[#E5EBE8] pt-4">
                <button
                  type="button"
                  class="w-full rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                  :class="onFarmActiveSourceId === 'google-sheets'
                    ? (onFarmStore.isRemoteError.value
                        ? 'bg-rose-600 text-white hover:bg-rose-700'
                        : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100')
                    : 'bg-slate-900 text-white hover:bg-slate-800 shadow-xs'"
                  :disabled="isOnFarmConnecting || onFarmStore.isLoadingRemote.value"
                  @click="onFarmActiveSourceId === 'google-sheets' ? verifyOnFarmGoogleSheets() : handleSelectOnFarmSource('google-sheets')"
                >
                  <HugeiconsIcon
                    v-if="isOnFarmConnecting || onFarmStore.isLoadingRemote.value"
                    :icon="RefreshIcon"
                    :size="14"
                    class="animate-spin"
                  />
                  <span>
                    {{
                      isOnFarmConnecting || onFarmStore.isLoadingRemote.value
                        ? 'Menghubungkan...'
                        : (onFarmActiveSourceId === 'google-sheets'
                            ? (onFarmStore.isRemoteError.value ? 'Coba Lagi' : 'Periksa Ulang')
                            : 'Hubungkan & Jadikan Aktif')
                    }}
                  </span>
                </button>
              </div>
            </div>

          </div>
        </section>


        <!-- D. AUDIT KONSOLIDASI & KELENGKAPAN DATA ON-FARM (STRICT RECONCILIATION) -->
        <section aria-labelledby="onfarm-audit-heading" class="rounded-2xl border border-[#E5EBE8] bg-white p-6 shadow-xs space-y-4">
          <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 id="onfarm-audit-heading" class="text-base font-bold text-[#26312D]">
                Audit Konsolidasi &amp; Kelengkapan Data · On-Farm (ZESTHLE152 · RKAP · Rekap)
              </h3>
              <p class="mt-0.5 text-xs text-[#5E6A65]">
                Memastikan seluruh mutasi SAP terbaru terbaca tanpa terpotong batas range serta memeriksa rekonsiliasi nilai SAP vs Rekap.
              </p>
            </div>
            <div class="flex items-center gap-2">
              <span class="text-[11px] text-[#5E6A65]">
                Update terakhir: <strong>{{ formatCheckTime(onFarmAuditStats.extractedAt) }}</strong>
              </span>
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-800 disabled:opacity-50 cursor-pointer"
                :disabled="isOnFarmConnecting || onFarmStore.isLoadingRemote.value"
                @click="verifyOnFarmGoogleSheets"
              >
                <HugeiconsIcon :icon="RefreshIcon" :size="13" :class="{ 'animate-spin': isOnFarmConnecting || onFarmStore.isLoadingRemote.value }" />
                <span>{{ isOnFarmConnecting || onFarmStore.isLoadingRemote.value ? 'Memeriksa...' : 'Cek Record Terbaru' }}</span>
              </button>
            </div>
          </div>

          <div
            v-if="onFarmAuditStats.truncationRisk"
            class="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950"
          >
            <strong>Peringatan Batas Range Terdeteksi:</strong> {{ onFarmAuditStats.truncationRisk.message }}
          </div>

          <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div class="rounded-xl border border-[#E5EBE8] bg-[#F7F9F8] p-3.5">
              <span class="text-[11px] text-[#808D87]">Total Baris Terbaca (3 Sheet)</span>
              <p class="mt-1 text-base font-bold tabular-nums text-[#26312D]">
                {{ onFarmStore.isLoaded.value ? onFarmAuditStats.totalRowsRead.toLocaleString('id-ID') : '—' }}
              </p>
            </div>
            <div class="rounded-xl border border-[#E5EBE8] bg-[#F7F9F8] p-3.5">
              <span class="text-[11px] text-[#808D87]">Record Valid Masuk Dashboard</span>
              <p class="mt-1 text-base font-bold tabular-nums text-emerald-700">
                {{ onFarmStore.isLoaded.value ? onFarmAuditStats.acceptedRows.toLocaleString('id-ID') : '—' }}
              </p>
            </div>
            <div class="rounded-xl border border-[#E5EBE8] bg-[#F7F9F8] p-3.5">
              <span class="text-[11px] text-[#808D87]">Mutasi SAP (Terpetakan / Unmapped)</span>
              <p class="mt-1 text-base font-bold tabular-nums text-[#26312D]">
                {{ onFarmStore.isLoaded.value ? `${onFarmAuditStats.sapCount.toLocaleString('id-ID')} (${onFarmAuditStats.mappedCount} / ${onFarmAuditStats.unmappedCount})` : '—' }}
              </p>
            </div>
            <div class="rounded-xl border border-[#E5EBE8] bg-[#F7F9F8] p-3.5">
              <span class="text-[11px] text-[#808D87]">Rekonsiliasi SAP vs Rekap</span>
              <p
                class="mt-1 text-base font-bold tabular-nums"
                :class="!onFarmStore.isLoaded.value ? 'text-slate-400' : onFarmAuditStats.hasDiscrepancy ? 'text-amber-700' : 'text-emerald-700'"
              >
                {{
                  !onFarmStore.isLoaded.value
                    ? 'Belum diperiksa'
                    : onFarmAuditStats.hasDiscrepancy
                      ? `Selisih ${formatRupiahCompact(onFarmAuditStats.signedDifference)}`
                      : 'Terkonsolidasi (0 Selisih)'
                }}
              </p>
            </div>
          </div>

          <div v-if="onFarmAuditStats.warningIssues.length > 0" class="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-1.5">
            <p class="font-bold text-slate-800">
              Catatan Validasi Terbaru ({{ onFarmAuditStats.warningCount }} peringatan/error):
            </p>
            <ul class="list-disc pl-5 space-y-1 text-[11px] text-slate-600">
              <li v-for="(issue, idx) in onFarmAuditStats.warningIssues" :key="idx">
                <strong>[{{ issue.sheetName }}{{ issue.sourceRow ? ` #${issue.sourceRow}` : '' }}]</strong> {{ issue.message }}
              </li>
            </ul>
          </div>
        </section>

      </div>
    </div>

    <!-- DIREKTORI & IDENTITAS GOOGLE SHEETS (KATALOG CRUD LINTAS MODUL) -->
    <DataSourceDirectorySection @notify="showToast" />
  </div>
</template>
