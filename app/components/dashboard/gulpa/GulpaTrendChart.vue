<script setup lang="ts">
import VChart from 'vue-echarts'
import { gulpaCompactShort, gulpaFormat, gulpaPercent, type GulpaTrendPoint } from '~/data/gulpa/analytics'

const props = defineProps<{
  data: GulpaTrendPoint[]
  daily: boolean
  monthLabel?: string | null
  selectedDay?: number | null
}>()

const emit = defineEmits<{
  select: [key: number]
  back: []
  clearDay: []
}>()

const hasRkap = computed(() => props.data.some(p => p.rkap > 0))

const holidayRanges = computed(() => {
  if (props.daily) return []
  const ranges: Array<[{ xAxis: string; name?: string }, { xAxis: string }]> = []
  const idx = props.data.findIndex(p => p.hasHolidayEvent)
  if (idx >= 0) {
    const start = props.data[idx]!.label
    const end = props.data[Math.min(props.data.length - 1, idx + 1)]!.label
    ranges.push([{ xAxis: start, name: 'Idulfitri · Bebas Cukai' }, { xAxis: end }])
  }
  return ranges
})

const option = computed(() => {
  const maxKg = Math.max(100, ...props.data.map(d => Math.max(d.cukai, d.rkap)))
  const maxHok = Math.max(10, ...props.data.map(d => d.hokPenderes))
  const fmtKgAxis = (v: number) => v >= 1000 ? `${gulpaFormat(v / 1000, maxKg >= 10_000 ? 0 : 1)}t` : gulpaFormat(v, 0)
  const fmtHokAxis = (v: number) => v >= 1000 ? `${gulpaFormat(v / 1000, 1)}k` : gulpaFormat(v, 0)
  const hokSeriesLabel = props.daily ? 'Penderes (Org)' : 'HOK Penderes'

  return {
    animationDuration: 360,
    grid: { left: 50, right: 50, top: 36, bottom: 44 },
    tooltip: {
      trigger: 'axis',
      axisPointer: {
        type: props.daily ? 'line' : 'shadow',
        shadowStyle: { color: 'rgba(15, 23, 42, 0.04)' },
      },
      confine: true,
      backgroundColor: '#ffffff',
      borderColor: '#e2e8f0',
      borderWidth: 1,
      extraCssText: 'box-shadow: 0 8px 24px rgba(15, 23, 42, 0.10); border-radius: 12px; padding: 10px 12px;',
      textStyle: { color: '#0f172a', fontSize: 12 },
      formatter: (params: Array<{ dataIndex?: number }>) => {
        const i = params?.[0]?.dataIndex
        if (i == null || !props.data[i]) return ''
        const d = props.data[i]!
        const noteLine = d.notes.length
          ? `<div style="margin-top:6px;color:#be123c;font-size:11px;font-weight:600">Catatan: ${d.notes.join('; ')}</div>`
          : ''
        const hintBadge = props.daily
          ? ''
          : `<span style="font-size:10px;font-weight:700;color:#15803d;background:#ecfdf5;padding:1px 6px;border-radius:999px">Klik: Tren Harian</span>`
        return `
          <div style="min-width:215px">
            <div style="font-weight:800;margin-bottom:6px;color:#0f172a;display:flex;justify-content:space-between;align-items:center;gap:10px">
              <span>${d.fullLabel}</span>
              ${hintBadge}
            </div>
            <div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:2px"><span style="color:#64748b">Realisasi Cukai</span><b style="color:#15803d">${gulpaFormat(d.cukai, props.daily ? 1 : 0)} Kg</b></div>
            <div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:2px"><span style="color:#64748b">${props.daily ? 'RKAP Harian' : 'RKAP Cukai'}</span><b style="color:#d97706">${d.rkap > 0 ? `${gulpaFormat(d.rkap, props.daily ? 1 : 0)} Kg (${gulpaPercent(d.achievement)})` : 'Tanpa RKAP'}</b></div>
            <div style="display:flex;justify-content:space-between;gap:12px"><span style="color:#64748b">Bagian Petani</span><b style="color:#b45309">${gulpaFormat(d.petani, props.daily ? 1 : 0)} Kg</b></div>
            <div style="border-top:1px solid #f1f5f9;margin:6px 0;padding-top:6px;display:flex;justify-content:space-between;gap:12px"><span style="color:#64748b">${hokSeriesLabel}</span><b style="color:#0284c7">${gulpaFormat(d.hokPenderes, 0)} ${props.daily ? 'Org' : 'HOK'}</b></div>
            <div style="display:flex;justify-content:space-between;gap:12px;font-size:11px;color:#64748b"><span>Hanca · Yield</span><b style="color:#334155">${gulpaFormat(d.hanca, 1)} ph/org · ${gulpaFormat(d.yieldPerTree, 3)} Kg/ph</b></div>
            ${noteLine}
          </div>
        `
      },
    },
    legend: {
      bottom: 0,
      itemWidth: 12,
      itemHeight: 8,
      textStyle: { fontSize: 11, color: '#64748b' },
    },
    xAxis: {
      type: 'category',
      boundaryGap: !props.daily,
      data: props.data.map(d => d.label),
      axisLabel: { color: '#475569', fontSize: props.daily ? 10 : 11, fontWeight: 600, interval: props.daily ? 'auto' : 0 },
      axisLine: { lineStyle: { color: '#cbd5e1' } },
      axisTick: { show: false },
    },
    yAxis: [
      {
        type: 'value',
        name: 'Cukai (Kg)',
        nameTextStyle: { color: '#64748b', fontSize: 10.5, padding: [0, 0, 0, 6] },
        max: Math.ceil(maxKg * 1.18),
        axisLabel: { color: '#64748b', fontSize: 10.5, formatter: fmtKgAxis },
        splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
      },
      {
        type: 'value',
        name: hokSeriesLabel,
        nameTextStyle: { color: '#0284c7', fontSize: 10.5, padding: [0, 6, 0, 0] },
        // Give daily Penderes extra headroom so the blue area stays calm beneath Realisasi vs RKAP.
        max: Math.ceil(maxHok * (props.daily ? 1.55 : 1.25)),
        axisLabel: { color: '#0284c7', fontSize: 10, formatter: fmtHokAxis },
        splitLine: { show: false },
      },
    ],
    series: props.daily
      ? [
          {
            name: hokSeriesLabel,
            type: 'line',
            yAxisIndex: 1,
            smooth: 0.4,
            smoothMonotone: 'x',
            z: 1,
            symbol: 'none',
            lineStyle: { width: 1.6, color: 'rgba(2, 132, 199, 0.7)' },
            itemStyle: { color: '#0284c7' },
            areaStyle: {
              color: {
                type: 'linear',
                x: 0, y: 0, x2: 0, y2: 1,
                colorStops: [
                  { offset: 0, color: 'rgba(14, 165, 233, 0.16)' },
                  { offset: 1, color: 'rgba(14, 165, 233, 0.01)' },
                ],
              },
            },
            data: props.data.map(d => d.hokPenderes),
          },
          ...(hasRkap.value
            ? [{
                name: 'RKAP Harian',
                type: 'line',
                yAxisIndex: 0,
                smooth: 0.35,
                smoothMonotone: 'x',
                z: 2,
                symbol: 'none',
                lineStyle: { width: 2.2, color: '#f59e0b', type: 'dashed' },
                itemStyle: { color: '#f59e0b' },
                areaStyle: {
                  color: {
                    type: 'linear',
                    x: 0, y: 0, x2: 0, y2: 1,
                    colorStops: [
                      { offset: 0, color: 'rgba(245, 158, 11, 0.14)' },
                      { offset: 1, color: 'rgba(245, 158, 11, 0.01)' },
                    ],
                  },
                },
                data: props.data.map(d => d.rkap),
              }]
            : []),
          {
            name: 'Realisasi Cukai',
            type: 'line',
            yAxisIndex: 0,
            smooth: 0.38,
            smoothMonotone: 'x',
            z: 3,
            symbol: 'circle',
            symbolSize: 6,
            lineStyle: { width: 2.8, color: '#279947' },
            itemStyle: { color: '#279947' },
            areaStyle: {
              color: {
                type: 'linear',
                x: 0, y: 0, x2: 0, y2: 1,
                colorStops: [
                  { offset: 0, color: 'rgba(39, 153, 71, 0.24)' },
                  { offset: 1, color: 'rgba(39, 153, 71, 0.02)' },
                ],
              },
            },
            data: props.data.map(d => {
              const selected = props.selectedDay != null && props.selectedDay === d.key
              const deficit = d.rkap > 0 && d.cukai < d.rkap
              return {
                value: d.cukai,
                symbolSize: selected ? 9 : 5.5,
                itemStyle: {
                  color: selected ? '#279947' : '#ffffff',
                  borderColor: deficit ? '#e11d48' : '#279947',
                  borderWidth: selected ? 2.8 : 2,
                },
              }
            }),
          },
        ]
      : [
          // Monthly view: HOK Penderes as soft blue area behind lead Oren RKAP vs Hijau Realisasi bars.
          {
            name: hokSeriesLabel,
            type: 'line',
            yAxisIndex: 1,
            smooth: 0.4,
            smoothMonotone: 'x',
            z: 1,
            symbol: 'circle',
            symbolSize: 5.5,
            lineStyle: { width: 2, color: '#0284c7' },
            itemStyle: { color: '#0284c7', borderColor: '#ffffff', borderWidth: 1.5 },
            areaStyle: {
              color: {
                type: 'linear',
                x: 0, y: 0, x2: 0, y2: 1,
                colorStops: [
                  { offset: 0, color: 'rgba(14, 165, 233, 0.24)' },
                  { offset: 1, color: 'rgba(14, 165, 233, 0.02)' },
                ],
              },
            },
            markArea: holidayRanges.value.length
              ? {
                  silent: true,
                  itemStyle: { color: 'rgba(255, 228, 230, 0.45)', borderRadius: 6 },
                  label: { show: true, position: 'insideTop', color: '#be123c', fontSize: 10, fontWeight: 700, distance: 6 },
                  data: holidayRanges.value,
                }
              : undefined,
            data: props.data.map(d => d.hokPenderes),
          },
          ...(hasRkap.value
            ? [{
                name: 'RKAP Cukai',
                type: 'bar',
                yAxisIndex: 0,
                barMaxWidth: 18,
                barGap: '14%',
                z: 2,
                itemStyle: {
                  color: '#f59e0b',
                  borderRadius: [5, 5, 0, 0],
                },
                data: props.data.map(d => d.rkap),
              }]
            : []),
          {
            name: 'Realisasi Cukai',
            type: 'bar',
            yAxisIndex: 0,
            barMaxWidth: 18,
            z: 3,
            itemStyle: {
              color: '#279947',
              borderRadius: [5, 5, 0, 0],
            },
            labelLayout: { hideOverlap: true },
            data: props.data.map(d => ({
              value: d.cukai,
              itemStyle: {
                color: '#279947',
                borderRadius: [5, 5, 0, 0],
              },
              label: {
                show: d.cukai > 0,
                formatter: gulpaCompactShort(d.cukai),
                position: 'top',
                distance: 5,
                rotate: 0,
                fontSize: 9.5,
                fontWeight: 700,
                color: '#166534',
                backgroundColor: 'rgba(255,255,255,0.88)',
                borderRadius: 4,
                padding: [1, 4],
              },
            })),
          },
        ],
  }
})

function onChartClick(event: { dataIndex?: number }) {
  if (event.dataIndex != null && props.data[event.dataIndex]) {
    emit('select', props.data[event.dataIndex]!.key)
  }
}
</script>

<template>
  <div>
    <div class="mb-1.5 flex flex-wrap items-center justify-between gap-2">
      <span class="text-xs text-slate-500">
        {{ daily ? `Menampilkan tren harian ${monthLabel ?? ''} · Klik tanggal untuk menyorot` : 'Klik bar bulan untuk melihat tren harian' }}
      </span>
      <div v-if="daily || selectedDay" class="flex flex-wrap gap-1.5">
        <button
          v-if="daily"
          type="button"
          class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
          @click="emit('back')"
        >
          ← Bulanan
        </button>
        <button
          v-if="selectedDay"
          type="button"
          class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
          @click="emit('clearDay')"
        >
          Semua hari
        </button>
      </div>
    </div>
    <div class="min-w-0">
      <VChart class="w-full" style="height: 340px" :option="option" autoresize @click="onChartClick" />
    </div>
  </div>
</template>
