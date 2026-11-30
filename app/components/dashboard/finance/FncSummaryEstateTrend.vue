<script setup lang="ts">
import { computed } from 'vue'
import VChart from 'vue-echarts'
import type { FinanceEstateMonthlyPoint } from '../../../../shared/api/finance.ts'
import { formatRupiahFull } from '~/utils/formatters'

const props = defineProps<{
  points: FinanceEstateMonthlyPoint[]
  cutoff: number
  year: number
  realColor: string
  rkapColor: string
}>()

const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const visible = computed(() => props.points.filter((point) => point.month >= 1 && point.month <= props.cutoff)
  .sort((left, right) => left.month - right.month))
const hasReal = computed(() => visible.value.some((point) => point.real !== null))
const hasRkap = computed(() => visible.value.some((point) => point.rkap !== null))
const hasData = computed(() => hasReal.value || hasRkap.value)
const partialReal = computed(() => hasReal.value && visible.value.some((point) => point.real === null))
const partialRkap = computed(() => hasRkap.value && visible.value.some((point) => point.rkap === null))

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char)

function axisCurrency(value: number): string {
  const absolute = Math.abs(value)
  if (absolute < 1_000) return value.toLocaleString('id-ID', { maximumFractionDigits: 0 })
  const scaled = absolute >= 1_000_000_000 ? `${(value / 1_000_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })}M`
    : absolute >= 1_000_000 ? `${(value / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 0 })}jt`
      : `${(value / 1_000).toLocaleString('id-ID', { maximumFractionDigits: 0 })}rb`
  return scaled
}

const option = computed(() => ({
  animationDuration: 380,
  grid: { left: 46, right: 12, top: 14, bottom: 52 },
  legend: { bottom: 0, icon: 'circle', itemWidth: 7, itemHeight: 7, textStyle: { fontSize: 10, color: '#475569' },
    data: [hasReal.value ? 'REAL' : null, hasRkap.value ? 'RKAP' : null].filter((value): value is string => value !== null) },
  tooltip: {
    trigger: 'axis' as const, confine: true,
    formatter: (params: Array<{ dataIndex: number }>) => {
      const point = visible.value[params[0]?.dataIndex ?? -1]
      if (!point) return ''
      const difference = point.real !== null && point.rkap !== null ? point.real - point.rkap : null
      return `<strong>${monthNames[point.month - 1]} ${props.year}</strong><br/>REAL: ${formatRupiahFull(point.real)}<br/>RKAP: ${formatRupiahFull(point.rkap)}${difference !== null ? `<br/>Selisih: ${formatRupiahFull(difference)}` : ''}${point.realNote ? `<br/><span style="display:block;max-width:220px;white-space:normal;color:#9a6700">${escapeHtml(point.realNote)}</span>` : ''}`
    },
  },
  xAxis: { type: 'category' as const, boundaryGap: false, data: visible.value.map((point) => monthNames[point.month - 1]),
    axisLine: { lineStyle: { color: '#cbd5e1' } }, axisTick: { show: false }, axisLabel: { color: '#64748b', fontSize: 10, interval: 0 } },
  yAxis: { type: 'value' as const, scale: true, splitNumber: 3,
    axisLabel: { color: '#64748b', fontSize: 10, formatter: axisCurrency },
    splitLine: { lineStyle: { color: '#e9edf4' } } },
  series: [
    { name: 'REAL', type: 'line' as const, data: visible.value.map((point) => point.real), connectNulls: false,
      symbol: 'circle', symbolSize: 6, lineStyle: { width: 2.5, color: props.realColor }, itemStyle: { color: props.realColor } },
    { name: 'RKAP', type: 'line' as const, data: visible.value.map((point) => point.rkap), connectNulls: false,
      symbol: 'emptyCircle', symbolSize: 6, lineStyle: { width: 2, type: 'dashed' as const, color: props.rkapColor }, itemStyle: { color: props.rkapColor } },
  ].filter((series) => series.name === 'REAL' ? hasReal.value : hasRkap.value),
}))
</script>

<template>
  <div>
    <div class="flex items-baseline justify-between gap-2">
      <h4 class="text-xs font-extrabold text-slate-800">Tren Bulanan Kebun</h4>
      <span class="text-[10px] font-semibold text-slate-500">REAL vs RKAP</span>
    </div>
    <VChart v-if="hasData" :option="option" autoresize class="mt-2 w-full" style="height: 192px" aria-label="Tren bulanan kebun REAL dan RKAP" />
    <p v-else class="mt-3 rounded-lg bg-slate-50 px-3 py-4 text-center text-[11px] text-slate-500">Data bulanan kebun belum tersedia.</p>
    <p v-if="hasData && !hasRkap" class="mt-1 text-[10px] text-slate-500">RKAP bulanan belum tersedia.</p>
    <p v-if="hasData && !hasReal" class="mt-1 text-[10px] text-slate-500">REAL bulanan belum tersedia.</p>
    <p v-if="partialReal || partialRkap" class="mt-1 text-[10px] text-amber-700">Sebagian {{ partialReal && partialRkap ? 'REAL dan RKAP' : partialReal ? 'REAL' : 'RKAP' }} bulanan belum tersedia; garis terputus pada bulan tersebut.</p>
  </div>
</template>
