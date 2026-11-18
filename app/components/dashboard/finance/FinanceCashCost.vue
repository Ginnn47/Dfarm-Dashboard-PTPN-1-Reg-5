<script setup lang="ts">
import type { FinanceCashCostData } from '../../../../shared/api/finance.ts'
import MetricCardGrid from '~/components/dashboard/reusable/MetricCardGrid.vue'
import type { MetricCardItem } from '~/components/dashboard/reusable/MetricCard.vue'
import { formatNumberCompact, formatRupiahCompact } from '~/utils/formatters'
import { Analytics03Icon, Chart02Icon, Coins01Icon, ScaleIcon } from '@hugeicons/core-free-icons'
import FinanceCashCostCompositionChart from './FinanceCashCostCompositionChart.vue'
import FinanceVarianceChart from './FinanceVarianceChart.vue'
import FinanceEstateBreakdown from './FinanceEstateBreakdown.vue'
import FinanceCostDetailTable from './FinanceCostDetailTable.vue'

const props = defineProps<{
  data: FinanceCashCostData
}>()

function cashCostKpis(data: FinanceCashCostData): MetricCardItem[] {
  const items = [
    { label: 'Total Cash Cost', metric: data.kpi.totalCashCost, format: 'currency', accent: 'orange' },
    { label: 'Cash Cost per Kg', metric: data.kpi.cashCostPerKg, format: 'currency', unit: '/kg', accent: 'amber' },
    { label: 'Produksi Kering', metric: data.kpi.dryProductionKg, format: 'number', unit: 'kg', accent: 'green' },
    { label: 'HPP / Total Production Cost', metric: data.kpi.totalHpp, format: 'currency', accent: 'blue' },
  ]
  const colors = { orange: ['border-t-orange-500', 'text-orange-500'], amber: ['border-t-amber-500', 'text-amber-500'], green: ['border-t-emerald-600', 'text-emerald-600'], blue: ['border-t-sky-600', 'text-sky-600'] } as const
  const icons = [Coins01Icon, Chart02Icon, Analytics03Icon, ScaleIcon]
  return items.map((item, index) => {
    const metric = item.metric
    const accent = colors[item.accent as keyof typeof colors]
    const value = metric.real == null ? '—' : item.format === 'currency' ? formatRupiahCompact(metric.real) : formatNumberCompact(metric.real)
    const context = metric.real == null ? 'Realisasi belum tersedia untuk filter ini' : metric.rkap == null ? 'Perbandingan RKAP belum tersedia' : metric.variance != null ? `Selisih vs RKAP: ${item.format === 'currency' ? formatRupiahCompact(metric.variance) : formatNumberCompact(metric.variance)}` : 'Realisasi pada konteks filter'
    return { id: item.label, label: item.label, value, unit: 'unit' in item ? item.unit : undefined, icon: icons[index], accent: accent[0], iconColor: accent[1], context }
  })
}
</script>

<template>
  <div class="space-y-5">
    <MetricCardGrid :items="cashCostKpis(props.data)" aria-label="Finance Cash Cost KPI" />
    <FinanceCashCostCompositionChart :data="props.data" />
    <FinanceVarianceChart :data="props.data" />
    <FinanceEstateBreakdown :data="props.data" />
    <FinanceCostDetailTable :data="props.data" />
  </div>
</template>
