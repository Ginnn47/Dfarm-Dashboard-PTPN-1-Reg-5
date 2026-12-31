<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  Add01Icon,
  AlertCircleIcon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Edit02Icon,
  Leaf01Icon,
  RefreshIcon,
  Search01Icon,
  SoilMoistureFieldIcon,
  Wallet01Icon,
  WarehouseIcon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/vue'
import type {
  DataSourceDirectoryEntry,
  DataSourceDirectoryListResponse,
  DataSourceDirectoryEntryResponse,
  DataSourceDirectoryModule,
  DataSourceDirectoryStatus,
} from '../../../../shared/api/dataSourceDirectory'

const emit = defineEmits<{
  notify: [message: string, type: 'success' | 'info' | 'warning']
}>()

const entries = ref<DataSourceDirectoryEntry[]>([])
const isLoading = ref(false)
const loadError = ref<string | null>(null)
const selectedModule = ref<'all' | DataSourceDirectoryModule>('all')
const searchQuery = ref('')
const expandedSheetsId = ref<string | null>(null)
const copiedId = ref<string | null>(null)
const pendingDeleteId = ref<string | null>(null)

// Modal state
const isModalOpen = ref(false)
const editingId = ref<string | null>(null)
const isSaving = ref(false)
const formError = ref<string | null>(null)
const form = ref({
  name: '',
  url: '',
  spreadsheetId: '',
  module: 'production' as DataSourceDirectoryModule,
  dashboardLabel: '',
  dashboardRoute: '',
  sheetCount: '' as string | number,
  sampleRange: '',
  status: 'configured' as DataSourceDirectoryStatus,
  notes: '',
})

const MODULE_META: Record<DataSourceDirectoryModule, { label: string; badgeClass: string; icon: any; defaultRoute: string; defaultLabel: string }> = {
  production: {
    label: 'Produksi',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    icon: Leaf01Icon,
    defaultRoute: '/production',
    defaultLabel: 'Produksi Panen',
  },
  finance: {
    label: 'Keuangan',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
    icon: Wallet01Icon,
    defaultRoute: '/finance',
    defaultLabel: 'Keuangan & Laba Rugi',
  },
  'investment-on-farm': {
    label: 'Investasi On-Farm',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: SoilMoistureFieldIcon,
    defaultRoute: '/investment/on-farm',
    defaultLabel: 'Investasi On-Farm',
  },
  'investment-off-farm': {
    label: 'Investasi Off-Farm',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: WarehouseIcon,
    defaultRoute: '/investment/off-farm',
    defaultLabel: 'Investasi Off-Farm',
  },
  other: {
    label: 'Lainnya',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: Leaf01Icon,
    defaultRoute: '',
    defaultLabel: '',
  },
}

const DASHBOARD_PRESETS = [
  { label: 'Produksi Panen (/production)', route: '/production', text: 'Produksi Panen', module: 'production' as DataSourceDirectoryModule },
  { label: 'Produksi Kayu (/production/kayu)', route: '/production/kayu', text: 'Produksi Kayu', module: 'production' as DataSourceDirectoryModule },
  { label: 'Produksi Gula Kelapa (/production/gulpa)', route: '/production/gulpa', text: 'Produksi Gula Kelapa', module: 'production' as DataSourceDirectoryModule },
  { label: 'Lead Measure Karet (/production/lead-measure-karet)', route: '/production/lead-measure-karet', text: 'Lead Measure Karet', module: 'production' as DataSourceDirectoryModule },
  { label: 'Curah Hujan (/production/curah-hujan)', route: '/production/curah-hujan', text: 'Curah Hujan', module: 'production' as DataSourceDirectoryModule },
  { label: 'Keuangan & Laba Rugi (/finance)', route: '/finance', text: 'Keuangan & Laba Rugi', module: 'finance' as DataSourceDirectoryModule },
  { label: 'Investasi On-Farm (/investment/on-farm)', route: '/investment/on-farm', text: 'Investasi On-Farm', module: 'investment-on-farm' as DataSourceDirectoryModule },
  { label: 'Investasi Off-Farm (/investment/off-farm)', route: '/investment/off-farm', text: 'Investasi Off-Farm', module: 'investment-off-farm' as DataSourceDirectoryModule },
]

