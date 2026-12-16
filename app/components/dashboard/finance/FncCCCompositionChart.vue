<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import VChart from 'vue-echarts'
import type { ECElementEvent } from 'echarts'
import { HugeiconsIcon } from '@hugeicons/vue'
import { PyramidStructure01Icon } from '@hugeicons/core-free-icons'
import type { FinanceCashCostData } from '../../../../shared/api/finance.ts'
import { FINANCE_MONTHS } from '~/composables/useFinanceDashboard'
import { formatRupiahCompact } from '~/utils/formatters'
import { COMPOSITION_MODES, compositionCoverage, compositionRows, compositionStackLabelTotal, compositionTooltipDetails, compositionTotal, costVariance, type CompositionMode } from '~/utils/financeCashCostComposition'

const props = defineProps<{ data: FinanceCashCostData; year: number; basis: 'monthly' | 'cumulative'; analysisLabel?: string }>()
const mode = ref<CompositionMode>('cash-cost')

function setPresentationMode(modeIndex: number) {
  mode.value = COMPOSITION_MODES[modeIndex]?.id ?? 'cash-cost'
}

defineExpose({ setPresentationMode })
const selectedMonth = ref<number | null>(null)
const hoveredMonth = ref<number | null>(null)
const hoveredComponent = ref<string | null>(null)
const chartHoveredComponent = ref<string | null>(null)
const selectedComponent = ref<string | null>(null)
const reducedMotion = ref(false)
const chartHost = ref<HTMLElement | null>(null)
const chartWidth = ref(0)
let chartObserver: ResizeObserver | null = null
const months = computed(() => props.data.compositionSeries ?? [])
const currentPoint = computed(() => months.value.find((point) => point.month === selectedMonth.value) ?? null)
const spotlightMonth = computed(() => months.value.some((point) => point.month === hoveredMonth.value) ? hoveredMonth.value : selectedMonth.value)
const activeMode = computed(() => COMPOSITION_MODES.find((item) => item.id === mode.value)!)
const rows = computed(() => currentPoint.value ? compositionRows(currentPoint.value, mode.value) : [])
const spotlightComponent = computed(() => chartHoveredComponent.value ?? hoveredComponent.value ?? selectedComponent.value)
const total = computed(() => currentPoint.value ? compositionTotal(currentPoint.value, mode.value) : null)
const hasData = computed(() => months.value.some((point) => compositionTotal(point, mode.value).real !== null || compositionTotal(point, mode.value).rkap !== null))

function selectEligibleMonth() {
  const eligible = (month: number | null) => months.value.some((point) => point.month === month && (compositionTotal(point, mode.value).real !== null || compositionTotal(point, mode.value).rkap !== null))
  if (!eligible(selectedMonth.value)) selectedMonth.value = [...months.value].reverse().find((point) => eligible(point.month))?.month ?? null
}
watch([months, mode], () => { hoveredMonth.value = null; hoveredComponent.value = null; chartHoveredComponent.value = null; selectedComponent.value = null; selectEligibleMonth() }, { immediate: true })
onMounted(() => {
  reducedMotion.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (chartHost.value) {
    chartWidth.value = chartHost.value.clientWidth
    chartObserver = new ResizeObserver(([entry]) => { chartWidth.value = entry?.contentRect.width ?? 0 })
    chartObserver.observe(chartHost.value)
  }
})
onUnmounted(() => chartObserver?.disconnect())

