<script setup lang="ts">
import { ref } from 'vue'
import { HugeiconsIcon } from '@hugeicons/vue'
import { ArrowDownDoubleIcon, ShrubIcon} from '@hugeicons/core-free-icons'
import type { FinanceCashCostData, FinanceEstateCashCostItem } from '../../../../shared/api/finance.ts'
import { estateVariancePercent } from '~/utils/financeEstateTrend'
import { financeCommodityColor } from '~/utils/financeCommodityColor'

type CostSide = 'real' | 'rkap'
const DETAIL_COLORS = ['#ef6a00', '#cd001a', '#f2cd00', '#79c300', '#1961ae', '#61007d'] as const
const GROUPS = [
  { key: 'plantCost', label: 'Biaya Tanaman', color: '#db2b39' },
  { key: 'processingCost', label: 'Biaya Pengolahan', color: '#29335c' },
  { key: 'depreciationCost', label: 'Penyusutan', color: '#f3a712' },
] as const


/** Retain the existing display comparison until the canonical contract provides a matched Rp/kg variance. */
function estateCostVariancePercent(real: number | null, rkap: number | null): number | null {
  return estateVariancePercent(real, rkap)
}

function estateHppComposition(estate: FinanceEstateCashCostItem, side: CostSide) {
  const field = side === 'real' ? 'perKgReal' : 'perKgRkap'
  const total = estate.hppPerKg[side]
  const rows = GROUPS.map((group) => ({
    label: group.label, color: group.color, value: estate.costHierarchy[group.key].subtotal[field],
  }))
  const complete = total !== null && Number.isFinite(total) && total > 0
    && rows.every((row) => row.value !== null && Number.isFinite(row.value) && row.value >= 0)
    && Math.abs(rows.reduce((sum, row) => sum + row.value!, 0) - total) <= Math.max(0.5, total * 0.000001)
  return rows.map((row) => ({ ...row, share: complete ? row.value! / total! * 100 : null }))
}

function estateCostBarWidth(value: number | null, maximum: number): string {
  return value !== null && Number.isFinite(value) && value > 0 && maximum > 0
    ? `${Math.min(100, value / maximum * 100)}%` : '0%'
}

const props = defineProps<{ data: FinanceCashCostData; year: number; basis: 'monthly' | 'cumulative'; analysisLabel?: string }>()
const expandedEstate = ref<string | null>(null)
const selectedSide = ref<CostSide>('real')
const selectedGroup = ref<'plantCost' | 'processingCost'>('plantCost')

