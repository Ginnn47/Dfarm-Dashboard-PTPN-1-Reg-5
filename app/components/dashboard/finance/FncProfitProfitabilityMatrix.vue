<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import VChart from 'vue-echarts'
import { HugeiconsIcon } from '@hugeicons/vue'
import { Analytics03Icon, Calendar03Icon, ArrowDown01Icon, CircleMinusIcon } from '@hugeicons/core-free-icons'
import type { FinancePeriodMeta, FinanceProfitLossData, FinanceProfitabilityMatrixItem } from '../../../../shared/api/finance.ts'
import { formatPercent, formatRupiahCompact, formatRupiahFull } from '~/utils/formatters'
import { financeCommodityColor } from '~/utils/financeCommodityColor'

const props = defineProps<{ data: FinanceProfitLossData; meta?: FinancePeriodMeta }>()
const selectedId = ref<string | null>(null)
const listRef = ref<HTMLElement | null>(null)
const estateRows = computed(() => props.data.profitabilityMatrix.filter((row) => row.kind === 'estate'))
const rows = estateRows
const active = computed(() => rows.value.find((row) => row.id === selectedId.value) ?? null)
const year = computed(() => props.meta?.year ?? props.data.effectivePeriod?.year ?? 2026)
const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul']

watch(() => props.data.profitabilityMatrix, () => { selectedId.value = null })

async function toggle(row: FinanceProfitabilityMatrixItem, event: MouseEvent) {
  selectedId.value = selectedId.value === row.id ? null : row.id
  if (!selectedId.value) return
  const button = event.currentTarget as HTMLElement
  await nextTick()
  const list = listRef.value
  if (!list) return
  const listBounds = list.getBoundingClientRect()
  const buttonBounds = button.getBoundingClientRect()
  if (buttonBounds.top < listBounds.top || buttonBounds.bottom > listBounds.bottom) {
    list.scrollTo({ top: list.scrollTop + buttonBounds.top - listBounds.top - 8, behavior: 'smooth' })
  }
}

function amount(value: number | null | undefined) {
  return value == null || value === 0 ? '—' : formatRupiahCompact(value).replace(' Miliar', ' M').replace(' Juta', ' Jt')
}
function signedEffect(value: number | null | undefined) {
  if (value == null || value === 0) return '—'
  return (value >= 0 ? '+' : '−') + amount(Math.abs(value))
}
function result(row: FinanceProfitabilityMatrixItem) {
  const value = row.grossProfit?.real
  return value == null ? '—' : value > 0 ? 'Laba' : value < 0 ? 'Margin Negatif' : 'Impas'
}
function sourceLabel(value: number | null | undefined) {
  return value == null ? '—' : value === 0 ? 'Rp0' : amount(value)
}
const points = computed(() => monthNames.map((_, index) => active.value?.grossProfitYtdTrend
  ?.find((point) => point.month === index + 1) ?? null))
