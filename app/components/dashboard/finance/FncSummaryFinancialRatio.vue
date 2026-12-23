<script setup lang="ts">
import { computed, watch } from 'vue'
import { usePreferredReducedMotion } from '@vueuse/core'
import VChart from 'vue-echarts'
import { HugeiconsIcon } from '@hugeicons/vue'
import {
  Coins01Icon,
  Analytics01Icon,
  PercentIcon,
  PercentCircleIcon,
  InformationCircleIcon,
  CalculatorIcon,
  ShoppingBag01Icon,
  Alert02Icon,
} from '@hugeicons/core-free-icons'
import type {
  FinanceCashCostAbsorption,
  FinanceFinancialRatio,
  FinancePeriodMeta,
  FinanceSummaryData,
} from '../../../../shared/api/finance.ts'
import { formatPercent, formatRupiahCompact, formatRupiahFull } from '~/utils/formatters'
import { financeRangeLabel } from '~/utils/financeRangeLabel'
import { usePresentationMode } from '~/composables/usePresentationMode'
import { computeExploreStepIndex } from '~/utils/presentationChartExplore'

interface RatioItem {
  id: 'absorption' | 'costRevenue' | 'grossMargin'
  label: string
  metric: FinanceFinancialRatio | FinanceCashCostAbsorption
  color: string
  cost: boolean
  absorption: boolean
}

interface TooltipDetailRow {
  icon: any
  label: string
  value: string
  isStatus?: boolean
}

const props = defineProps<{ data: FinanceSummaryData; meta?: FinancePeriodMeta }>()
const reducedMotion = usePreferredReducedMotion()
const presentation = usePresentationMode()

const ratios = computed<RatioItem[]>(() => [
  {
    id: 'absorption',
    label: 'Serapan Anggaran Cash Cost',
    metric: props.data.financialRatios.cashCostAbsorption,
    color: '#E98413',
    cost: true,
    absorption: true,
  },
  {
    id: 'costRevenue',
    label: 'Cash Cost / Revenue',
    metric: props.data.financialRatios.cashCostRevenue,
    color: '#159653',
    cost: true,
    absorption: false,
  },
  {
    id: 'grossMargin',
    label: 'Gross Profit Margin',
    metric: props.data.financialRatios.grossProfitMargin,
    color: '#0D927A',
    cost: false,
    absorption: false,
  },
])

const presentationTooltipIndex = computed(() => {
  if (presentation.status.value !== 'playing' || !presentation.settings.value.autoExploreCharts
    || presentation.activeSceneAnchorId.value !== 'fin-sum-ratio') return null
  return computeExploreStepIndex(presentation.sceneElapsedSec.value, presentation.sceneDurationSec.value, ratios.value.length)
})

watch(presentationTooltipIndex, (index) => {
  if (index === null || typeof document === 'undefined') return
  const tooltip = document.getElementById(`finance-ratio-tooltip-${index}`)
  const scene = tooltip?.closest<HTMLElement>('[data-presentation-focused="true"]')
  const gauge = tooltip?.closest('article')
  if (!scene || !gauge || scene.scrollHeight <= scene.clientHeight) return
  const top = gauge.getBoundingClientRect().top - scene.getBoundingClientRect().top
  scene.scrollTop += top - 12
}, { flush: 'post' })

const periodLabel = computed(() => financeRangeLabel(props.meta))

const monthNames = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
]

function effectivePeriod(item: RatioItem): string {
  const period = item.metric.period
  if (period?.effectiveMonth && period.effectiveMonth >= 1 && period.effectiveMonth <= 12 && period.effectiveYear) {
    return `${monthNames[period.effectiveMonth - 1]} ${period.effectiveYear}`
  }
  if (props.meta?.month && props.meta.month >= 1 && props.meta.month <= 12 && props.meta?.year) {
    return `${monthNames[props.meta.month - 1]} ${props.meta.year}`
  }
  return 'Tidak tersedia'
}

function tooltipStatusData(item: RatioItem): string {
  if (item.metric.real === null || item.metric.availability?.status === 'unavailable') {
    return 'Tidak tersedia'
  }
  const period = props.meta?.analysisRange && !item.metric.availability?.isFallback
    ? periodLabel.value : effectivePeriod(item)
  if (period === 'Tidak tersedia') return 'Tidak tersedia'
  const qualifiers = [
    item.metric.availability?.isFallback ? 'fallback' : null,
    item.metric.availability?.isPartial ? 'cakupan parsial' : null,
  ].filter((qualifier): qualifier is string => Boolean(qualifier))
  return `Latest valid: ${period}${qualifiers.length ? ` (${qualifiers.join(', ')})` : ''}`
}

