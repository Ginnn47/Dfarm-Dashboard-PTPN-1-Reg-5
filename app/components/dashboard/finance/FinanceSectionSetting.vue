<script setup lang="ts">
import { computed } from 'vue'
import type { FinanceCashCostData, FinanceEstateFinancialStripItem, FinancePeriodMeta, FinanceProfitLossData, FinanceSummaryData } from '../../../../shared/api/finance.ts'
import MetricCardGrid from '~/components/dashboard/reusable/MetricCardGrid.vue'
import type { MetricCardItem } from '~/components/dashboard/reusable/MetricCard.vue'
import { formatNumberCompact, formatPercent, formatRupiahCompact, formatRupiahFull } from '~/utils/formatters'
import { financeRangeLabel } from '~/utils/financeRangeLabel'
import { hasProfitabilityObservation, selectProfitabilityMatrixRows } from '~/utils/financeProfitabilityVisual'
import {
  ChartIncreaseIcon,
  ChartLineData02Icon,
  Coins01Icon,
  Invoice02Icon,
  Leaf01Icon,
  ProfitIcon,
  Wallet02Icon,
  WeightScale01Icon,
} from '@hugeicons/core-free-icons'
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
  const estateRows = selectProfitabilityMatrixRows(data.profitabilityMatrix, data.effectivePeriod)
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

const FINANCE_KPI_VISUALS = {
  'Penjualan Bersih': { icon: Coins01Icon, accent: 'border-t-emerald-600', iconColor: 'text-emerald-600' },
  'Laba Kotor': { icon: ChartIncreaseIcon, accent: 'border-t-teal-600', iconColor: 'text-teal-600' },
  'Laba Sebelum Pajak': { icon: ProfitIcon, accent: 'border-t-indigo-600', iconColor: 'text-indigo-600' },
  'Laba Operasional': { icon: ChartLineData02Icon, accent: 'border-t-blue-600', iconColor: 'text-blue-600' },
  'Total Cash Cost': { icon: Wallet02Icon, accent: 'border-t-rose-600', iconColor: 'text-rose-600' },
  'Cash Cost per Kg': { icon: WeightScale01Icon, accent: 'border-t-sky-600', iconColor: 'text-sky-600' },
  'Produksi Kering': { icon: Leaf01Icon, accent: 'border-t-emerald-600', iconColor: 'text-emerald-600' },
  'HPP / Total Production Cost': { icon: Invoice02Icon, accent: 'border-t-violet-600', iconColor: 'text-violet-600' },
  'HPP': { icon: Invoice02Icon, accent: 'border-t-violet-600', iconColor: 'text-violet-600' },
} as const

function kpiVisual(label: keyof typeof FINANCE_KPI_VISUALS) {
  return FINANCE_KPI_VISUALS[label]
}

function resolveSummaryEvaKpi(
  data: FinanceSummaryData,
  meta: FinancePeriodMeta | undefined,
  kind: 'netSales' | 'operatingProfit',
) {
  const requestedMonth = meta?.month ?? 12
  const year = meta?.year ?? data.profitLoss?.effectivePeriod?.year ?? 2026
  const direct = kind === 'netSales' ? data.kpi.netSales : data.kpi.operatingProfit

  // For cut-off July..December (months 7..12) or whenever direct REAL is unavailable,
  // align 1-to-1 with the Profit & Loss KPI (YTD Juli) so values never diverge.
  if (requestedMonth >= 7 || direct.real === null) {
    const pnlId = kind === 'netSales' ? 'net-sales' : 'operating-profit'
    const julyMetric = data.profitLoss?.comparison?.find((row) => row.id === pnlId)?.metric ?? null
    const julyRow = data.profitLoss?.monthly?.find((row) => row.month === 7)
    const coverage = julyRow?.leadCoverage?.[kind]
    const partialReal = julyMetric?.real == null ? coverage?.partialAmount ?? null : null
    const realIncomplete = !!coverage && coverage.observed < coverage.expected
    const effectiveReal = julyMetric?.real ?? partialReal

    if (effectiveReal !== null) {
      return {
        metric: {
          real: effectiveReal,
          rkap: julyMetric?.rkap ?? null,
          variance: julyMetric?.variance ?? null,
          achievementPercent: julyMetric?.achievementPercent ?? null,
          status: julyMetric?.status ?? ('partial' as const),
        },
        isPartial: realIncomplete || (julyMetric?.real == null && partialReal != null),
        fallbackMonthLabel: requestedMonth > 7 ? `YTD Juli ${year}` : null,
      }
    }
  }

  return { metric: direct, isPartial: false, fallbackMonthLabel: null as string | null }
}

