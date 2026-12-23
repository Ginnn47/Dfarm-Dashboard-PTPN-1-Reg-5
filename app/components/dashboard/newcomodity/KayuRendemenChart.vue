<script setup lang="ts">
import VChart from 'vue-echarts'
import { kayuFormat, kayuSigned, kayuYieldStats, type KayuPeriod } from '~/data/kayu/analytics'
const props = defineProps<{ data: KayuPeriod[]; average: number | null; selectedDay: number | null; daily?: boolean }>()
const emit = defineEmits<{ select: [key: number] }>()
const stats = computed(() => kayuYieldStats(props.data))
const deltaTone = computed(() => {
  if (stats.value.delta == null) return 'bg-white/10 text-emerald-100/80'
  if (stats.value.delta > 0) return 'bg-emerald-400/20 text-emerald-200'
  if (stats.value.delta < 0) return 'bg-rose-400/20 text-rose-200'
  return 'bg-white/10 text-emerald-100/80'
})
const option = computed(() => ({
  grid: { left: 8, right: 8, top: 10, bottom: 20 },
  tooltip: { trigger: 'axis', confine: true, valueFormatter: (v: number | null) => v == null ? '—' : `${kayuFormat(v, 4)} m³/pohon` },
  xAxis: { type: 'category', data: props.data.map(d => d.label), axisLabel: { color: '#a7f3d0', fontSize: 9, interval: 'auto' }, axisLine: { show: false }, axisTick: { show: false } },
  yAxis: {
    type: 'value',
    show: false,
    scale: true,
    min: (v: { min: number; max: number }) => v.min - Math.max((v.max - v.min) * 0.22, 0.005),
    max: (v: { min: number; max: number }) => v.max + Math.max((v.max - v.min) * 0.22, 0.005),
  },
  series: [{
    name: 'Rendemen',
    type: 'line',
    smooth: 0.38,
    smoothMonotone: 'x',
    data: props.data.map(d => {
      const isMin = stats.value.min && d.label === stats.value.min.label && d.yield === stats.value.min.value
      const isMax = stats.value.max && d.label === stats.value.max.label && d.yield === stats.value.max.value
      return {
        value: d.yield,
        symbolSize: isMin || isMax ? 6 : 4,
        itemStyle: { color: isMin ? '#fda4af' : isMax ? '#6ee7b7' : '#ddd6fe' },
      }
    }),
    symbol: 'circle',
    lineStyle: { color: '#c4b5fd', width: 2.2 },
    areaStyle: {
      color: {
        type: 'linear',
        x: 0, y: 0, x2: 0, y2: 1,
        colorStops: [
          { offset: 0, color: 'rgba(196, 181, 253, 0.22)' },
          { offset: 1, color: 'rgba(196, 181, 253, 0.01)' },
        ],
      },
    },
    connectNulls: false,
    markLine: props.average == null ? undefined : {
      silent: true, symbol: 'none', label: { show: false },
      lineStyle: { color: '#6ee7b7', opacity: 0.7, type: 'dashed' }, data: [{ yAxis: props.average }],
    },
  }],
}))
</script>

<template>
  <div class="border-t border-white/15 pt-3.5 space-y-2">
    <div class="flex items-center justify-between gap-1">
      <div class="flex items-center gap-1.5">
        <h3 class="text-[11px] font-bold uppercase tracking-wider text-amber-200">Rendemen</h3>
        <span
          title="Rata-rata volume per batang (m³/pohon); dipengaruhi jenis kayu & kelas diameter."
          aria-label="Rata-rata volume per batang (m³/pohon); dipengaruhi jenis kayu & kelas diameter."
          class="inline-flex size-4 cursor-help items-center justify-center rounded-full border border-emerald-200/40 text-[10px] font-bold text-emerald-100"
        >i</span>
      </div>
      <span class="text-[10px] text-emerald-100/70">m³/pohon</span>
    </div>

    <div class="flex flex-wrap items-baseline justify-between gap-1.5">
      <div class="text-2xl font-extrabold tabular-nums text-violet-200">{{ kayuFormat(average, 4) }}</div>
      <span v-if="stats.delta != null && stats.previous" class="inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums" :class="deltaTone" :title="`Perubahan ${stats.latest?.label} terhadap ${stats.previous.label}`">
        {{ stats.delta > 0 ? '↑' : stats.delta < 0 ? '↓' : '•' }} {{ kayuSigned(stats.delta, 3) }} vs {{ daily ? `tgl ${stats.previous.label}` : stats.previous.label }}
      </span>
    </div>

    <div data-presentation-mini-chart class="w-full"><VChart class="w-full" style="height: 100px" :option="option" autoresize @click="(e: { dataIndex: number }) => data[e.dataIndex] && emit('select', data[e.dataIndex]!.key)" /></div>

    <div v-if="stats.min && stats.max" class="flex items-center justify-between gap-1 border-t border-white/10 pt-2 text-[10.5px] tabular-nums text-emerald-100/85">
      <span :title="`Terendah: ${stats.min.label} (${kayuFormat(stats.min.value, 4)} m³/phn)`">Min <strong class="text-rose-200">{{ kayuFormat(stats.min.value, 3) }}</strong></span>
      <span :title="`Rerata tertimbang: ${kayuFormat(average, 4)} m³/phn`">Avg <strong class="text-emerald-200">{{ kayuFormat(average, 3) }}</strong></span>
      <span :title="`Tertinggi: ${stats.max.label} (${kayuFormat(stats.max.value, 4)} m³/phn)`">Maks <strong class="text-emerald-200">{{ kayuFormat(stats.max.value, 3) }}</strong></span>
    </div>
  </div>
</template>
