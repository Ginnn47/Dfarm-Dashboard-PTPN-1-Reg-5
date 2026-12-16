<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import VChart from 'vue-echarts'
import { HugeiconsIcon } from '@hugeicons/vue'
import { TrendingUpDownIcon } from '@hugeicons/core-free-icons'
import type { FinanceCashCostData, FinanceCostDetailItem } from '../../../../shared/api/finance.ts'
import { formatRupiahFull } from '~/utils/formatters'
import { estateVariancePercent } from '~/utils/financeEstateTrend'

const props = defineProps<{
  data: FinanceCashCostData
  basis: 'monthly' | 'cumulative'
  analysisLabel?: string
}>()

const chartHost = ref<HTMLElement | null>(null)
const chartWidth = ref(0)
let chartObserver: ResizeObserver | null = null

type FinanceVarianceRow = FinanceCostDetailItem & { group: string }
const rows = computed<FinanceVarianceRow[]>(() => [
  ...props.data.costHierarchy.plantCost.items.map((item) => ({ ...item, group: 'Biaya Tanaman' })),
  ...props.data.costHierarchy.processingCost.items.map((item) => ({ ...item, group: 'Biaya Pengolahan' })),
]
  .filter((item) => item.real !== null && Number.isFinite(item.real)
    && item.rkap !== null && Number.isFinite(item.rkap)
    && item.variance !== null && Number.isFinite(item.variance))
  .sort((a, b) => b.variance! - a.variance!))
const formatMillions = (value: number) => value.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const formatSignedMillions = (value: number) => `${value > 0 ? '+' : ''}${formatMillions(value)}`
const formatSignedPercent = (value: number) => `${value > 0 ? '+' : ''}${value.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}% vs RKAP`
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)

onMounted(() => {
  if (!chartHost.value) return
  chartWidth.value = chartHost.value.clientWidth
  chartObserver = new ResizeObserver(([entry]) => { chartWidth.value = entry?.contentRect.width ?? 0 })
  chartObserver.observe(chartHost.value)
})
onUnmounted(() => chartObserver?.disconnect())

const option = computed(() => {
  const data = rows.value
  const magnitude = Math.max(1, ...data.map((item) => Math.abs(item.variance! / 1_000_000)))
  const extent = magnitude * 1.18
  const narrow = chartWidth.value < 640

  return {
    animation: true,
    animationDuration: 450,
    grid: { left: narrow ? 125 : 195, right: narrow ? 45 : 95, top: 16, bottom: 53 },
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true,
      backgroundColor: '#fff', borderColor: '#e2e8f0', borderWidth: 1,
      extraCssText: 'border-radius:12px;box-shadow:0 12px 30px rgba(15,23,42,.14);',
      textStyle: { color: '#334155', fontSize: 11 },
      formatter: (params: Array<{ dataIndex?: number }>) => {
        const item = data[params?.[0]?.dataIndex ?? -1]
        if (!item) return ''
        const tone = item.variance! > 0 ? '#D64545' : item.variance! < 0 ? '#22B573' : '#64748b'
        const tint = item.variance! > 0 ? '#fff1f1' : item.variance! < 0 ? '#ecfdf5' : '#f1f5f9'
        const status = item.variance! > 0 ? 'Melebihi Anggaran' : item.variance! < 0 ? 'Di Bawah Anggaran' : 'Sesuai Anggaran'
        const direction = item.variance! > 0 ? '↑' : item.variance! < 0 ? '↓' : '•'
        const difference = `${item.variance! > 0 ? '+' : ''}${formatRupiahFull(item.variance)}`
        const variancePercent = estateVariancePercent(item.real, item.rkap)
        const percentLabel = variancePercent !== null && Number.isFinite(variancePercent)
          ? formatSignedPercent(variancePercent) : 'Persentase tidak tersedia'
        return `<div style="width:280px;max-width:calc(100vw - 48px);line-height:1.45;font-variant-numeric:tabular-nums;white-space:normal">
          <div style="font-size:13px;font-weight:750;color:#0f172a;overflow-wrap:anywhere">${escapeHtml(item.label)}</div>
          <div style="margin-top:2px;color:#64748b;font-size:11px">${escapeHtml(item.group)}</div>
          <div style="display:inline-block;margin-top:10px;padding:4px 9px;border-radius:999px;background:${tint};color:${tone};font-size:11px;font-weight:700">${direction} ${status}</div>
          <div style="margin-top:11px;color:#64748b;font-size:10px;font-weight:600">Nilai Selisih</div>
          <div style="margin-top:2px;color:${tone};font-size:18px;font-weight:800;line-height:1.25;overflow-wrap:anywhere">${difference}</div>
          <div style="margin-top:3px;text-align:right;color:${variancePercent === null ? '#64748b' : tone};font-size:10px;font-weight:600">${percentLabel}</div>
          <div style="margin-top:10px;padding-top:8px;border-top:1px solid #e2e8f0;display:grid;grid-template-columns:auto 1fr;column-gap:12px;row-gap:4px;font-size:11px">
            <span style="color:#64748b">REAL</span><b style="color:#0f172a;text-align:right">${formatRupiahFull(item.real)}</b>
            <span style="color:#64748b">RKAP</span><b style="color:#0f172a;text-align:right">${formatRupiahFull(item.rkap)}</b>
          </div>
        </div>`
      },
    },
    xAxis: {
      type: 'value', min: -extent, max: extent,
      name: 'Variance (Rp Juta)', nameLocation: 'middle', nameGap: 31,
      nameTextStyle: { color: '#64748b', fontSize: 10 },
      axisLabel: { color: '#64748b', fontSize: 10, formatter: (value: number) => formatMillions(value) },
      axisLine: { show: false }, axisTick: { show: false },
      splitLine: { lineStyle: { color: '#f1f5f9', width: 1 } },
    },
    yAxis: {
      type: 'category', inverse: true, data: data.map((item) => item.label),
      axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: '#475569', fontSize: narrow ? 9 : 10, width: narrow ? 105 : 175, overflow: 'truncate' },
    },
    series: [{
      id: 'cash-cost-variance', type: 'bar', barMaxWidth: 18, barCategoryGap: '35%',
      data: data.map((item) => {
        const value = item.variance! / 1_000_000
        return {
          value,
          itemStyle: { color: value > 0 ? '#D64545' : value < 0 ? '#22B573' : '#94a3b8', borderRadius: 9 },
          label: { show: true, position: value < 0 ? 'left' : 'right' },
        }
      }),
      label: { color: '#475569', fontSize: 10, fontWeight: 600, distance: 6, formatter: (params: { value: number }) => formatSignedMillions(params.value) },
      emphasis: { focus: 'self', itemStyle: { shadowBlur: 10, shadowColor: 'rgba(15,23,42,.18)' } },
      markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: '#64748b', width: 1.5 }, data: [{ xAxis: 0 }] },
    }],
  }
})
</script>

