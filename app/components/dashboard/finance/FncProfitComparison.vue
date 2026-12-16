<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import VChart from 'vue-echarts'
import { HugeiconsIcon } from '@hugeicons/vue'
import { JusticeScale01Icon} from '@hugeicons/core-free-icons'
import type {
  FinancePeriodMeta,
  FinanceProfitLossComparisonValue,
  FinanceProfitLossData,
  FinanceProfitLossMetricId,
  FinanceProfitLossMonthlyMetric,
} from '../../../../shared/api/finance.ts'
import { financeRangeLabel } from '~/utils/financeRangeLabel'
import { buildProfitComparisonFills } from '~/utils/financeProfitComparisonArea'

type MetricDefinition = {
  id: FinanceProfitLossMetricId
  title: string
}

const METRICS: MetricDefinition[] = [
  { id: 'netSales', title: 'Penjualan Bersih' },
  { id: 'hpp', title: 'Harga Pokok Penjualan (HPP)' },
  { id: 'grossProfit', title: 'Laba Kotor' },
  { id: 'operatingProfit', title: 'Laba Operasional' },
]

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const REAL_COLOR = '#FF6900'
const RKAP_COLOR = '#159653'
const EMPTY_VALUE: FinanceProfitLossComparisonValue = {
  real: null,
  rkap: null,
  variance: null,
  achievementPercent: null,
  variancePercent: null,
  status: 'unavailable',
}

const props = defineProps<{ data: FinanceProfitLossData; meta?: FinancePeriodMeta }>()
const host = ref<HTMLElement | null>(null)
const hostWidth = ref(0)
const mounted = ref(false)
const selectedMetricId = ref<FinanceProfitLossMetricId>('grossProfit')
const pinnedMonth = ref<number | null>(null)
const hoverPreview = ref<{ metricId: FinanceProfitLossMetricId; month: number } | null>(null)
const reducedMotion = ref(false)
const tracksRevealed = ref(false)
let observer: ResizeObserver | null = null
let motionQuery: MediaQueryList | null = null
let trackFrameA = 0
let trackFrameB = 0

const displayedRows = computed<FinanceProfitLossMonthlyMetric[]>(() => {
  const cutoff = props.meta?.month ?? 12
  const start = Math.max(1, props.meta?.analysisRange?.startMonth ?? 1)
  const end = Math.min(cutoff, props.meta?.analysisRange?.endMonth ?? cutoff)
  return (props.data.monthly ?? [])
    .filter((row) => row.month >= start && row.month <= end)
    .sort((left, right) => left.month - right.month)
})

const defaultMonth = computed(() => displayedRows.value.at(-1)?.month ?? null)
const displayedSelection = computed(() => hoverPreview.value ?? {
  metricId: selectedMetricId.value,
  month: pinnedMonth.value ?? defaultMonth.value,
})
const activeMetricId = computed(() => displayedSelection.value.metricId)
const selectedRow = computed(() => displayedRows.value.find((row) => row.month === displayedSelection.value.month) ?? null)
const selectedMetric = computed(() => METRICS.find((metric) => metric.id === activeMetricId.value) ?? METRICS[2]!)
const chartHeight = computed(() => hostWidth.value < 690 ? '320px' : '100%')

watch(() => displayedRows.value.map((row) => row.month).join(','), () => {
  const months = new Set(displayedRows.value.map((row) => row.month))
  if (pinnedMonth.value !== null && !months.has(pinnedMonth.value)) pinnedMonth.value = null
  hoverPreview.value = null
})

function focusedMonth(id: FinanceProfitLossMetricId): number | undefined {
  return selectedMetricId.value === id ? pinnedMonth.value ?? defaultMonth.value ?? undefined : undefined
}

function pointMonth(params: any): number | null {
  if (params?.componentType !== 'series' || !String(params?.seriesId ?? '').endsWith('-line')) return null
  const month = displayedRows.value[Number(params.dataIndex)]?.month
  return month ?? null
}

function pinPoint(id: FinanceProfitLossMetricId, params: any) {
  const month = pointMonth(params)
  if (month !== null) {
    selectedMetricId.value = id
    pinnedMonth.value = month
    hoverPreview.value = null
  }
}

function previewPoint(id: FinanceProfitLossMetricId, params: any) {
  const month = pointMonth(params)
  if (month !== null && (hoverPreview.value?.metricId !== id || hoverPreview.value.month !== month)) {
    hoverPreview.value = { metricId: id, month }
  }
}

function clearPreview() {
  hoverPreview.value = null
}

function valueAt(row: FinanceProfitLossMonthlyMetric, id: FinanceProfitLossMetricId, scope: 'monthlyValues' | 'summaryValues') {
  return row[scope]?.[id] ?? EMPTY_VALUE
}

function finite(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value)
}

function formatBillions(value: number | null): string {
  if (!finite(value)) return '-'
  return (value / 1_000_000_000).toLocaleString('id-ID', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })
}

function formatAmount(value: number | null): string {
  return finite(value) ? `Rp ${formatBillions(value)} M` : 'Tidak tersedia'
}

