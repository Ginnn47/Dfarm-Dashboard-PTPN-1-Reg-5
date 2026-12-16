<script setup lang="ts">
import { computed, ref } from 'vue'
import { HugeiconsIcon } from '@hugeicons/vue'
import { ArrowRight01Icon, File02Icon, InformationCircleIcon, Search01Icon } from '@hugeicons/core-free-icons'
import type { FinancePeriodMeta, FinanceProfitLossData, FinanceStatementNode, FinanceStatementValue } from '../../../../shared/api/finance.ts'
import { formatPercent, formatRupiahFull } from '~/utils/formatters'
import { financeRangeLabel } from '~/utils/financeRangeLabel'

const props = defineProps<{ data: FinanceProfitLossData; meta?: FinancePeriodMeta }>()
const expanded = ref<Record<string, boolean>>({})
const search = ref('')
const activeTooltip = ref<FinanceStatementNode | null>(null)
const tooltipTrigger = ref<'pointer' | 'focus' | null>(null)
const tooltipPosition = ref({ left: 0, top: 0 })
const rows = computed(() => props.data.statementTree ?? [])
const parents = computed(() => new Set(rows.value.map((row) => row.parentId).filter((id): id is string => !!id)))
const childCodes = computed(() => {
  const counts = new Map<string, number>()
  const codes = new Map<string, string>()
  for (const row of rows.value) {
    if (!row.parentId) continue
    const index = (counts.get(row.parentId) ?? 0) + 1
    counts.set(row.parentId, index)
    const parentCode = rows.value.find((parent) => parent.id === row.parentId)?.code
    if (parentCode) codes.set(row.id, `${parentCode}.${String(index).padStart(2, '0')}`)
  }
  return codes
})
function amountBillion(value: number | null) {
  if (value === null || !Number.isFinite(value)) return '—'
  if (value === 0) return '0,00'
  const scaled = Math.abs(value) / 1_000_000_000
  if (scaled < 0.005) return `${value < 0 ? '−' : ''}<0,01`
  return `${value < 0 ? '−' : ''}${scaled.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
const visible = computed(() => {
  const query = search.value.trim().toLocaleLowerCase('id-ID')
  if (!query) return rows.value.filter((row) => !row.parentId || expanded.value[row.parentId] === true)
  const matching = new Set(rows.value.filter((row) => `${row.code || childCodes.value.get(row.id) || ''} ${row.label} ${row.id}`.toLocaleLowerCase('id-ID').includes(query)).map((row) => row.id))
  return rows.value.filter((row) => matching.has(row.id) || (row.parentId && matching.has(row.parentId))
    || (!row.parentId && rows.value.some((child) => child.parentId === row.id && matching.has(child.id))))
})
function setAll(value: boolean) { expanded.value = Object.fromEntries([...parents.value].map((id) => [id, value])) }
function amount(value: FinanceStatementValue) {
  return value.amount === null ? value.status === 'error' ? 'Sumber error' : '—' : formatRupiahFull(value.amount)
}
function achievementClass(row: FinanceStatementNode) {
  if (row.achievementPercent === null) return row.id === 'ebitda' ? 'text-white' : 'text-slate-500'
  const favorable = row.comparisonKind === 'expense' ? row.achievementPercent <= 100 : row.achievementPercent >= 100
  return favorable ? row.id === 'ebitda' ? 'text-emerald-300' : 'text-[#087b42]'
    : row.id === 'ebitda' ? 'text-rose-300' : 'text-[#AC1F2B]'
}
function status(value: FinanceStatementValue, opposite: FinanceStatementValue) {
  if (value.status === 'partial') return `Parsial · ${value.observed}/${value.expected}`
  if (value.status === 'error') return 'Sumber error'
  if (value.status === 'unverified') return 'Belum terverifikasi'
  if (value.amount !== null && opposite.amount === null) return value.source.startsWith('REAL') ? 'Hanya REAL' : 'Hanya RKAP'
  if (value.amount === null && opposite.amount === null) return 'Belum tersedia'
  return ''
}
function availabilityLabel(value: FinanceStatementValue) {
  return ({ available: 'Tersedia', partial: 'Parsial', missing: 'Belum tersedia', error: 'Sumber error', unverified: 'Belum terverifikasi' } as const)[value.status]
}
function friendlyNote(note?: string) {
  if (!note || /^(?:[A-Z]+\d+(?::[A-Z]+\d+)?)(?:,\s*[A-Z]+\d+(?::[A-Z]+\d+)?)*$/.test(note)) return null
  return note.length > 160 ? `${note.slice(0, 157)}…` : note
}
function tooltipNotes(row: FinanceStatementNode) {
  return [...new Set([row.comparisonNote, row.reconciliationNote,
    friendlyNote(row.real.note), friendlyNote(row.rkap.note)].filter((note): note is string => !!note))].slice(0, 2)
}
function placeTooltip(x: number, y: number) {
  if (typeof window === 'undefined') return
  tooltipPosition.value = {
    left: Math.max(12, Math.min(x + 14, window.innerWidth - 344)),
    top: Math.max(12, Math.min(y + 14, window.innerHeight - 300)),
  }
}
function showPointerTooltip(row: FinanceStatementNode, event: PointerEvent) {
  if (tooltipTrigger.value === 'focus') return
  activeTooltip.value = row
  tooltipTrigger.value = 'pointer'
  placeTooltip(event.clientX, event.clientY)
}
function hidePointerTooltip() {
  if (tooltipTrigger.value === 'pointer') { activeTooltip.value = null; tooltipTrigger.value = null }
}
function showFocusTooltip(row: FinanceStatementNode, event: FocusEvent) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  activeTooltip.value = row
  tooltipTrigger.value = 'focus'
  placeTooltip(rect.right, rect.bottom)
}
function hideFocusTooltip() {
  if (tooltipTrigger.value === 'focus') { activeTooltip.value = null; tooltipTrigger.value = null }
}

function setPresentationRow(index: number | null) {
  if (index === null) {
    expanded.value = {}
    return
  }
  const parentList = [...parents.value]
  const targetId = parentList[index]
  expanded.value = targetId ? { [targetId]: true } : {}
}

defineExpose({ setPresentationRow })
</script>

<template>
  <section class="min-w-0 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs" aria-label="Detail Laba Rugi">
    <header class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
      <div class="flex min-w-0 items-center gap-3">
        <HugeiconsIcon :icon="File02Icon" :size="28" :stroke-width="2" class="shrink-0 text-[#FF6900]" aria-hidden="true" />
        <div class="min-w-0">
          <h2 class="text-lg font-extrabold leading-tight tracking-tight text-slate-900 sm:text-xl">Detail Laba Rugi</h2>
          <p class="mt-0.5 text-xs text-slate-600">Laporan Laba Rugi Hierarkis · REAL vs RKAP · {{ financeRangeLabel(meta) }}</p>
        </div>
      </div>
      <div class="flex min-w-0 flex-wrap items-center gap-2">
        <label class="relative block min-w-[190px] flex-1 lg:w-56 lg:flex-none" for="finance-statement-search">
          <span class="sr-only">Cari kode atau uraian akun</span>
          <HugeiconsIcon :icon="Search01Icon" :size="15" :stroke-width="2" class="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input id="finance-statement-search" v-model="search" type="search" placeholder="Cari akun…" class="h-8 w-full rounded-md border border-slate-200 bg-white pl-8 pr-2.5 text-xs text-slate-800 outline-none placeholder:text-slate-400 focus:border-[#ff6900] focus:ring-2 focus:ring-orange-100" />
        </label>
        <div class="inline-flex h-8 items-center overflow-hidden rounded-md border border-slate-200 bg-white text-[11px] font-semibold text-slate-600">
          <button type="button" class="h-full px-2.5 hover:bg-orange-50 hover:text-[#bb5108] focus-visible:outline-2 focus-visible:outline-orange-500" @click="setAll(true)">Buka semua</button>
          <span class="h-4 w-px bg-slate-200" aria-hidden="true" />
          <button type="button" class="h-full px-2.5 hover:bg-orange-50 hover:text-[#bb5108] focus-visible:outline-2 focus-visible:outline-orange-500" @click="setAll(false)">Tutup semua</button>
        </div>
      </div>
    </header>

    <div data-presentation-rows class="overflow-x-auto">
      <table class="w-full min-w-[950px] border-collapse text-[13px] sm:text-sm">
        <colgroup><col class="w-[10%]" /><col class="w-[34%]" /><col class="w-[16%]" /><col class="w-[16%]" /><col class="w-[12%]" /><col class="w-[12%]" /></colgroup>
        <thead class="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-[0.05em] text-slate-500">
          <tr>
            <th scope="col" class="px-3 py-3 text-center font-bold">Kode Akun</th>
            <th scope="col" class="px-4 py-3 text-left font-bold">Uraian Akun</th>
            <th scope="col" class="px-4 py-2.5 text-right font-bold">REAL <span class="normal-case tracking-normal text-slate-400">(Rp M)</span></th>
            <th scope="col" class="px-4 py-2.5 text-right font-bold">RKAP <span class="normal-case tracking-normal text-slate-400">(Rp M)</span></th>
            <th scope="col" class="px-4 py-2.5 text-right font-bold">Selisih <span class="normal-case tracking-normal text-slate-400">(Rp M)</span></th>
            <th scope="col" class="px-4 py-2.5 text-right font-bold">Capaian</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in visible" :key="row.id" class="border-b border-slate-100 transition-colors"
            :class="row.id === 'ebitda' ? 'bg-slate-900 font-bold text-white hover:bg-slate-800' : row.id === 'gross' || row.id === 'operating' || row.id === 'pbt' ? 'border-y border-slate-200 bg-slate-50 font-bold text-slate-900 hover:bg-slate-100/80' : row.parentId ? 'bg-white text-slate-600 hover:bg-slate-50/80' : 'bg-white font-semibold text-slate-900 hover:bg-slate-50/80'"
            @pointerenter="showPointerTooltip(row, $event)" @pointermove="showPointerTooltip(row, $event)" @pointerleave="hidePointerTooltip">
            <td class="px-3 py-2.5 text-center align-middle">
              <span v-if="row.code || childCodes.get(row.id)" class="font-semibold tabular-nums tracking-wide" :class="row.id === 'ebitda' ? 'text-slate-200' : row.parentId ? 'text-slate-500' : 'text-orange-700'">{{ row.code || childCodes.get(row.id) }}</span>
            </td>
            <th scope="row" class="px-4 py-2.5 text-left align-middle font-semibold leading-5">
              <span class="inline-flex max-w-full items-center gap-2">
                <button v-if="parents.has(row.id)" type="button" class="inline-flex min-w-0 items-center gap-2 text-left hover:text-orange-700 focus-visible:rounded focus-visible:outline-2 focus-visible:outline-orange-500" :aria-expanded="expanded[row.id] === true || !!search" @click="expanded[row.id] = expanded[row.id] !== true">
                  <HugeiconsIcon :icon="ArrowRight01Icon" :size="15" :stroke-width="2" class="shrink-0 text-orange-600 transition-transform" :class="expanded[row.id] === true || search ? 'rotate-90' : ''" aria-hidden="true" />
                  <span class="truncate">{{ row.label }}</span>
                </button>
                <span v-else class="truncate" :class="row.parentId ? 'pl-[23px] font-normal' : ''">{{ row.label }}</span>
                <button type="button" class="shrink-0 rounded p-0.5 opacity-40 transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-orange-500" :class="row.id === 'ebitda' ? 'text-white' : 'text-slate-500'" :aria-label="`Informasi sumber ${row.label}`" :aria-describedby="activeTooltip?.id === row.id ? 'finance-statement-tooltip' : undefined" @focus="showFocusTooltip(row, $event)" @blur="hideFocusTooltip">
                  <HugeiconsIcon :icon="InformationCircleIcon" :size="15" :stroke-width="2" aria-hidden="true" />
                </button>
              </span>
            </th>
            <td class="px-4 py-2.5 text-right align-middle font-semibold tabular-nums" :class="row.id === 'ebitda' ? 'text-white' : row.kind === 'subtotal' ? 'text-inherit' : 'text-slate-800'">
              <span class="whitespace-nowrap">{{ row.real.amount === null && row.real.status === 'error' ? 'Sumber error' : amountBillion(row.real.amount) }}</span>
              <small v-if="status(row.real, row.rkap)" class="block text-[11px] font-normal leading-4 opacity-75">{{ status(row.real, row.rkap) }}</small>
            </td>
            <td class="px-4 py-2.5 text-right align-middle font-semibold tabular-nums" :class="row.id === 'ebitda' ? 'text-white' : row.kind === 'subtotal' ? 'text-inherit' : 'text-slate-700'">
              <span class="whitespace-nowrap">{{ row.rkap.amount === null && row.rkap.status === 'error' ? 'Sumber error' : amountBillion(row.rkap.amount) }}</span>
              <small v-if="status(row.rkap, row.real)" class="block text-[11px] font-normal leading-4 opacity-75">{{ status(row.rkap, row.real) }}</small>
            </td>
            <td class="whitespace-nowrap px-4 py-2.5 text-right align-middle tabular-nums" :class="row.id === 'ebitda' ? 'text-white' : 'text-slate-700'">{{ amountBillion(row.variance) }}</td>
            <td class="whitespace-nowrap px-4 py-2.5 text-right align-middle font-bold tabular-nums" :class="achievementClass(row)">{{ formatPercent(row.achievementPercent) }}</td>
          </tr>
          <tr v-if="!visible.length"><td colspan="6" class="px-5 py-10 text-center text-sm text-slate-500">{{ rows.length ? 'Akun tidak ditemukan.' : 'Rincian akun belum tersedia dari sumber.' }}</td></tr>
        </tbody>
      </table>
    </div>
    <p class="flex items-start gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-2.5 text-[11px] leading-4 text-slate-500 sm:px-6">
      <HugeiconsIcon :icon="InformationCircleIcon" :size="13" :stroke-width="2" class="mt-0.5 shrink-0 text-[#d8681b]" aria-hidden="true" />
      Angka tabel dalam Rp miliar; arahkan ke baris untuk nilai penuh dan status sumber. Capaian adalah REAL ÷ RKAP. Hijau menandai laba/pendapatan minimal 100% atau beban maksimal 100% RKAP; warna beban tidak menilai efisiensi produksi.
    </p>
  </section>

  <Teleport to="body">
    <div v-if="activeTooltip" id="finance-statement-tooltip" role="tooltip" class="pointer-events-none fixed z-[100] max-h-[min(75vh,320px)] w-[min(330px,calc(100vw-24px))] overflow-y-auto rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700 shadow-[0_12px_32px_rgba(15,23,42,0.16)]" :style="{ left: `${tooltipPosition.left}px`, top: `${tooltipPosition.top}px` }">
      <div class="border-b border-slate-100 pb-2">
        <p class="text-[10px] font-bold uppercase tracking-[0.06em] text-[#bd570f]">{{ activeTooltip.code || childCodes.get(activeTooltip.id) || 'Hasil laba rugi' }} · {{ financeRangeLabel(meta) }}</p>
        <p class="mt-1 text-[13px] font-bold leading-snug text-slate-900">{{ activeTooltip.label }}</p>
      </div>
      <div class="mt-2 grid grid-cols-2 gap-2">
        <div class="min-w-0 rounded-md border border-orange-100 bg-orange-50/70 p-2">
          <p class="text-[10px] font-bold text-[#b94d00]">REAL · Rp</p>
          <p class="mt-0.5 break-all text-[11px] font-bold tabular-nums text-slate-900">{{ amount(activeTooltip.real) }}</p>
          <p class="mt-1 text-[10px] leading-4 text-slate-500">{{ activeTooltip.real.source }}<br>{{ availabilityLabel(activeTooltip.real) }} · {{ activeTooltip.real.observed }}/{{ activeTooltip.real.expected }}</p>
        </div>
        <div class="min-w-0 rounded-md border border-emerald-100 bg-emerald-50/60 p-2">
          <p class="text-[10px] font-bold text-emerald-700">RKAP · Rp</p>
          <p class="mt-0.5 break-all text-[11px] font-bold tabular-nums text-slate-900">{{ amount(activeTooltip.rkap) }}</p>
          <p class="mt-1 text-[10px] leading-4 text-slate-500">{{ activeTooltip.rkap.source }}<br>{{ availabilityLabel(activeTooltip.rkap) }} · {{ activeTooltip.rkap.observed }}/{{ activeTooltip.rkap.expected }}</p>
        </div>
      </div>
      <div class="mt-2 grid grid-cols-2 gap-2 border-t border-slate-100 pt-2 text-[10px]"><div><span class="block text-slate-500">Selisih · Rp</span><b class="mt-0.5 block break-all text-[11px] tabular-nums text-slate-900">{{ formatRupiahFull(activeTooltip.variance) }}</b></div><div><span class="block text-slate-500">Capaian</span><b class="mt-0.5 block text-[11px] tabular-nums text-slate-900">{{ formatPercent(activeTooltip.achievementPercent) }}</b></div></div>
      <div v-if="tooltipNotes(activeTooltip).length" class="mt-2 space-y-1 border-t border-slate-100 pt-2 text-[10px] leading-4 text-slate-500">
        <p v-for="note in tooltipNotes(activeTooltip)" :key="note">{{ note }}</p>
      </div>
    </div>
  </Teleport>
</template>