const moduleFilterOptions = computed(() => {
  const counts: Record<DataSourceDirectoryModule, number> = {
    production: 0,
    finance: 0,
    'investment-on-farm': 0,
    'investment-off-farm': 0,
    other: 0,
  }
  for (const entry of entries.value) {
    counts[entry.module] = (counts[entry.module] || 0) + 1
  }
  const base = [
    { id: 'all' as const, label: 'Semua Modul', count: entries.value.length },
    { id: 'production' as const, label: 'Produksi', count: counts.production },
    { id: 'finance' as const, label: 'Keuangan', count: counts.finance },
    { id: 'investment-on-farm' as const, label: 'Investasi On-Farm', count: counts['investment-on-farm'] },
    { id: 'investment-off-farm' as const, label: 'Investasi Off-Farm', count: counts['investment-off-farm'] },
  ]
  if (counts.other > 0) {
    return [...base, { id: 'other' as const, label: 'Lainnya', count: counts.other }]
  }
  return base
})

const filteredEntries = computed(() => {
  const query = searchQuery.value.trim().toLowerCase()
  return entries.value.filter((entry) => {
    if (selectedModule.value !== 'all' && entry.module !== selectedModule.value) return false
    if (!query) return true
    return (
      entry.name.toLowerCase().includes(query)
      || (entry.spreadsheetId || '').toLowerCase().includes(query)
      || entry.sampleRange.toLowerCase().includes(query)
      || entry.dashboardLabel.toLowerCase().includes(query)
      || entry.dashboardRoute.toLowerCase().includes(query)
      || (entry.notes || '').toLowerCase().includes(query)
    )
  })
})

function shortenId(id: string | null): string {
  if (!id) return 'Belum diset'
  if (id.length <= 16) return id
  return `${id.slice(0, 8)}...${id.slice(-5)}`
}

function formatDateTime(iso: string | undefined): string {
  if (!iso) return '—'
  try {
    return `${new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    }).format(new Date(iso))}`
  } catch {
    return iso
  }
}

async function fetchDirectory() {
  isLoading.value = true
  loadError.value = null
  try {
    const res = await $fetch<DataSourceDirectoryListResponse>('/api/v1/data-sources/directory')
    entries.value = res.data.entries
  } catch (err: any) {
    loadError.value = err?.data?.statusMessage || err?.message || 'Gagal memuat direktori Google Sheets.'
  } finally {
    isLoading.value = false
  }
}

function openCreateModal() {
  editingId.value = null
  formError.value = null
  form.value = {
    name: '',
    url: '',
    spreadsheetId: '',
    module: selectedModule.value === 'all' ? 'production' : selectedModule.value,
    dashboardLabel: '',
    dashboardRoute: '',
    sheetCount: '',
    sampleRange: '',
    status: 'configured',
    notes: '',
  }
  isModalOpen.value = true
}

function openEditModal(entry: DataSourceDirectoryEntry) {
  editingId.value = entry.id
  formError.value = null
  form.value = {
    name: entry.name,
    url: entry.url,
    spreadsheetId: entry.spreadsheetId || '',
    module: entry.module,
    dashboardLabel: entry.dashboardLabel,
    dashboardRoute: entry.dashboardRoute,
    sheetCount: entry.sheetCount ?? '',
    sampleRange: entry.sampleRange === '—' ? '' : entry.sampleRange,
    status: entry.status,
    notes: entry.notes || '',
  }
  isModalOpen.value = true
}

function closeModal() {
  isModalOpen.value = false
  formError.value = null
}

function onUrlInput() {
  const match = /\/spreadsheets\/d\/([A-Za-z0-9_-]{10,120})/.exec(form.value.url.trim())
  if (match?.[1]) {
    form.value.spreadsheetId = match[1]
  }
}

function applyDashboardPreset(route: string) {
  const found = DASHBOARD_PRESETS.find((preset) => preset.route === route)
  if (!found) return
  form.value.dashboardRoute = found.route
  form.value.dashboardLabel = found.text
  form.value.module = found.module
}

