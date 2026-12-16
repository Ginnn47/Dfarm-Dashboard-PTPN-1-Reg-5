<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import VChart from 'vue-echarts'
import { FINANCE_MAX_CUTOFF_MONTH, type FinanceDataStatus, type FinanceMonthlyComparison, type FinancePeriodMeta, type FinanceSummaryData } from '../../../../shared/api/finance.ts'
import { formatNumberCompact } from '~/utils/formatters'

const props = defineProps<{
  data: FinanceSummaryData
  meta?: FinancePeriodMeta
  mode: 'profit' | 'cost'
}>()

const reducedMotion = ref(false)
let motionQuery: MediaQueryList | null = null
const onMotionChange = (event: MediaQueryListEvent) => { reducedMotion.value = event.matches }
onMounted(() => {
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  reducedMotion.value = motionQuery.matches
  motionQuery.addEventListener('change', onMotionChange)
})
onUnmounted(() => motionQuery?.removeEventListener('change', onMotionChange))

const MONTHLY_CHART_PALETTES = {
  upper: { real: '#D95C0F', rkap: '#A3CEA7' },
  lower: { real: '#246C4B', rkap: '#FBA365' },
} as const

const MONTH_NAMES = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const chartUpdateOptions = { replaceMerge: ['series', 'graphic'] }

type Trend = FinanceSummaryData['monthlyTrends'][number]
interface ChartSeries {
  name: string
  color: string
  values: Array<number | null>
}
interface MonthlyChart {
  title: string
  unit: 'Rp juta' | 'Rp/kg'
  divisor: number
  basis: 'cumulative' | 'monthly'
  series: [ChartSeries, ChartSeries]
  statuses: FinanceDataStatus[]
  sourceWarnings?: string[][]
  rkapStatuses?: FinanceDataStatus[]
  comparisons: FinanceMonthlyComparison[]
}

const displayedTrends = computed(() => props.data.monthlyTrends.filter((item) => item.month >= 1 && item.month <= (props.meta?.analysisRange?.cutoffMonth ?? props.meta?.month ?? FINANCE_MAX_CUTOFF_MONTH) && item.month <= FINANCE_MAX_CUTOFF_MONTH))
const labels = computed(() => displayedTrends.value.map((item) => item.monthName.slice(0, 3)))
const unavailableActualMonths = computed(() => new Set(props.meta?.completeness.unavailableMonths || []))
const values = (pick: (item: Trend) => number | null, actual = false) =>
  displayedTrends.value.map((item) => actual && unavailableActualMonths.value.has(item.month) ? null : pick(item))
const profitValues = (pick: (item: Trend) => number | null) =>
  displayedTrends.value.map((item) => item.month <= (props.meta?.month ?? FINANCE_MAX_CUTOFF_MONTH) ? pick(item) : null)

const charts = computed<MonthlyChart[]>(() => props.mode === 'profit' ? [
  {
    title: 'Laba Kotor (REAL vs RKAP)', unit: 'Rp juta', divisor: 1_000_000, basis: 'cumulative',
    series: [
      { name: 'Laba Kotor REAL', color: MONTHLY_CHART_PALETTES.upper.real, values: profitValues((item) => item.grossProfitReal) },
      { name: 'Laba Kotor RKAP', color: MONTHLY_CHART_PALETTES.upper.rkap, values: profitValues((item) => item.grossProfitRkap) },
    ],
    statuses: displayedTrends.value.map((item) => item.grossProfitStatus ?? item.profitStatus),
    sourceWarnings: displayedTrends.value.map((item) => item.profitSourceWarnings),
    rkapStatuses: displayedTrends.value.map((item) => item.grossProfitRkapStatus),
    comparisons: displayedTrends.value.map((item) => item.grossProfitComparison),
  },
  {
    title: 'Laba Sebelum Pajak (REAL vs RKAP)', unit: 'Rp juta', divisor: 1_000_000, basis: 'cumulative',
    series: [
      { name: 'Laba Sebelum Pajak REAL', color: MONTHLY_CHART_PALETTES.lower.real, values: profitValues((item) => item.profitBeforeTaxReal) },
      { name: 'Laba Sebelum Pajak RKAP', color: MONTHLY_CHART_PALETTES.lower.rkap, values: profitValues((item) => item.profitBeforeTaxRkap) },
    ],
    statuses: displayedTrends.value.map((item) => item.profitStatus),
    rkapStatuses: displayedTrends.value.map((item) => item.profitBeforeTaxRkapStatus),
    comparisons: displayedTrends.value.map((item) => item.profitBeforeTaxComparison),
  },
] : [
  {
    title: 'Total Cash Cost (REAL vs RKAP)', unit: 'Rp juta', divisor: 1_000_000, basis: 'monthly',
    series: [
      { name: 'Cash Cost REAL', color: MONTHLY_CHART_PALETTES.upper.real, values: values((item) => item.cashCostTotal, true) },
      { name: 'Cash Cost RKAP', color: MONTHLY_CHART_PALETTES.upper.rkap, values: values((item) => item.cashCostRkap) },
    ],
    statuses: displayedTrends.value.map((item) => item.status),
    comparisons: displayedTrends.value.map((item) => item.cashCostComparison),
  },
  {
    title: 'Cash Cost/kg (REAL vs RKAP)', unit: 'Rp/kg', divisor: 1, basis: 'monthly',
    series: [
      { name: 'Cash Cost/kg REAL', color: MONTHLY_CHART_PALETTES.lower.real, values: values((item) => item.cashCostPerKg, true) },
      { name: 'Cash Cost/kg RKAP', color: MONTHLY_CHART_PALETTES.lower.rkap, values: values((item) => item.cashCostPerKgRkap) },
    ],
    statuses: displayedTrends.value.map((item) => item.status),
    comparisons: displayedTrends.value.map((item) => item.cashCostPerKgComparison),
  },
])