function panelAmount(id: FinanceProfitLossMetricId, side: 'real' | 'rkap'): string {
  const row = selectedRow.value
  if (!row) return 'Tidak tersedia'
  const value = valueAt(row, id, 'summaryValues')[side]
  if (finite(value)) {
    const coverage = side === 'real' ? row.leadCoverage?.[id] : row.leadBudgetCoverage?.[id]
    const incomplete = coverage && (coverage.observed < coverage.expected
      || (side === 'rkap' && row.leadBudgetCoverage?.[id]?.comparable === false))
    return `${formatAmount(value)}${incomplete ? ' · parsial' : ''}`
  }
  if (side === 'real') {
    const amount = row.leadCoverage?.[id]?.partialAmount
    return finite(amount) ? `${formatAmount(amount)} · parsial` : 'Tidak tersedia'
  }
  const amount = row.leadBudgetCoverage?.[id]?.observedAmount
  return finite(amount) ? `${formatAmount(amount)} · REKAP teramati` : 'Tidak tersedia'
}

function formatSignedAmount(value: number | null): string {
  if (!finite(value)) return '—'
  return `${value > 0 ? '+' : ''}Rp ${formatBillions(value)} M`
}

function formatPercent(value: number | null): string {
  if (!finite(value)) return '—'
  return `${value > 0 ? '+' : ''}${value.toLocaleString('id-ID', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`
}