async function saveEntry() {
  formError.value = null
  isSaving.value = true
  try {
    const payload = {
      name: form.value.name,
      url: form.value.url,
      spreadsheetId: form.value.spreadsheetId || null,
      module: form.value.module,
      dashboardLabel: form.value.dashboardLabel || MODULE_META[form.value.module].defaultLabel,
      dashboardRoute: form.value.dashboardRoute || MODULE_META[form.value.module].defaultRoute,
      sheetCount: form.value.sheetCount === '' ? null : Number(form.value.sheetCount),
      sampleRange: form.value.sampleRange,
      status: form.value.status,
      notes: form.value.notes,
    }

    if (editingId.value) {
      const res = await $fetch<DataSourceDirectoryEntryResponse>(`/api/v1/data-sources/directory/${encodeURIComponent(editingId.value)}`, {
        method: 'PUT',
        body: payload,
      })
      const idx = entries.value.findIndex((item) => item.id === editingId.value)
      if (idx >= 0) entries.value[idx] = res.data.entry
      emit('notify', `Tautan "${res.data.entry.name}" berhasil diperbarui.`, 'success')
    } else {
      const res = await $fetch<DataSourceDirectoryEntryResponse>('/api/v1/data-sources/directory', {
        method: 'POST',
        body: payload,
      })
      entries.value.push(res.data.entry)
      emit('notify', `Tautan "${res.data.entry.name}" berhasil ditambahkan ke katalog.`, 'success')
    }

    closeModal()
  } catch (err: any) {
    formError.value = err?.data?.statusMessage || err?.data?.message || err?.message || 'Gagal menyimpan tautan workbook.'
  } finally {
    isSaving.value = false
  }
}

async function confirmDelete(entry: DataSourceDirectoryEntry) {
  try {
    await $fetch(`/api/v1/data-sources/directory/${encodeURIComponent(entry.id)}`, {
      method: 'DELETE',
    })
    entries.value = entries.value.filter((item) => item.id !== entry.id)
    pendingDeleteId.value = null
    emit('notify', `Entri "${entry.name}" dihapus dari direktori.`, 'info')
  } catch (err: any) {
    emit('notify', err?.data?.statusMessage || err?.message || 'Gagal menghapus entri.', 'warning')
  }
}

async function copySpreadsheetId(id: string | null) {
  if (!id || typeof navigator === 'undefined' || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(id)
    copiedId.value = id
    setTimeout(() => {
      if (copiedId.value === id) copiedId.value = null
    }, 1800)
  } catch {
    // Ignore clipboard rejection
  }
}

onMounted(() => {
  void fetchDirectory()
})
</script>

