<script setup lang="ts">
import { ref } from 'vue'
import { HugeiconsIcon } from '@hugeicons/vue'
import { Building03Icon } from '@hugeicons/core-free-icons'
import type { FinanceCashCostData } from '../../../../shared/api/finance.ts'
import { formatNumberCompact, formatPercent, formatRupiahCompact } from '~/utils/formatters'

const props = defineProps<{
  data: FinanceCashCostData
}>()

const expandedEstate = ref<string | null>(null)
</script>

<template>
  <section class="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
    <div class="flex items-start gap-3"><HugeiconsIcon :icon="Building03Icon" :size="25" :stroke-width="2.2" class="text-orange-500" /><div><h2 class="text-base font-extrabold text-slate-900">Estimasi Biaya per Kebun</h2><p class="mt-0.5 text-xs text-slate-500">Regional 5 tetap dipisahkan dari daftar estate operasional.</p></div></div>
    <div class="mt-5 space-y-2">
      <article v-for="estate in props.data.estates" :key="`${estate.estateCode}-${estate.commodity}`" class="overflow-hidden rounded-xl border border-slate-200/80">
        <button type="button" class="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50" :aria-expanded="expandedEstate === estate.estateCode" @click="expandedEstate = expandedEstate === estate.estateCode ? null : estate.estateCode">
          <span class="flex size-6 items-center justify-center rounded-full bg-orange-50 text-orange-600">{{ expandedEstate === estate.estateCode ? '-' : '+' }}</span>
          <span class="min-w-0 flex-1"><span class="block truncate text-xs font-extrabold text-slate-800">{{ estate.estateName }}</span><span class="text-[10px] text-slate-400">{{ estate.commodity }}</span></span>
          <span class="hidden min-w-36 sm:block"><span class="block h-1.5 rounded-full bg-slate-100"><span class="block h-full rounded-full bg-orange-400" :style="{ width: `${Math.min(100, Math.max(0, estate.cashCostTotal.rkap ? ((estate.cashCostTotal.real || 0) / estate.cashCostTotal.rkap) * 100 : 0))}%` }" /></span><span class="mt-1 block text-right text-[10px] text-slate-500">{{ formatRupiahCompact(estate.cashCostTotal.real) }}</span></span>
          <span class="rounded-full px-2 py-1 text-[10px] font-bold" :class="(estate.cashCostTotal.variance || 0) >= 0 ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'">{{ estate.cashCostTotal.achievementPercent == null ? 'Tidak tersedia' : formatPercent(estate.cashCostTotal.achievementPercent) }}</span>
        </button>
        <div v-if="expandedEstate === estate.estateCode" class="grid gap-4 border-t border-slate-100 bg-slate-50/70 p-4 sm:grid-cols-2">
          <div class="rounded-xl bg-white p-4"><p class="text-[10px] font-bold uppercase tracking-wide text-slate-400">Ringkasan biaya</p><div class="mt-3 grid grid-cols-2 gap-3 text-xs"><span>Cash Cost REAL <strong class="block text-slate-900">{{ formatRupiahCompact(estate.cashCostTotal.real) }}</strong></span><span>Cash Cost RKAP <strong class="block text-slate-900">{{ formatRupiahCompact(estate.cashCostTotal.rkap) }}</strong></span><span>HPP REAL <strong class="block text-slate-900">{{ formatRupiahCompact(estate.hppTotal.real) }}</strong></span><span>Produksi <strong class="block text-slate-900">{{ formatNumberCompact(estate.dryProductionKg.real) }} kg</strong></span></div></div>
          <div class="rounded-xl bg-white p-4"><p class="text-[10px] font-bold uppercase tracking-wide text-slate-400">Komponen</p><div class="mt-3 space-y-2 text-xs"><div class="flex justify-between"><span>Tanaman</span><strong>{{ formatRupiahCompact(estate.plantCost.real) }}</strong></div><div class="flex justify-between"><span>Pengolahan</span><strong>{{ formatRupiahCompact(estate.processingCost.real) }}</strong></div><div class="flex justify-between"><span>Penyusutan</span><strong>{{ formatRupiahCompact(estate.depreciationCost.real) }}</strong></div></div></div>
        </div>
      </article>
      <p v-if="!props.data.estates.length" class="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">Tidak ada estate yang tersedia untuk filter ini.</p>
    </div>
  </section>
</template>