<template>
  <section class="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6" aria-label="Variance Biaya terhadap RKAP">
    <div class="flex items-start gap-3">
      <HugeiconsIcon :icon="TrendingUpDownIcon" :size="30" :stroke-width="2" class="shrink-0 text-[#FF6900]" aria-hidden="true" />
      <div>
        <h2 class="text-base font-extrabold text-slate-900">Variance Biaya terhadap RKAP</h2>
        <p class="mt-0.5 text-xs text-slate-500">Selisih biaya REAL − RKAP per komponen Cash Cost ({{ analysisLabel ?? (basis === 'cumulative' ? 'YTD' : 'Bulanan') }}).</p>
      </div>
      <span class="ml-auto hidden shrink-0 rounded-full bg-slate-100 px-3 py-1.5 text-[10px] font-semibold text-slate-600 lg:inline-flex">Variance = REAL − RKAP</span>
    </div>
    <div class="mt-4 grid gap-2 text-center sm:grid-cols-2" aria-label="Arti arah variance biaya">
      <div class="rounded-xl bg-emerald-50 px-3 py-2 text-[11px] text-emerald-800"><strong class="block text-xs">↓ Di bawah RKAP</strong>Biaya Realisasi lebih rendah dari anggaran</div>
      <div class="rounded-xl bg-rose-50 px-3 py-2 text-[11px] text-rose-800"><strong class="block text-xs">↑ Melebihi RKAP</strong>Biaya Realisasi lebih tinggi dari anggaran</div>
    </div>
    <div ref="chartHost" class="mt-4 min-w-0">
      <VChart v-if="rows.length && chartWidth > 0" :option="option" autoresize class="finance-variance-chart w-full" :style="{ height: chartWidth < 640 ? '500px' : '560px', width: '100%' }" />
      <div v-else-if="rows.length" class="h-[500px] w-full sm:h-[560px]" aria-busy="true" />
      <div v-else class="flex h-48 items-center justify-center rounded-xl bg-slate-50 px-4 text-center text-sm text-slate-500">Belum ada pasangan REAL dan RKAP yang dapat dibandingkan untuk filter ini.</div>
    </div>
    <div v-if="rows.length" class="mt-2 flex flex-wrap justify-center gap-4 text-[10px] text-slate-500">
      <span class="inline-flex items-center gap-1.5"><i class="size-2 rounded-full bg-[#D64545]" /> Merah: REAL melebihi RKAP</span>
      <span class="inline-flex items-center gap-1.5"><i class="size-2 rounded-full bg-[#22B573]" /> Hijau: REAL di bawah RKAP</span>
    </div>
  </section>
</template>
