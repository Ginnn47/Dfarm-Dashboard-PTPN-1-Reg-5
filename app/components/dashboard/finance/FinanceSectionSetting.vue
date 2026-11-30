<script setup lang="ts">
import { computed } from 'vue'
import type { FinanceCashCostData, FinanceEstateFinancialStripItem, FinancePeriodMeta, FinanceProfitLossData, FinanceSummaryData } from '../../../../shared/api/finance.ts'
import MetricCardGrid from '~/components/dashboard/reusable/MetricCardGrid.vue'
import type { MetricCardItem } from '~/components/dashboard/reusable/MetricCard.vue'
import { formatNumberCompact, formatPercent, formatRupiahCompact, formatRupiahFull } from '~/utils/formatters'
import { financeRangeLabel } from '~/utils/financeRangeLabel'
import { hasProfitabilityObservation } from '~/utils/financeProfitabilityVisual'
import { Analytics03Icon, Chart02Icon, Coins01Icon, Package01Icon, ScaleIcon, PercentCircleIcon } from '@hugeicons/core-free-icons'
import FncSummaryMonthlyPerformance from './FncSummaryMonthlyPerformance.vue'
import FncSummaryMultiSeriesPieChart from './FncSummaryMultiSeriesPieChart.vue'
import FncSummaryFinancialRatio from './FncSummaryFinancialRatio.vue'
import FncSummaryCostDominance from './FncSummaryCostDominance.vue'
import FncCCCompositionChart from './FncCCCompositionChart.vue'
import FncCCVarianceChart from './FncCCVarianceChart.vue'
import FncCCEstateBreakdown from './FncCCEstateBreakdown.vue'
import FncCCDetailTable from './FncCCDetailTable.vue'
import FncProfitComparison from './FncProfitComparison.vue'
import FncProfitWaterfall from './FncProfitWaterfall.vue'
import FncProfitExpenseStructure from './FncProfitExpenseStructure.vue'
import FncProfitProfitabilityMatrix from './FncProfitProfitabilityMatrix.vue'
import FncProfitStatementTable from './FncProfitStatementTable.vue'
import FinanceStatePanel from './FinanceStatePanel.vue'

type FinanceSectionView =
  | {
      kind: 'summary'
      data: FinanceSummaryData
      marqueeEstates: FinanceEstateFinancialStripItem[] | null
      marqueeError?: string | null
      meta?: FinancePeriodMeta
      costData?: FinanceCashCostData | null
      sunburstCostData?: FinanceCashCostData | null
      sunburstCostError?: string | null
    }
  | { kind: 'cash-cost'; data: FinanceCashCostData; year: number; basis: 'monthly' | 'cumulative'; period: FinancePeriodMeta }
  | { kind: 'profit-loss'; data: FinanceSummaryData; meta?: FinancePeriodMeta }

const props = defineProps<{ view: FinanceSectionView }>()

function profitLossCoverageNarrative(data: FinanceProfitLossData) {
  const warnings = [...new Set(data.sourceWarnings.filter(Boolean))]
  const matrixWarnings = warnings.filter((text) => /^(Matriks |Identitas diagnosis|REAL SD memuat alokasi)/.test(text))
  const regionalWarnings = warnings.filter((text) => /^(?:netSales|hpp|grossProfit|operatingProfit)(?::| RKAP Juli:)/.test(text))
  const otherWarnings = warnings.filter((text) => !matrixWarnings.includes(text) && !regionalWarnings.includes(text))
  const estateRows = data.profitabilityMatrix.filter((row) => row.kind === 'estate')
  const dormant = estateRows.filter((row) => !hasProfitabilityObservation(row))
  const dormantNames = dormant.map((row) => `${row.estateName} · ${row.commodityName}`).join(', ')
  const dormantText = dormant.length
    ? `${dormant.length} pasangan belum memiliki observasi Laba Kotor YTD untuk grafik Januari–Juli: ${dormantNames}. Baris kebun tetap ditampilkan; nilai nol dan akun tanpa observasi dibedakan sesuai sumber.` : ''
  const groupedNotes = new Map<string, string[]>()
  for (const row of estateRows) {
    for (const note of row.reportingEntity?.notes ?? []) {
      if (dormant.includes(row) && note.startsWith('Akun Juli tanpa observasi lengkap:')) continue
      const names = groupedNotes.get(note) ?? []
      names.push(`${row.estateName} · ${row.commodityName}`)
      groupedNotes.set(note, names)
    }
  }
  const matrixNotes = [...groupedNotes].map(([note, names]) =>
    `${note} Berlaku untuk ${names.length} pasangan${names.length <= 3 ? `: ${names.join(', ')}` : ''}.`)
  const realGaps = data.waterfall.filter((step) => step.real == null || step.realStatus !== 'complete').length
  const rkapGaps = data.waterfall.filter((step) => step.rkap == null || step.rkapStatus !== 'complete').length
  const waterfallText = realGaps || rkapGaps
    ? `Pada waterfall, ${realGaps} dari ${data.waterfall.length} tahap REAL dan ${rkapGaps} tahap RKAP memiliki cakupan yang belum lengkap. Nilai sumber tetap ditampilkan; sambungan hanya mengikuti tahap yang terekonsiliasi.` : ''
  return [
    { title: 'Akun dan waterfall', text: [...otherWarnings, waterfallText].filter(Boolean).join(' ') },
    { title: 'Metrik regional', text: regionalWarnings.join(' ') },
    { title: 'Kebun dan komoditas', text: [...matrixWarnings, dormantText, ...matrixNotes].filter(Boolean).join(' ') },
  ].filter((paragraph) => paragraph.text)
}