function summaryKpis(data: FinanceSummaryData, meta?: FinancePeriodMeta): MetricCardItem[] {
  const resolvedNetSales = resolveSummaryEvaKpi(data, meta, 'netSales')
  const resolvedOperatingProfit = resolveSummaryEvaKpi(data, meta, 'operatingProfit')

  const items = [
    {
      label: 'Penjualan Bersih' as const,
      metric: resolvedNetSales.metric,
      format: 'currency' as const,
      isPartial: resolvedNetSales.isPartial,
      fallbackMonthLabel: resolvedNetSales.fallbackMonthLabel,
    },
    {
      label: 'Laba Operasional' as const,
      metric: resolvedOperatingProfit.metric,
      format: 'currency' as const,
      isPartial: resolvedOperatingProfit.isPartial,
      fallbackMonthLabel: resolvedOperatingProfit.fallbackMonthLabel,
    },
    { label: 'Total Cash Cost' as const, metric: data.kpi.cashCostTotal, format: 'currency' as const, isPartial: false, fallbackMonthLabel: null },
    { label: 'Cash Cost per Kg' as const, metric: data.kpi.cashCostPerKg, format: 'currency' as const, unit: '/kg', isPartial: false, fallbackMonthLabel: null },
  ]
  return items.map((item) => {
    const metric = item.metric
    const visual = kpiVisual(item.label)
    const isEvaFallbackMetric = item.label === 'Penjualan Bersih' || item.label === 'Laba Operasional'
    const formattedValue = metric.real == null ? '—' : item.format === 'currency' ? formatRupiahCompact(metric.real) : formatNumberCompact(metric.real)
    const value = metric.real != null && item.isPartial ? `${formattedValue} (parsial)` : formattedValue
    const variance = metric.variance == null ? null : `${metric.variance > 0 ? '+' : ''}${formatRupiahCompact(metric.variance)}`
    const varianceText = variance != null ? `Selisih vs RKAP: ${variance}` : 'REAL/RKAP belum sebanding'
    const context = item.fallbackMonthLabel
      ? `Cut-off terbaru: ${item.fallbackMonthLabel} · ${varianceText}`
      : metric.real == null
        ? 'Realisasi belum tersedia untuk filter ini'
        : metric.rkap == null
          ? 'Perbandingan RKAP belum tersedia'
          : variance != null
            ? varianceText
            : 'Realisasi pada konteks filter'
    const tooltip = isEvaFallbackMetric ? [
      item.label,
      item.fallbackMonthLabel
        ? `Periode tampil: ${item.fallbackMonthLabel} (cut-off ${financeRangeLabel(meta)} belum tersedia)`
        : `Periode: ${financeRangeLabel(meta)}`,
      `REAL: ${formatRupiahFull(metric.real)}${item.isPartial ? ' (parsial)' : ''}`,
      `RKAP: ${formatRupiahFull(metric.rkap)}`,
      `Selisih: ${variance == null ? '—' : `${metric.variance! > 0 ? '+' : ''}${formatRupiahFull(metric.variance)}`}`,
      'Sumber: EVA (sama dengan Profit & Loss)',
    ].join('\n') : undefined
    return { id: item.label, label: item.label, value, unit: 'unit' in item ? item.unit : undefined, icon: visual.icon, accent: visual.accent, iconColor: visual.iconColor, iconStrokeWidth: 2, context, tooltip }
  })
}