function headerIcon(item: RatioItem) {
  if (item.id === 'absorption') return Coins01Icon
  if (item.id === 'costRevenue') return Analytics01Icon
  return PercentIcon
}

function mainResultLabel(item: RatioItem): string {
  if (item.id === 'absorption') return 'Serapan Anggaran'
  if (item.id === 'costRevenue') return 'Cash Cost / Revenue'
  return 'Gross Profit Margin'
}

function formulaLabel(item: RatioItem): string {
  if (item.id === 'absorption') return 'Cash Cost REAL ÷ Cash Cost RKAP × 100%'
  if (item.id === 'costRevenue') return 'Cash Cost REAL ÷ Penjualan Bersih REAL × 100%'
  return 'Laba Kotor REAL ÷ Penjualan Bersih REAL × 100%'
}

function cleanBriefRupiah(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return '—'
  const compact = formatRupiahCompact(val)
    .replace(' Triliun', ' T')
    .replace(' Miliar', ' M')
    .replace(' Juta', ' Jt')
    .replace(' Ribu', ' Rb')
  return compact.replace(/,(\d)0\s([A-Za-z]+)$/, ',$1 $2')
}

function hasFormulaData(item: RatioItem): boolean {
  if (item.metric.real === null || !Number.isFinite(item.metric.real)) return false
  if (item.id === 'absorption') {
    const metric = item.metric as FinanceCashCostAbsorption
    return metric.cashCostReal !== null && metric.cashCostRkap !== null
  }
  const metric = item.metric as FinanceFinancialRatio
  return metric.realNumerator !== null && metric.realDenominator !== null && metric.realDenominator > 0
}

function formulaSubstitution(item: RatioItem): string {
  if (item.id === 'absorption') {
    const metric = item.metric as FinanceCashCostAbsorption
    const num = cleanBriefRupiah(metric.cashCostReal)
    const den = cleanBriefRupiah(metric.cashCostRkap)
    return `${num} ÷ ${den} × 100% = `
  }
  const metric = item.metric as FinanceFinancialRatio
  const num = cleanBriefRupiah(metric.realNumerator)
  const den = cleanBriefRupiah(metric.realDenominator)
  return `${num} ÷ ${den} × 100% = `
}

function deltaArrow(value: number | null): string {
  if (value === null || value === 0) return ''
  return value > 0 ? '↑' : '↓'
}

function deltaValueFormatted(value: number | null): string {
  if (value === null) return '—'
  const sign = value > 0 ? '+' : value < 0 ? '−' : ''
  return `${sign}${Math.abs(value).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} pp`
}

function deltaBadgeClass(value: number | null): string {
  if (value === null) return 'border-slate-200/80 bg-slate-50 text-slate-500'
  if (value > 0) return 'border-emerald-100 bg-emerald-50 text-emerald-700'
  if (value < 0) return 'border-rose-100 bg-rose-50 text-rose-700'
  return 'border-slate-200/80 bg-slate-50 text-slate-600'
}

function tooltipPositionClass(index: number): string {
  if (index === 0) return 'left-1/2 -translate-x-1/2 lg:left-0 lg:translate-x-0'
  if (index === ratios.value.length - 1) return 'left-1/2 -translate-x-1/2 lg:right-0 lg:left-auto lg:translate-x-0'
  return 'left-1/2 -translate-x-1/2'
}

