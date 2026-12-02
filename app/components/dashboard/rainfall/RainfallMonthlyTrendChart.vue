<script setup lang="ts">
import { computed } from 'vue'
import VChart from 'vue-echarts'
import { ChartBarLineIcon } from '@hugeicons/core-free-icons'
import type { RainfallAggregationMode, RainfallMonthlyPoint } from '../../../../shared/api/rainfall'
import {
  formatRainfallInt,
  formatRainfallNumber,
  getMonthClassColor,
  getMonthClassLabel,
  RAINFALL_MONTH_SHORT,
} from '~/utils/rainfallPresentation'

const props = defineProps<{
  series: RainfallMonthlyPoint[]
  selectedYear: 'ALL' | number
  selectedEstateLabel: string | null
  agregasi: RainfallAggregationMode
  sourceFooter?: string
}>()

const description = computed(() => {
  const modeText =
    props.agregasi === 'max'
      ? 'nilai puncak tertinggi antar kebun melapor'
      : 'rata-rata tertimbang kebun aktif melapor'
  if (props.selectedEstateLabel) {
    const yearText = props.selectedYear === 'ALL' ? 'gabungan lintas tahun' : `tahun ${props.selectedYear}`
    return `Profil volume curah hujan (mm) & Hari Hujan (HH) ${props.selectedEstateLabel} (${yearText}).`
  }
  if (props.selectedYear === 'ALL') {
    return `Kalkulasi gabungan lintas tahun (${modeText}) — 1 seri batang agregat + 1 kurva Hari Hujan.`
  }
  return `Agregasi bulanan tahun ${props.selectedYear} (${modeText}) dengan ambang Basah (100 mm) & Kering (60 mm).`
})

const footerText = computed(() => {
  const scopeNote =
    props.selectedYear === 'ALL'
      ? 'Saat "Semua Tahun" aktif, grafik selalu menyajikan 1 seri batang agregat gabungan + 1 garis Hari Hujan.'
      : `Menampilkan profil agregat bulanan tahun ${props.selectedYear} · Garis putus: ambang Schmidt-Ferguson 100 mm & 60 mm.`
  return props.sourceFooter ? `${scopeNote} · ${props.sourceFooter}` : scopeNote
})

const hasData = computed(() => props.series.length > 0 && props.series.some((p) => p.reportingEstateCount > 0 || p.rainfallMm > 0))

