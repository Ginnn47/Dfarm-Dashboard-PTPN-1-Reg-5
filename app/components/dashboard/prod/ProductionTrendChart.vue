<script setup lang="ts">
import { computed, ref } from 'vue'
import { useElementSize } from '@vueuse/core'
import VChart from 'vue-echarts'
import type { MonthlyAggregate } from '~/data/production/types'

const props = defineProps<{
  data: MonthlyAggregate[]
  fullData?: MonthlyAggregate[]
  selectedMonth?: number | null
}>()

const chartViewport = ref<HTMLElement | null>(null)
const { width: viewportWidth } = useElementSize(chartViewport)
const gridLeft = 52
const gridRight = 28

// Spotlight mode applies when a single month is targeted (e.g. Januari-Januari, start === end, or single month data)
const isSpotlight = computed(() => {
  if (props.selectedMonth && props.selectedMonth >= 1 && props.selectedMonth <= 12) {
    return true
  }
  return props.data.length === 1
})

const spotlightMonth = computed(() => {
  if (!isSpotlight.value) return null
  if (props.selectedMonth && props.selectedMonth >= 1 && props.selectedMonth <= 12) {
    return props.selectedMonth
  }
  if (props.data.length === 1) {
    return props.data[0].month
  }
  return null
})

// In single-month spotlight mode, use fullData (12 months) for continuous X-axis context.
// In range mode (multi-month filter e.g. Jan-Jun), display ONLY the filtered range from props.data.
const displayData = computed(() => {
  if (isSpotlight.value && props.fullData && props.fullData.length > 1) {
    return props.fullData
  }
  return props.data
})

const spotlightIndex = computed(() => {
  if (!isSpotlight.value || spotlightMonth.value == null) return -1
  const idx = displayData.value.findIndex((d) => d.month === spotlightMonth.value)
  return idx >= 0 ? idx : -1
})

const spotlightItem = computed(() => {
  if (!isSpotlight.value || spotlightIndex.value < 0) return null
  return displayData.value[spotlightIndex.value]
})

const spotlightMonthLabel = computed(() => spotlightItem.value?.monthLabel.slice(0, 3) || '')
const spotlightActual = computed(() => spotlightItem.value?.actual ?? null)
const spotlightRkap = computed(() => spotlightItem.value?.rkap ?? null)

const spotlightAchievement = computed(() => {
  if (spotlightActual.value != null && spotlightRkap.value != null && spotlightRkap.value > 0) {
    return ((spotlightActual.value / spotlightRkap.value) * 100).toFixed(1).replace('.', ',') + '%'
  }
  return '-'
})

const integerTonnes = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })
const compactTonnes = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 })
const preciseTonnes = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })

function formatTonnes(kg: number, precise = false): string {
  const formatter = precise || Math.abs(kg) < 1_000 ? preciseTonnes : compactTonnes
  return `${formatter.format(kg / 1_000)} ton`
}

function formatPointTonnes(kg: number): string {
  const tonnes = kg / 1_000
  const abs = Math.abs(tonnes)
  const formatter = abs >= 100 ? integerTonnes : abs >= 1 ? compactTonnes : preciseTonnes
  return `${formatter.format(tonnes)} ton`
}

const labelColumnWidth = computed(() => {
  const labelLengths = displayData.value.flatMap(({ actual, rkap }) =>
    [actual, rkap].map(value => value == null ? 0 : formatPointTonnes(value).length),
  )
  return Math.max(50, Math.max(0, ...labelLengths) * 5.8 + 8)
})
const plotColumnWidth = computed(() => {
  const count = Math.max(1, displayData.value.length)
  const plotWidth = Math.max(1, viewportWidth.value - gridLeft - gridRight)
  return plotWidth / count
})
const staggerHorizontalLabels = computed(() =>
  !isSpotlight.value && plotColumnWidth.value < labelColumnWidth.value,
)

function pointLabel(value: number | null, index: number, above: boolean, color: string) {
  const lastIdx = displayData.value.length - 1
  const staggerOffset = staggerHorizontalLabels.value && index % 2 === 1 ? 17 : 7
  return {
    show: value != null,
    position: above ? 'top' : 'bottom',
    distance: staggerOffset,
    rotate: 0,
    align: index === 0 ? 'left' : index === lastIdx ? 'right' : 'center',
    formatter: value == null ? '' : formatPointTonnes(value),
    color,
    fontSize: 9,
    fontWeight: 600,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderRadius: 3,
    padding: [1, 2.5],
  }
}