const hasChartData = computed(() => points.value.some((point) => point?.comparison.real != null || point?.comparison.rkap != null))
const chartOption = computed(() => ({
  animationDuration: 300,
  color: ['#FF6900', '#32B56A'],
  grid: { left: 54, right: 12, top: 18, bottom: 40, containLabel: false },
  legend: { show: true, top: 0, right: 4, icon: 'roundRect', itemWidth: 11, itemHeight: 11,
    textStyle: { color: '#334155', fontSize: 11, fontWeight: 600 }, data: ['REAL', 'RKAP'] },
  xAxis: { type: 'category' as const, data: monthNames, axisTick: { show: false },
    axisLine: { lineStyle: { color: '#94a3b8' } }, axisLabel: { color: '#334155', fontSize: 11 } },
  yAxis: { type: 'value' as const, scale: false, splitNumber: 4,
    axisLabel: { color: '#475569', fontSize: 10, formatter: (value: number) => {
      const abs = Math.abs(value)
      return abs >= 1e9 ? (value / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' M'
        : abs >= 1e6 ? (value / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' Jt'
          : value.toLocaleString('id-ID', { maximumFractionDigits: 0 })
    } },
    axisLine: { show: true, lineStyle: { color: '#94a3b8' } },
    splitLine: { lineStyle: { color: '#e2e8f0', type: 'dashed' as const } } },
  tooltip: { trigger: 'axis' as const, confine: true, appendToBody: true,
    formatter: (params: Array<{ dataIndex: number }>) => {
      const index = params[0]?.dataIndex ?? -1
      const point = points.value[index]
      if (!point) return ''
      const comparison = point.comparison
      const difference = point.comparable && comparison.real != null && comparison.rkap != null
        ? '<br>Selisih: ' + formatRupiahFull(comparison.real - comparison.rkap) : ''
      return '<strong>' + monthNames[index] + ' ' + year.value + '</strong><br>Laba Kotor · YTD'
        + '<br>REAL: ' + sourceLabel(comparison.real)
        + '<br>RKAP: ' + sourceLabel(comparison.rkap)
        + difference
        + (active.value?.reportingEntity?.kind === 'group' ? '<br>RKAP pada tingkat kelompok' : '')
        + '<br>Sumber REAL: REAL SD'
        + '<br>Sumber target: RKAP'
    } },
  series: [
    { name: 'REAL', type: 'bar' as const, barMaxWidth: 17, barGap: '15%',
      markLine: { silent: true, symbol: 'none', label: { show: false },
        lineStyle: { color: '#64748b', width: 1 }, data: [{ yAxis: 0 }] },
      data: points.value.map((point) => point?.comparison.real == null ? null : {
        value: point.comparison.real, itemStyle: { color: point.comparison.real < 0 ? '#AC1F2B' : '#FF6900',
          borderRadius: point.comparison.real < 0 ? [0, 0, 3, 3] : [3, 3, 0, 0] } }) },
    { name: 'RKAP', type: 'bar' as const, barMaxWidth: 17,
      itemStyle: { color: '#32B56A', borderRadius: [3, 3, 0, 0] },
      data: points.value.map((point) => point?.comparison.rkap ?? null) },
  ],
}))
</script>

<template>
  <section class="min-w-0 rounded-3xl border border-orange-100 bg-white px-4 py-5 shadow-[0_8px_28px_rgb(15_23_42_/_0.05)] sm:px-6" aria-label="Diagnosis Laba Kotor per Kebun dan Komoditas">
    <header class="flex flex-wrap items-center justify-between gap-3 border-b border-orange-100 pb-4">
      <div class="flex items-center gap-3">
        <HugeiconsIcon :icon="Analytics03Icon" :size="28" :stroke-width="2" class="shrink-0 text-[#FF6900]" aria-hidden="true" />
        <div>
          <h2 class="text-lg font-extrabold leading-tight text-slate-950 sm:text-2xl">Diagnosis Laba Kotor per Kebun &amp; Komoditas</h2>
          <p class="mt-1 text-xs text-slate-600 sm:text-sm">Analisis pembentukan dan tren Laba Kotor tiap kebun.</p>
        </div>
      </div>
      <span class="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700">
        <HugeiconsIcon :icon="Calendar03Icon" :size="16" :stroke-width="2" aria-hidden="true" />
        YTD s.d. Juli {{ year }}
      </span>
    </header>

    <div v-if="rows.length" ref="listRef" class="mt-3 max-h-[620px] overflow-y-auto overscroll-contain pr-1 [scrollbar-width:thin]">
      <article v-for="row in rows" :key="row.id" class="border-b border-slate-200 last:border-b-0"
        :class="selectedId === row.id ? 'my-2 rounded-2xl border border-emerald-200 bg-emerald-50/60' : ''">
        <button type="button" class="grid w-full grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-2 py-3 text-left focus-visible:rounded-xl focus-visible:outline-2 focus-visible:outline-orange-500 sm:grid-cols-[4.5rem_minmax(6rem,1.2fr)_minmax(5rem,.8fr)_minmax(4.5rem,.65fr)_minmax(6rem,.9fr)_1rem] sm:px-3"
          :aria-expanded="selectedId === row.id" :aria-controls="'diagnosis-' + row.id" @click="toggle(row, $event)">
          <span class="rounded-lg border px-2 py-1 text-center text-sm font-extrabold text-slate-800"
            :style="{ backgroundColor: `${financeCommodityColor(row.commodity)}26`, borderColor: `${financeCommodityColor(row.commodity)}80` }">{{ row.estateCode ?? '—' }}</span>
          <span class="min-w-0"><strong class="block truncate text-sm font-extrabold text-slate-950">{{ row.estateName ?? row.label }}</strong>
            <small class="block truncate text-xs text-slate-600">{{ row.commodityName ?? row.commodity }}<span v-if="row.reportingEntity?.kind === 'group'"> · Kelompok</span></small></span>
          <span class="col-span-2 pl-1 sm:col-span-1 sm:pl-0"><small class="block text-[11px] text-slate-600">Laba Kotor</small><strong class="text-sm font-extrabold tabular-nums text-slate-950">{{ amount(row.grossProfit?.real) }}</strong></span>
          <span class="pl-1 sm:pl-0"><small class="block text-[11px] text-slate-600">Margin Kotor</small><strong class="text-sm font-extrabold tabular-nums text-slate-950">{{ formatPercent(row.grossMarginReal) }}</strong></span>
          <span class="flex flex-col items-start gap-0.5 sm:items-center">
            <strong v-if="row.grossProfit?.real != null && row.grossProfit.real < 0" class="inline-flex items-center gap-1.5 text-[11px] font-bold leading-tight text-[#681924]">
              <HugeiconsIcon :icon="CircleMinusIcon" :size="18" :stroke-width="2.2" class="shrink-0" aria-hidden="true" />Margin Negatif
            </strong>
            <strong v-else class="rounded-full px-3 py-0.5 text-xs font-extrabold"
              :class="row.grossProfit?.real == null ? 'bg-slate-100 text-slate-600' : row.grossProfit.real > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'">{{ result(row) }}</strong>
          </span>
          <HugeiconsIcon :icon="ArrowDown01Icon" :size="18" :stroke-width="2" class="justify-self-end text-slate-600 transition-transform" :class="selectedId === row.id ? 'rotate-180' : ''" aria-hidden="true" />
        </button>

        <div v-if="selectedId === row.id" :id="'diagnosis-' + row.id" class="grid gap-2.5 px-2 pb-2.5 sm:px-3 lg:grid-cols-[minmax(0,48fr)_minmax(0,52fr)]" aria-label="Detail pembentukan laba dan tren bulanan">
          <div class="min-w-0 rounded-xl border border-emerald-200 bg-white px-3 py-2.5">
            <h3 class="text-[13px] font-extrabold leading-tight text-slate-950">Pembentukan Laba <span class="text-[10px] font-semibold text-slate-600">(REAL · YTD Juli)</span></h3>
            <ol class="mt-1 divide-y divide-slate-100">
              <li class="flex items-center justify-between gap-2 py-1.5"><span class="min-w-0"><strong class="block text-[12px] leading-snug text-slate-950">Penjualan Bersih</strong><small class="block text-[10px] leading-snug text-slate-600">AA · Pendapatan</small></span><strong class="shrink-0 text-right text-[12px] tabular-nums">{{ amount(row.netSales.real) }}</strong></li>
              <li class="flex items-center justify-between gap-2 py-1.5"><span class="min-w-0"><strong class="block text-[12px] leading-snug text-slate-950">− HPP</strong><small class="block text-[10px] leading-snug text-slate-600">BB · Beban Pokok Penjualan</small></span><strong class="shrink-0 text-right text-[12px] tabular-nums text-[#AC1F2B]">{{ row.hpp?.real == null ? '—' : signedEffect(-row.hpp.real) }}</strong></li>
              <li class="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 px-2 py-1.5"><span class="min-w-0"><strong class="block text-[12px] leading-snug text-emerald-900">= Laba Kotor</strong><small class="block text-[10px] leading-snug text-emerald-800">{{ row.reportingEntity?.grossReconciliation === 'verified' ? 'Penjualan Bersih − HPP' : 'Subtotal sumber' }}</small></span><strong class="shrink-0 text-right text-[12px] tabular-nums text-emerald-900">{{ amount(row.grossProfit?.real) }}</strong></li>
            </ol>
            <p v-if="row.reportingEntity?.grossReconciliation === 'mismatch'" class="mt-2 text-xs text-amber-800">Penjualan Bersih − HPP belum cocok dengan Laba Kotor sumber.</p>
            <p v-if="row.reportingEntity?.kind === 'group'" class="mt-2 text-xs text-slate-600">Kelompok RKAP: {{ row.reportingEntity.label }} · Anggota REAL: {{ row.reportingEntity.sourceEstateCodes.join(', ') }}</p>
          </div>

          <div class="min-w-0 rounded-xl border border-emerald-200 bg-white px-3 py-2.5">
            <div class="flex flex-wrap items-start justify-between gap-1.5"><div><h3 class="text-[13px] font-extrabold leading-tight text-slate-950">Tren Laba Kotor YTD</h3><p class="text-[10px] leading-snug text-slate-600">Jan–Jul {{ year }} · REAL vs RKAP</p></div><span class="text-[10px] font-semibold text-slate-500">Rp · kumulatif</span></div>
            <ClientOnly>
              <VChart v-if="hasChartData" :option="chartOption" autoresize class="mt-1.5 h-[185px] w-full" aria-label="Tren Laba Kotor YTD REAL dan RKAP" />
              <p v-else class="mt-3 flex h-[170px] items-center justify-center rounded-lg bg-slate-50 px-3 text-center text-xl text-slate-400">—</p>
              <template #fallback><div class="mt-1.5 h-[185px] rounded-lg bg-slate-50" /></template>
            </ClientOnly>
          </div>
        </div>
      </article>
    </div>
    <p v-else class="mt-4 rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">Belum ada identitas kebun–komoditas untuk filter ini.</p>
  </section>
</template>