const chartOption = computed(() => {
  const categories = props.series.map((p) => RAINFALL_MONTH_SHORT[p.month - 1] ?? p.monthLabel.slice(0, 3))
  const barData = props.series.map((p) => ({
    value: Number(p.rainfallMm.toFixed(1)),
    itemStyle: {
      color: getMonthClassColor(p.monthClass),
      borderRadius: [6, 6, 0, 0],
    },
  }))
  const lineData = props.series.map((p) => Number(p.rainyDays.toFixed(1)))

  const maxBar = Math.max(...props.series.map((p) => p.rainfallMm), 120)
  const yMax = Math.ceil((maxBar * 1.16) / 50) * 50

  return {
    animationDuration: 550,
    animationEasing: 'cubicOut',
    grid: {
      left: 52,
      right: 50,
      top: 30,
      bottom: 34,
      containLabel: false,
    },
    tooltip: {
      trigger: 'axis',
      axisPointer: {
        type: 'shadow',
        shadowStyle: { color: 'rgba(15, 23, 42, 0.05)' },
      },
      backgroundColor: '#ffffff',
      borderColor: '#e2e8f0',
      borderWidth: 1,
      borderRadius: 12,
      padding: [11, 14],
      extraCssText: 'box-shadow: 0 10px 28px rgba(15, 23, 42, 0.14);',
      textStyle: { color: '#0f172a', fontSize: 12 },
      formatter: (params: any) => {
        const list = Array.isArray(params) ? params : [params]
        const idx = list[0]?.dataIndex ?? 0
        const pt = props.series[idx]
        if (!pt) return ''
        const dotColor = getMonthClassColor(pt.monthClass)
        const peakText = pt.maxDailyMm > 0
          ? `${formatRainfallNumber(pt.maxDailyMm, 1)} mm${pt.peakEstateName ? ` <span style="color:#94a3b8;font-weight:500">(${pt.peakEstateName})</span>` : ''}`
          : '—'
        const intensityText = pt.intensityMmPerDay !== null
          ? `${formatRainfallNumber(pt.intensityMmPerDay, 1)} mm/HH`
          : '—'

        return `
          <div style="min-width:230px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid #f1f5f9">
              <strong style="font-size:13.5px;font-weight:800;color:#0f172a">${pt.monthLabel}</strong>
              <span style="display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;color:${dotColor}">
                <span style="width:7px;height:7px;border-radius:99px;background:${dotColor};display:inline-block"></span>
                ${getMonthClassLabel(pt.monthClass)}
              </span>
            </div>
            <div style="display:grid;grid-template-columns:1fr auto;gap:5px 14px;font-size:12px;line-height:1.45">
              <span style="display:inline-flex;align-items:center;gap:6px;color:#64748b"><span style="width:8px;height:8px;border-radius:99px;background:${dotColor};display:inline-block"></span>Curah Hujan (CH)</span>
              <strong style="color:#0f172a;font-variant-numeric:tabular-nums">${formatRainfallNumber(pt.rainfallMm, 1)} mm</strong>
              <span style="display:inline-flex;align-items:center;gap:6px;color:#64748b"><span style="width:8px;height:8px;border-radius:99px;background:#059669;display:inline-block"></span>Hari Hujan (HH)</span>
              <strong style="color:#0f172a;font-variant-numeric:tabular-nums">${formatRainfallNumber(pt.rainyDays, 1)} hari</strong>
              <span style="display:inline-flex;align-items:center;gap:6px;color:#64748b"><span style="width:8px;height:8px;border-radius:99px;background:#0d9488;display:inline-block"></span>Intensitas</span>
              <strong style="color:#0f172a;font-variant-numeric:tabular-nums">${intensityText}</strong>
              <span style="display:inline-flex;align-items:center;gap:6px;color:#64748b"><span style="width:8px;height:8px;border-radius:99px;background:#e11d48;display:inline-block"></span>Puncak Harian</span>
              <strong style="color:#0f172a;font-variant-numeric:tabular-nums">${peakText}</strong>
              <span style="display:inline-flex;align-items:center;gap:6px;color:#64748b"><span style="width:8px;height:8px;border-radius:99px;background:#94a3b8;display:inline-block"></span>Kebun Melapor</span>
              <strong style="color:#334155;font-variant-numeric:tabular-nums">${formatRainfallInt(pt.reportingEstateCount)} kebun-thn</strong>
            </div>
          </div>
        `
      },
    },
    xAxis: {
      type: 'category',
      data: categories,
      axisLine: { lineStyle: { color: '#cbd5e1' } },
      axisTick: { show: false },
      axisLabel: { color: '#475569', fontSize: 11, fontWeight: 600 },
    },
    yAxis: [
      {
        type: 'value',
        name: 'mm',
        min: 0,
        max: yMax,
        nameTextStyle: { color: '#64748b', fontSize: 11, fontWeight: 600, align: 'right', padding: [0, 6, 0, 0] },
        splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
        axisLabel: {
          color: '#64748b',
          fontSize: 11,
          formatter: (val: number) => val.toLocaleString('id-ID'),
        },
      },
      {
        type: 'value',
        name: 'Hari',
        min: 0,
        max: 31,
        interval: 10,
        nameTextStyle: { color: '#059669', fontSize: 11, fontWeight: 600, align: 'left', padding: [0, 0, 0, 6] },
        splitLine: { show: false },
        axisLabel: { color: '#059669', fontSize: 11 },
      },
    ],
    series: [
      {
        name: 'Curah Hujan (mm)',
        type: 'bar',
        barMaxWidth: 38,
        data: barData,
        markLine: {
          symbol: ['none', 'none'],
          silent: true,
          animation: false,
          data: [
            {
              yAxis: 100,
              lineStyle: { color: '#0284c7', type: 'dashed', width: 1.4 },
              label: {
                show: true,
                position: 'insideEndTop',
                formatter: 'Batas Basah (100 mm)',
                color: '#0284c7',
                fontSize: 10,
                fontWeight: 700,
                backgroundColor: 'rgba(255,255,255,0.88)',
                padding: [2, 5],
                borderRadius: 4,
              },
            },
            {
              yAxis: 60,
              lineStyle: { color: '#d97706', type: 'dashed', width: 1.4 },
              label: {
                show: true,
                position: 'insideEndBottom',
                formatter: 'Batas Kering (60 mm)',
                color: '#d97706',
                fontSize: 10,
                fontWeight: 700,
                backgroundColor: 'rgba(255,255,255,0.88)',
                padding: [2, 5],
                borderRadius: 4,
              },
            },
          ],
        },
      },
      {
        name: 'Hari Hujan (HH)',
        type: 'line',
        yAxisIndex: 1,
        smooth: 0.35,
        symbol: 'circle',
        symbolSize: 8,
        itemStyle: {
          color: '#059669',
          borderColor: '#ffffff',
          borderWidth: 2,
        },
        lineStyle: {
          color: '#059669',
          width: 2.6,
        },
        data: lineData,
      },
    ],
  }
})
</script>

<template>
  <DashboardReusableChartCard
    title="Tren Curah Hujan & Hari Hujan Bulanan"
    :description="description"
    :icon="ChartBarLineIcon"
    icon-tone="emerald"
    :icon-size="30"
    header-variant="prominent"
    :state="hasData ? 'populated' : 'empty'"
    empty-title="Belum ada data tren bulanan"
    empty-description="Tidak ditemukan curah hujan aktif untuk kombinasi filter yang dipilih."
    :footer="footerText"
  >
    <template #actions>
      <div class="flex flex-wrap items-center justify-end gap-1.5 text-[11px] font-semibold">
        <span class="inline-flex items-center gap-1.5 rounded-lg bg-sky-50 px-2 py-1 text-sky-700 border border-sky-200/70">
          <span class="size-2 rounded-xs bg-sky-600" aria-hidden="true" />
          Basah (&gt;100)
        </span>
        <span class="inline-flex items-center gap-1.5 rounded-lg bg-teal-50 px-2 py-1 text-teal-700 border border-teal-200/70">
          <span class="size-2 rounded-xs bg-teal-500" aria-hidden="true" />
          Lembap (60–100)
        </span>
        <span class="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2 py-1 text-amber-700 border border-amber-200/70">
          <span class="size-2 rounded-xs bg-amber-500" aria-hidden="true" />
          Kering (&lt;60)
        </span>
        <span class="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2 py-1 text-emerald-700 border border-emerald-200/70">
          <span class="h-0.5 w-3 rounded-full bg-emerald-600" aria-hidden="true" />
          Hari Hujan
        </span>
      </div>
    </template>

    <ClientOnly>
      <div class="h-full min-h-[430px] w-full xl:min-h-[585px]">
        <VChart :option="chartOption" autoresize class="h-full w-full" />
      </div>
      <template #fallback>
        <div class="flex h-[430px] xl:h-[585px] w-full items-center justify-center rounded-xl bg-slate-50 text-xs text-slate-400">
          Menyiapkan grafik tren bulanan...
        </div>
      </template>
    </ClientOnly>
  </DashboardReusableChartCard>
</template>