const estateKey = (estate: FinanceEstateCashCostItem) => `${estate.estateCode}-${estate.commodity}-${estate.isSpecialAllocation ? 'special' : 'estate'}`
const commodityName = (estate: FinanceEstateCashCostItem) => props.data.commodities.find((item) => item.commodity === estate.commodity)?.commodityName ?? estate.commodity
const rateNumber = (value: number | null) => value === null || !Number.isFinite(value) ? '—' : value.toLocaleString('id-ID', { maximumFractionDigits: 1 })
const rateAmount = (value: number | null) => value === null || !Number.isFinite(value) ? '—' : `Rp ${rateNumber(value)}/kg`
const variance = (real: number | null, rkap: number | null) => estateCostVariancePercent(real, rkap)
const varianceText = (value: number | null) => value === null ? '—' : `${value > 0 ? '+' : ''}${value.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
const varianceTone = (value: number | null) => value === null || value === 0 ? 'text-slate-500' : value > 0 ? 'text-emerald-700' : 'text-red-600'
const varianceBadgeTone = (value: number | null) => value === null || value === 0 ? 'bg-slate-100 text-slate-600' : value > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
const maxRate = (real: number | null, rkap: number | null) => Math.max(0, real ?? 0, rkap ?? 0)

function toggleEstate(estate: FinanceEstateCashCostItem) {
  const key = estateKey(estate)
  expandedEstate.value = expandedEstate.value === key ? null : key
  selectedSide.value = 'real'
  selectedGroup.value = 'plantCost'
}

function detailRows(estate: FinanceEstateCashCostItem) {
  return estate.costHierarchy[selectedGroup.value].items.map((item, index) => ({
    ...item, color: DETAIL_COLORS[index] ?? '#64748b',
    variancePercent: variance(item.real, item.rkap),
  }))
}

function detailMaximum(estate: FinanceEstateCashCostItem) {
  return Math.max(0, ...detailRows(estate).flatMap((item) => [item.perKgReal ?? 0, item.perKgRkap ?? 0]))
}

function setPresentationRow(index: number | null) {
  if (index === null) {
    expandedEstate.value = null
    return
  }
  const target = props.data.estates[index]
  expandedEstate.value = target ? estateKey(target) : null
  selectedSide.value = 'real'
  selectedGroup.value = 'plantCost'
}

defineExpose({ setPresentationRow })
</script>

<template>
  <section class="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6" aria-label="Estimasi Biaya per Kebun">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="flex items-start gap-3">
        <HugeiconsIcon :icon="ShrubIcon" :size="30" :stroke-width="2" class="shrink-0 text-[#FF6900]" aria-hidden="true" />
        <div><h2 class="text-base font-extrabold text-slate-900">Estimasi Biaya per Kebun</h2><p class="mt-0.5 text-xs text-slate-500">Perbandingan HPP REAL vs RKAP (Rp/kg) · {{ props.analysisLabel ?? `${props.basis === 'cumulative' ? 'YTD' : 'Bulanan'} ${props.year}` }}</p></div>
      </div>
      <p class="text-[11px] font-semibold text-slate-500">{{ props.data.estates.length }} baris kebun–komoditas<span v-if="props.data.estates.length > 7"> · gulir untuk melihat lainnya</span></p>
    </div>  
    <div data-presentation-rows class="mt-2 max-h-[70vh] space-y-2 overflow-y-auto overscroll-contain pr-1 lg:max-h-[610px]" tabindex="0" aria-label="Daftar estimasi biaya kebun, gulir untuk melihat semua baris">
      <article v-for="estate in props.data.estates" :key="estateKey(estate)" class="overflow-hidden rounded-xl border border-l-[6px] bg-white shadow-xs transition-colors" :class="expandedEstate === estateKey(estate) ? 'border-slate-300 bg-slate-50/40' : 'border-slate-200/90'" :style="{ borderLeftColor: financeCommodityColor(estate.commodity) }">
        <button type="button" class="relative grid min-h-[78px] w-full min-w-0 gap-3 px-4 py-3 text-left hover:bg-slate-50/70 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-orange-500 lg:grid-cols-[minmax(155px,1fr)_minmax(260px,1.8fr)_minmax(110px,.55fr)_36px] lg:items-center lg:gap-4" :aria-expanded="expandedEstate === estateKey(estate)" :aria-controls="`estate-cost-${estateKey(estate)}`" @click="toggleEstate(estate)">
          <span class="min-w-0 pr-9 leading-tight lg:pr-0"><strong class="block break-words text-sm font-bold text-slate-900">{{ estate.estateName }}</strong><small class="mt-0.5 block text-[11px] text-slate-500">{{ commodityName(estate) }}</small></span>
          <span class="grid min-w-0 gap-1.5 lg:border-l lg:border-slate-200 lg:pl-4">
            <span class="flex min-w-0 items-center gap-2"><span class="w-11 shrink-0 rounded-md bg-orange-50 px-1 py-0.5 text-center text-[10px] font-bold text-orange-700">REAL</span><span class="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100"><span class="block h-full rounded-full bg-orange-500" :style="{ width: estateCostBarWidth(estate.hppPerKg.real, maxRate(estate.hppPerKg.real, estate.hppPerKg.rkap)) }" /></span><b class="w-19 shrink-0 text-right text-xs tabular-nums text-slate-900">{{ rateNumber(estate.hppPerKg.real) }}</b></span>
            <span class="flex min-w-0 items-center gap-2"><span class="w-11 shrink-0 rounded-md bg-lime-50 px-1 py-0.5 text-center text-[10px] font-bold text-lime-700">RKAP</span><span class="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100"><span class="block h-full rounded-full bg-lime-500" :style="{ width: estateCostBarWidth(estate.hppPerKg.rkap, maxRate(estate.hppPerKg.real, estate.hppPerKg.rkap)) }" /></span><b class="w-19 shrink-0 text-right text-xs tabular-nums text-slate-900">{{ rateNumber(estate.hppPerKg.rkap) }}</b></span>
          </span>
          <span class="lg:flex lg:justify-end lg:border-l lg:border-slate-200 lg:pl-4"><span class="inline-flex rounded-lg px-2.5 py-1 text-sm font-extrabold tabular-nums" :class="varianceBadgeTone(variance(estate.hppPerKg.real, estate.hppPerKg.rkap))">{{ varianceText(variance(estate.hppPerKg.real, estate.hppPerKg.rkap)) }}</span></span>
          <span class="absolute right-3 top-3 flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-orange-600 lg:static" aria-hidden="true"><HugeiconsIcon :icon="ArrowDownDoubleIcon" :size="16" :stroke-width="2" class="transition-transform duration-200" :class="expandedEstate === estateKey(estate) ? 'rotate-180' : ''" /></span>
        </button>

        <div v-if="expandedEstate === estateKey(estate)" :id="`estate-cost-${estateKey(estate)}`" class="grid gap-3 border-t border-orange-100 p-3 xl:grid-cols-2">
          <div class="min-w-0 rounded-xl border border-slate-200 bg-white p-4">
              <div class="flex flex-wrap items-start justify-between gap-2"><div><h3 class="text-sm font-extrabold text-slate-900">Ringkasan Biaya – {{ estate.estateName }}</h3><p class="text-[11px] text-slate-500">{{ props.analysisLabel ?? `${props.year} · ${props.basis === 'cumulative' ? 'YTD' : 'Bulanan'}` }} · Rp/kg</p></div><span class="text-sm font-extrabold tabular-nums" :class="varianceTone(variance(estate.hppPerKg.real, estate.hppPerKg.rkap))">{{ varianceText(variance(estate.hppPerKg.real, estate.hppPerKg.rkap)) }} vs RKAP</span></div>
            <div class="mt-4 grid gap-2 sm:grid-cols-3">
              <div class="rounded-xl border border-[#db2b39] bg-[#db2b39]/50 p-3 text-slate-950"><p class="text-[11px] text-slate-800">Cash Cost REAL</p><strong class="mt-1 block text-sm tabular-nums">{{ rateAmount(estate.cashCostPerKg.real) }}</strong></div>
              <div class="rounded-xl border border-[#29335c] bg-[#29335c]/50 p-3 text-slate-950"><p class="text-[11px] text-slate-800">Cash Cost RKAP</p><strong class="mt-1 block text-sm tabular-nums">{{ rateAmount(estate.cashCostPerKg.rkap) }}</strong></div>
              <div class="rounded-xl border border-[#f3a712] bg-[#f3a712]/50 p-3 text-[#29335c]"><p class="text-[11px] text-[#29335c]/80">HPP REAL</p><strong class="mt-1 block text-sm tabular-nums">{{ rateAmount(estate.hppPerKg.real) }}</strong></div>
            </div>
            <div class="mt-4 border-t border-slate-100 pt-3">
              <div class="flex items-center justify-between gap-2"><h4 class="text-sm font-bold text-slate-900">Komposisi HPP</h4><div class="inline-flex rounded-lg border border-slate-200 p-0.5 text-[11px] font-semibold"><button v-for="side in (['real', 'rkap'] as const)" :key="side" type="button" class="rounded-md px-3 py-1 focus-visible:outline-2 focus-visible:outline-orange-500" :class="selectedSide === side ? 'bg-orange-500 text-white' : 'text-slate-600 hover:bg-slate-50'" :aria-pressed="selectedSide === side" @click="selectedSide = side">{{ side.toUpperCase() }}</button></div></div>
              <div v-if="estateHppComposition(estate, selectedSide).every((item) => item.share !== null)" class="mt-3 flex h-8 overflow-hidden rounded-lg bg-slate-100" aria-label="Proporsi komponen HPP"><span v-for="(item, index) in estateHppComposition(estate, selectedSide)" :key="item.label" class="flex items-center justify-center overflow-hidden text-[10px] font-bold" :style="{ width: `${item.share}%`, backgroundColor: item.color, color: index === 2 ? '#29335c' : '#ffffff' }">{{ item.share !== null && item.share >= 12 ? `${item.share.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%` : '' }}</span></div>
              <p v-else class="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">Proporsi lengkap belum tersedia untuk {{ selectedSide.toUpperCase() }}.</p>
              <div class="mt-3 divide-y divide-slate-100 text-xs"><div v-for="item in estateHppComposition(estate, selectedSide)" :key="item.label" class="flex items-center gap-2 py-2"><span class="size-2.5 shrink-0 rounded-sm" :style="{ backgroundColor: item.color }" /><span class="min-w-0 flex-1 text-slate-700">{{ item.label }}</span><strong class="tabular-nums text-slate-900">{{ rateAmount(item.value) }}</strong><span class="w-12 text-right tabular-nums text-slate-500">{{ item.share === null ? '—' : `${item.share.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%` }}</span></div></div>
            </div>
          </div>

          <div class="min-w-0 rounded-xl border border-slate-200 bg-white p-4">
            <h3 class="text-sm font-extrabold text-slate-900">Komponen Detail</h3>
            <div class="mt-3 grid grid-cols-2 gap-2 text-[11px] font-semibold"><button type="button" class="rounded-lg border px-3 py-2 focus-visible:outline-2 focus-visible:outline-orange-500" :class="selectedGroup === 'plantCost' ? 'border-orange-500 bg-orange-500 text-white' : 'border-slate-200 text-slate-700 hover:bg-slate-50'" :aria-pressed="selectedGroup === 'plantCost'" @click="selectedGroup = 'plantCost'">Biaya Tanaman</button><button type="button" class="rounded-lg border px-3 py-2 focus-visible:outline-2 focus-visible:outline-orange-500" :class="selectedGroup === 'processingCost' ? 'border-orange-500 bg-orange-500 text-white' : 'border-slate-200 text-slate-700 hover:bg-slate-50'" :aria-pressed="selectedGroup === 'processingCost'" @click="selectedGroup = 'processingCost'">Biaya Pengolahan</button></div>
            <h4 class="mt-4 border-t border-slate-100 pt-3 text-xs font-bold text-slate-800">{{ selectedGroup === 'plantCost' ? 'Detail Biaya Tanaman' : 'Detail Biaya Pengolahan' }}</h4>
            <div class="mt-2 min-w-0 @container">
              <div class="hidden grid-cols-[minmax(115px,1fr)_minmax(130px,1.2fr)_75px_75px_60px] gap-2 @[34rem]:grid border-b border-slate-100 py-2 text-[10px] font-semibold text-slate-500"><span>Komponen</span><span>REAL / RKAP</span><span class="text-right">REAL<br>Rp/kg</span><span class="text-right">RKAP<br>Rp/kg</span><span class="text-right">Selisih</span></div>
              <div v-for="item in detailRows(estate)" :key="item.code" class="grid grid-cols-3 items-center gap-2 @[34rem]:grid-cols-[minmax(115px,1fr)_minmax(130px,1.2fr)_75px_75px_60px] border-b border-slate-100/80 py-2 text-[11px]">
                <span class="col-span-3 break-words text-slate-800 @[34rem]:col-span-1">{{ item.label }}</span><span class="col-span-3 grid gap-1 @[34rem]:col-span-1"><span class="h-1.5 rounded-full bg-slate-100"><span class="block h-full rounded-full" :style="{ width: estateCostBarWidth(item.perKgReal, detailMaximum(estate)), backgroundColor: item.color }" /></span><span class="h-1.5 rounded-full bg-slate-100"><span class="block h-full rounded-full opacity-50" :style="{ width: estateCostBarWidth(item.perKgRkap, detailMaximum(estate)), backgroundColor: item.color }" /></span></span>
                <span class="min-w-0 break-words tabular-nums text-slate-800 @[34rem]:text-right"><span class="block text-[10px] text-slate-500 @[34rem]:hidden">REAL Rp/kg</span>{{ rateNumber(item.perKgReal) }}</span>
                <span class="min-w-0 break-words tabular-nums text-slate-800 @[34rem]:text-right"><span class="block text-[10px] text-slate-500 @[34rem]:hidden">RKAP Rp/kg</span>{{ rateNumber(item.perKgRkap) }}</span>
                <strong class="min-w-0 break-words tabular-nums @[34rem]:text-right" :class="varianceTone(item.variancePercent)"><span class="block text-[10px] text-slate-500 @[34rem]:hidden">Selisih</span>{{ varianceText(item.variancePercent) }}</strong>
              </div>
            </div>
          </div>
        </div>
      </article>
      <p v-if="!props.data.estates.length" class="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">Tidak ada kebun yang tersedia untuk filter ini.</p>
    </div>
  </section>
</template>