const profitCoverage = computed(() => props.view.kind === 'profit-loss'
  ? profitLossCoverageNarrative(props.view.data.profitLoss) : [])

function summaryKpis(data: FinanceSummaryData, meta?: FinancePeriodMeta): MetricCardItem[] {
  const netSales = data.kpi.netSales.real !== null
    ? { label: 'Penjualan Bersih', metric: data.kpi.netSales, format: 'currency' as const, accent: 'green' as const }
    : meta?.periodBasis === 'cumulative' && data.profitComposition.status === 'complete' && data.profitComposition.totalReal !== null
      ? { label: 'Laba Kotor', metric: { real: data.profitComposition.totalReal, rkap: null, variance: null,
          achievementPercent: null, status: 'complete' as const }, format: 'currency' as const,
          accent: 'green' as const, note: 'Alternatif dari EVA; Penjualan Bersih belum tersedia' }
      : data.kpi.profitBeforeTax.real !== null
        ? { label: 'Laba Sebelum Pajak', metric: data.kpi.profitBeforeTax, format: 'currency' as const,
            accent: 'green' as const, note: 'Alternatif; Penjualan Bersih belum tersedia' }
        : { label: 'Penjualan Bersih', metric: data.kpi.netSales, format: 'currency' as const, accent: 'green' as const }
  const items = [
    netSales,
    { label: 'Laba Sebelum Pajak', metric: data.kpi.profitBeforeTax, format: 'currency', accent: 'orange' },
    { label: 'Total Cash Cost', metric: data.kpi.cashCostTotal, format: 'currency', accent: 'amber' },
    { label: 'Cash Cost per Kg', metric: data.kpi.cashCostPerKg, format: 'currency', unit: '/kg', accent: 'orange' },
  ]
  const colors = { green: 'border-t-emerald-600', orange: 'border-t-orange-500', amber: 'border-t-amber-500' } as const
  const icons = [Coins01Icon, Analytics03Icon, Package01Icon, ScaleIcon]
  return items.map((item, index) => {
    const metric = item.metric
    const accent = colors[item.accent as keyof typeof colors]
    const isPbt = index === 1
    const value = metric.real == null ? isPbt ? 'Tidak tersedia' : '—' : item.format === 'currency' ? formatRupiahCompact(metric.real) : item.format === 'percent' ? formatPercent(metric.real) : formatNumberCompact(metric.real)
    const variance = metric.variance == null ? null : `${metric.variance > 0 ? '+' : ''}${formatRupiahCompact(metric.variance)}`
    const context = isPbt
      ? metric.real == null ? 'REAL belum tersedia untuk filter ini' : metric.rkap == null ? 'RKAP belum tersedia' : `Selisih vs RKAP: ${variance}`
      : 'note' in item && item.note ? item.note : metric.real == null ? 'Realisasi belum tersedia untuk filter ini' : metric.rkap == null ? 'Perbandingan RKAP belum tersedia' : metric.variance != null ? `Selisih vs RKAP: ${item.format === 'currency' ? formatRupiahCompact(metric.variance) : formatNumberCompact(metric.variance)}` : 'Realisasi pada konteks filter'
    const tooltip = isPbt ? [
      'Laba Sebelum Pajak',
      `Periode: ${financeRangeLabel(meta)}`,
      `Basis: ${meta?.analysisRange ? meta.analysisRange.startMonth === 1 ? 'YTD' : 'Rentang bulanan' : meta?.periodBasis === 'monthly' ? 'Bulanan' : 'YTD'}`,
      `REAL: ${formatRupiahFull(metric.real)}`,
      `RKAP: ${formatRupiahFull(metric.rkap)}`,
      `Selisih: ${variance == null ? '—' : `${metric.variance! > 0 ? '+' : ''}${formatRupiahFull(metric.variance)}`}`,
      'Sumber: EVA',
      ...(metric.real == null || metric.rkap == null ? ['Cakupan REAL/RKAP belum lengkap untuk perbandingan.'] : []),
    ].join('\n') : undefined
    return { id: item.label, label: item.label, value, unit: 'unit' in item ? item.unit : undefined, icon: icons[index], accent, iconColor: 'text-orange-500', iconStrokeWidth: 2, context, tooltip }
  })
}