function formatAchievement(value: number | null): string {
  if (!finite(value)) return '—'
  return `${value.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
}

const periodSubtitle = computed(() => {
  const row = selectedRow.value
  if (!row) return financeRangeLabel(props.meta)
  return `YTD Januari–${row.monthName} ${props.meta?.year ?? ''}`
})

function hasMonthlyValues(id: FinanceProfitLossMetricId): boolean {
  return displayedRows.value.some((row) => {
    const metric = valueAt(row, id, 'summaryValues')
    return finite(metric.real) || finite(metric.rkap)
  })
}

function chartTooltip(definition: MetricDefinition, row: FinanceProfitLossMonthlyMetric): string {
  const metric = valueAt(row, definition.id, 'summaryValues')
  const realCoverage = row.leadCoverage?.[definition.id]
  const budgetCoverage = row.leadBudgetCoverage?.[definition.id]
  const status = metric.status === 'partial' ? 'Nilai teramati' : metric.status === 'complete' ? 'Lengkap' : 'Tidak tersedia'
  return `<div style="min-width:175px;font-size:11px;line-height:1.65">
    <strong style="color:#0f172a">${definition.title} - ${row.monthName} ${props.meta?.year ?? ''} · YTD</strong>
    <div>REAL: <b style="color:${REAL_COLOR}">${formatAmount(metric.real ?? realCoverage?.partialAmount ?? null)}</b></div>
    <div>RKAP: <b style="color:${RKAP_COLOR}">${formatAmount(metric.rkap ?? budgetCoverage?.observedAmount ?? null)}</b></div>
    <div>Selisih: <b>${formatSignedAmount(metric.variance)}</b></div>
    <div>${definition.id === 'hpp' ? 'Serapan' : 'Capaian'}: <b>${formatAchievement(metric.achievementPercent)}</b></div>
    <div style="color:#64748b">Status: ${status}</div>
  </div>`
}

function chartOption(definition: MetricDefinition) {
  const rows = displayedRows.value
  const values = rows.flatMap((row) => {
    const metric = valueAt(row, definition.id, 'summaryValues')
    return [metric.real, metric.rkap].filter(finite).map((value) => value / 1_000_000_000)
  })
  const minimum = Math.min(0, ...values)
  const maximum = Math.max(0, ...values)
  const spread = Math.max(maximum - minimum, Math.abs(maximum), Math.abs(minimum), 0.1)
  const padding = spread * 0.12
  const dataFor = (side: 'real' | 'rkap') => rows.map((row) => {
    const value = valueAt(row, definition.id, 'summaryValues')[side]
    return finite(value) ? value / 1_000_000_000 : null
  })
  const realData = dataFor('real')
  const rkapData = dataFor('rkap')
  const comparisonFills = definition.id === 'operatingProfit' ? [] : buildProfitComparisonFills(realData, rkapData)
  const focused = focusedMonth(definition.id)
  const labeledData = (side: 'real' | 'rkap', data: Array<number | null>) => data.map((value, index) => {
    if (value === null) return null
    const row = rows[index]!
    const sourceAmount = valueAt(row, definition.id, 'summaryValues')[side]
    const atEdge = index === 0 ? 'left' : index === rows.length - 1 ? 'right' : 'center'
    return {
      value,
      symbolSize: row.month === focused ? (side === 'real' ? 11 : 10) : undefined,
      label: {
        show: row.month === focused,
        formatter: `${side.toUpperCase()} ${formatAmount(sourceAmount)}`,
        position: side === 'real' ? 'top' : 'bottom',
        align: atEdge,
        distance: 7,
        color: side === 'real' ? '#9a3412' : '#166534',
        fontSize: 10,
        fontWeight: 700,
        backgroundColor: 'rgba(255,255,255,.94)',
        borderRadius: 5,
        padding: [3, 4],
      },
    }
  })
  const fillSeries = {
    id: `${definition.id}-comparison-fills`,
    name: 'Area REAL–RKAP',
    type: 'custom',
    coordinateSystem: 'cartesian2d',
    silent: true,
    tooltip: { show: false },
    data: comparisonFills,
    animation: !reducedMotion.value,
    animationDuration: reducedMotion.value ? 0 : 680,
    animationEasing: 'cubicOut',
    animationDelay: (index: number) => reducedMotion.value ? 0 : 180 + index * 45,
    animationDurationUpdate: reducedMotion.value ? 0 : 480,
    animationEasingUpdate: 'cubicInOut',
    renderItem: (_params: unknown, api: any) => ({
      type: 'polygon',
      transition: ['shape', 'style'],
      enterFrom: { style: { opacity: 0 } },
      shape: { points: [
        api.coord([api.value(0), api.value(2)]),
        api.coord([api.value(1), api.value(3)]),
        api.coord([api.value(1), api.value(5)]),
        api.coord([api.value(0), api.value(4)]),
      ] },
      style: { fill: [
        'rgba(255, 105, 0, .18)',
        'rgba(21, 150, 83, .18)',
        'rgba(255, 105, 0, .38)',
        'rgba(21, 150, 83, .38)',
      ][api.value(6)], stroke: 'none', opacity: 1 },
    }),
    z: 1,
  }

  return {
    animation: !reducedMotion.value,
    animationDuration: reducedMotion.value ? 0 : 850,
    animationEasing: 'cubicOut',
    animationDurationUpdate: reducedMotion.value ? 0 : 520,
    animationEasingUpdate: 'cubicInOut',
    grid: { left: 42, right: 18, top: 18, bottom: 34, containLabel: true },
    tooltip: {
      trigger: 'axis',
      confine: true,
      triggerOn: 'mousemove|click',
      axisPointer: { type: 'line', lineStyle: { color: '#94a3b8', type: 'dashed' } },
      backgroundColor: '#fff',
      borderColor: '#e2e8f0',
      borderWidth: 1,
      extraCssText: 'border-radius:10px;box-shadow:0 8px 24px rgba(15,23,42,.14);',
      formatter: (items: any[]) => {
        const month = items?.[0]?.axisValue
        const row = rows.find((candidate) => candidate.monthName === month)
        return row ? chartTooltip(definition, row) : ''
      },
    },
    xAxis: {
      type: 'category',
      data: rows.map((row) => row.monthName),
      boundaryGap: false,
      axisTick: { show: false },
      axisLine: { lineStyle: { color: '#cbd5e1' } },
      axisLabel: { color: '#475569', fontSize: 11, interval: rows.length > 8 ? 1 : 0, formatter: (value: string) => MONTHS[rows.find((row) => row.monthName === value)?.month! - 1] ?? value },
    },
    yAxis: {
      type: 'value',
      min: minimum - padding,
      max: maximum + padding,
      axisLabel: {
        color: '#64748b',
        fontSize: 10,
        formatter: (value: number) => value.toLocaleString('id-ID', { maximumFractionDigits: 1 }),
      },
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: '#e2e8f0', type: 'dashed' } },
    },
    series: [
      ...(definition.id === 'operatingProfit' ? [] : [fillSeries]),
      {
        id: `${definition.id}-real-line`,
        name: 'REAL',
        type: 'line',
        data: labeledData('real', realData),
        smooth: false,
        connectNulls: false,
        symbol: 'circle',
        symbolSize: 8,
        emphasis: { scale: 1.45, itemStyle: { borderWidth: 2.5 } },
        animationDuration: reducedMotion.value ? 0 : 850,
        animationEasing: 'cubicOut',
        lineStyle: { color: REAL_COLOR, width: 2.7 },
        itemStyle: { color: '#fff', borderColor: REAL_COLOR, borderWidth: 2 },
        ...(definition.id === 'operatingProfit' ? { areaStyle: { color: 'rgba(255, 105, 0, .10)', origin: 'auto' } } : {}),
        markLine: {
          silent: true,
          symbol: 'none',
          label: { show: false },
          lineStyle: { color: '#64748b', width: 1.2, type: 'solid' },
          data: [{ yAxis: 0 }],
        },
        z: 4,
      },
      {
        id: `${definition.id}-rkap-line`,
        name: 'RKAP',
        type: 'line',
        data: labeledData('rkap', rkapData),
        smooth: false,
        connectNulls: false,
        symbol: 'circle',
        symbolSize: 7,
        emphasis: { scale: 1.5, itemStyle: { borderWidth: 2.5 } },
        animationDuration: reducedMotion.value ? 0 : 850,
        animationDelay: reducedMotion.value ? 0 : 120,
        animationEasing: 'cubicOut',
        lineStyle: { color: RKAP_COLOR, width: 2.8, type: 'dashed' },
        itemStyle: { color: RKAP_COLOR, borderColor: '#fff', borderWidth: 1.8 },
        ...(definition.id === 'operatingProfit' ? { areaStyle: { color: 'rgba(21, 150, 83, .08)', origin: 'auto' } } : {}),
        z: 5,
      },
    ],
  }
}

// Hover changes only the center panel. The four chart options keep their
// identity until source data or the pinned marker changes.
const chartOptions = computed(() => Object.fromEntries(
  METRICS.map((definition) => [definition.id, chartOption(definition)]),
) as Record<FinanceProfitLossMetricId, ReturnType<typeof chartOption>>)

function selectMetric(id: FinanceProfitLossMetricId) {
  selectedMetricId.value = id
  hoverPreview.value = null
}
function setPresentationMetric(index: number | null) {
  const metric = METRICS[index ?? 0]
  if (metric) selectMetric(metric.id)
}
defineExpose({ setPresentationMetric })

function selectedComparison(id: FinanceProfitLossMetricId): FinanceProfitLossComparisonValue {
  if (!selectedRow.value) return EMPTY_VALUE
  return valueAt(selectedRow.value, id, 'summaryValues')
}

function observedAmount(id: FinanceProfitLossMetricId, side: 'real' | 'rkap'): number | null {
  const metric = selectedComparison(id)
  if (finite(metric[side])) return metric[side]
  const row = selectedRow.value
  const observed = side === 'real' ? row?.leadCoverage?.[id]?.partialAmount : row?.leadBudgetCoverage?.[id]?.observedAmount
  return finite(observed) ? observed : null
}

function cardAmount(id: FinanceProfitLossMetricId, side: 'real' | 'rkap'): string {
  const value = observedAmount(id, side)
  return value === null ? '—' : formatAmount(value)
}

function comparisonTrackState(metric: FinanceProfitLossComparisonValue) {
  const real = metric.real
  const rkap = metric.rkap
  const comparable = finite(real) && finite(rkap) && rkap > 0 && finite(metric.variancePercent)
  if (!comparable) return {
    comparable: false,
    realStyle: { display: 'none' },
    targetStyle: { display: 'none' },
    zeroStyle: { display: 'none' },
  }
  const minimum = Math.min(0, real, rkap)
  const maximum = Math.max(0, real, rkap)
  const span = maximum - minimum || 1
  const percent = (value: number) => (value - minimum) / span * 100
  const zero = percent(0)
  const actual = percent(real)
  const revealed = tracksRevealed.value || reducedMotion.value
  return {
    comparable: true,
    realStyle: {
      backgroundColor: REAL_COLOR,
      left: `${revealed ? Math.min(zero, actual) : zero}%`,
      width: `${revealed ? Math.abs(actual - zero) : 0}%`,
    },
    targetStyle: {
      backgroundColor: RKAP_COLOR,
      left: `${revealed ? percent(rkap) : zero}%`,
      opacity: revealed ? '1' : '0',
    },
    zeroStyle: minimum < 0 ? { left: `${zero}%` } : { display: 'none' },
  }
}

function selectedTrackState(id: FinanceProfitLossMetricId) {
  return comparisonTrackState(selectedComparison(id))
}

function selectedTrackLabel(id: FinanceProfitLossMetricId): string {
  const metric = selectedComparison(id)
  if (finite(metric.variancePercent)) return metric.status === 'partial' ? 'Perbandingan nilai teramati' : 'REAL dan RKAP pada skala yang sama'
  return finite(metric.real) || finite(metric.rkap) ? 'Rasio belum tersedia' : 'Data belum tersedia'
}

function varianceTone(id: FinanceProfitLossMetricId): string {
  const variance = selectedComparison(id).variancePercent
  if (!finite(variance)) return 'is-neutral'
  if (id === 'hpp') return variance > 0 ? 'is-adverse' : 'is-neutral'
  return variance > 0 ? 'is-favorable' : variance < 0 ? 'is-adverse' : 'is-neutral'
}

function cardTooltip(id: FinanceProfitLossMetricId): string {
  const metric = selectedComparison(id)
  const title = METRICS.find((item) => item.id === id)?.title ?? id
  const definition = id === 'hpp' ? 'Beban Pokok Penjualan; lebih tinggi dari RKAP berarti belanja di atas target, bukan laba lebih baik.'
    : id === 'netSales' ? 'Pendapatan dari Penjualan Bersih.'
      : id === 'grossProfit' ? 'Laba Kotor setelah Harga Pokok Penjualan.' : 'Laba dari kegiatan operasional.'
  return [title, definition, periodSubtitle.value,
    `REAL: ${cardAmount(id, 'real')}`, `RKAP: ${cardAmount(id, 'rkap')}`,
    `Selisih = REAL − RKAP: ${formatSignedAmount(metric.variance)}`,
    `Deviasi = (REAL − RKAP) ÷ RKAP: ${formatPercent(metric.variancePercent)}`,
    `Status: ${metric.status === 'partial' ? 'nilai teramati' : metric.status === 'complete' ? 'lengkap' : 'tidak tersedia'}`,
  ].join('\n')
}

function handleMotionChange(event: MediaQueryListEvent) {
  reducedMotion.value = event.matches
}

const donutMetric = computed(() => selectedComparison(activeMetricId.value))
const donutAchievement = computed(() => {
  const metric = donutMetric.value
  return finite(metric.achievementPercent) && finite(metric.real) && metric.real >= 0
    && finite(metric.rkap) && metric.rkap > 0 && finite(metric.variancePercent)
    ? metric.achievementPercent : null
})
const donutUnavailableReason = computed(() => {
  const metric = donutMetric.value
  if (!finite(metric.real) || !finite(metric.rkap)) return 'REAL atau RKAP pada periode aktif belum tersedia.'
  if (metric.rkap <= 0) return 'RKAP tidak positif, sehingga capaian tidak dapat dihitung.'
  if (metric.real < 0) return 'REAL bernilai rugi; rasio capaian tidak ditampilkan sebagai progres.'
  return 'Cakupan REAL dan RKAP belum sebanding.'
})
const gaugeTitle = computed(() => ({
  netSales: 'CAPAIAN PENJUALAN TERHADAP RKAP',
  hpp: 'SERAPAN HPP TERHADAP RKAP',
  grossProfit: 'CAPAIAN LABA KOTOR TERHADAP RKAP',
  operatingProfit: 'CAPAIAN LABA OPERASIONAL TERHADAP RKAP',
  profitBeforeTax: 'CAPAIAN LABA SEBELUM PAJAK TERHADAP RKAP',
})[activeMetricId.value])
const gaugeContext = computed(() => activeMetricId.value === 'hpp' ? 'Serapan anggaran HPP; bukan ukuran efisiensi produksi.'
  : 'REAL dibandingkan dengan RKAP pada cut-off aktif.')
const donutOption = computed(() => {
  const achievement = donutAchievement.value
  const progress = achievement === null ? 0 : Math.max(0, Math.min(achievement, 100))
  return {
    animation: !reducedMotion.value,
    animationDuration: reducedMotion.value ? 0 : 850,
    animationEasing: 'cubicOut',
    animationDurationUpdate: reducedMotion.value ? 0 : 560,
    animationEasingUpdate: 'cubicInOut',
    tooltip: {
      trigger: 'item',
      confine: true,
      backgroundColor: '#fff',
      borderColor: '#fed7aa',
      borderWidth: 1,
      extraCssText: 'border-radius:10px;box-shadow:0 8px 24px rgba(15,23,42,.16);',
      formatter: () => {
        const metric = donutMetric.value
        const ratio = donutAchievement.value === null ? '—' : formatAchievement(donutAchievement.value)
        return `<div style="min-width:160px;font-size:11px;line-height:1.65;color:#0f172a">
          <strong>${selectedMetric.value.title} · ${selectedRow.value?.monthName ?? ''} ${props.meta?.year ?? ''} YTD</strong>
          <div>${activeMetricId.value === 'hpp' ? 'Serapan' : 'Capaian'} = REAL ÷ RKAP</div>
          <div>REAL: <b style="color:${REAL_COLOR}">${formatAmount(metric.real)}</b></div>
          <div>RKAP: <b style="color:${RKAP_COLOR}">${formatAmount(metric.rkap)}</b></div>
          <div>Selisih: <b>${formatSignedAmount(metric.variance)}</b></div>
          <div>Rasio: <b>${ratio}</b></div>
          <div style="color:#64748b">Status: ${metric.status === 'partial' ? 'nilai teramati' : metric.status === 'complete' ? 'lengkap' : 'tidak tersedia'}</div>
          ${donutAchievement.value === null ? `<div style="color:#92400e">${donutUnavailableReason.value}</div>` : ''}
        </div>`
      },
    },
    series: [{
      id: 'profit-summary-gauge',
      type: 'pie',
      animationType: 'expansion',
      animationEasing: 'cubicOut',
      animationDuration: reducedMotion.value ? 0 : 850,
      animationDurationUpdate: reducedMotion.value ? 0 : 560,
      animationEasingUpdate: 'cubicInOut',
      radius: ['62%', '84%'],
      center: ['50%', '79%'],
      startAngle: 180,
      endAngle: 360,
      clockwise: true,
      silent: false,
      avoidLabelOverlap: true,
      label: { show: false },
      labelLine: { show: false },
      emphasis: { scale: false },
      itemStyle: { borderColor: '#87320b', borderWidth: 2, borderRadius: 8 },
      data: achievement === null
        ? [{ value: 100, name: 'Tidak tersedia', itemStyle: { color: '#6b2a0b' } }]
        : [
          { value: progress, name: 'Tercapai', itemStyle: { color: '#FF9B35' } },
          { value: Math.max(100 - progress, 0), name: 'Sisa', itemStyle: { color: '#6b2a0b' } },
        ],
    }],
  }
})

onMounted(() => {
  mounted.value = true
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  reducedMotion.value = motionQuery.matches
  motionQuery.addEventListener('change', handleMotionChange)
  if (reducedMotion.value) {
    tracksRevealed.value = true
  } else {
    trackFrameA = requestAnimationFrame(() => {
      trackFrameB = requestAnimationFrame(() => { tracksRevealed.value = true })
    })
  }
  if (!host.value) return
  hostWidth.value = host.value.clientWidth
  observer = new ResizeObserver(([entry]) => {
    hostWidth.value = entry?.contentRect.width ?? 0
  })
  observer.observe(host.value)
})

onUnmounted(() => {
  observer?.disconnect()
  motionQuery?.removeEventListener('change', handleMotionChange)
  if (trackFrameA) cancelAnimationFrame(trackFrameA)
  if (trackFrameB) cancelAnimationFrame(trackFrameB)
})
</script>

<template>
  <section ref="host" class="profit-shell min-w-0 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs sm:p-5" aria-label="Kinerja Laba dan Produksi empat metrik">
    <header class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-1 pb-4">
      <div class="flex items-center gap-3">
        <HugeiconsIcon :icon="JusticeScale01Icon" :size="28" :stroke-width="2" class="shrink-0 text-[#FF6900]" aria-hidden="true" />
        <div>
          <h2 class="text-lg font-extrabold leading-tight tracking-tight text-slate-900 sm:text-xl">Kinerja Pendapatan, Beban &amp; Laba</h2>
          <p class="mt-0.5 text-xs text-slate-600">Perbandingan REAL vs RKAP · {{ financeRangeLabel(meta) }}</p>
        </div>
      </div>
      <div class="flex items-center gap-4 rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700" aria-label="Legenda grafik">
        <span class="flex items-center gap-1.5"><i class="size-2.5 rounded-full bg-[#FF6900]" />REAL</span>
        <span class="flex items-center gap-1.5"><i class="size-2.5 rounded-full bg-[#159653]" />RKAP</span>
      </div>
    </header>

    <div class="profit-grid mt-4">
      <article v-for="definition in METRICS" :key="definition.id" class="profit-chart min-w-0 rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-xs sm:p-4" :class="'profit-chart-' + definition.id" :aria-label="'Grafik ' + definition.title">
        <div class="profit-chart-header">
          <h3 class="text-sm font-extrabold leading-tight text-slate-900 sm:text-[15px]">{{ definition.title }}</h3>
          <p class="mt-0.5 text-[11px] font-medium text-slate-500">YTD · Rp miliar</p>
        </div>
        <div v-if="mounted && hostWidth > 0 && hasMonthlyValues(definition.id)" class="profit-chart-body mt-2 min-h-0 flex-1" @mouseleave="clearPreview">
        <VChart :option="chartOptions[definition.id]" :update-options="{ notMerge: false }" autoresize class="profit-echart h-full w-full" :style="{ height: chartHeight }" role="img" :aria-label="'Perbandingan bulanan REAL dan RKAP ' + definition.title"
          @mouseover="previewPoint(definition.id, $event)" @click="pinPoint(definition.id, $event)" />
        </div>
        <div v-else class="profit-chart-body mt-2 flex min-h-[230px] flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 text-center text-xs text-slate-500">
          <span>Seri REAL/RKAP {{ definition.title }} belum tersedia pada periode ini.</span>
          <span v-if="selectedRow" class="font-semibold text-slate-700">REAL teramati: {{ panelAmount(definition.id, 'real') }} · RKAP teramati: {{ panelAmount(definition.id, 'rkap') }}</span>
        </div>
      </article>

      <aside data-presentation-rows class="profit-summary min-w-0 rounded-2xl border border-orange-300/60 p-4 shadow-md sm:p-5" aria-label="Ringkasan Kinerja Profit dan Loss">
        <div class="profit-summary-header">
          <div>
            <p class="text-[10px] font-bold uppercase tracking-[0.18em] text-orange-200">Finance / Profit &amp; Loss</p>
            <h3 class="mt-1 text-xl font-extrabold text-white">Ringkasan Kinerja</h3>
            <p class="mt-1 text-xs font-semibold text-orange-100">{{ periodSubtitle }}</p>
          </div>
          <span class="profit-unit rounded-full px-2 py-1 text-[9px] font-bold">Rp miliar</span>
        </div>

        <div class="profit-comparison-list" aria-label="Pilih metrik untuk melihat pencapaian">
          <button v-for="metric in METRICS" :key="metric.id" type="button" class="profit-comparison-row" :class="{ 'is-selected': selectedMetricId === metric.id && !hoverPreview, 'is-preview': hoverPreview?.metricId === metric.id }" :aria-pressed="selectedMetricId === metric.id" :title="cardTooltip(metric.id)" @click="selectMetric(metric.id)">
            <span class="profit-card-heading">
              <span class="profit-card-title">{{ metric.title }}</span>
              <span class="profit-variance-pill" :class="varianceTone(metric.id)">{{ finite(selectedComparison(metric.id).variancePercent) ? formatPercent(selectedComparison(metric.id).variancePercent) : selectedComparison(metric.id).status === 'partial' ? 'Parsial' : '—' }}</span>
            </span>
            <span class="profit-card-values">
              <span class="profit-card-value">
                <span class="profit-card-caption">REAL</span>
                <strong class="profit-real-amount">{{ cardAmount(metric.id, 'real') }}</strong>
              </span>
              <span class="profit-card-value">
                <span class="profit-card-caption">RKAP</span>
                <strong class="profit-rkap-amount">{{ cardAmount(metric.id, 'rkap') }}</strong>
              </span>
            </span>
            <span class="profit-track-wrap" aria-label="Perbandingan REAL dan RKAP pada satu skala">
              <span class="comparison-track" :class="{ 'is-muted': !selectedTrackState(metric.id).comparable }">
                <i class="comparison-zero" :style="selectedTrackState(metric.id).zeroStyle" />
                <i class="comparison-real" :style="selectedTrackState(metric.id).realStyle" />
                <i class="comparison-target" :style="selectedTrackState(metric.id).targetStyle" />
              </span>
            </span>
            <span class="profit-track-status">{{ selectedTrackLabel(metric.id) }}</span>
          </button>
        </div>

        <div class="profit-summary-detail">
          <div class="profit-gauge-heading">
            <div>
              <p class="profit-gauge-eyebrow">{{ gaugeTitle }}</p>
              <h4 class="profit-gauge-metric">{{ selectedMetric.title }} · {{ selectedRow?.monthName ?? '—' }}</h4>
            </div>
            <span v-if="donutAchievement !== null && donutAchievement > 100" class="profit-gauge-over">{{ activeMetricId === 'hpp' ? 'Di atas anggaran' : 'Di atas RKAP' }}</span>
          </div>
          <div class="gauge-wrap">
            <VChart v-if="mounted && hostWidth > 0" :option="donutOption" :update-options="{ notMerge: false }" autoresize class="gauge-chart" role="img" :aria-label="gaugeTitle + ' ' + (donutAchievement === null ? 'tidak tersedia' : formatAchievement(donutAchievement))" />
            <div class="gauge-center">
              <strong :class="donutAchievement === null ? 'is-unavailable' : ''">{{ donutAchievement === null ? '—' : formatAchievement(donutAchievement) }}</strong>
              <span>{{ donutAchievement === null ? 'Belum sebanding' : activeMetricId === 'hpp' ? 'Serapan' : 'Capaian' }}</span>
            </div>
          </div>
          <div class="gauge-amounts" aria-label="Nilai metrik terpilih">
            <div><span>REAL</span><strong>{{ cardAmount(activeMetricId, 'real') }}</strong></div>
            <div><span>RKAP</span><strong>{{ cardAmount(activeMetricId, 'rkap') }}</strong></div>
            <div><span>Selisih</span><strong>{{ formatSignedAmount(donutMetric.variance) }}</strong></div>
          </div>
          <p class="profit-gauge-note">{{ donutAchievement === null ? 'Rasio belum tersedia · lihat Catatan cakupan sumber.' : gaugeContext }}</p>
        </div>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.profit-shell { container: profit-shell / inline-size; }
.profit-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; align-items: stretch; }
.profit-chart-netSales { grid-area: sales; }
.profit-chart-hpp { grid-area: hpp; }
.profit-chart-grossProfit { grid-area: gross; }
.profit-chart-operatingProfit { grid-area: operating; }
.profit-chart { display: flex; min-height: 340px; flex-direction: column; }
.profit-chart-header { min-height: 36px; text-align: center; }
.profit-chart-body { min-height: 0; }
.profit-echart { min-height: 0; height: 100% !important; }
.profit-summary {
  grid-area: summary;
  min-height: 100%;
  display: flex;
  flex-direction: column;
  gap: 11px;
  background-color: #872805;
  background-image: linear-gradient(rgb(77 23 0 / 48%), rgb(77 23 0 / 58%)), url('/images/vmbg.png');
  background-position: center;
  background-size: cover;
}
.profit-summary-header { display: flex; min-height: 58px; align-items: flex-start; justify-content: space-between; gap: 12px; }
.profit-unit { flex: none; border: 1px solid rgb(255 237 213 / 25%); background: rgb(99 32 7 / 50%); color: #fff7ed; }
.profit-comparison-list { display: grid; gap: 6px; }
.profit-comparison-row { display: flex; min-height: 88px; width: 100%; flex-direction: column; gap: 5px; padding: 9px 10px; border: 1px solid rgb(255 237 213 / 18%); border-radius: 11px; background: rgb(99 32 7 / 79%); text-align: left; transition: background-color .18s ease, border-color .18s ease, box-shadow .18s ease; }
.profit-comparison-row:hover { background: rgb(116 39 6 / 90%); }
.profit-comparison-row.is-selected, .profit-comparison-row.is-preview { border-color: #ff9b35; background: rgb(116 39 6 / 96%); box-shadow: inset 0 0 0 1px rgb(255 155 53 / 25%); }
.profit-comparison-row.is-preview { border-style: dashed; }
.profit-comparison-row:focus-visible { outline: 2px solid #ffbe73; outline-offset: 2px; }
.profit-card-heading { display: flex; min-width: 0; align-items: flex-start; justify-content: space-between; gap: 5px; }
.profit-card-title { min-width: 0; color: #fff; font-size: 12px; font-weight: 750; line-height: 1.2; }
.profit-variance-pill { flex: none; border-radius: 999px; padding: 2px 6px; font-size: 10px; font-weight: 750; line-height: 1.2; font-variant-numeric: tabular-nums; }
.profit-variance-pill.is-favorable { background: rgb(121 217 145 / 20%); color: #b8f5c7; }
.profit-variance-pill.is-adverse { background: rgb(255 178 178 / 18%); color: #ffc3c3; }
.profit-variance-pill.is-neutral { background: rgb(255 237 213 / 14%); color: #ffe8d3; }
.profit-card-values { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.profit-card-value { display: block; min-width: 0; }
.profit-card-caption { display: block; color: #f3c5ac; font-size: 10px; font-weight: 700; letter-spacing: .04em; }
.profit-card-value strong { display: block; color: #fff; font-size: 13px; font-weight: 750; font-variant-numeric: tabular-nums; line-height: 1.2; overflow-wrap: anywhere; }
.profit-card-value .profit-real-amount { color: #ffb16c; }
.profit-card-value .profit-rkap-amount { color: #a7eab8; }
.profit-track-wrap { display: block; margin-top: 2px; }
.comparison-track { position: relative; display: block; height: 8px; border-radius: 999px; background: rgb(255 237 213 / 25%); }
.comparison-track.is-muted { background: rgb(255 237 213 / 13%); }
.comparison-zero { position: absolute; z-index: 3; top: -2px; bottom: -2px; width: 1px; background: #fff7ed; }
.comparison-real { position: absolute; z-index: 1; top: 0; height: 8px; border-radius: 999px; transition: left 560ms cubic-bezier(.22, 1, .36, 1), width 560ms cubic-bezier(.22, 1, .36, 1); }
.comparison-target { position: absolute; z-index: 2; top: -3px; height: 14px; width: 3px; border-radius: 2px; transform: translateX(-50%); box-shadow: 0 0 0 1px rgb(22 101 52 / 45%); transition: left 560ms cubic-bezier(.22, 1, .36, 1), opacity 320ms ease; }
.profit-track-status { color: #f3c5ac; font-size: 9px; font-weight: 600; line-height: 1.15; }
.profit-summary-detail { margin-top: auto; padding-top: 11px; border-top: 1px solid rgb(255 237 213 / 22%); }
.profit-gauge-heading { display: flex; min-height: 34px; align-items: flex-start; justify-content: space-between; gap: 7px; }
.profit-gauge-eyebrow { color: #f3c5ac; font-size: 9px; font-weight: 750; letter-spacing: .11em; line-height: 1.2; }
.profit-gauge-metric { margin-top: 3px; color: #fff; font-size: 12px; font-weight: 750; }
.profit-gauge-over { flex: none; color: #ffca9a; font-size: 9px; font-weight: 700; }
.gauge-wrap { position: relative; height: 122px; overflow: hidden; }
.gauge-chart { height: 170px; width: 100%; margin-top: -41px; }
.gauge-center { position: absolute; top: 67px; right: 0; left: 0; display: flex; flex-direction: column; align-items: center; pointer-events: none; }
.gauge-center strong { color: #fff; font-size: 27px; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1; }
.gauge-center strong.is-unavailable { color: #f3c5ac; }
.gauge-center span { margin-top: 4px; color: #f3c5ac; font-size: 9px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; }
.gauge-amounts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.gauge-amounts > div { min-width: 0; border: 1px solid rgb(255 237 213 / 20%); border-radius: 8px; padding: 6px 4px; background: rgb(99 32 7 / 72%); text-align: center; }
.gauge-amounts span { display: block; color: #f3c5ac; font-size: 9px; font-weight: 700; letter-spacing: .04em; }
.gauge-amounts strong { display: block; margin-top: 3px; color: #fff; font-size: 11px; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.profit-gauge-note { margin: 8px 0 0; color: #f3c5ac; font-size: 10px; line-height: 1.3; text-align: center; }
@container profit-shell (min-width: 690px) { .profit-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-areas: "sales hpp" "summary summary" "gross operating"; } }
@container profit-shell (min-width: 1024px) { .profit-grid { grid-template-columns: minmax(0, 35fr) minmax(0, 30fr) minmax(0, 35fr); grid-template-areas: "sales summary hpp" "gross summary operating"; grid-template-rows: repeat(2, minmax(340px, 1fr)); } }
@container profit-shell (max-width: 689px) { .profit-grid { grid-template-areas: "sales" "hpp" "summary" "gross" "operating"; } }
@media (prefers-reduced-motion: reduce) { .profit-comparison-row, .comparison-real, .comparison-target { transition: none; } }
</style>