function cashCostKpis(data: FinanceCashCostData): MetricCardItem[] {
  const items = [
    { label: 'Total Cash Cost' as const, metric: data.kpi.totalCashCost, format: 'currency' as const },
    { label: 'Cash Cost per Kg' as const, metric: data.kpi.cashCostPerKg, format: 'currency' as const, unit: '/kg' },
    { label: 'Produksi Kering' as const, metric: data.kpi.dryProductionKg, format: 'number' as const, unit: 'kg' },
    { label: 'HPP / Total Production Cost' as const, metric: data.kpi.totalHpp, format: 'currency' as const },
  ]
  return items.map((item) => {
    const metric = item.metric
    const visual = kpiVisual(item.label)
    const value = metric.real == null ? '—' : item.format === 'currency' ? formatRupiahCompact(metric.real) : formatNumberCompact(metric.real)
    const context = metric.real == null ? 'Realisasi belum tersedia untuk filter ini' : metric.rkap == null ? 'Perbandingan RKAP belum tersedia' : metric.variance != null ? `Selisih vs RKAP: ${item.format === 'currency' ? formatRupiahCompact(metric.variance) : formatNumberCompact(metric.variance)}` : 'Realisasi pada konteks filter'
    return { id: item.label, label: item.label, value, unit: 'unit' in item ? item.unit : undefined, icon: visual.icon, accent: visual.accent, iconColor: visual.iconColor, iconStrokeWidth: 2, context }
  })
}

function profitLossKpis(data: FinanceSummaryData, meta?: FinancePeriodMeta): MetricCardItem[] {
  const metrics = new Map(data.profitLoss.comparison.map((row) => [row.id, row.metric]))
  const july = data.profitLoss.monthly.find((row) => row.month === 7)
  const items = [
    { id: 'pnl-net-sales', label: 'Penjualan Bersih' as const, metric: metrics.get('net-sales') },
    { id: 'pnl-hpp', label: 'HPP' as const, metric: metrics.get('hpp') },
    { id: 'pnl-gross-profit', label: 'Laba Kotor' as const, metric: metrics.get('gross-profit') },
    { id: 'pnl-operating-profit', label: 'Laba Operasional' as const, metric: metrics.get('operating-profit') },
  ]
  return items.map((item) => {
    const metric = item.metric
    const visual = kpiVisual(item.label)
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
      icon: visual.icon,
      accent: visual.accent,
      iconColor: visual.iconColor,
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
    <div role="note" class="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-xl border border-orange-200/80 bg-orange-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700">
      <span class="inline-flex items-center gap-1.5 font-bold text-orange-900"><span class="size-1.5 rounded-full bg-[#FF6900]" aria-hidden="true" />Data efektif: Januari–Juli 2026</span>
      <span class="text-slate-400" aria-hidden="true">·</span>
      <span>Profit &amp; Loss memakai cut-off tetap meski filter global berbeda.</span>
    </div>
    <MetricCardGrid :items="profitLossKpis(view.data, view.data.profitLoss.effectivePeriod)" ariaLabel="Finance Profit & Loss KPI" />
    <FncProfitComparison :data="view.data.profitLoss" :meta="view.data.profitLoss.effectivePeriod" />
    <FncProfitWaterfall :data="view.data.profitLoss" :meta="view.data.profitLoss.effectivePeriod" />
    <FncProfitExpenseStructure :data="view.data.profitLoss" :meta="view.data.profitLoss.effectivePeriod" />
    <FncProfitProfitabilityMatrix :data="view.data.profitLoss" :meta="view.data.profitLoss.effectivePeriod" />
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
