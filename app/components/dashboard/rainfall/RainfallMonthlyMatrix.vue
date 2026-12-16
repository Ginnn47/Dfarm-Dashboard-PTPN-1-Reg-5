<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { HugeiconsIcon } from '@hugeicons/vue'
import {
  GridTableIcon,
  Search01Icon,
  ArrowDown01Icon,
  ArrowUp01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
} from '@hugeicons/core-free-icons'
import type {
  RainfallDailyMonthBucket,
  RainfallEstateSummary,
} from '../../../../shared/api/rainfall'
import {
  consolidateRainfallMatrixEstates,
  countRainfallMatrixStatuses,
  filterRainfallMatrixRows,
  formatRainfallInt,
  getMonthlyHeatCellClass,
  pickDefaultDrawerMonth,
  pickDefaultDrawerYearForMonth,
  RAINFALL_MONTH_FULL,
  RAINFALL_MONTH_SHORT,
  type RainfallMatrixEstateRow,
  type RainfallMatrixStatusFilter,
} from '~/utils/rainfallPresentation'
import RainfallInlineDailyDrawer from './RainfallInlineDailyDrawer.vue'
import RainfallClimateTypeTooltip from './RainfallClimateTypeTooltip.vue'

const props = defineProps<{
  estateSummaries: RainfallEstateSummary[]
  dailyBuckets: Record<string, RainfallDailyMonthBucket>
  selectedYear: 'ALL' | number
  bulanAwal: number
  bulanAkhir: number
  dailyAvailable: boolean
  dailyAvailableYears: number[]
  historicalYears: number[]
}>()

const searchQuery = ref('')
const statusFilter = ref<RainfallMatrixStatusFilter>('ALL')
const pageSize = ref<number | 'ALL'>(10)
const currentPage = ref(1)

const openDrawerKey = ref<string | null>(null)
const drawerMonth = ref<number>(1)
const drawerYear = ref<number>(2025)

const drawerHasDailyData = computed(() =>
  props.dailyAvailable && props.dailyAvailableYears.includes(drawerYear.value),
)

const statusPills: Array<{ key: RainfallMatrixStatusFilter; label: string }> = [
  { key: 'ALL', label: 'Semua' },
  { key: 'FULL', label: 'Lapor Penuh' },
  { key: 'PARTIAL', label: 'Parsial' },
  { key: 'EXTREME', label: 'Puncak Harian >150' },
  { key: 'UNREPORTED', label: 'Belum Lapor' },
]

const consolidatedRows = computed<RainfallMatrixEstateRow[]>(() =>
  consolidateRainfallMatrixEstates(props.estateSummaries, props.selectedYear),
)

const statusCounts = computed(() => countRainfallMatrixStatuses(consolidatedRows.value))

const filteredRows = computed(() =>
  filterRainfallMatrixRows(consolidatedRows.value, {
    search: searchQuery.value,
    status: statusFilter.value,
  }),
)

const effectivePageSize = computed(() =>
  pageSize.value === 'ALL' ? Math.max(filteredRows.value.length, 1) : pageSize.value,
)

const totalPages = computed(() =>
  Math.max(1, Math.ceil(filteredRows.value.length / effectivePageSize.value)),
)

const pagedRows = computed(() => {
  const start = (currentPage.value - 1) * effectivePageSize.value
  return filteredRows.value.slice(start, start + effectivePageSize.value)
})

const pageRangeText = computed(() => {
  const total = filteredRows.value.length
  if (total === 0) return 'Tidak ada kebun yang cocok dengan pencarian/filter.'
  const start = (currentPage.value - 1) * effectivePageSize.value + 1
  const end = Math.min(currentPage.value * effectivePageSize.value, total)
  return `Menampilkan ${start}–${end} dari ${total} kebun (Halaman ${currentPage.value}/${totalPages.value})`
})

function isUnreported(row: RainfallMatrixEstateRow): boolean {
  return row.reportingStatus === 'blank' || row.reportingStatus === 'all-zero'
}

