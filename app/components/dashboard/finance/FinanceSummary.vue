<script setup lang="ts">
import type { FinanceCashCostData, FinanceEstateFinancialStripItem, FinancePeriodMeta, FinanceSummaryData } from '../../../../shared/api/finance.ts'
import MetricCardGrid from '~/components/dashboard/reusable/MetricCardGrid.vue'
import type { MetricCardItem } from '~/components/dashboard/reusable/MetricCard.vue'
import { formatNumberCompact, formatPercent, formatRupiahCompact } from '~/utils/formatters'
import { Analytics03Icon, Coins01Icon, Package01Icon, ScaleIcon } from '@hugeicons/core-free-icons'
import FncSummaryMonthlyPerformance from './FncSummaryMonthlyPerformance.vue'
import FncSummaryMultiSeriesPieChart from './FncSummaryMultiSeriesPieChart.vue'
import FncSummaryFinancialRatio from './FncSummaryFinancialRatio.vue'
import FncSummaryCostDominance from './FncSummaryCostDominance.vue'

const props = defineProps<{
  data: FinanceSummaryData
  marqueeEstates: FinanceEstateFinancialStripItem[] | null
  marqueeError?: string | null
  meta?: FinancePeriodMeta
  costData?: FinanceCashCostData | null
  sunburstCostData?: FinanceCashCostData | null
  sunburstCostError?: string | null
}>()

function summaryKpis(data: FinanceSummaryData): MetricCardItem[] {
  const netSales = data.kpi.netSales.real !== null
    ? { label: 'Penjualan Bersih', metric: data.kpi.netSales, format: 'currency' as const, accent: 'green' as const }
    : props.meta?.periodBasis === 'cumulative' && data.profitComposition.status === 'complete' && data.profitComposition.totalReal !== null
      ? { label: 'Laba Kotor', metric: { real: data.profitComposition.totalReal, rkap: null, variance: null,
          achievementPercent: null, status: 'complete' as const }, format: 'currency' as const,
          accent: 'green' as const, note: 'Alternatif dari EVA; Penjualan Bersih belum tersedia' }
      : data.kpi.profitBeforeTax.real !== null
        ? { label: 'Laba Sebelum Pajak', metric: data.kpi.profitBeforeTax, format: 'currency' as const,
            accent: 'green' as const, note: 'Alternatif; Penjualan Bersih belum tersedia' }
        : { label: 'Penjualan Bersih', metric: data.kpi.netSales, format: 'currency' as const, accent: 'green' as const }
  const items = [
    netSales,
    { label: 'Laba Operasi', metric: data.kpi.operatingProfit, format: 'currency', accent: 'orange' },
    { label: 'Total Cash Cost', metric: data.kpi.cashCostTotal, format: 'currency', accent: 'amber' },
    { label: 'Cash Cost per Kg', metric: data.kpi.cashCostPerKg, format: 'currency', unit: '/kg', accent: 'orange' },
  ]
  const colors = { green: ['border-t-emerald-600', 'text-emerald-600'], orange: ['border-t-orange-500', 'text-orange-500'], amber: ['border-t-amber-500', 'text-amber-500'] } as const
  const icons = [Coins01Icon, Analytics03Icon, Package01Icon, ScaleIcon]
  return items.map((item, index) => {
    const metric = item.metric
    const accent = colors[item.accent as keyof typeof colors]
    const value = metric.real == null ? '—' : item.format === 'currency' ? formatRupiahCompact(metric.real) : item.format === 'percent' ? formatPercent(metric.real) : formatNumberCompact(metric.real)
    const context = 'note' in item && item.note ? item.note : metric.real == null ? 'Realisasi belum tersedia untuk filter ini' : metric.rkap == null ? 'Perbandingan RKAP belum tersedia' : metric.variance != null ? `Selisih vs RKAP: ${item.format === 'currency' ? formatRupiahCompact(metric.variance) : formatNumberCompact(metric.variance)}` : 'Realisasi pada konteks filter'
    return { id: item.label, label: item.label, value, unit: 'unit' in item ? item.unit : undefined, icon: icons[index], accent: accent[0], iconColor: accent[1], context }
  })
}
</script>

<template>
  <div class="space-y-5">
    <MetricCardGrid :items="summaryKpis(props.data)" aria-label="Finance Summary KPI" />
    <FncSummaryMonthlyPerformance :data="props.data" :meta="props.meta" :cost-data="props.costData" :marquee-estates="props.marqueeEstates" :marquee-error="props.marqueeError" />
    <FncSummaryMultiSeriesPieChart :data="props.data" :meta="props.meta" :cost-data="props.sunburstCostData" :cost-error="props.sunburstCostError" />
    <FncSummaryFinancialRatio :data="props.data" :meta="props.meta" />
    <FncSummaryCostDominance :data="props.costData" :meta="props.meta" />
  </div>
</template>
