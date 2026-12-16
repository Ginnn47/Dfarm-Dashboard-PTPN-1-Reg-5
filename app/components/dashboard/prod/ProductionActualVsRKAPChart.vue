<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import VChart from 'vue-echarts'
import type { AfdelingAggregate, EstateAggregate } from '~/data/production/types'

type ChartItem = EstateAggregate | AfdelingAggregate

const props = defineProps<{
  data: ChartItem[]
  maxItems?: number
  viewLevel?: 'kebun' | 'afdeling'
}>()

const getItemLabel = (item: ChartItem) => {
  if ('displayName' in item && item.displayName) return item.displayName
  if ('estate' in item && item.estate) return item.estate
  if ('afdeling' in item && item.afdeling) return item.afdeling
  return ''
}

const sorted = computed(() => {
  return [...props.data]
    .filter((d) => (d.actual != null && d.actual > 0) || (d.rkap != null && d.rkap > 0))
    .sort((a, b) => {
      const actualDifference = (b.actual ?? Number.NEGATIVE_INFINITY) - (a.actual ?? Number.NEGATIVE_INFINITY)
      if (actualDifference !== 0) return actualDifference
      return (b.rkap ?? Number.NEGATIVE_INFINITY) - (a.rkap ?? Number.NEGATIVE_INFINITY)
    })
})

const maxVisible = computed(() => props.maxItems || 7)
const hasScroll = computed(() => sorted.value.length > maxVisible.value)

// =========================================================
// VERTICAL HOVER DRAG & WHEEL SCROLL ENGINE (ZERO SCROLLBAR)
// Mengadopsi mekanisme drag & wheel stream ticker:
// Drag / scroll ke atas/bawah menggeser jendela Top 7 secara mulus.
// =========================================================
const startIndex = ref(0)
const isDragging = ref(false)
let dragStartY = 0
let dragStartIdx = 0

const maxStartIndex = computed(() => Math.max(0, sorted.value.length - maxVisible.value))

function moveRows(step: number) {
  startIndex.value = Math.max(0, Math.min(maxStartIndex.value, startIndex.value + step))
}

function onWheel(e: WheelEvent) {
  if (!hasScroll.value || e.deltaY === 0) return
  e.preventDefault()
  moveRows(Math.sign(e.deltaY))
}

function onPointerDown(e: PointerEvent) {
  if (!hasScroll.value) return
  if (e.button !== 0 && e.pointerType === 'mouse') return
  isDragging.value = true
  dragStartY = e.clientY
  dragStartIdx = startIndex.value
  const target = e.currentTarget as HTMLElement
  try {
    target.setPointerCapture(e.pointerId)
  } catch {}
}

let rafId: number | null = null

function onPointerMove(e: PointerEvent) {
  if (!isDragging.value) return
  e.preventDefault()
  const deltaY = e.clientY - dragStartY
  if (rafId !== null) return
  rafId = requestAnimationFrame(() => {
    rafId = null
    const step = Math.round(-deltaY / 26)
    startIndex.value = Math.max(0, Math.min(maxStartIndex.value, dragStartIdx + step))
  })
}

function onPointerUp(e: PointerEvent) {
  if (!isDragging.value) return
  isDragging.value = false
  if (rafId !== null) {
    cancelAnimationFrame(rafId)
    rafId = null
  }
  const target = e.currentTarget as HTMLElement
  try {
    target.releasePointerCapture(e.pointerId)
  } catch {}
}

// Reset jendela ke peringkat 1 saat dataset/level filter berubah
watch(
  () => [props.data, props.viewLevel],
  () => {
    startIndex.value = 0
  }
)