function tooltipDetails(item: RatioItem): TooltipDetailRow[] {
  const statusValue = tooltipStatusData(item)

  if (item.id === 'absorption') {
    const metric = item.metric as FinanceCashCostAbsorption
    return [
      {
        icon: Coins01Icon,
        label: 'Selisih anggaran',
        value: metric.budgetVariance !== null ? formatRupiahFull(metric.budgetVariance) : '—',
      },
      {
        icon: Alert02Icon,
        label: 'Delta',
        value: deltaValueFormatted(metric.deltaPp),
      },
      {
        icon: Analytics01Icon,
        label: 'Status data',
        value: statusValue,
        isStatus: true,
      },
    ]
  }

  if (item.id === 'costRevenue') {
    const metric = item.metric as FinanceFinancialRatio
    return [
      {
        icon: ShoppingBag01Icon,
        label: 'Cash Cost REAL',
        value: cleanBriefRupiah(metric.realNumerator),
      },
      {
        icon: Analytics01Icon,
        label: 'Revenue REAL',
        value: cleanBriefRupiah(metric.realDenominator),
      },
      {
        icon: Analytics01Icon,
        label: 'Status data',
        value: statusValue,
        isStatus: true,
      },
    ]
  }

  // grossMargin
  const metric = item.metric as FinanceFinancialRatio
  return [
    {
      icon: Coins01Icon,
      label: 'Laba Kotor REAL',
      value: cleanBriefRupiah(metric.realNumerator),
    },
    {
      icon: Analytics01Icon,
      label: 'Revenue REAL',
      value: cleanBriefRupiah(metric.realDenominator),
    },
    {
      icon: Analytics01Icon,
      label: 'Status data',
      value: statusValue,
      isStatus: true,
    },
  ]
}

function benchmark(item: RatioItem): number | null {
  return item.absorption ? 100 : (item.metric as FinanceFinancialRatio).rkap
}

function tone(item: RatioItem): 'good' | 'bad' | 'neutral' {
  if (item.absorption) return (item.metric as FinanceCashCostAbsorption).budgetStatus === 'above' ? 'bad' : 'neutral'
  const favorability = (item.metric as FinanceFinancialRatio).favorability
  return favorability === 'favorable' ? 'good' : favorability === 'unfavorable' ? 'bad' : 'neutral'
}

function partial(item: RatioItem): boolean {
  if (item.absorption) return (item.metric as FinanceCashCostAbsorption).status === 'partial'
  const metric = item.metric as FinanceFinancialRatio
  return metric.realStatus === 'partial' || metric.rkapStatus === 'partial' || metric.comparisonStatus === 'partial'
}

function deltaLabel(value: number | null): string {
  if (value === null) return '—'
  const sign = value > 0 ? '+' : value < 0 ? '−' : ''
  return `${sign}${Math.abs(value).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} pp`
}

function statusLabel(item: RatioItem): string {
  const { metric } = item
  if (item.absorption) {
    const coverage = (metric as FinanceCashCostAbsorption).coverage
    if (metric.real === null && coverage.matchedCommodities < coverage.expectedCommodities) return 'Cakupan komoditas tidak lengkap'
    const status = (metric as FinanceCashCostAbsorption).budgetStatus
    return status === 'below' ? 'Di bawah anggaran' : status === 'equal' ? 'Sesuai anggaran'
      : status === 'above' ? 'Melebihi anggaran' : 'Data LM13 tidak tersedia'
  }
  const ratio = metric as FinanceFinancialRatio
  if (ratio.real === null) {
    if (ratio.coverage.realCommodities < ratio.coverage.expectedCommodities) return 'Cakupan komoditas tidak lengkap'
    if (ratio.realDenominator === null) return 'Penjualan Bersih REAL tidak tersedia'
    if (ratio.realDenominator <= 0) return 'Penjualan Bersih REAL tidak valid'
    if (ratio.realNumerator === null) return item.cost ? 'Cash Cost REAL tidak tersedia' : 'Laba Kotor REAL tidak tersedia'
    return 'Rasio REAL tidak valid'
  }
  if (ratio.deltaPp === null) return 'Belum dapat dibandingkan'
  if (ratio.favorability === 'neutral') return 'Sesuai RKAP'
  if (ratio.favorability === 'favorable') return item.cost ? 'Lebih rendah dari RKAP' : 'Di atas RKAP'
  return item.cost ? 'Lebih tinggi dari RKAP' : 'Di bawah RKAP'
}

function gaugeOption(item: RatioItem) {
  const actual = item.metric.real
  const valid = actual !== null && Number.isFinite(actual)
  return {
    animation: reducedMotion.value !== 'reduce',
    animationDuration: 850,
    animationDurationUpdate: 650,
    series: [
      {
        type: 'gauge',
        startAngle: 180,
        endAngle: 0,
        min: 0,
        max: 100,
        radius: '112%',
        center: ['50%', '77%'],
        pointer: { show: false },
        anchor: { show: false },
        progress: { show: valid, width: 14, roundCap: true, itemStyle: { color: item.color } },
        axisLine: { roundCap: true, lineStyle: { width: 14, color: [[1, '#E9EDF1']] } },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { show: false },
        title: { show: false },
        detail: { show: false },
        data: valid ? [{ value: Math.min(100, Math.max(0, actual!)) }] : [],
      },
    ],
  }
}
</script>