<template>
  <section aria-labelledby="directory-heading" class="rounded-2xl border border-[#E5EBE8] bg-white p-6 shadow-xs space-y-5">
    <!-- Header -->
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div class="flex items-start gap-3">
        <span class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 border border-emerald-200/80">
          <svg viewBox="0 0 24 24" class="size-5 fill-current" aria-hidden="true">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm4 18H6V4h7v5h5v11zm-9-7h6v2H9v-2zm0 4h6v2H9v-2zm0-8h2v2H9V9z" />
          </svg>
        </span>
        <div>
          <h2 id="directory-heading" class="text-base sm:text-lg font-bold text-[#26312D]">
            Direktori &amp; Identitas Google Sheets
          </h2>
          <p class="mt-0.5 text-xs text-[#5E6A65]">
            Katalog terpusat identitas workbook, tautan Google Sheets, dan pemetaan dashboard pemakai. Kelola tautan secara bebas sesuai kebutuhan tim.
          </p>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2.5">
        <span class="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
          <span class="size-2 rounded-full bg-emerald-500" />
          {{ entries.length }} workbook terdaftar
        </span>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 transition-colors cursor-pointer"
          @click="openCreateModal"
        >
          <HugeiconsIcon :icon="Add01Icon" :size="14" :stroke-width="2.4" />
          <span>Tambah Link</span>
        </button>
      </div>
    </div>

    <!-- Filter Chips & Search Bar -->
    <div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          v-for="tab in moduleFilterOptions"
          :key="tab.id"
          type="button"
          class="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
          :class="selectedModule === tab.id
            ? 'border-emerald-500 bg-emerald-50 text-emerald-800 shadow-2xs'
            : 'border-[#E5EBE8] bg-[#F7F9F8] text-[#5E6A65] hover:bg-slate-100 hover:text-[#26312D]'"
          @click="selectedModule = tab.id"
        >
          <span>{{ tab.label }}</span>
          <span
            class="rounded-full px-1.5 py-0.5 text-[10px] font-bold"
            :class="selectedModule === tab.id ? 'bg-emerald-200/70 text-emerald-900' : 'bg-slate-200/80 text-slate-600'"
          >
            {{ tab.count }}
          </span>
        </button>
      </div>

      <div class="relative w-full lg:w-80">
        <HugeiconsIcon
          :icon="Search01Icon"
          :size="14"
          class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
        />
        <input
          v-model="searchQuery"
          type="text"
          placeholder="Cari workbook (nama, ID, sheet, dashboard)..."
          class="w-full rounded-xl border border-[#E5EBE8] bg-[#F7F9F8] pl-9 pr-3 py-2 text-xs text-[#26312D] placeholder-slate-400 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15"
        >
      </div>
    </div>

    <!-- Error / Loading State -->
    <div v-if="loadError" class="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
      <div class="flex items-center gap-2">
        <HugeiconsIcon :icon="AlertCircleIcon" :size="16" class="shrink-0" />
        <span>{{ loadError }}</span>
      </div>
      <button type="button" class="font-bold underline cursor-pointer" @click="fetchDirectory">
        Muat Ulang
      </button>
    </div>

    <!-- Directory Table -->
    <div class="overflow-x-auto rounded-xl border border-[#E5EBE8]">
      <table class="w-full min-w-[920px] text-left text-xs">
        <thead class="border-b border-[#E5EBE8] bg-[#F7F9F8] text-[11px] font-bold uppercase tracking-wider text-[#5E6A65]">
          <tr>
            <th class="px-3.5 py-3 w-12">No.</th>
            <th class="px-3.5 py-3">Nama Workbook (Google Sheets)</th>
            <th class="px-3.5 py-3">Modul &amp; Dashboard</th>
            <th class="px-3.5 py-3">Jumlah Sheet</th>
            <th class="px-3.5 py-3">Contoh Rentang Data</th>
            <th class="px-3.5 py-3">Status</th>
            <th class="px-3.5 py-3">Diperbarui</th>
            <th class="px-3.5 py-3 text-right">Aksi</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-[#E5EBE8] bg-white text-[#26312D]">
          <tr v-if="isLoading && entries.length === 0">
            <td colspan="8" class="px-4 py-8 text-center text-slate-500">
              <span class="inline-flex items-center gap-2">
                <HugeiconsIcon :icon="RefreshIcon" :size="14" class="animate-spin" />
                Memuat daftar workbook Google Sheets...
              </span>
            </td>
          </tr>

          <tr v-else-if="filteredEntries.length === 0">
            <td colspan="8" class="px-4 py-8 text-center text-slate-500">
              Belum ada workbook yang cocok dengan filter saat ini. Klik <strong>+ Tambah Link</strong> untuk menambahkan tautan baru.
            </td>
          </tr>

          <template v-for="(entry, idx) in filteredEntries" :key="entry.id">
            <tr class="hover:bg-slate-50/70 transition-colors">
              <td class="px-3.5 py-3 font-mono text-[11px] text-[#5E6A65] align-top">
                {{ idx + 1 }}.
              </td>

              <!-- Workbook Identity -->
              <td class="px-3.5 py-3 align-top">
                <div class="flex items-start gap-2.5">
                  <span class="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-emerald-100 text-emerald-700">
                    <svg viewBox="0 0 24 24" class="size-3.5 fill-current" aria-hidden="true">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm4 18H6V4h7v5h5v11z" />
                    </svg>
                  </span>
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="font-bold text-[#26312D]">{{ entry.name }}</span>
                      <span
                        v-if="entry.origin === 'custom'"
                        class="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 border border-sky-200"
                      >
                        Kustom
                      </span>
                    </div>
                    <div class="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#808D87] font-mono">
                      <span :title="entry.spreadsheetId || ''">ID: {{ shortenId(entry.spreadsheetId) }}</span>
                      <button
                        v-if="entry.spreadsheetId"
                        type="button"
                        class="rounded px-1 py-0.5 text-[10px] font-sans font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
                        @click="copySpreadsheetId(entry.spreadsheetId)"
                      >
                        {{ copiedId === entry.spreadsheetId ? 'Tersalin ✓' : 'Salin' }}
                      </button>
                    </div>
                    <p v-if="entry.notes" class="mt-0.5 text-[11px] text-[#5E6A65] line-clamp-1" :title="entry.notes">
                      {{ entry.notes }}
                    </p>
                  </div>
                </div>
              </td>

              <!-- Module & Dashboard Target -->
              <td class="px-3.5 py-3 align-top">
                <div class="flex flex-col items-start gap-1">
                  <span
                    class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                    :class="MODULE_META[entry.module].badgeClass"
                  >
                    <HugeiconsIcon :icon="MODULE_META[entry.module].icon" :size="12" />
                    {{ MODULE_META[entry.module].label }}
                  </span>
                  <NuxtLink
                    v-if="entry.dashboardRoute"
                    :to="entry.dashboardRoute"
                    class="text-[11px] font-medium text-sky-700 hover:underline"
                  >
                    {{ entry.dashboardLabel || entry.dashboardRoute }} →
                  </NuxtLink>
                  <span v-else-if="entry.dashboardLabel" class="text-[11px] text-[#5E6A65]">
                    {{ entry.dashboardLabel }}
                  </span>
                </div>
              </td>

              <!-- Sheet Count -->
              <td class="px-3.5 py-3 align-top whitespace-nowrap">
                <button
                  v-if="entry.sheets && entry.sheets.length > 0"
                  type="button"
                  class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  @click="expandedSheetsId = expandedSheetsId === entry.id ? null : entry.id"
                >
                  <span>{{ entry.sheetCount ?? entry.sheets.length }} sheet</span>
                  <span class="text-[10px]">{{ expandedSheetsId === entry.id ? '▲' : '▼' }}</span>
                </button>
                <span v-else class="text-[#5E6A65] font-medium">
                  {{ entry.sheetCount != null ? `${entry.sheetCount} sheet` : '—' }}
                </span>
              </td>

              <!-- Sample Range -->
              <td class="px-3.5 py-3 align-top">
                <code class="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                  {{ entry.sampleRange || '—' }}
                </code>
              </td>

              <!-- Status -->
              <td class="px-3.5 py-3 align-top whitespace-nowrap">
                <span
                  class="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                  :class="entry.status === 'configured'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-amber-200 bg-amber-50 text-amber-800'"
                >
                  <HugeiconsIcon v-if="entry.status === 'configured'" :icon="CheckmarkCircle02Icon" :size="12" />
                  <span>{{ entry.status === 'configured' ? 'Terkonfigurasi' : 'Dalam Penyiapan' }}</span>
                </span>
              </td>

              <!-- Updated At -->
              <td class="px-3.5 py-3 align-top whitespace-nowrap text-[11px] text-[#5E6A65]">
                {{ formatDateTime(entry.updatedAt) }}
              </td>

              <!-- Actions: LINK + Edit + Delete -->
              <td class="px-3.5 py-3 align-top text-right whitespace-nowrap">
                <div class="inline-flex items-center justify-end gap-1.5">
                  <a
                    v-if="entry.url"
                    :href="entry.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-2xs hover:bg-sky-700 transition-colors"
                  >
                    <span>LINK</span>
                    <span aria-hidden="true">↗</span>
                  </a>
                  <span
                    v-else
                    class="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-400"
                  >
                    Belum ada
                  </span>

                  <button
                    type="button"
                    title="Edit link / identitas"
                    class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    @click="openEditModal(entry)"
                  >
                    <HugeiconsIcon :icon="Edit02Icon" :size="12" />
                    <span>Edit</span>
                  </button>

                  <template v-if="pendingDeleteId === entry.id">
                    <button
                      type="button"
                      class="rounded-lg bg-rose-600 px-2 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700 cursor-pointer"
                      @click="confirmDelete(entry)"
                    >
                      Ya, Hapus
                    </button>
                    <button
                      type="button"
                      class="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                      @click="pendingDeleteId = null"
                    >
                      Batal
                    </button>
                  </template>
                  <button
                    v-else
                    type="button"
                    title="Hapus dari direktori"
                    class="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                    @click="pendingDeleteId = entry.id"
                  >
                    Hapus
                  </button>
                </div>
              </td>
            </tr>

            <!-- Expandable Sheet List Row -->
            <tr v-if="expandedSheetsId === entry.id && entry.sheets?.length" class="bg-slate-50/80">
              <td colspan="8" class="px-5 py-3">
                <p class="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Daftar Tab Sheet Terkonfigurasi ({{ entry.sheets.length }})
                </p>
                <div class="flex flex-wrap gap-1.5">
                  <span
                    v-for="tab in entry.sheets"
                    :key="`${tab.sheetName}-${tab.range}`"
                    class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-700"
                  >
                    <span class="font-semibold text-slate-900">{{ tab.sheetName }}</span>
                    <span class="text-slate-400">!</span>
                    <span class="text-emerald-700">{{ tab.range }}</span>
                  </span>
                </div>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <!-- CRUD Modal (Tambah / Edit Workbook Link) -->
    <div
      v-if="isModalOpen"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="directory-modal-title"
    >
      <div class="w-full max-w-xl rounded-2xl border border-[#E5EBE8] bg-white p-6 shadow-xl space-y-4">
        <div class="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 id="directory-modal-title" class="text-base font-bold text-[#26312D]">
              {{ editingId ? 'Edit Identitas &amp; Link Google Sheets' : 'Tambah Link Google Sheets Baru' }}
            </h3>
            <p class="mt-0.5 text-xs text-[#5E6A65]">
              Katalog ini hanya menyimpan tautan &amp; identitas workbook di halaman Data Source tanpa mengubah konfigurasi API backend.
            </p>
          </div>
          <button
            type="button"
            class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            @click="closeModal"
          >
            <HugeiconsIcon :icon="Cancel01Icon" :size="18" />
          </button>
        </div>

        <div v-if="formError" class="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
          {{ formError }}
        </div>

        <form class="space-y-3.5 text-xs" @submit.prevent="saveEntry">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Tautan Google Sheets (URL) *</label>
            <input
              v-model="form.url"
              type="url"
              placeholder="https://docs.google.com/spreadsheets/d/1ABC.../edit"
              class="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15"
              @input="onUrlInput"
            >
            <p class="mt-1 text-[11px] text-slate-400">
              Tempel link Google Sheets penuh; Spreadsheet ID akan diekstrak otomatis jika tersedia.
            </p>
          </div>

          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Nama Workbook *</label>
              <input
                v-model="form.name"
                type="text"
                required
                placeholder="Contoh: Investasi Off-Farm – RKAP 2026"
                class="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15"
              >
            </div>

            <div>
              <label class="block font-semibold text-slate-700 mb-1">Spreadsheet ID (Opsional)</label>
              <input
                v-model="form.spreadsheetId"
                type="text"
                placeholder="Otomatis dari URL atau isi manual"
                class="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15"
              >
            </div>
          </div>

          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Modul *</label>
              <select
                v-model="form.module"
                class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
              >
                <option value="production">Produksi</option>
                <option value="finance">Keuangan</option>
                <option value="investment-on-farm">Investasi On-Farm</option>
                <option value="investment-off-farm">Investasi Off-Farm</option>
                <option value="other">Lainnya</option>
              </select>
            </div>

            <div>
              <label class="block font-semibold text-slate-700 mb-1">Status</label>
              <select
                v-model="form.status"
                class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
              >
                <option value="configured">Terkonfigurasi</option>
                <option value="pending">Dalam Penyiapan</option>
              </select>
            </div>
          </div>

          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Preset Dashboard Pemakai</label>
              <select
                :value="form.dashboardRoute"
                class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
                @change="applyDashboardPreset(($event.target as HTMLSelectElement).value)"
              >
                <option value="">-- Pilih cepat atau isi manual --</option>
                <option v-for="preset in DASHBOARD_PRESETS" :key="preset.route" :value="preset.route">
                  {{ preset.label }}
                </option>
              </select>
            </div>

            <div>
              <label class="block font-semibold text-slate-700 mb-1">Label Dashboard Pemakai</label>
              <input
                v-model="form.dashboardLabel"
                type="text"
                placeholder="Contoh: Lead Measure Karet"
                class="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
              >
            </div>
          </div>

          <div class="grid gap-3 sm:grid-cols-3">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Rute Dashboard</label>
              <input
                v-model="form.dashboardRoute"
                type="text"
                placeholder="/production"
                class="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
              >
            </div>

            <div>
              <label class="block font-semibold text-slate-700 mb-1">Jumlah Sheet</label>
              <input
                v-model="form.sheetCount"
                type="number"
                min="0"
                max="500"
                placeholder="Contoh: 3"
                class="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
              >
            </div>

            <div>
              <label class="block font-semibold text-slate-700 mb-1">Contoh Rentang Data</label>
              <input
                v-model="form.sampleRange"
                type="text"
                placeholder="Sheet1!A1:Z500"
                class="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
              >
            </div>
          </div>

          <div>
            <label class="block font-semibold text-slate-700 mb-1">Catatan (Opsional)</label>
            <input
              v-model="form.notes"
              type="text"
              maxlength="300"
              placeholder="Keterangan singkat penggunaan atau PIC sheet..."
              class="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
            >
          </div>

          <div class="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              class="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              @click="closeModal"
            >
              Batal
            </button>
            <button
              type="submit"
              :disabled="isSaving"
              class="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              {{ isSaving ? 'Menyimpan...' : (editingId ? 'Simpan Perubahan' : 'Simpan Link') }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </section>
</template>
