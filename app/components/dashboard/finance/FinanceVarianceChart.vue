<script setup lang="ts">
import VChart from 'vue-echarts'
import { HugeiconsIcon } from '@hugeicons/vue'
import { Alert02Icon } from '@hugeicons/core-free-icons'
import type { FinanceCashCostData, FinanceCostDetailItem } from '../../../../shared/api/finance.ts'
import { formatNumberCompact, formatRupiahCompact } from '~/utils/formatters'

const props = defineProps<{
  data: FinanceCashCostData
}>()

function flattenItems(): Array<FinanceCostDetailItem & { group: string }> {
  return [
    ...props.data.costHierarchy.plantCost.items.map((item) => ({ ...item, group: 'Biaya Tanaman' })),
    ...props.data.costHierarchy.processingCost.items.map((item) => ({ ...item, group: 'Biaya Pengolahan' })),
    ...props.data.costHierarchy.depreciationCost.items.map((item) => ({ ...item, group: 'Penyusutan' })),
  ].filter((item) => item.variance != null || item.real != null || item.rkap != null)
}

function varianceOption() {
  const items = flattenItems().filter((item) => item.variance != null).sort((a, b) => Math.abs(b.variance || 0) - Math.abs(a.variance || 0)).slice(0, 12)
  return {
    animation: false,
    grid: { left: 128, right: 70, top: 12, bottom: 28 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (params: any[]) => { const item = items[params?.[0]?.dataIndex]; return item ? `${item.label}<br/><b>Variance: ${formatRupiahCompact(item.variance)}</b>` : '' } },
    xAxis: { type: 'value', axisLabel: { color: '#91a0b5', fontSize: 10, formatter: (value: number) => formatNumberCompact(value) }, splitLine: { lineStyle: { color: '#eef2f6' } } },
    yAxis: { type: 'category', inverse: true, data: items.map((item) => item.label), axisLabel: { color: '#475569', fontSize: 10 } },
    series: [{ type: 'bar', barMaxWidth: 14, data: items.map((item) => ({ value: item.variance, itemStyle: { color: (item.variance || 0) >= 0 ? '#ff8a00' : '#20bf6b', borderRadius: 7 } })), label: { show: true, position: 'right', color: '#475569', fontSize: 9, formatter: (params: any) => formatNumberCompact(params.value) } }],
  }
}
</script>

<template>
  <section class="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
    <div class="flex items-start gap-3"><HugeiconsIcon :icon="Alert02Icon" :size="25" :stroke-width="2.2" class="text-orange-500" /><div><h2 class="text-base font-extrabold text-slate-900">Variance Biaya terhadap RKAP</h2><p class="mt-0.5 text-xs text-slate-500">Positive dan negative variance dipertahankan dari response backend.</p></div></div>
    <div class="mt-4"><VChart :option="varianceOption()" autoresize class="h-[360px] w-full" /></div>
    <div class="flex flex-wrap justify-center gap-4 text-[10px] text-slate-500"><span class="inline-flex items-center gap-1.5"><i class="size-2 rounded-sm bg-orange-500" /> Variance positif</span><span class="inline-flex items-center gap-1.5"><i class="size-2 rounded-sm bg-emerald-500" /> Variance negatif</span></div>
  </section>
</template>