const option = computed(() => ({
  tooltip: {
    trigger: 'axis',
    axisPointer: { type: 'shadow' },
    backgroundColor: '#fff',
    borderColor: '#e2e8f0',
    borderWidth: 1,
    textStyle: { color: '#1e293b', fontSize: 12 },
    formatter(params: any[]) {
      const label = params[0]?.axisValue || ''
      const dataItem = sorted.value.find((d) => getItemLabel(d) === label)
      const afdCodeBadge = dataItem && 'matchedAfdCode' in dataItem && dataItem.matchedAfdCode ? ` (Kode: ${dataItem.matchedAfdCode})` : ''
      let html = `<div style="font-weight:600;margin-bottom:6px">${label}${afdCodeBadge}</div>`
      for (const p of params) {
        const color = p.color as string
        const name = p.seriesName as string
        const rawValue = p.value as number | null | undefined
        const value = rawValue == null ? 'Tidak tersedia' : Math.round(rawValue).toLocaleString('id-ID')
        html += `<div style="display:flex;align-items:center;gap:6px;margin-top:2px">
          <span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${color}"></span>
          <span style="flex:1">${name}</span>
          <span style="font-weight:600">${value}</span>
        </div>`
      }
      if (dataItem) {
        const varianceVal = dataItem.variance
        const varianceColor = varianceVal == null ? '#64748b' : varianceVal >= 0 ? '#059669' : '#dc2626'
        const achievementVal = dataItem.achievement
        const achievementColor =
          achievementVal == null ? '#64748b' : achievementVal >= 100 ? '#059669' : achievementVal >= 85 ? '#d97706' : '#dc2626'
        html += `<div style="border-top:1px solid #e2e8f0;margin-top:6px;padding-top:6px;font-size:11px;color:#64748b">
          Selisih: <span style="color:${varianceColor};font-weight:600">${varianceVal == null ? 'Tidak tersedia' : `${varianceVal >= 0 ? '+' : ''}${(varianceVal / 1000).toFixed(1)}K`}</span>
          &nbsp;|&nbsp; Pencapaian: <span style="font-weight:600;color:${achievementColor}">${achievementVal != null ? achievementVal.toFixed(1) + '%' : 'Tidak tersedia'}</span>
        </div>`
      }
      return html
    },
  },
  legend: {
    bottom: 2,
    itemGap: 24,
    textStyle: { fontSize: 11, color: '#64748b' },
    icon: 'roundRect',
    itemWidth: 12,
    itemHeight: 8,
  },
  grid: {
    left: props.viewLevel === 'afdeling' ? 140 : 115,
    right: 20,
    top: 16,
    bottom: 38,
  },
  xAxis: {
    type: 'value',
    splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: {
      color: '#94a3b8',
      fontSize: 11,
      formatter: (v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `${(v / 1_000).toFixed(0)}K` : String(v)),
    },
  },
  yAxis: {
    type: 'category',
    data: sorted.value.map(getItemLabel),
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: {
      color: '#475569',
      fontSize: 11,
      width: props.viewLevel === 'afdeling' ? 130 : 105,
      overflow: 'truncate',
    },
    inverse: true,
  },
  dataZoom: hasScroll.value
    ? [
        {
          type: 'inside',
          yAxisIndex: 0,
          zoomOnMouseWheel: false,
          moveOnMouseWheel: false,
          moveOnMouseMove: false,
          zoomLock: true,
          startValue: startIndex.value,
          endValue: startIndex.value + maxVisible.value - 1,
        },
      ]
    : [],
  series: [
    {
      name: 'Realisasi',
      type: 'bar',
      data: sorted.value.map((d) => d.actual),
      barWidth: 11,
      barGap: '30%',
      itemStyle: {
        color: {
          type: 'linear',
          x: 0,
          y: 0,
          x2: 1,
          y2: 0,
          colorStops: [
            { offset: 0, color: '#86efac' },
            { offset: 1, color: '#006e2d' },
          ],
        },
        borderRadius: [0, 3, 3, 0],
      },
      emphasis: { itemStyle: { color: '#15803d' } },
      
    },
    {
      name: 'RKAP',
      type: 'bar',
      data: sorted.value.map((d) => d.rkap),
      barWidth: 11,
      itemStyle: {
        color: '#f7c875',
        borderRadius: [0, 3, 3, 0],
      },
      emphasis: { itemStyle: { color: '#d88a00' } },
      
    },
  ],
  animationDuration: 400,
  animationDurationUpdate: 160,
  animationEasing: 'cubicOut' as const,
  animationEasingUpdate: 'cubicOut' as const,
}))
</script>

<template>
  <div
    data-presentation-chart-rows
    class="relative h-[480px] select-none touch-none"
    :class="hasScroll ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : ''"
    @wheel="onWheel"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
  >
    <VChart :option="option" autoresize class="h-full w-full pointer-events-auto" />
    <div
      v-if="hasScroll"
      class="absolute bottom-0 right-0 flex gap-1"
      @pointerdown.stop
    >
      <button type="button" aria-label="Baris grafik sebelumnya" :disabled="startIndex === 0" class="rounded border border-slate-200 bg-white px-2 text-slate-700 disabled:opacity-40" @click="moveRows(-maxVisible)">
        ↑
      </button>
      <button type="button" data-presentation-next aria-label="Baris grafik berikutnya" :disabled="startIndex === maxStartIndex" class="rounded border border-slate-200 bg-white px-2 text-slate-700 disabled:opacity-40" @click="moveRows(maxVisible)">
        ↓
      </button>
    </div>
  </div>
</template>