<template>
  <section class="finance-ratio-card rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6" aria-labelledby="finance-ratio-title">
    <div class="finance-ratio-layout grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)] lg:items-center">
      <div class="finance-ratio-heading flex items-start gap-3">
        <HugeiconsIcon :icon="PercentCircleIcon" :size="30" :stroke-width="2" class="shrink-0 text-[#FF6900]" aria-hidden="true" />
        <div>
          <h2 id="finance-ratio-title" class="text-lg font-extrabold tracking-tight text-slate-900">
            Integrated Financial Ratio
          </h2>
          <p class="mt-1 text-xs leading-5 text-slate-400">
            Serapan Cash Cost LM13 serta rasio biaya dan laba terhadap Penjualan Bersih.
          </p>
        </div>
      </div>

      <div class="finance-ratio-grid grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <article
          v-for="(item, index) in ratios"
          :key="item.label"
          class="group relative min-w-0 rounded-md border-slate-100 px-1 text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500 sm:border-l sm:first:border-l-0"
          :aria-label="`${item.label}. ${formatPercent(item.metric.real)}. ${statusLabel(item)}. ${item.metric.availability?.isFallback ? `Data terakhir valid ${effectivePeriod(item)}.` : periodLabel}`"
          :aria-describedby="`finance-ratio-tooltip-${index}`"
          tabindex="0"
        >
          <h3 class="finance-ratio-label min-h-5 text-[11px] font-bold text-slate-600">{{ item.label }}</h3>
          <div class="finance-ratio-gauge relative mx-auto mt-1 h-[132px] w-full max-w-[200px]">
            <VChart :option="gaugeOption(item)" autoresize class="absolute inset-0 h-full w-full" />
            <strong class="finance-ratio-value pointer-events-none absolute inset-x-0 bottom-5 text-2xl font-extrabold tabular-nums text-slate-800">
              {{ formatPercent(item.metric.real) }}
            </strong>
          </div>
          <p v-if="item.metric.real === null" class="-mt-3 text-[10px] font-semibold text-slate-500">Tidak tersedia</p>
          <p v-else-if="item.metric.real > 100" class="-mt-3 text-[10px] font-semibold text-slate-500">Di atas skala</p>
          <p v-else-if="item.metric.real < 0" class="-mt-3 text-[10px] font-semibold text-slate-500">Di bawah skala</p>
          <p v-if="item.metric.availability?.isFallback" class="mt-1 text-[10px] font-semibold text-slate-500">Data terakhir valid: {{ effectivePeriod(item) }}<span v-if="item.metric.availability.isPartial"> · cakupan parsial</span></p>
          <p v-if="benchmark(item) !== null" class="mt-1 text-[10px] font-semibold tabular-nums text-slate-500">{{ item.absorption ? 'Patokan RKAP 100%' : `vs. RKAP ${formatPercent(benchmark(item))}` }}</p>
          <p
            v-if="item.metric.deltaPp !== null"
            class="mt-0.5 min-h-4 text-[10px] font-bold tabular-nums"
            :class="tone(item) === 'good' ? 'text-emerald-600' : tone(item) === 'bad' ? 'text-rose-600' : 'text-slate-500'"
          >
            {{ deltaLabel(item.metric.deltaPp) }}<span v-if="partial(item)" class="ml-1 font-medium">· parsial</span>
          </p>
          <p class="mt-0.5 text-[9px] font-medium text-slate-500">
            {{ statusLabel(item) }}
          </p>

          <!-- REDESIGNED TOOLTIP (DFARM FINAL GAUGE TOOLTIP REDESIGN) -->
          <div
            :id="`finance-ratio-tooltip-${index}`"
            :data-presentation-tooltip-open="presentationTooltipIndex === index ? 'true' : undefined"
            role="tooltip"
            :class="[
              'finance-ratio-tooltip pointer-events-none absolute bottom-full z-40 mb-3 hidden w-[min(360px,calc(100vw-2rem))] rounded-2xl border border-orange-100 bg-white p-4 text-left shadow-[0_20px_55px_-20px_rgba(124,45,18,0.28)] group-hover:block group-focus-within:block sm:p-5',
              tooltipPositionClass(index),
            ]"
          >
            <!-- Header: Icon + Title + Info Icon -->
            <div class="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div class="flex min-w-0 items-center gap-2">
                <HugeiconsIcon :icon="headerIcon(item)" :size="18" :stroke-width="2" class="shrink-0 text-[#FF6900]" aria-hidden="true" />
                <h4 class="text-sm font-bold text-slate-900 truncate">{{ item.label }}</h4>
              </div>
              <HugeiconsIcon :icon="InformationCircleIcon" :size="16" :stroke-width="2" class="shrink-0 text-[#FF6900]" aria-hidden="true" />
            </div>

            <!-- BLOCK A — MAIN RESULT -->
            <div class="mt-3 grid grid-cols-[minmax(0,1fr)_1px_auto] items-center gap-3">
              <!-- Left Box: Percentage & Description -->
              <div class="flex min-w-0 flex-col items-center justify-center rounded-xl bg-[#FFF3EB] px-3 py-3.5 text-center">
                <span class="text-[34px] font-extrabold leading-none tracking-tight text-[#FF6900] tabular-nums">
                  {{ formatPercent(item.metric.real) }}
                </span>
                <span class="mt-1.5 text-xs font-semibold leading-tight text-slate-700">
                  {{ mainResultLabel(item) }}
                </span>
              </div>

              <span class="h-12 w-px bg-slate-200" aria-hidden="true" />

              <!-- Right Box: Delta Badge -->
              <div
                class="flex shrink-0 items-center justify-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-extrabold tabular-nums sm:px-3 sm:text-sm"
                :class="deltaBadgeClass(item.metric.deltaPp)"
              >
                <span v-if="deltaArrow(item.metric.deltaPp)" class="text-sm" aria-hidden="true">{{ deltaArrow(item.metric.deltaPp) }}</span>
                <span>{{ deltaValueFormatted(item.metric.deltaPp) }}</span>
              </div>
            </div>

            <!-- BLOCK B — FORMULA AND CALCULATION -->
            <div class="mt-3 space-y-1.5 rounded-xl border border-[#FFDCC6] bg-[#FFF9F5] p-3">
              <div class="flex items-center gap-1.5">
                <HugeiconsIcon :icon="CalculatorIcon" :size="14" :stroke-width="2" class="shrink-0 text-[#FF6900]" aria-hidden="true" />
                <span class="text-xs font-bold text-slate-900">Rumus</span>
              </div>
              <p class="text-[11px] font-medium leading-snug text-slate-600">
                {{ formulaLabel(item) }}
              </p>
              <div class="rounded-lg bg-[#FFEADB] px-2.5 py-2 text-[11px] font-medium leading-relaxed text-slate-700 tabular-nums">
                <template v-if="hasFormulaData(item)">
                  <span>{{ formulaSubstitution(item) }}</span>
                  <span class="font-extrabold text-[#FF6900]">{{ formatPercent(item.metric.real) }}</span>
                </template>
                <span v-else class="text-slate-500">Data numerik belum tersedia</span>
              </div>
            </div>

            <!-- BLOCK C — DETAILS AND STATUS DATA -->
            <div class="mt-3 border-y border-slate-100">
              <div
                v-for="detail in tooltipDetails(item)"
                :key="detail.label"
                class="flex items-start justify-between gap-3 border-b border-slate-100 py-2.5 text-xs last:border-b-0"
              >
                <div class="flex min-w-0 items-center gap-2 font-medium text-slate-600">
                  <HugeiconsIcon :icon="detail.icon" :size="15" :stroke-width="2" class="shrink-0 text-[#FF6900]" aria-hidden="true" />
                  <span class="truncate">{{ detail.label }}</span>
                </div>
                <span
                  class="min-w-0 max-w-[62%] text-right font-bold leading-snug tabular-nums"
                  :class="detail.isStatus ? 'text-[#FF6900]' : 'text-slate-900'"
                >
                  {{ detail.value }}
                </span>
              </div>
            </div>
          </div>
        </article>
      </div>
    </div>
  </section>
</template>