const option = computed(() => {
  const dList = displayData.value
  const isSpot = isSpotlight.value
  const sIdx = spotlightIndex.value
  const sMonth = spotlightMonthLabel.value
  const act = spotlightActual.value
  const rkp = spotlightRkap.value

  const months = dList.map((d) => d.monthLabel.slice(0, 3))

  const maxVal = Math.max(...dList.map((d) => Math.max(d.actual ?? 0, d.rkap ?? 0)), 0)
  const headroom = !isSpot ? 1.32 : 1.25
  const chartMax = Math.ceil(Math.max(maxVal, act || 0, rkp || 0, 1000) * headroom)

  // Spotlight Band: vertical translucent capsule behind the spotlighted month
  const spotlightBandData = dList.map((_, idx) => (isSpot && idx === sIdx ? chartMax * 0.94 : null))

  // In spotlight mode, points are rendered ONLY at sIdx (matching the On-Farm S-curve design)
  // In range mode, points and lines are continuous across the whole selected range
  const realisasiData = dList.map((d, idx) => {
    if (isSpot) {
      if (idx === sIdx && act != null) {
        return {
          value: act,
          symbol: 'circle',
          symbolSize: 13,
          itemStyle: {
            color: '#16a34a',
            borderColor: '#FFFFFF',
            borderWidth: 2.5,
            shadowBlur: 8,
            shadowColor: 'rgba(22, 163, 74, 0.45)',
          },
        }
      }
      return null
    }
    return {
      value: d.actual,
      label: pointLabel(d.actual, idx, d.rkap == null || (d.actual ?? 0) >= d.rkap, '#166534'),
      symbol: 'circle',
      symbolSize: 6,
      itemStyle: { color: '#16a34a' },
    }
  })

  const rkapData = dList.map((d, idx) => {
    if (isSpot) {
      if (idx === sIdx && rkp != null) {
        return {
          value: rkp,
          symbol: 'circle',
          symbolSize: 13,
          itemStyle: {
            color: '#f59e0b',
            borderColor: '#FFFFFF',
            borderWidth: 2.5,
            shadowBlur: 8,
            shadowColor: 'rgba(245, 158, 11, 0.45)',
          },
        }
      }
      return null
    }
    return {
      value: d.rkap,
      label: pointLabel(d.rkap, idx, d.actual == null || (d.rkap ?? 0) > d.actual, '#92400e'),
      symbol: 'circle',
      symbolSize: 6,
      itemStyle: { color: '#f59e0b' },
    }
  })

  // MarkLine configuration (ONLY in spotlight mode, matching On-Farm standard)
  const markLineData: any[] = []

  if (isSpot && sMonth) {
    const nextIdx = sIdx < dList.length - 1 ? sIdx + 1 : sIdx - 1
    const leaderMonth = months[nextIdx] || sMonth

    // 1. Vertical solid stem from 0 up to Realisasi
    if (act != null && act > 0) {
      markLineData.push([
        { coord: [sMonth, 0], symbol: 'none', lineStyle: { color: '#16a34a', width: 2.5, type: 'solid' } },
        { coord: [sMonth, act], symbol: 'none', lineStyle: { color: '#16a34a', width: 2.5, type: 'solid' } },
      ])
    }

    // 2. Vertical dashed stem between Realisasi and RKAP
    if (act != null && rkp != null) {
      const lower = Math.min(act, rkp)
      const higher = Math.max(act, rkp)
      const mid = (lower + higher) / 2
      const lowerColor = act <= rkp ? '#16a34a' : '#f59e0b'
      const higherColor = act <= rkp ? '#f59e0b' : '#16a34a'

      markLineData.push([
        { coord: [sMonth, lower], symbol: 'none', lineStyle: { color: lowerColor, width: 2, type: 'dashed' } },
        { coord: [sMonth, mid], symbol: 'none', lineStyle: { color: lowerColor, width: 2, type: 'dashed' } },
      ])
      markLineData.push([
        { coord: [sMonth, mid], symbol: 'none', lineStyle: { color: higherColor, width: 2, type: 'dashed' } },
        { coord: [sMonth, higher], symbol: 'none', lineStyle: { color: higherColor, width: 2, type: 'dashed' } },
      ])
    }

    // 3. Horizontal dashed gray projection line from Y-axis to RKAP circle
    if (rkp != null) {
      markLineData.push([
        { x: 60, yAxis: rkp, symbol: 'circle', symbolSize: 5, itemStyle: { color: '#94A3B8' }, lineStyle: { type: 'dashed', color: '#94A3B8', width: 1.25 }, label: { show: false } },
        { coord: [sMonth, rkp], symbol: 'circle', symbolSize: 5, itemStyle: { color: '#94A3B8' }, lineStyle: { type: 'dashed', color: '#94A3B8', width: 1.25 }, label: { show: false } },
      ])
    }

    // 4. Horizontal dashed gray projection line from Y-axis to Realisasi circle
    if (act != null) {
      markLineData.push([
        { x: 60, yAxis: act, symbol: 'circle', symbolSize: 5, itemStyle: { color: '#94A3B8' }, lineStyle: { type: 'dashed', color: '#94A3B8', width: 1.25 }, label: { show: false } },
        { coord: [sMonth, act], symbol: 'circle', symbolSize: 5, itemStyle: { color: '#94A3B8' }, lineStyle: { type: 'dashed', color: '#94A3B8', width: 1.25 }, label: { show: false } },
      ])
    }

    // 5. Angled leader line + formatted label for RKAP
    if (rkp != null) {
      markLineData.push([
        { coord: [sMonth, rkp], symbol: 'none', lineStyle: { color: '#f59e0b', width: 1.5, type: 'solid' } },
        {
          coord: [leaderMonth, rkp],
          symbol: 'none',
          lineStyle: { color: '#f59e0b', width: 1.5, type: 'solid' },
          label: {
            show: true,
            position: 'end',
            offset: [0, act != null && rkp <= act ? 9 : -9],
            formatter: formatTonnes(rkp),
            color: '#d97706',
            fontWeight: 700,
            fontSize: 12,
          },
        },
      ])
    }

    // 6. Angled leader line + formatted label for Realisasi
    if (act != null) {
      markLineData.push([
        { coord: [sMonth, act], symbol: 'none', lineStyle: { color: '#16a34a', width: 1.5, type: 'solid' } },
        {
          coord: [leaderMonth, act],
          symbol: 'none',
          lineStyle: { color: '#16a34a', width: 1.5, type: 'solid' },
          label: {
            show: true,
            position: 'end',
            offset: [0, rkp != null && act < rkp ? 9 : -9],
            formatter: formatTonnes(act),
            color: '#15803d',
            fontWeight: 700,
            fontSize: 12,
          },
        },
      ])
    }
  }

  const seriesList: any[] = []

  // 1. Subtle Translucent Vertical Spotlight Band (ONLY in spotlight mode)
  if (isSpot) {
    seriesList.push({
      name: 'Spotlight Band',
      type: 'bar',
      barWidth: 42,
      data: spotlightBandData,
      itemStyle: {
        color: 'rgba(232, 245, 233, 0.55)',
        borderRadius: [16, 16, 16, 16],
      },
      silent: true,
      tooltip: { show: false },
      z: 0,
    })
  }

  // 2. Realisasi Line
  seriesList.push({
    name: 'Realisasi',
    type: 'line',
    smooth: true,
    connectNulls: false,
    lineStyle: { width: 3, color: '#006e2d', type: 'solid' },
    itemStyle: { color: '#16a34a' },
    areaStyle: !isSpot
      ? {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(22, 163, 74, 0.28)' },
              { offset: 1, color: 'rgba(22, 163, 74, 0.02)' },
            ],
          },
        }
      : undefined,
    data: realisasiData,
    markLine: isSpot && markLineData.length
      ? {
          silent: true,
          data: markLineData,
        }
      : undefined,
    z: 3,
  })

  // 3. RKAP Line
  seriesList.push({
    name: 'RKAP',
    type: 'line',
    smooth: true,
    connectNulls: false,
    lineStyle: { width: 2, type: 'dashed', color: '#f59e0b' },
    itemStyle: { color: '#f59e0b' },
    data: rkapData,
    z: 2,
  })

  return {
    tooltip: {
      trigger: 'axis',
      confine: true,
      backgroundColor: '#fff',
      borderColor: '#e2e8f0',
      borderWidth: 1,
      textStyle: { color: '#1e293b', fontSize: 12 },
      formatter(params: any[]) {
        const pIdx = params[0]?.dataIndex ?? 0
        const d = dList[pIdx]
        const month = d?.monthLabel || params[0]?.axisValue || ''
        const realVal = d?.actual
        const rkapVal = d?.rkap

        let html = `<div style="font-weight:600;margin-bottom:6px">${month}</div>`
        html += `<div style="display:flex;align-items:center;gap:6px;margin-top:3px">
          <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#16a34a"></span>
          <span style="flex:1">Realisasi</span>
          <span style="font-weight:600">${realVal == null ? 'Tidak tersedia' : formatTonnes(realVal, true)}</span>
        </div>`
        html += `<div style="display:flex;align-items:center;gap:6px;margin-top:3px">
          <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#f59e0b"></span>
          <span style="flex:1">RKAP</span>
          <span style="font-weight:600">${rkapVal == null ? 'Tidak tersedia' : formatTonnes(rkapVal, true)}</span>
        </div>`

        if (realVal != null && rkapVal != null) {
          const actNum = Math.round(realVal)
          const rkpNum = Math.round(rkapVal)
          const diff = actNum - rkpNum
          const ach = rkpNum > 0 ? ((actNum / rkpNum) * 100).toFixed(1).replace('.', ',') : 'Tidak tersedia'
          html += `<div style="border-top:1px solid #e2e8f0;margin-top:6px;padding-top:6px;font-size:11px;color:#64748b">
            Variance: <span style="color:${diff >= 0 ? '#059669' : '#dc2626'};font-weight:600">${diff >= 0 ? '+' : ''}${formatTonnes(diff, true)}</span>
            &nbsp;|&nbsp; Achievement: <span style="font-weight:600">${ach}${ach === 'Tidak tersedia' ? '' : '%'}</span>
          </div>`
        }
        return html
      },
    },
    legend: {
      show: false,
    },
    grid: {
      left: gridLeft,
      right: isSpot ? 65 : gridRight,
      top: staggerHorizontalLabels.value ? 36 : 26,
      bottom: isSpot ? 30 : staggerHorizontalLabels.value ? 50 : 44,
    },
    xAxis: {
      type: 'category',
      data: months,
      axisLine: { lineStyle: { color: '#e2e8f0' } },
      axisTick: { show: false },
      axisLabel: {
        color: '#64748b',
        fontSize: 11,
        margin: isSpot ? 8 : staggerHorizontalLabels.value ? 26 : 20,
        formatter: (val: string) => (isSpot && val === sMonth ? '{highlight|' + val + '}' : val),
        rich: {
          highlight: {
            backgroundColor: '#e8f5e9',
            color: '#1b5e20',
            borderRadius: 8,
            padding: [4, 10],
            fontWeight: 700,
          },
        },
      },
    },
    yAxis: {
      type: 'value',
      name: 'ton',
      nameTextStyle: { color: '#64748b' },
      nameGap: 8,
      min: 0,
      max: chartMax,
      splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        color: '#94a3b8',
        fontSize: 11,
        formatter: (v: number) => preciseTonnes.format(v / 1_000),
      },
    },
    series: seriesList,
    animationEasing: 'cubicOut' as const,
  }
})
</script>

<template>
  <div class="space-y-2">
    <div ref="chartViewport" class="min-w-0">
      <VChart :option="option" autoresize style="height: 300px" />
    </div>

    <!-- Bottom Row: Legend on Left + Dynamic Capaian Summary on Right -->
    <div class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100/90 pt-2.5 px-1 text-xs">
      <div class="flex items-center gap-5">
        <div class="flex items-center gap-2">
          <span class="size-2.5 rounded-full bg-[#16a34a]" />
          <span class="font-medium text-slate-700">Realisasi</span>
        </div>
        <div class="flex items-center gap-2">
          <span class="size-2.5 rounded-full bg-[#f59e0b]" />
          <span class="font-medium text-slate-700">RKAP</span>
        </div>
      </div>

      <div v-if="isSpotlight && spotlightItem" class="flex items-center gap-1.5 font-medium text-slate-600">
        <span>Capaian {{ spotlightMonthLabel }}:</span>
        <span class="rounded-lg border border-[#c8e6c9] bg-[#e8f5e9] px-2.5 py-0.5 font-mono font-bold text-[#1b5e20]">
          {{ spotlightAchievement }}
        </span>
      </div>
    </div>

  </div>
</template>