const amount = (value: number | null) => value === null ? '—' : formatRupiahCompact(value)
const percentage = (value: number | null) => value === null ? '—' : `${value > 0 ? '+' : ''}${value.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`
const varianceClass = (value: number | null) => value === null ? 'text-slate-400' : value > 0 ? 'text-rose-600' : value < 0 ? 'text-emerald-700' : 'text-slate-600'
const rowScale = (real: number | null, rkap: number | null) => Math.max(0, real ?? 0, rkap ?? 0)
const barWidth = (value: number | null, scale: number) => value === null || value <= 0 || scale <= 0 ? '0%' : `${(value / scale) * 100}%`
function shortBarTotal(value: number) {
  if (value < 1_000) return `Rp ${value.toLocaleString('id-ID', { maximumFractionDigits: 2 })}`
  const divisor = value >= 1_000_000_000 ? 1_000_000_000 : value >= 1_000_000 ? 1_000_000 : 1_000
  const suffix = divisor === 1_000_000_000 ? 'M' : divisor === 1_000_000 ? 'jt' : 'rb'
  return `${(value / divisor).toLocaleString('id-ID', { maximumFractionDigits: 1 })} ${suffix}`
}
function monthFromEvent(event: ECElementEvent): number | null {
  if (event.seriesType === 'bar' && typeof event.dataIndex === 'number') {
    return months.value[Math.floor(event.dataIndex / 2)]?.month ?? null
  }
  if (event.componentType !== 'xAxis' || typeof event.value !== 'string') return null
  const month = Number(event.value.split('-')[0])
  if (Number.isInteger(month) && months.value.some((point) => point.month === month)) return month
  return months.value.find((point) => FINANCE_MONTHS[point.month - 1] === event.value)?.month ?? null
}
function selectBar(event: ECElementEvent) {
  selectedMonth.value = monthFromEvent(event) ?? selectedMonth.value
}
function hoverBar(event: ECElementEvent) {
  hoveredMonth.value = monthFromEvent(event) ?? hoveredMonth.value
  chartHoveredComponent.value = event.seriesType === 'bar' && typeof event.seriesId === 'string' ? event.seriesId : null
}
function leaveBar(event: ECElementEvent) {
  if (event.seriesType === 'bar' && chartHoveredComponent.value === event.seriesId) chartHoveredComponent.value = null
}
function leaveChart() {
  hoveredMonth.value = null
  chartHoveredComponent.value = null
}
function selectComponent(code: string) {
  selectedComponent.value = selectedComponent.value === code ? null : code
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
const shareText = (value: number | null) => value === null ? '—' : `${value.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
function tooltipPosition(point: [number, number], _params: unknown, _element: unknown, _rect: unknown, size: { contentSize: [number, number]; viewSize: [number, number] }): [number, number] {
  const [width, height] = size.contentSize
  const [viewWidth, viewHeight] = size.viewSize
  const x = point[0] + width + 14 <= viewWidth ? point[0] + 14 : point[0] - width - 14
  return [Math.max(8, Math.min(x, viewWidth - width - 8)), Math.max(8, Math.min(point[1] - 36, viewHeight - height - 8))]
}

const option = computed(() => {
  const definitions = months.value[0] ? compositionRows(months.value[0], mode.value) : []
  const labelPoints = chartWidth.value >= 480 && currentPoint.value
    ? (['real', 'rkap'] as const).flatMap((field, index) => {
        const value = compositionStackLabelTotal(currentPoint.value!, mode.value, field)
        return value === null ? [] : [{
          value: [`${currentPoint.value!.month}-${index === 0 ? 'R' : 'K'}`, value],
          label: { show: true, formatter: shortBarTotal(value) },
        }]
      }) : []
  return {
    animation: !reducedMotion.value, animationDurationUpdate: 350,
    grid: { left: 64, right: 12, top: 35, bottom: 70 },
    tooltip: {
      trigger: 'item', triggerOn: 'mousemove|click', renderMode: 'html', confine: true, position: tooltipPosition,
      backgroundColor: 'transparent', borderWidth: 0, padding: 0,
      extraCssText: 'box-shadow:none;', enterable: false, hideDelay: 40,
      transitionDuration: reducedMotion.value ? 0 : 0.14,
      formatter: (params: { dataIndex?: number; seriesId?: string; seriesType?: string }) => {
        if (params.seriesType !== 'bar' || typeof params.dataIndex !== 'number' || !params.seriesId) return ''
        const point = months.value[Math.floor(params.dataIndex / 2)]
        if (!point) return ''
        const field = params.dataIndex % 2 === 0 ? 'real' : 'rkap'
        const details = compositionTooltipDetails(point, mode.value, field, params.seriesId)
        if (!details) return ''

        const selected = details.selected
        const comparisons = details.others.map((item) => `<div style="display:grid;grid-template-columns:minmax(0,1fr) auto 36px;align-items:start;gap:7px;margin-top:7px;font-size:10px;line-height:1.3;">
          <span style="display:flex;align-items:flex-start;gap:5px;min-width:0;color:#42526b;overflow-wrap:anywhere;"><i style="flex:none;width:7px;height:7px;margin-top:3px;border-radius:50%;background:${item.color};"></i>${escapeHtml(item.label)}</span>
          <b style="color:#26364f;font-variant-numeric:tabular-nums;white-space:nowrap;">${amount(item.value)}</b>
          <span style="text-align:right;color:#526078;font-variant-numeric:tabular-nums;white-space:nowrap;">${shareText(item.share)}</span>
        </div>`).join('')
        const footer = details.total === null || details.total <= 0 ? 'Persentase belum tersedia untuk total stack ini.'
          : details.partial ? 'Persentase dari komponen tersedia bulan ini.' : 'Persentase terhadap total stack bulan ini.'
        return `<div style="box-sizing:border-box;width:min(280px,calc(100vw - 96px));padding:12px 13px;background:#fff;border:1px solid #e8e9ee;border-radius:13px;box-shadow:0 10px 28px rgba(22,34,54,.16);color:#24324b;font-family:inherit;line-height:1.35;">
          <div style="font-size:11px;font-weight:750;">${escapeHtml(FINANCE_MONTHS[point.month - 1] ?? '')} ${props.year} · ${field === 'real' ? 'REAL' : 'RKAP'} Bulanan</div>
          ${mode.value === 'cash-cost' ? '' : `<div style="margin-top:2px;font-size:10px;color:#8290a4;">${escapeHtml(activeMode.value.label)}</div>`}
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-top:12px;">
            <div style="min-width:0;"><div style="display:flex;align-items:flex-start;gap:6px;font-size:12px;font-weight:700;overflow-wrap:anywhere;"><i style="flex:none;width:10px;height:10px;margin-top:3px;border-radius:50%;background:${selected.color};"></i>${escapeHtml(selected.label)}</div><div style="margin:3px 0 0 16px;font-size:19px;font-weight:800;letter-spacing:-.035em;color:#172743;font-variant-numeric:tabular-nums;">${amount(selected.value)}</div></div>
            <span style="flex:none;margin-top:8px;padding:4px 6px;border-radius:7px;background:#fff0f2;color:#d64061;font-size:11px;font-weight:750;font-variant-numeric:tabular-nums;">${shareText(selected.share)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;gap:10px;margin-top:11px;padding-top:9px;border-top:1px solid #e8e9ee;font-size:10px;"><span>Total bulan ini</span><b style="text-align:right;font-variant-numeric:tabular-nums;">${amount(details.total)}</b></div>
          ${comparisons ? `<div style="margin-top:9px;padding-top:8px;border-top:1px solid #e8e9ee;"><div style="font-size:10px;font-weight:700;">Komponen lainnya:</div>${comparisons}</div>` : ''}
          <div style="margin-top:10px;padding-top:8px;border-top:1px solid #e8e9ee;font-size:9px;color:#8792a4;">ⓘ &nbsp;${footer}</div>
        </div>`
      },
    },
    xAxis: [
      {
        type: 'category', boundaryGap: true, triggerEvent: true,
        data: months.value.flatMap((point) => [`${point.month}-R`, `${point.month}-K`]),
        splitArea: { show: true, interval: 0, areaStyle: {
          color: months.value.flatMap((point) => [0, 1].map(() => point.month === spotlightMonth.value ? 'rgba(255, 105, 0, 0.11)' : 'rgba(255, 255, 255, 0)')),
          shadowBlur: 6, shadowColor: 'rgba(255, 105, 0, 0.09)',
        } },
        axisTick: { show: false }, axisLine: { lineStyle: { color: '#dbe2ea' } },
        axisLabel: {
          interval: 0, margin: 7, color: (value: string) => Number(value.split('-')[0]) === spotlightMonth.value ? '#FF6900' : '#64748b',
          formatter: (value: string) => value.endsWith('-R') ? '{side|REAL}' : '{side|RKAP}',
          rich: { side: { fontSize: 9, fontStyle: 'italic', fontWeight: 500 } },
        },
      },
      {
        type: 'category', boundaryGap: true, triggerEvent: true, position: 'bottom', offset: 22,
        data: months.value.map((point) => FINANCE_MONTHS[point.month - 1] ?? ''),
        axisTick: { show: false }, axisLine: { show: false },
        axisLabel: { interval: 0, margin: 6, fontSize: 10, fontWeight: 600, rotate: 0, align: 'center',
          color: (_value: string, index: number) => months.value[index]?.month === spotlightMonth.value ? '#FF6900' : '#64748b' },
      },
    ],
    yAxis: { type: 'value', name: 'Rp Miliar', nameTextStyle: { color: '#64748b', fontSize: 10 }, axisLabel: { color: '#64748b', fontSize: 10, formatter: (value: number) => (value / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 0 }) }, splitLine: { lineStyle: { color: '#edf1f5' } } },
    series: [...definitions.map((definition, index) => ({
      id: definition.code, name: definition.label, type: 'bar' as const, xAxisIndex: 0, stack: 'nominal-cost', barMaxWidth: 22,
      itemStyle: { color: definition.color, opacity: spotlightComponent.value && spotlightComponent.value !== definition.code ? 0.22 : 1, borderRadius: index === definitions.length - 1 ? [3, 3, 0, 0] : 0 },
      data: months.value.flatMap((point) => { const row = compositionRows(point, mode.value)[index]; return [row?.real ?? null, row?.rkap ?? null] }),
      emphasis: { focus: 'none', itemStyle: { shadowBlur: 10, shadowColor: 'rgba(22, 34, 54, 0.18)' } },
    })), {
      id: 'selected-stack-totals', type: 'scatter' as const, xAxisIndex: 0, symbolSize: 1,
      itemStyle: { color: 'transparent' }, silent: true, tooltip: { show: false },
      label: { show: true, position: 'top', distance: 5, color: '#334155', fontSize: 10, fontWeight: 700 },
      data: labelPoints, z: 10,
    }],
  }
})
</script>

<template>
  <section class="min-w-0 rounded-2xl border border-slate-200/80 bg-white shadow-xs" aria-label="Komposisi Biaya Produksi Bulanan">
    <div class="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
      <div class="flex items-start gap-3"><HugeiconsIcon :icon="PyramidStructure01Icon" :size="30" :stroke-width="2" class="shrink-0 text-[#FF6900]" aria-hidden="true" /><div><h2 class="text-base font-extrabold text-slate-900">Komposisi Biaya Produksi Bulanan</h2><p class="mt-0.5 text-xs text-slate-500">Realisasi vs RKAP (Rp Miliar) · {{ props.analysisLabel ?? `hingga ${FINANCE_MONTHS[(months[months.length - 1]?.month ?? 0) - 1]?.toLowerCase() ?? 'periode terpilih'} ${year}` }}</p></div></div>
      <div class="flex flex-wrap items-end gap-x-4 gap-y-2">
        <span class="self-end rounded-full bg-orange-50 px-2.5 py-1 text-[10px] font-bold text-orange-700">{{ props.analysisLabel ?? `${basis === 'cumulative' ? 'Cut-off YTD' : 'Bulanan'} ${year}` }}</span>
        <div class="flex flex-col gap-1" role="group" aria-label="Ringkasan biaya">
          <span class="text-center text-[9px] font-bold uppercase tracking-widest text-slate-400">Summary</span>
          <div class="inline-flex rounded-xl bg-slate-100 p-1">
            <button type="button" class="rounded-lg px-3 py-1.5 text-[11px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500" :class="mode === 'cash-cost' ? 'bg-[#FF6900] text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'" :aria-pressed="mode === 'cash-cost'" @click="mode = 'cash-cost'">Cash Cost</button>
          </div>
        </div>
        <div class="flex flex-col gap-1 border-l border-slate-300/80 pl-4" role="group" aria-label="Rincian komponen biaya">
          <span class="text-center text-[9px] font-bold uppercase tracking-widest text-slate-400">Detail Components</span>
          <div class="inline-flex flex-wrap rounded-xl bg-slate-100 p-1">
            <button v-for="item in COMPOSITION_MODES.slice(1)" :key="item.id" type="button" class="rounded-lg px-3 py-1.5 text-[11px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500" :class="mode === item.id ? 'bg-[#FF6900] text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'" :aria-pressed="mode === item.id" @click="mode = item.id">{{ item.label }}</button>
          </div>
        </div>
      </div>
    </div>
    <div class="grid min-w-0 gap-5 p-5 xl:grid-cols-[minmax(0,72fr)_minmax(275px,28fr)] lg:p-6">
      <div ref="chartHost" class="min-w-0">
        <VChart v-if="hasData && chartWidth > 0" :option="option" :update-options="{ replaceMerge: ['series'] }" autoresize class="composition-chart w-full" @click="selectBar" @mouseover="hoverBar" @mouseout="leaveBar" @globalout="leaveChart" />
        <div v-else-if="hasData" class="composition-chart" aria-busy="true" />
        <div v-else class="composition-chart flex items-center justify-center rounded-xl bg-slate-50 text-sm text-slate-500">Data komposisi bulanan belum tersedia untuk filter ini.</div>
        <div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500"><span v-for="row in rows" :key="row.code" class="inline-flex items-center gap-1.5"><i class="size-2.5 rounded-sm" :style="{ backgroundColor: row.color }" />{{ row.label }}</span><span class="ml-auto font-medium text-slate-400">REAL / RKAP · bulan terpilih</span></div>
      </div>
      <aside class="flex min-w-0 flex-col rounded-2xl border border-slate-100 bg-slate-50 p-4" :class="mode === 'cash-cost' ? 'self-start' : 'self-stretch'" aria-live="polite">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 class="text-sm font-extrabold text-slate-800">Component Head-to-Head</h3>
            <p class="mt-0.5 text-[11px] text-slate-500">Mode: {{ activeMode.label }} · REAL vs RKAP bulanan</p>
          </div>
          <span v-if="currentPoint" class="rounded-full border border-orange-100 bg-orange-50 px-2 py-1 text-[10px] font-bold text-[#D95C0F]">{{ FINANCE_MONTHS[currentPoint.month - 1] }} {{ year }}</span>
        </div>
        <div v-if="currentPoint" class="mt-4 space-y-4">
          <div v-for="row in rows" :key="row.code" class="border-b-2 border-slate-200/90 pb-2 last:border-b-0 last:pb-0">
            <button type="button" class="-mx-1 w-[calc(100%+0.5rem)] rounded-lg border border-transparent px-1 py-2 text-left transition-[background-color,border-color,box-shadow,opacity] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500" :class="spotlightComponent && spotlightComponent !== row.code ? 'opacity-40' : 'opacity-100'" :style="spotlightComponent === row.code ? { backgroundColor: `${row.color}18`, borderColor: `${row.color}66`, boxShadow: '0 5px 14px rgba(15,23,42,0.08)' } : undefined" :aria-pressed="selectedComponent === row.code" :aria-label="`${row.label}, REAL ${amount(row.real)}, RKAP ${amount(row.rkap)}`" @mouseenter="hoveredComponent = row.code" @mouseleave="hoveredComponent = null" @focus="hoveredComponent = row.code" @blur="hoveredComponent = null" @click="selectComponent(row.code)">
            <div class="flex items-start justify-between gap-2 text-[11px]">
              <span class="flex min-w-0 items-start gap-1.5 font-bold text-slate-700"><i class="mt-1 size-2 shrink-0 rounded-full" :style="{ backgroundColor: row.color }" />{{ row.label }}</span>
              <span class="shrink-0 font-bold tabular-nums" :class="varianceClass(costVariance(row.real, row.rkap))">{{ percentage(costVariance(row.real, row.rkap)) }}</span>
            </div>
            <div class="mt-2 space-y-2 pl-3.5">
              <div>
                <div class="flex items-center justify-between gap-2 text-[10px] tabular-nums text-slate-500"><span>RKAP</span><b class="text-slate-700">{{ amount(row.rkap) }}</b></div>
                <div class="mt-1 h-2 rounded-full bg-slate-200/80"><div class="h-full rounded-full" :style="{ width: barWidth(row.rkap, rowScale(row.real, row.rkap)), backgroundColor: row.color, opacity: 0.45 }" /></div>
              </div>
              <div>
                <div class="flex items-center justify-between gap-2 text-[10px] tabular-nums text-slate-500"><span>REAL</span><b class="text-slate-800">{{ amount(row.real) }}</b></div>
                <div class="mt-1 h-2 rounded-full bg-slate-200/80"><div class="h-full rounded-full" :style="{ width: barWidth(row.real, rowScale(row.real, row.rkap)), backgroundColor: row.color }" /></div>
              </div>
            </div>
            </button>
          </div>
        </div>
        <p v-else class="mt-4 text-xs text-slate-500">Belum ada bulan dengan data komposisi.</p>
        <div v-if="currentPoint && total" class="mt-4 rounded-xl border border-orange-100 bg-orange-50 p-3">
          <div class="flex justify-between gap-2 text-xs font-extrabold text-slate-800"><span>Total {{ activeMode.label }}</span><span class="tabular-nums text-[#D95C0F]">{{ amount(total.real) }}</span></div>
          <div class="mt-1 flex justify-between gap-2 text-[11px] text-slate-600"><span>RKAP {{ amount(total.rkap) }}</span><span class="font-bold tabular-nums" :class="varianceClass(costVariance(total.real, total.rkap))">{{ percentage(costVariance(total.real, total.rkap)) }}</span></div>
          <p v-if="compositionCoverage(currentPoint, mode, 'real') !== 'complete' || compositionCoverage(currentPoint, mode, 'rkap') !== 'complete'" class="mt-2 text-[10px] text-amber-700">Rincian sebagian atau tidak cocok dengan total sumber.</p>
        </div>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.composition-chart { height: 620px; }
@media (min-width: 1280px) {
  .composition-chart { height: 920px; }
}
</style>
