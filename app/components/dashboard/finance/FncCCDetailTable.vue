<script setup lang="ts">
import { computed, ref } from 'vue'
import { HugeiconsIcon } from '@hugeicons/vue'
import { CalculatorIcon, File02Icon, InformationCircleIcon } from '@hugeicons/core-free-icons'
import type { FinanceCashCostData, FinanceCostDetailItem, FinancePeriodMeta } from '../../../../shared/api/finance.ts'
import { FINANCE_MONTHS } from '~/composables/useFinanceDashboard'
import { financeRangeLabel } from '~/utils/financeRangeLabel'

const props = defineProps<{ data: FinanceCashCostData; period: FinancePeriodMeta }>()
type GroupKey = 'plantCost' | 'processingCost' | 'depreciationCost'
const tabs: { key: GroupKey; label: string; subtotalLabel: string }[] = [
  { key: 'plantCost', label: 'Biaya Tanaman', subtotalLabel: 'Jumlah Pemeliharaan Tanaman' },
  { key: 'processingCost', label: 'Biaya Pengolahan', subtotalLabel: 'Jumlah Pengolahan' },
  { key: 'depreciationCost', label: 'Penyusutan & Rekap', subtotalLabel: 'Jumlah Penyusutan' },
]
const activeKey = ref<GroupKey>('plantCost')
const activeTab = computed(() => tabs.find((tab) => tab.key === activeKey.value)!)
const activeGroup = computed(() => props.data.costHierarchy[activeKey.value])
const periodLabel = computed(() => `${FINANCE_MONTHS[props.period.month - 1] ?? props.period.monthName} ${props.period.year}`)
const millions = (value: number | null) => value === null || !Number.isFinite(value)
  ? '—' : (value / 1_000_000).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const signedMillions = (value: number | null) => value === null || !Number.isFinite(value)
  ? '—' : `${value > 0 ? '+' : ''}${millions(value)}`
