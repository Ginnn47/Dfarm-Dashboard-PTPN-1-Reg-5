<script setup lang="ts">
import { HugeiconsIcon } from '@hugeicons/vue'
import { File02Icon } from '@hugeicons/core-free-icons'
import type { FinanceCashCostData } from '../../../../shared/api/finance.ts'
import { formatPercent, formatRupiahCompact } from '~/utils/formatters'

const props = defineProps<{
  data: FinanceCashCostData
}>()

const groups = () => [
  { label: 'Biaya Tanaman', value: props.data.costHierarchy.plantCost },
  { label: 'Biaya Pengolahan', value: props.data.costHierarchy.processingCost },
  { label: 'Penyusutan', value: props.data.costHierarchy.depreciationCost },
]
</script>

<template>
  <section class="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
    <div class="flex items-start gap-3"><HugeiconsIcon :icon="File02Icon" :size="25" :stroke-width="2.2" class="text-orange-500" /><div><h2 class="text-base font-extrabold text-slate-900">Detail Cash Cost</h2><p class="mt-0.5 text-xs text-slate-500">Hierarki Plant, Processing, dan Depreciation dari response Cash Cost.</p></div></div>
    <div class="mt-5 overflow-x-auto"><table class="w-full min-w-[680px] text-left text-xs"><thead class="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400"><tr><th class="py-3">Uraian biaya</th><th class="py-3 text-right">REAL</th><th class="py-3 text-right">RKAP</th><th class="py-3 text-right">% RKAP</th><th class="py-3 text-right">Variance</th></tr></thead><tbody>
      <template v-for="group in groups()" :key="group.label">
        <tr class="border-b border-slate-100 bg-slate-50"><td class="py-2 font-extrabold text-slate-800">{{ group.label }}</td><td class="py-2 text-right font-bold">{{ formatRupiahCompact(group.value.subtotal.real) }}</td><td class="py-2 text-right">{{ formatRupiahCompact(group.value.subtotal.rkap) }}</td><td class="py-2 text-right">{{ group.value.subtotal.achievementPercent == null ? 'Tidak tersedia' : formatPercent(group.value.subtotal.achievementPercent) }}</td><td class="py-2 text-right font-bold">{{ formatRupiahCompact(group.value.subtotal.variance) }}</td></tr>
        <tr v-for="item in group.value.items" :key="`${group.label}-${item.code}`" class="border-b border-slate-50"><td class="py-2 pl-4 text-slate-600">{{ item.label }}</td><td class="py-2 text-right">{{ formatRupiahCompact(item.real) }}</td><td class="py-2 text-right">{{ formatRupiahCompact(item.rkap) }}</td><td class="py-2 text-right">{{ item.achievementPercent == null ? 'Tidak tersedia' : formatPercent(item.achievementPercent) }}</td><td class="py-2 text-right" :class="(item.variance || 0) >= 0 ? 'text-rose-600' : 'text-emerald-600'">{{ formatRupiahCompact(item.variance) }}</td></tr>
      </template>
    </tbody></table></div>
    <div class="mt-5 grid gap-3 sm:grid-cols-3"><div class="rounded-xl border border-orange-100 bg-orange-50/60 p-4"><p class="text-[10px] font-bold text-orange-700">Cash Cost</p><p class="mt-1 text-sm font-extrabold text-slate-900">Plant + Processing</p></div><div class="rounded-xl border border-slate-100 bg-slate-50 p-4"><p class="text-[10px] font-bold text-slate-500">HPP</p><p class="mt-1 text-sm font-extrabold text-slate-900">Cash Cost + Depreciation</p></div><div class="rounded-xl border border-emerald-100 bg-emerald-50/60 p-4"><p class="text-[10px] font-bold text-emerald-700">Weighted Rate</p><p class="mt-1 text-sm font-extrabold text-slate-900">Total eligible / produksi</p></div></div>
  </section>
</template>