function cashCostKpis(data: FinanceCashCostData): MetricCardItem[] {
  const items = [
    { label: 'Total Cash Cost', metric: data.kpi.totalCashCost, format: 'currency', accent: 'orange' },
    { label: 'Cash Cost per Kg', metric: data.kpi.cashCostPerKg, format: 'currency', unit: '/kg', accent: 'amber' },
    { label: 'Produksi Kering', metric: data.kpi.dryProductionKg, format: 'number', unit: 'kg', accent: 'green' },
    { label: 'HPP / Total Production Cost', metric: data.kpi.totalHpp, format: 'currency', accent: 'blue' },
  ]
  const colors = { orange: 'border-t-orange-500', amber: 'border-t-amber-500', green: 'border-t-emerald-600', blue: 'border-t-sky-600' } as const
  const icons = [Coins01Icon, Chart02Icon, Analytics03Icon, ScaleIcon]
  return items.map((item, index) => {
    const metric = item.metric
    const accent = colors[item.accent as keyof typeof colors]
    const value = metric.real == null ? '—' : item.format === 'currency' ? formatRupiahCompact(metric.real) : formatNumberCompact(metric.real)
    const context = metric.real == null ? 'Realisasi belum tersedia untuk filter ini' : metric.rkap == null ? 'Perbandingan RKAP belum tersedia' : metric.variance != null ? `Selisih vs RKAP: ${item.format === 'currency' ? formatRupiahCompact(metric.variance) : formatNumberCompact(metric.variance)}` : 'Realisasi pada konteks filter'
    return { id: item.label, label: item.label, value, unit: 'unit' in item ? item.unit : undefined, icon: icons[index], accent, iconColor: 'text-orange-500', iconStrokeWidth: 2, context }
  })
}

function profitLossKpis(data: FinanceSummaryData, meta?: FinancePeriodMeta): MetricCardItem[] {
  const metrics = new Map(data.profitLoss.comparison.map((row) => [row.id, row.metric]))
  const july = data.profitLoss.monthly.find((row) => row.month === 7)
  const items = [
    { id: 'pnl-net-sales', label: 'Penjualan Bersih', metric: metrics.get('net-sales'), icon: Coins01Icon, accent: 'border-t-orange-500', iconColor: 'text-orange-500' },
    { id: 'pnl-hpp', label: 'HPP', metric: metrics.get('hpp'), icon: Package01Icon, accent: 'border-t-violet-500', iconColor: 'text-orange-500' },
    { id: 'pnl-gross-profit', label: 'Laba Kotor', metric: metrics.get('gross-profit'), icon: Analytics03Icon, accent: 'border-t-emerald-600', iconColor: 'text-orange-500' },
    { id: 'pnl-operating-profit', label: 'Laba Operasional', metric: metrics.get('operating-profit'), icon: Chart02Icon, accent: 'border-t-sky-600', iconColor: 'text-orange-500' },
  ]
  return items.map((item) => {
    const metric = item.metric
    const id = item.id === 'pnl-net-sales' ? 'netSales' : item.id === 'pnl-gross-profit' ? 'grossProfit'
      : item.id === 'pnl-operating-profit' ? 'operatingProfit' : 'hpp'
    const coverage = july?.leadCoverage?.[id]
    const partialReal = metric?.real == null ? coverage?.partialAmount ?? null : null
    const realIncomplete = !!coverage && coverage.observed < coverage.expected
    const real = metric?.real != null ? `${formatRupiahCompact(metric.real)}${realIncomplete ? ' (parsial)' : ''}`
      : partialReal != null ? `${formatRupiahCompact(partialReal)} (parsial)` : 'Tidak tersedia'
    const comparison = metric?.variance == null ? 'REAL/RKAP belum sebanding' : `Selisih: ${formatRupiahCompact(metric.variance)}`
    return {
      id: item.id,
      label: item.label,
      value: real,
      icon: item.icon,
      accent: item.accent,
      iconColor: item.iconColor,
      iconStrokeWidth: 2,
      context: `${financeRangeLabel(meta)} · ${realIncomplete ? `${coverage!.observed}/${coverage!.expected} kebun-komoditas; ` : ''}${comparison}`,
      tooltip: `${item.label}\nPeriode: ${financeRangeLabel(meta)}\nREAL: ${partialReal != null ? `${formatRupiahFull(partialReal)} (parsial)` : `${formatRupiahFull(metric?.real ?? null)}${realIncomplete ? ' (parsial)' : ''}`}\nRKAP: ${formatRupiahFull(metric?.rkap ?? null)}${july?.leadBudgetCoverage?.[id] && (july.leadBudgetCoverage[id]!.observed < july.leadBudgetCoverage[id]!.expected || !july.leadBudgetCoverage[id]!.comparable) ? ' (parsial)' : ''}`,
    }
  })
}
</script>