function formatChartValue(value: number | null, unit: MonthlyChart['unit'], signed = false): string {
  if (value === null || !Number.isFinite(value)) return '—'
  const sign = value < 0 ? '−' : signed && value > 0 ? '+' : ''
  const amount = Math.abs(value).toLocaleString('id-ID', { maximumFractionDigits: 2 })
  return `${sign}Rp ${amount}${unit === 'Rp/kg' ? '/kg' : ' juta'}`
}

function escapeHtml(value: string): string {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
  return value.replace(/[&<>"']/g, (char) => entities[char] ?? char)
}

function tooltipRow(label: string, value: string, markerColor?: string, valueColor = '#334155', strong = false): string {
  const marker = markerColor
    ? `<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${markerColor};margin-right:6px"></span>` : ''
  return `<div style="display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;gap:12px;margin-top:5px"><span style="color:#64748b;white-space:nowrap">${marker}${escapeHtml(label)}</span><span style="color:${valueColor};font-weight:${strong ? 700 : 600};text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums">${escapeHtml(value)}</span></div>`
}

function chartOption(chart: MonthlyChart) {
  const plotSeries = chart.series.map((item) => item.values.map((value) => value == null || !Number.isFinite(value) ? null : value / chart.divisor))
  const hasData = plotSeries.some((series) => series.some((value) => value !== null))
  return {
    animation: !reducedMotion.value,
    animationDuration: reducedMotion.value ? 0 : 450,
    animationDurationUpdate: reducedMotion.value ? 0 : 350,
    animationEasing: 'cubicOut' as const,
    animationEasingUpdate: 'cubicOut' as const,
    grid: { left: 8, right: 12, top: 8, bottom: 47, outerBoundsMode: 'same' as const, outerBoundsContain: 'axisLabel' as const },
    tooltip: {
      trigger: 'axis' as const, axisPointer: { type: 'shadow' as const }, confine: true,
      padding: 0, backgroundColor: '#fff', borderColor: '#e2e8f0', borderWidth: 1,
      extraCssText: 'max-width:min(340px, calc(100vw - 24px));border-radius:8px;box-shadow:0 4px 12px rgba(15,23,42,.08)',
      formatter: (params: Array<{ dataIndex: number }>) => {
        const index = params[0]?.dataIndex ?? -1
        const trend = displayedTrends.value[index]
        if (!trend) return ''
        const comparison = chart.comparisons[index]
        const rkapStatus = chart.rkapStatuses?.[index]
        const partial = rkapStatus === 'partial'
        const realValue = plotSeries[0]?.[index] ?? null
        const rkapValue = plotSeries[1]?.[index] ?? null
        const comparable = comparison?.basis === 'matched'
          ? comparison.matchedReal !== null && rkapValue !== null
          : realValue !== null && rkapValue !== null
        const variance = comparable && comparison?.variance !== null && comparison?.variance !== undefined
          ? comparison.variance / chart.divisor : null
        const varianceColor = comparable && comparison?.favorability === 'favorable' ? '#16845B'
          : comparable && comparison?.favorability === 'unfavorable' ? '#B42318' : '#475569'
        const achievement = !comparable || comparison?.achievementPercent === null || comparison?.achievementPercent === undefined
          ? '—' : `${comparison.achievementPercent.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`
        const heading = `${MONTH_NAMES[trend.month - 1] ?? trend.monthName} ${props.meta?.year ?? ''}`
        const rows = [
          tooltipRow('REAL', formatChartValue(realValue, chart.unit), chart.series[0].color, '#0f172a', true),
          tooltipRow('RKAP', `${formatChartValue(rkapValue, chart.unit)}${partial ? ' · Parsial' : ''}`, chart.series[1].color),
        ]
        if (partial && comparison?.basis === 'matched' && comparison.matchedReal !== null) {
          rows.push(tooltipRow('REAL pembanding', formatChartValue(comparison.matchedReal / chart.divisor, chart.unit)))
        }
        rows.push(tooltipRow('Variance', formatChartValue(variance, chart.unit, true), undefined, varianceColor))
        rows.push(tooltipRow('Achievement', achievement))
        const note = chart.sourceWarnings?.[index]?.[0] ?? (partial
          ? comparison?.basis === 'matched' ? 'Perbandingan cakupan sepadan' : 'RKAP parsial · perbandingan belum tersedia'
          : chart.statuses[index] === 'partial' ? 'Data periode parsial' : '')
        return `<div style="width:268px;max-width:calc(100vw - 48px);padding:10px 12px;font:11px/1.35 system-ui,sans-serif;color:#334155"><div style="display:flex;justify-content:space-between;gap:12px;align-items:baseline"><strong style="font-size:12px;color:#0f172a">${escapeHtml(heading.trim())}</strong><span style="font-size:10px;font-weight:700;color:#64748b">${chart.basis === 'cumulative' ? 'YTD' : 'Bulanan'}</span></div><div style="border-top:1px solid #e2e8f0;margin-top:7px;padding-top:2px">${rows.join('')}</div>${note ? `<div style="border-top:1px solid #e2e8f0;margin-top:8px;padding-top:6px;color:#9a6700;font-size:10px">${escapeHtml(note)}</div>` : ''}</div>`
      },
    },
    legend: { left: 'center', bottom: 0, itemWidth: 11, itemHeight: 11, itemGap: 14, textStyle: { color: '#475569', fontSize: 10, fontWeight: 700 } },
    xAxis: { type: 'category' as const, data: labels.value, axisLine: { lineStyle: { color: '#d9e0e8' } }, axisTick: { show: false }, axisLabel: { color: '#64748b', fontSize: 10 } },
    yAxis: { type: 'value' as const, min: (extent: { min: number }) => Math.min(0, extent.min), max: (extent: { max: number }) => Math.max(0, extent.max), axisLabel: { color: '#64748b', fontSize: 10, formatter: (value: number) => formatNumberCompact(value, 1) }, splitLine: { lineStyle: { color: '#edf1f5' } } },
    graphic: hasData ? [] : [{ id: 'empty-state', type: 'text', left: 'center', top: 'middle', style: { text: 'Data belum tersedia', fill: '#94a3b8', fontSize: 12, fontWeight: 600 } }],
    series: chart.series.map((item, index) => ({
      id: `finance-monthly-${index}`, name: item.name, type: 'bar' as const, data: plotSeries[index], barMaxWidth: 20, barGap: '15%',
      itemStyle: { color: item.color, borderRadius: [3, 3, 0, 0] }, emphasis: { focus: 'series', itemStyle: { color: item.color } },
    })),
  }
}

const chartOptions = computed(() => charts.value.map(chartOption))
</script>

<template>
  <div class="finance-monthly-charts grid h-[600px] min-w-0 grid-rows-2 gap-4 lg:h-full">
    <div v-for="(chart, index) in charts" :key="index" class="flex min-h-0 min-w-0 flex-col">
      <div class="flex min-h-12 shrink-0 flex-col items-end justify-center pr-3 text-right">
        <h3 class="max-w-full text-xs font-extrabold leading-tight text-slate-800 sm:text-sm">{{ chart.title }}</h3>
        <span class="mt-0.5 text-[10px] font-semibold text-slate-500">{{ chart.unit }} · {{ chart.basis === 'cumulative' ? 'YTD' : 'Bulanan' }}</span>
        <span v-if="chart.statuses.includes('partial') || chart.rkapStatuses?.includes('partial')" class="text-[10px] font-semibold text-amber-700">{{ chart.sourceWarnings?.some((warnings) => warnings.length) ? 'Sebagian periode perlu verifikasi' : 'Sebagian bulan belum lengkap' }}</span>
      </div>
      <VChart :option="chartOptions[index]" :update-options="chartUpdateOptions" autoresize class="min-h-0 w-full flex-1" />
    </div>
  </div>
</template>