const percentage = (value: number | null) => value === null || !Number.isFinite(value)
  ? '—' : `${value.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
const varianceTone = (value: number | null) => value === null || !Number.isFinite(value)
  ? 'text-slate-400' : value > 0 ? 'text-rose-600' : value < 0 ? 'text-emerald-600' : 'text-slate-600'
const achievementTone = (value: number | null) => value === null || !Number.isFinite(value)
  ? 'text-slate-400' : value > 100 ? 'text-rose-600' : value < 100 ? 'text-emerald-600' : 'text-slate-600'
const rowLabel = (item: FinanceCostDetailItem) => item.label.replace('Kary. Staf', 'Karyawan/Staf').replace('Over Head', 'Overhead')

function setPresentationTab(index: number | null) {
  const target = index === null ? tabs[0] : tabs[index]
  activeKey.value = target ? target.key : 'plantCost'
}

defineExpose({ setPresentationTab })
</script>

<template>
  <section class="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6" aria-label="Detail Cash Cost">
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div class="flex min-w-0 items-start gap-3">
        <HugeiconsIcon :icon="File02Icon" :size="30" :stroke-width="2" class="shrink-0 text-[#FF6900]" aria-hidden="true" />
        <div><h2 class="text-base font-extrabold text-slate-900">Detail Cash Cost</h2><p class="mt-0.5 text-xs text-slate-500">Rincian biaya, subtotal, dan perhitungan biaya per kilogram sesuai struktur LM 13.</p></div>
      </div>
      <div class="flex rounded-full bg-slate-100 p-1 text-[10px] font-bold" aria-label="Rentang analisis aktif">
        <span v-if="props.period.analysisRange" class="rounded-full bg-orange-500 px-3 py-1.5 text-white shadow-sm">{{ financeRangeLabel(props.period) }}</span>
        <template v-else>
          <span class="rounded-full px-3 py-1.5" :class="props.period.periodBasis === 'monthly' ? 'bg-orange-500 text-white shadow-sm' : 'text-slate-500'">Bulanan<span v-if="props.period.periodBasis === 'monthly'"> ({{ periodLabel }})</span></span>
          <span class="rounded-full px-3 py-1.5" :class="props.period.periodBasis === 'cumulative' ? 'bg-orange-500 text-white shadow-sm' : 'text-slate-500'">S.d. Bulan (YTD)<span v-if="props.period.periodBasis === 'cumulative'"> · {{ periodLabel }}</span></span>
        </template>
      </div>
    </header>

    <div class="mt-5 flex flex-wrap gap-1 border-b border-slate-100 pb-3" role="tablist" aria-label="Kelompok biaya">
      <button v-for="(tab, index) in tabs" :key="tab.key" type="button" role="tab" :aria-selected="activeKey === tab.key" aria-controls="cash-cost-detail-panel" class="flex min-w-28 items-center justify-center gap-2 rounded-lg px-3 py-2 text-[11px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500" :class="activeKey === tab.key ? 'bg-orange-500 text-white' : 'bg-slate-100 text-slate-600 hover:bg-orange-50 hover:text-orange-700'" @click="activeKey = tab.key">
        <span class="flex size-4 shrink-0 items-center justify-center rounded-full text-[9px]" :class="activeKey === tab.key ? 'bg-white/25 text-white' : 'bg-slate-200 text-slate-600'">{{ index + 1 }}</span>{{ tab.label }}
      </button>
    </div>

    <div class="mt-4 grid min-w-0 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(260px,.9fr)]">
      <div data-presentation-rows id="cash-cost-detail-panel" role="tabpanel" class="min-w-0 overflow-x-auto" :aria-label="activeTab.label">
        <table class="w-full min-w-[610px] border-collapse text-left text-[11px]">
          <thead><tr class="border-b border-slate-200 text-[10px] font-bold text-slate-500">
            <th scope="col" class="w-[36%] px-2 py-3">Uraian Biaya</th>
            <th scope="col" class="px-2 py-3 text-right">Realisasi (Rp Juta)</th>
            <th scope="col" class="px-2 py-3 text-right">RKAP (Rp Juta)</th>
            <th scope="col" class="px-2 py-3 text-right">% thd RKAP</th>
            <th scope="col" class="px-2 py-3 text-right">Variance (Rp Juta)</th>
          </tr></thead>
          <tbody>
            <tr v-for="item in activeGroup.items" :key="item.code" class="border-b border-slate-100 text-slate-700">
              <th scope="row" class="px-2 py-3 font-semibold"><span class="mr-2 text-orange-500" aria-hidden="true">›</span>{{ rowLabel(item) }}</th>
              <td class="px-2 py-3 text-right font-bold tabular-nums text-slate-800">{{ millions(item.real) }}</td>
              <td class="px-2 py-3 text-right tabular-nums">{{ millions(item.rkap) }}</td>
              <td class="px-2 py-3 text-right font-bold tabular-nums" :class="achievementTone(item.achievementPercent)">{{ percentage(item.achievementPercent) }}</td>
              <td class="px-2 py-3 text-right font-bold tabular-nums" :class="varianceTone(item.variance)">{{ signedMillions(item.variance) }}</td>
            </tr>
            <tr class="border-t-2 border-slate-200 bg-slate-50/80 text-slate-900">
              <th scope="row" class="px-2 py-3 text-xs font-extrabold">{{ activeTab.subtotalLabel }}</th>
              <td class="px-2 py-3 text-right font-extrabold tabular-nums">{{ millions(activeGroup.subtotal.real) }}</td>
              <td class="px-2 py-3 text-right font-bold tabular-nums">{{ millions(activeGroup.subtotal.rkap) }}</td>
              <td class="px-2 py-3 text-right font-extrabold tabular-nums" :class="achievementTone(activeGroup.subtotal.achievementPercent)">{{ percentage(activeGroup.subtotal.achievementPercent) }}</td>
              <td class="px-2 py-3 text-right font-extrabold tabular-nums" :class="varianceTone(activeGroup.subtotal.variance)">{{ signedMillions(activeGroup.subtotal.variance) }}</td>
            </tr>
            <template v-if="activeKey === 'depreciationCost'">
              <tr v-for="item in [props.data.costHierarchy.cashCost, props.data.costHierarchy.totalProductionCost]" :key="item.code" class="border-b border-slate-200 bg-orange-50/50 text-slate-900">
                <th scope="row" class="px-2 py-3 text-xs font-extrabold">{{ item.label }}</th>
                <td class="px-2 py-3 text-right font-extrabold tabular-nums">{{ millions(item.real) }}</td>
                <td class="px-2 py-3 text-right font-bold tabular-nums">{{ millions(item.rkap) }}</td>
                <td class="px-2 py-3 text-right font-extrabold tabular-nums" :class="achievementTone(item.achievementPercent)">{{ percentage(item.achievementPercent) }}</td>
                <td class="px-2 py-3 text-right font-extrabold tabular-nums" :class="varianceTone(item.variance)">{{ signedMillions(item.variance) }}</td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>

      <aside class="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5" aria-label="Logika perhitungan Cash Cost">
        <div class="flex items-center justify-between gap-2 border-b border-slate-200 pb-3"><h3 class="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wide text-slate-800"><HugeiconsIcon :icon="CalculatorIcon" :size="16" :stroke-width="2" class="text-orange-500" aria-hidden="true" />Logika Perhitungan</h3><span class="rounded-md border border-slate-200 bg-white px-2 py-1 text-[9px] font-bold text-slate-500">LM 13</span></div>
        <div class="mt-3 space-y-2">
          <div class="rounded-lg border border-slate-200 bg-white p-3"><div class="flex items-start justify-between gap-2"><h4 class="text-[11px] font-extrabold text-slate-800">1. Cash Cost (Bulanan)</h4><span class="text-[9px] font-bold uppercase text-orange-600">Bulanan</span></div><p class="mt-2 rounded-md bg-slate-50 px-2 py-2 font-mono text-[10px] leading-relaxed text-slate-600">Biaya Tanaman <span class="font-bold text-orange-600">+</span> Biaya Pengolahan</p></div>
          <div class="rounded-lg border border-slate-200 bg-white p-3"><div class="flex items-start justify-between gap-2"><h4 class="text-[11px] font-extrabold text-slate-800">2. Cash Cost (YTD)</h4><span class="text-[9px] font-bold uppercase text-sky-600">Kumulatif</span></div><p class="mt-2 rounded-md bg-slate-50 px-2 py-2 font-mono text-[10px] leading-relaxed text-slate-600">Biaya Tanaman (s.d. bulan) <span class="font-bold text-sky-600">+</span> Biaya Pengolahan (s.d. bulan)</p></div>
          <div class="rounded-lg border border-slate-200 bg-white p-3"><div class="flex items-start justify-between gap-2"><h4 class="text-[11px] font-extrabold text-slate-800">3. Biaya per Kg / HPP</h4><span class="text-[9px] font-bold uppercase text-emerald-600">Unit & total</span></div><p class="mt-2 rounded-md bg-slate-50 px-2 py-2 font-mono text-[10px] leading-relaxed text-slate-600">Cash Cost per Kg = Cash Cost ÷ Produksi Kering (kg)<br>HPP = Cash Cost + Penyusutan<br>HPP per Kg = HPP ÷ Produksi Kering (kg)</p></div>
        </div>
        <p class="mt-3 flex items-start gap-2 border-t border-slate-200 pt-3 text-[10px] leading-relaxed text-slate-500"><HugeiconsIcon :icon="InformationCircleIcon" :size="14" :stroke-width="2" class="mt-0.5 shrink-0 text-orange-500" aria-hidden="true" />Nilai mengikuti filter dan basis periode aktif dari data LM 13.</p>
      </aside>
    </div>
  </section>
</template>