function isInActiveRange(monthIndex1Based: number): boolean {
  return monthIndex1Based >= props.bulanAwal && monthIndex1Based <= props.bulanAkhir
}

function climateBadgeClass(climateType: RainfallEstateSummary['climateType']): string {
  if (climateType === 'A' || climateType === 'B') {
    return 'border-sky-200 bg-sky-50 text-sky-700'
  }
  if (climateType === 'C' || climateType === 'D') {
    return 'border-teal-200 bg-teal-50 text-teal-700'
  }
  if (climateType === 'N/A') {
    return 'border-slate-200 bg-slate-50 text-slate-400'
  }
  return 'border-amber-200 bg-amber-50 text-amber-700'
}

function resolveActiveDrawerSummary(row: RainfallMatrixEstateRow): RainfallEstateSummary {
  return row.yearSummaries[drawerYear.value] ?? row.primarySummary
}

function resolveDrawerYear(row: RainfallMatrixEstateRow, month: number): number {
  const dailyYear = row.trackedYears.find((year) =>
    props.dailyAvailableYears.includes(year)
    && (props.dailyBuckets[`${row.estateCode}|${year}|${month}`]?.validDaysCount ?? 0) > 0,
  )
  return dailyYear ?? pickDefaultDrawerYearForMonth(row, month)
}

function openCellMonth(row: RainfallMatrixEstateRow, month: number) {
  openDrawerKey.value = row.key
  drawerMonth.value = month
  drawerYear.value = resolveDrawerYear(row, month)
}

function toggleRowDrawer(row: RainfallMatrixEstateRow) {
  if (isUnreported(row)) return
  if (openDrawerKey.value === row.key) {
    openDrawerKey.value = null
    return
  }
  const defaultMonth = pickDefaultDrawerMonth(row, props.bulanAwal, props.bulanAkhir)
  openDrawerKey.value = row.key
  drawerMonth.value = defaultMonth
  drawerYear.value = resolveDrawerYear(row, defaultMonth)
}

function closeDrawer() {
  openDrawerKey.value = null
}

function handleDrawerMonthSwitch(month: number) {
  drawerMonth.value = Math.max(1, Math.min(12, month))
}

watch([searchQuery, statusFilter, pageSize], () => {
  currentPage.value = 1
})

function setPresentationRow(index: number | null) {
  if (index === null) {
    openDrawerKey.value = null
    return
  }
  currentPage.value = 1
  const reportable = pagedRows.value.filter((row) => !isUnreported(row))
  const target = reportable[index]
  if (!target) {
    openDrawerKey.value = null
    return
  }
  const defaultMonth = pickDefaultDrawerMonth(target, props.bulanAwal, props.bulanAkhir)
  openDrawerKey.value = target.key
  drawerMonth.value = defaultMonth
  drawerYear.value = resolveDrawerYear(target, defaultMonth)
}

defineExpose({ setPresentationRow })

watch(totalPages, (tp) => {
  if (currentPage.value > tp) currentPage.value = tp
})

watch(consolidatedRows, (list) => {
  if (!openDrawerKey.value) return
  const matched = list.find((item) => item.key === openDrawerKey.value)
  if (!matched || isUnreported(matched)) {
    openDrawerKey.value = null
    return
  }
  if (!matched.yearSummaries[drawerYear.value]) {
    drawerYear.value = resolveDrawerYear(matched, drawerMonth.value)
  }
})
</script>

