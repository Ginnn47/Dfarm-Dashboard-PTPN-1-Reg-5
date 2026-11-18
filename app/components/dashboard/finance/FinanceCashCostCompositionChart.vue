<script setup lang="ts">
import { ref } from 'vue'
import VChart from 'vue-echarts'
import { HugeiconsIcon } from '@hugeicons/vue'
import { Chart02Icon } from '@hugeicons/core-free-icons'
import type { FinanceCashCostData, FinanceMetricComparison } from '../../../../shared/api/finance.ts'
import { FINANCE_MONTHS } from '~/composables/useFinanceDashboard'
import { formatPercent, formatRupiahCompact } from '~/utils/formatters'

const props = defineProps<{
  data: FinanceCashCostData
}>()

const compositionMode = ref<'cash-cost' | 'components'>('cash-cost')
const monthLabels = FINANCE_MONTHS.map((month) => month.slice(0, 3))

function groupTotal(item: FinanceMetricComparison) {
  return `${formatRupiahCompact(item.real)} · RKAP ${formatRupiahCompact(item.rkap)}`
}

function monthlyOption() {
  return {
    animation: false,
    grid: { left: 42, right: 18, top: 25, bottom: 28 },
    tooltip: { trigger: 'axis', valueFormatter: (value: number | null) => value == null ? 'Tidak tersedia' : formatRupiahCompact(value) },
    legend: { bottom: 0, textStyle: { color: '#718096', fontSize: 10 } },
    xAxis: { type: 'category', data: monthLabels, axisLine: { lineStyle: { color: '#e5eaf1' } }, axisLabel: { color: '#718096', fontSize: 10 } },
    yAxis: { type: 'value', name: 'Rp', nameTextStyle: { color: '#91a0b5', fontSize: 10 }, axisLabel: { color: '#91a0b5', fontSize: 10 }, splitLine: { lineStyle: { color: '#eef2f6' } } },
    series: [
      { name: 'REAL', type: 'bar', barMaxWidth: 18, data: props.data.monthlySeries.map((item) => item.cashCostReal), itemStyle: { color: '#ff8a00', borderRadius: [4, 4, 0, 0] } },
      { name: 'RKAP', type: 'bar', barMaxWidth: 18, data: props.data.monthlySeries.map((item) => item.cashCostRkap), itemStyle: { color: '#9bdc56', borderRadius: [4, 4, 0, 0] } },
    ],
  }
}

const componentSubtotals = () => [
  { label: 'Biaya Tanaman', value: props.data.costHierarchy.plantCost.subtotal },
  { label: 'Biaya Pengolahan', value: props.data.costHierarchy.processingCost.subtotal },
  { label: 'Penyusutan', value: props.data.costHierarchy.depreciationCost.subtotal },
]
</script>

<template>
  <section class="rounded-2xl border border-slate-200/80 bg-white shadow-xs">
    <div class="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
      <div class="flex items-start gap-3"><HugeiconsIcon :icon="Chart02Icon" :size="25" :stroke-width="2.2" class="text-orange-500" /><div><h2 class="text-base font-extrabold text-slate-900">Tren Komposisi Cash Cost Bulanan</h2><p class="mt-0.5 text-xs text-slate-500">REAL dan RKAP tetap ditampilkan sebagai series terpisah.</p></div></div>
      <div class="flex items-center rounded-xl bg-slate-100 p-1 text-[11px] font-bold">
        <button type="button" class="rounded-lg px-3 py-1.5" :class="compositionMode === 'cash-cost' ? 'bg-orange-500 text-white shadow-sm' : 'text-slate-500'" @click="compositionMode = 'cash-cost'">Cash Cost / Umum</button>
        <button type="button" class="rounded-lg px-3 py-1.5" :class="compositionMode === 'components' ? 'bg-orange-500 text-white shadow-sm' : 'text-slate-500'" @click="compositionMode = 'components'">Components / Detail</button>
      </div>
    </div>
    <div class="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_270px] lg:p-6">
      <div>
        <VChart :option="monthlyOption()" autoresize class="h-72 w-full" />
        <div v-if="compositionMode === 'components'" class="mt-3 grid gap-3 sm:grid-cols-3">
          <div v-for="item in componentSubtotals()" :key="item.label" class="rounded-xl border border-slate-100 bg-slate-50 p-3"><p class="text-[10px] font-bold text-slate-500">{{ item.label }}</p><p class="mt-1 text-sm font-extrabold text-slate-900">{{ formatRupiahCompact(item.value.real) }}</p><p class="text-[10px] text-slate-400">{{ groupTotal(item.value) }}</p></div>
        </div>
      </div>
      <aside class="rounded-2xl border border-slate-100 bg-slate-50 p-4">
        <h3 class="text-xs font-extrabold text-slate-800">Component Head-to-Head</h3>
        <p class="mt-1 text-[10px] text-slate-400">Cash Cost · Rp</p>
        <div class="mt-4 space-y-4">
          <div v-for="item in [props.data.costHierarchy.plantCost.subtotal, props.data.costHierarchy.processingCost.subtotal]" :key="item.code">
            <div class="flex items-center justify-between gap-2 text-[10px]"><span class="font-semibold text-slate-600">{{ item.label }}</span><span class="font-bold text-slate-800">{{ formatRupiahCompact(item.real) }}</span></div>
            <div class="mt-1 h-2 rounded-full bg-slate-200"><div class="h-full rounded-full bg-orange-400" :style="{ width: `${Math.min(100, Math.max(0, item.rkap ? ((item.real || 0) / item.rkap) * 100 : 0))}%` }" /></div>
            <p class="mt-1 text-right text-[10px] text-emerald-600">{{ item.achievementPercent == null ? 'Tidak tersedia' : formatPercent(item.achievementPercent) }} vs RKAP</p>
          </div>
        </div>
        <div class="mt-6 border-t border-slate-200 pt-3"><div class="flex justify-between text-xs font-extrabold text-slate-800"><span>Total Cash Cost</span><span>{{ formatRupiahCompact(props.data.kpi.totalCashCost.real) }}</span></div><p class="mt-1 text-right text-[10px] text-slate-400">RKAP {{ formatRupiahCompact(props.data.kpi.totalCashCost.rkap) }}</p></div>
      </aside>
    </div>
  </section>
</template>
