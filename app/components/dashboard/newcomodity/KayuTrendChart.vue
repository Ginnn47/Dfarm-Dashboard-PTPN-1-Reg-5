<script setup lang="ts">
import VChart from 'vue-echarts'
import { KAYU_ACTUAL_COLOR, KAYU_TARGET_COLOR, kayuCompactNumber, kayuFormat, kayuVolume, type KayuPeriod } from '~/data/kayu/analytics'

const props = defineProps<{ data: KayuPeriod[]; target: string; daily: boolean; selectedDay: number | null }>()
const emit = defineEmits<{ select: [key: number]; back: []; clearDay: [] }>()

const option = computed(() => ({
  animationDuration: 350,
  grid: { left: 52, right: 20, top: 34, bottom: 48 },
  tooltip: { trigger: 'axis', valueFormatter: (v: number | null) => kayuVolume(v), confine: true },
  legend: { bottom: 0, textStyle: { fontSize: 11, color: '#64748b' } },
  xAxis: { type: 'category', data: props.data.map(d => d.label), boundaryGap: false, axisLabel: { color: '#64748b', interval: 'auto' }, axisLine: { lineStyle: { color: '#cbd5e1' } } },
  yAxis: { type: 'value', name: 'm³', nameTextStyle: { color: '#64748b' }, axisLabel: { color: '#64748b', formatter: (v: number) => v >= 1000 ? `${kayuFormat(v / 1000, 1)}k` : kayuFormat(v, 0) }, splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } } },
  series: [
    {
      name: 'Realisasi',
      type: 'line',
      smooth: 0.4,
      smoothMonotone: 'x',
      data: props.data.map(d => {
        const deficit = d.actual != null && d.target != null && d.actual < d.target
        return {
          value: d.actual,
          itemStyle: { color: deficit ? '#e11d48' : KAYU_ACTUAL_COLOR },
          label: {
            show: d.actual != null,
            formatter: kayuCompactNumber(d.actual),
            position: deficit ? 'bottom' : 'top',
            distance: 7,
            rotate: 0,
            fontSize: 9,
            fontWeight: 700,
            color: deficit ? '#be123c' : '#166534',
            backgroundColor: 'rgba(255,255,255,0.88)',
            borderRadius: 4,
            padding: [1, 4],
          },
        }
      }),
      lineStyle: { width: 2.8, color: KAYU_ACTUAL_COLOR },
      itemStyle: { color: KAYU_ACTUAL_COLOR },
      areaStyle: {
        color: {
          type: 'linear',
          x: 0, y: 0, x2: 0, y2: 1,
          colorStops: [
            { offset: 0, color: 'rgba(22, 163, 74, 0.18)' },
            { offset: 1, color: 'rgba(22, 163, 74, 0.01)' },
          ],
        },
      },
      symbol: 'circle',
      symbolSize: 6,
      labelLayout: { hideOverlap: true },
      connectNulls: false,
    },
    {
      name: props.target,
      type: 'line',
      smooth: 0.4,
      smoothMonotone: 'x',
      data: props.data.map(d => d.target),
      lineStyle: { width: 2, color: KAYU_TARGET_COLOR, type: 'dashed' },
      itemStyle: { color: KAYU_TARGET_COLOR },
      symbol: 'circle',
      symbolSize: 4.5,
      connectNulls: false,
    },
  ],
}))
function clicked(event: { dataIndex?: number }) { if (event.dataIndex != null && props.data[event.dataIndex]) emit('select', props.data[event.dataIndex]!.key) }
</script>

<template>
  <div>
    <div class="mb-1 flex flex-wrap items-center justify-between gap-2">
      <span class="text-xs text-slate-500">{{ daily ? 'Pilih tanggal untuk melihat rincian' : 'Klik bulan untuk melihat tren harian' }}</span>
      <div v-if="daily || selectedDay" class="flex flex-wrap gap-2">
        <button v-if="daily" type="button" class="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50" @click="emit('back')">← Bulanan</button>
        <button v-if="selectedDay" type="button" class="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50" @click="emit('clearDay')">Semua hari</button>
      </div>
    </div>
    <div class="min-w-0"><VChart class="w-full" style="height: 315px" :option="option" autoresize @click="clicked" /></div>
  </div>
</template>