<template>
  <section
    aria-label="Matriks Curah Hujan Bulanan per Kebun"
    class="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm transition-shadow duration-200 hover:shadow-md"
  >
    <!-- Header -->
    <div class="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-4">
      <div class="flex min-w-0 items-start gap-3">
        <div class="shrink-0 pt-0.5">
          <HugeiconsIcon :icon="GridTableIcon" :size="30" :stroke-width="2.2" class="text-emerald-700" aria-hidden="true" />
        </div>
        <div class="min-w-0">
          <h3 class="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 leading-snug">
            Matriks Curah Hujan Bulanan per Kebun
          </h3>
          <p class="mt-0.5 text-xs text-slate-500">
            Klik langsung sel angka bulan (Jan–Des) untuk membuka rincian hidrograf &amp; kalender harian tepat di bawah baris.
          </p>
        </div>
      </div>

      <!-- Heat Legend -->
      <div class="flex flex-wrap items-center gap-1.5 text-[10.5px] font-semibold">
        <span class="rounded-md bg-amber-100/80 px-2 py-0.5 text-amber-800">&lt;60 mm</span>
        <span class="rounded-md bg-teal-100/80 px-2 py-0.5 text-teal-800">60–100 mm</span>
        <span class="rounded-md bg-sky-100/85 px-2 py-0.5 text-sky-800">100–350 mm</span>
        <span class="rounded-md bg-blue-200/85 px-2 py-0.5 text-blue-900">&gt;350 mm</span>
      </div>
    </div>

    <!-- Toolbar: Search + Status Filter Pills + Page Size -->
    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/60 px-5 py-3">
      <div class="flex flex-wrap items-center gap-2">
        <div class="relative">
          <HugeiconsIcon
            :icon="Search01Icon"
            :size="14"
            class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            v-model="searchQuery"
            type="search"
            placeholder="Cari nama / kode kebun..."
            aria-label="Cari nama atau kode kebun"
            class="h-8 w-52 rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          />
        </div>

        <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Filter status pelaporan kebun">
          <button
            v-for="pill in statusPills"
            :key="pill.key"
            type="button"
            class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer"
            :class="
              statusFilter === pill.key
                ? 'border-emerald-600 bg-emerald-600 text-white shadow-2xs'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
            "
            :aria-pressed="statusFilter === pill.key"
            @click="statusFilter = pill.key"
          >
            <span>{{ pill.label }}</span>
            <span
              class="rounded-full px-1.5 text-[10px] tabular-nums"
              :class="statusFilter === pill.key ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'"
            >
              {{ statusCounts[pill.key] }}
            </span>
          </button>
        </div>
      </div>

      <div class="flex items-center gap-2 text-xs text-slate-600">
        <span class="font-medium">Tampilkan:</span>
        <div class="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-bold">
          <button
            v-for="size in ([10, 20, 'ALL'] as const)"
            :key="String(size)"
            type="button"
            class="rounded-md px-2 py-0.5 transition-colors cursor-pointer"
            :class="pageSize === size ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:text-slate-900'"
            @click="pageSize = size"
          >
            {{ size === 'ALL' ? 'Semua' : size }}
          </button>
        </div>
      </div>
    </div>

    <!-- Matrix Table -->
    <div data-presentation-rows class="min-w-0 lg:overflow-x-auto">
      <table role="table" class="block w-full border-collapse text-left text-xs lg:table lg:min-w-[1040px]">
        <thead class="hidden lg:table-header-group">
          <tr class="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase tracking-wide text-slate-500">
            <th class="sticky left-0 z-10 bg-slate-50/95 px-4 py-2.5 text-left">Kebun</th>
            <th
              v-for="(mLabel, idx) in RAINFALL_MONTH_SHORT"
              :key="mLabel"
              class="px-1.5 py-2.5 text-center"
              :class="isInActiveRange(idx + 1) ? 'text-slate-700' : 'text-slate-300'"
            >
              {{ mLabel }}
            </th>
            <th class="px-3 py-2.5 text-right">Total (mm)</th>
            <th class="px-2.5 py-2.5 text-center">Iklim</th>
            <th class="px-3.5 py-2.5 text-right">Aksi</th>
          </tr>
        </thead>

        <tbody role="rowgroup" class="block divide-y divide-slate-100 lg:table-row-group">
          <tr v-if="pagedRows.length === 0">
            <td colspan="16" class="px-5 py-10 text-center text-xs text-slate-500">
              Tidak ada kebun yang sesuai dengan pencarian atau filter status aktif.
            </td>
          </tr>

          <template v-for="row in pagedRows" :key="row.key">
            <tr
              role="row" class="grid grid-cols-6 items-center px-2 py-2 transition-colors lg:table-row lg:p-0"
              :class="
                openDrawerKey === row.key
                  ? 'bg-slate-50/80'
                  : 'hover:bg-slate-50/80'
              "
            >
              <!-- Kebun Identity (Ultra-Clean: Zero Year Badges) -->
              <td role="cell" class="col-span-6 min-w-0 break-words bg-inherit px-2 py-2.5 lg:sticky lg:left-0 lg:z-10 lg:whitespace-nowrap lg:px-4">
                <div class="flex items-center gap-2">
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5">
                      <span class="font-bold text-slate-900">{{ row.estateName }}</span>
                    </div>
                    <div class="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-slate-500">
                      <span class="font-mono font-semibold">{{ row.estateCode }}</span>
                      <span
                        v-if="row.reportingStatus === 'partial'"
                        class="rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.2 text-[9.5px] font-bold text-amber-700"
                      >
                        Parsial ({{ row.monthsReported }}/12)
                      </span>
                      <span
                        v-else-if="isUnreported(row)"
                        class="rounded-full border border-slate-200 bg-slate-100 px-1.5 py-0.2 text-[9.5px] font-bold text-slate-500"
                      >
                        {{ row.reportingStatus === 'all-zero' ? 'Semua Nol' : 'Belum Lapor' }}
                      </span>
                      <span
                        v-else-if="row.maxDailyMm > 150"
                        class="rounded-full border border-rose-200 bg-rose-50 px-1.5 py-0.2 text-[9.5px] font-bold text-rose-700"
                      >
                        Ekstrem
                      </span>
                    </div>
                  </div>
                </div>
              </td>

              <!-- 12 Interactive Heat-Tinted Month Cells -->
              <td
                v-for="m in 12"
                :key="`${row.key}-m${m}`"
                role="cell" class="col-span-2 min-w-0 px-1 py-1.5 text-center"
                :class="!isInActiveRange(m) ? 'opacity-40' : ''"
              >
                <span class="mb-1 block text-[10px] font-semibold text-slate-500 lg:hidden">{{ RAINFALL_MONTH_SHORT[m - 1] }}</span>
                <button
                  v-if="row.monthlyTotals[m - 1] !== null && row.monthlyTotals[m - 1] !== undefined"
                  type="button"
                  :title="`Lihat rincian harian ${row.estateName} — ${RAINFALL_MONTH_FULL[m - 1]}`"
                  class="w-full rounded-md px-1.5 py-1 lg:min-w-[44px] text-center text-[11px] font-semibold tabular-nums transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-600"
                  :class="
                    openDrawerKey === row.key && drawerMonth === m
                      ? 'ring-2 ring-emerald-500 bg-emerald-50 text-emerald-900 font-bold shadow-2xs'
                      : getMonthlyHeatCellClass(row.monthlyTotals[m - 1] ?? null)
                  "
                  @click="openCellMonth(row, m)"
                >
                  {{ formatRainfallInt(row.monthlyTotals[m - 1]) }}
                </button>
                <span v-else class="text-slate-300 select-none">—</span>
              </td>

              <!-- Total (mm) -->
              <td role="cell" class="col-span-3 whitespace-nowrap px-2 py-2.5 text-left lg:px-3 lg:text-right font-extrabold tabular-nums text-slate-900">
                <span class="block text-[10px] text-slate-500 lg:hidden">Total (mm)</span>
                {{ isUnreported(row) ? '—' : formatRainfallInt(row.totalRainfallMm) }}
              </td>

              <!-- Iklim -->
              <td role="cell" class="col-span-3 whitespace-nowrap px-2 py-2.5 text-right lg:px-2.5 lg:text-center">
                <RainfallClimateTypeTooltip v-if="row.climateType !== 'N/A'" :type="row.climateType" :schmidt-q="row.schmidtQ">
                  <span class="inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-bold" :class="climateBadgeClass(row.climateType)">
                    Tipe {{ row.climateType }}
                  </span>
                </RainfallClimateTypeTooltip>
                <span v-else class="text-slate-300">—</span>
              </td>

              <!-- Aksi -->
              <td role="cell" class="col-span-6 whitespace-nowrap px-2 py-2.5 text-right lg:px-3.5">
                <button
                  v-if="isUnreported(row)"
                  type="button"
                  disabled
                  title="Belum ada data"
                  class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-400 cursor-not-allowed"
                >
                  Belum ada data
                </button>
                <button
                  v-else
                  type="button"
                  class="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer"
                  :class="
                    openDrawerKey === row.key
                      ? 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-700'
                  "
                  :aria-expanded="openDrawerKey === row.key"
                  @click="toggleRowDrawer(row)"
                >
                  <span>{{ openDrawerKey === row.key ? 'Tutup Rincian' : 'Lihat Rincian' }}</span>
                  <HugeiconsIcon
                    :icon="openDrawerKey === row.key ? ArrowUp01Icon : ArrowDown01Icon"
                    :size="13"
                    aria-hidden="true"
                  />
                </button>
              </td>
            </tr>

            <!-- INLINE DAILY DRAWER DIRECTLY BENEATH EXPANDED ROW -->
            <tr v-if="openDrawerKey === row.key" role="row" class="block bg-white lg:table-row">
              <td role="cell" colspan="16" class="block min-w-0 p-2 sm:p-4 lg:table-cell">
                <div class="min-w-0 max-w-full overflow-hidden lg:w-0 lg:min-w-full">
                  <RainfallInlineDailyDrawer
                    v-if="drawerHasDailyData"
                    :summary="resolveActiveDrawerSummary(row)"
                    :daily-years="dailyAvailableYears"
                    :historical-years="historicalYears"
                    :month="drawerMonth"
                    :daily-buckets="dailyBuckets"
                    @close="closeDrawer"
                    @select-month="handleDrawerMonthSwitch"
                  />
                  <div v-else class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                    <p class="font-bold">Ringkasan bulanan {{ resolveActiveDrawerSummary(row).estateName }}</p>
                    <p class="mt-1">
                      {{ RAINFALL_MONTH_FULL[drawerMonth - 1] }}: {{ formatRainfallInt(resolveActiveDrawerSummary(row).monthlyTotals[drawerMonth - 1]) }} mm.
                      Rincian harian tidak tersedia pada sumber historis bulanan.
                    </p>
                    <button type="button" class="mt-3 text-xs font-bold text-emerald-700 underline" @click="closeDrawer">Tutup ringkasan</button>
                  </div>
                </div>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <!-- Pagination Footer -->
    <div class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/50 px-5 py-3 text-xs text-slate-600">
      <span class="font-medium">{{ pageRangeText }}</span>

      <div v-if="totalPages > 1" class="flex items-center gap-1.5">
        <button
          type="button"
          :disabled="currentPage <= 1"
          aria-label="Halaman sebelumnya"
          class="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          @click="currentPage--"
        >
          <HugeiconsIcon :icon="ArrowLeft01Icon" :size="14" aria-hidden="true" />
          <span>Sebelumnya</span>
        </button>
        <span class="px-2 text-xs font-bold tabular-nums text-slate-700">
          {{ currentPage }} / {{ totalPages }}
        </span>
        <button
          type="button"
          :disabled="currentPage >= totalPages"
          aria-label="Halaman berikutnya"
          class="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          data-presentation-next
          @click="currentPage++"
        >
          <span>Berikutnya</span>
          <HugeiconsIcon :icon="ArrowRight01Icon" :size="14" aria-hidden="true" />
        </button>
      </div>
    </div>
  </section>
</template>