<template>
  <div v-if="view.kind === 'summary'" class="space-y-5">
    <p v-for="warning in view.data.sourceWarnings.filter((item) => item.startsWith('LM13 '))" :key="warning" class="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">{{ warning }}</p>
    <MetricCardGrid :items="summaryKpis(view.data, view.meta)" ariaLabel="Finance Summary KPI" />
    <FncSummaryMonthlyPerformance :data="view.data" :meta="view.meta" :cost-data="view.costData" :marquee-estates="view.marqueeEstates" :marquee-error="view.marqueeError" />
    <FncSummaryMultiSeriesPieChart :data="view.data" :meta="view.meta" :cost-data="view.sunburstCostData" :cost-error="view.sunburstCostError" />
    <FncSummaryFinancialRatio :data="view.data" :meta="view.meta" />
    <FncSummaryCostDominance :data="view.costData" :meta="view.meta" />
  </div>
  <div v-else-if="view.kind === 'cash-cost'" class="space-y-5">
    <p v-for="warning in view.data.sourceWarnings ?? []" :key="warning" class="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">{{ warning }}</p>
    <MetricCardGrid :items="cashCostKpis(view.data)" ariaLabel="Finance Cash Cost KPI" />
    <FncCCCompositionChart :data="view.data" :year="view.year" :basis="view.basis" :analysis-label="financeRangeLabel(view.period)" />
    <FncCCVarianceChart :data="view.data" :basis="view.basis" :analysis-label="financeRangeLabel(view.period)" />
    <FncCCEstateBreakdown :data="view.data" :year="view.year" :basis="view.basis" :analysis-label="financeRangeLabel(view.period)" />
    <FncCCDetailTable :data="view.data" :period="view.period" />
  </div>
  <div v-else-if="view.kind === 'profit-loss' && view.data.profitLoss.effectivePeriod?.month === 7" class="space-y-5">
    <p class="text-xs font-semibold text-orange-700">Data efektif: Januari–Juli 2026 · Profit &amp; Loss memakai cut-off tetap meski filter global berbeda.</p>
    <MetricCardGrid :items="profitLossKpis(view.data, view.data.profitLoss.effectivePeriod)" ariaLabel="Finance Profit & Loss KPI" />
    <FncProfitComparison :data="view.data.profitLoss" :meta="view.data.profitLoss.effectivePeriod" />
    <FncProfitWaterfall :data="view.data.profitLoss" :meta="view.data.profitLoss.effectivePeriod" />
    <div class="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,43fr)_minmax(0,57fr)]">
      <FncProfitExpenseStructure :data="view.data.profitLoss" :meta="view.data.profitLoss.effectivePeriod" />
      <FncProfitProfitabilityMatrix :data="view.data.profitLoss" :meta="view.data.profitLoss.effectivePeriod" />
    </div>
    <FncProfitStatementTable :data="view.data.profitLoss" :meta="view.data.profitLoss.effectivePeriod" />
    <details v-if="profitCoverage.length" class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-950">
      <summary class="cursor-pointer font-bold">Catatan cakupan sumber</summary>
      <div class="mt-2 space-y-2">
        <p v-for="paragraph in profitCoverage" :key="paragraph.title"><strong>{{ paragraph.title }}.</strong> {{ paragraph.text }}</p>
      </div>
    </details>
  </div>
  <FinanceStatePanel v-else tone="maintenance" title="Data Profit & Loss Juli belum dimuat" description="Muat ulang server Finance untuk mengambil respons Juli YTD terbaru." />
</template>
