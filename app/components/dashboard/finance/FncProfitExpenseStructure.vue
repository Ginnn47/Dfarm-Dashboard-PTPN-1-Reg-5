<script setup lang="ts">
import { computed, ref } from 'vue'
import { HugeiconsIcon } from '@hugeicons/vue'
import { Coins01Icon } from '@hugeicons/core-free-icons'
import type { FinancePeriodMeta, FinanceProfitLossData } from '../../../../shared/api/finance.ts'
import { formatRupiahCompact, formatRupiahFull } from '~/utils/formatters'
import { financeRangeLabel } from '~/utils/financeRangeLabel'

const props = defineProps<{ data: FinanceProfitLossData; meta?: FinancePeriodMeta }>()
const basis = ref<'real' | 'rkap'>('real')
const colors = ['#4f000b', '#720026', '#ce4257', '#ff7f51', '#ff9b54']
const summary = computed(() => props.data.expenseSummary)
const total = computed(() => summary.value?.[basis.value] ?? null)
const status = computed(() => basis.value === 'real'
  ? summary.value?.realStatus ?? 'unavailable' : summary.value?.rkapStatus ?? 'unavailable')
const rows = computed(() => props.data.expenseStructure.map((row, index) => ({
  ...row,
  value: row.metric[basis.value],
  share: basis.value === 'real' ? row.realContributionPercent : row.rkapContributionPercent,
  coverage: basis.value === 'real' ? row.realStatus ?? 'unavailable' : row.rkapStatus ?? 'unavailable',
  color: colors[index % colors.length],
})))
const hasData = computed(() => rows.value.some((row) => row.value !== null))
const depreciation = computed(() => summary.value?.depreciation[basis.value] ?? null)
function pct(value: number | null | undefined) {
  return value === null || value === undefined ? '—'
    : `${value.toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`
}
function progress(value: number | null | undefined) {
  return `${Math.min(100, Math.max(0, value ?? 0))}%`
}
function detail(row: typeof rows.value[number]) {
  return `${row.label}\n${basis.value.toUpperCase()}: ${formatRupiahFull(row.value)}\nPorsi: ${pct(row.share)} dari ${formatRupiahFull(total.value)}${row.coverage === 'complete' ? '' : '\nCakupan parsial / belum tersedia'}`
}
</script>

<template>
  <section class="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6" aria-label="Struktur Beban Profit and Loss">
    <header class="flex flex-wrap items-center justify-between gap-4 border-b border-orange-100 pb-4">
      <div class="flex items-center gap-3">
        <HugeiconsIcon :icon="Coins01Icon" :size="28" :stroke-width="2" class="shrink-0 text-[#FF6900]" aria-hidden="true" />
        <div>
          <h2 class="text-lg font-extrabold leading-tight text-slate-950 sm:text-2xl">Struktur Beban (Expense Structure)</h2>
          <p class="mt-1 text-xs text-slate-600">Porsi lima akun beban EVA terhadap total beban teramati · {{ financeRangeLabel(meta) }}</p>
        </div>
      </div>
      <div class="inline-flex rounded-full bg-slate-100 p-1" role="group" aria-label="Basis Struktur Beban">
        <button v-for="item in ['real', 'rkap'] as const" :key="item" type="button"
          class="rounded-full px-4 py-1.5 text-xs font-bold transition-colors"
          :class="basis === item ? 'bg-[#FF6900] text-white' : 'text-slate-700 hover:bg-white'"
          :aria-pressed="basis === item" @click="basis = item">{{ item.toUpperCase() }}</button>
      </div>
    </header>

    <div v-if="hasData" class="mt-5 space-y-4">
      <div v-for="row in rows" :key="row.id" :title="detail(row)" class="min-w-0">
        <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
          <span class="font-semibold text-slate-700">{{ row.label }}</span>
          <span class="font-bold tabular-nums text-slate-900">{{ formatRupiahCompact(row.value) }} <span class="ml-1 font-medium text-slate-500">{{ pct(row.share) }}</span></span>
        </div>
        <div class="mt-2 h-3.5 overflow-hidden rounded-full bg-slate-100" role="meter"
          :aria-label="`${row.label}, ${basis.toUpperCase()}`" :aria-valuenow="row.share ?? undefined" aria-valuemin="0" aria-valuemax="100">
          <div class="h-full rounded-full transition-[width] duration-300" :style="{ width: progress(row.share), backgroundColor: row.color }" />
        </div>
        <p v-if="row.coverage === 'partial'" class="mt-1 text-[10px] text-amber-700">Cakupan parsial</p>
      </div>
    </div>
    <div v-else class="mt-5 rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">Rincian beban {{ basis.toUpperCase() }} belum tersedia untuk filter ini.</div>

    <footer class="mt-5 border-t border-slate-200 pt-4">
      <div class="flex flex-wrap items-end justify-between gap-2">
        <div><p class="text-xs font-semibold text-slate-500">Total beban {{ basis.toUpperCase() }} · YTD</p>
          <p class="mt-1 text-[11px] text-slate-500">HPP, pemasaran, administrasi, operasi lainnya, dan keuangan</p></div>
        <strong class="text-lg font-extrabold tabular-nums text-slate-900">{{ formatRupiahCompact(total) }}</strong>
      </div>
      <p v-if="status === 'partial'" class="mt-2 text-[11px] text-amber-700">Total teramati; sebagian akun atau pasangan kebun belum lengkap. Porsi dihitung dari total teramati.</p>
      <p v-if="depreciation !== null" class="mt-2 text-[11px] text-slate-500">Penyusutan & amortisasi {{ formatRupiahCompact(depreciation) }} ditampilkan sebagai rincian; tidak dijumlah ulang karena dapat sudah tercakup dalam beban di atas.</p>
    </footer>
  </section>
</template>
