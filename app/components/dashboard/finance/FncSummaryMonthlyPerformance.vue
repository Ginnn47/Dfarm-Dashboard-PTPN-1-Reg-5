<script setup lang="ts">
import { HugeiconsIcon } from '@hugeicons/vue'
import { PyramidStructure01Icon } from '@hugeicons/core-free-icons'
import { ref } from 'vue'
import type { FinanceCashCostData, FinanceEstateFinancialStripItem, FinancePeriodMeta, FinanceSummaryData } from '../../../../shared/api/finance.ts'
import FncSummaryMonthlyBarChart from './FncSummaryMonthlyBarChart.vue'
import FncSummaryVirtualMarquee from './FncSummaryVirtualMarquee.vue'
import { financeRangeLabel } from '~/utils/financeRangeLabel'

const props = defineProps<{
  data: FinanceSummaryData
  marqueeEstates: FinanceEstateFinancialStripItem[] | null
  marqueeError?: string | null
  meta?: FinancePeriodMeta
  costData?: FinanceCashCostData | null
}>()

const mode = ref<'profit' | 'cost'>('cost')

function setPresentationMode(modeIndex: 0 | 1) {
  mode.value = modeIndex === 1 ? 'profit' : 'cost'
}

defineExpose({ setPresentationMode })
</script>

<template>
  <section class="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs" aria-labelledby="finance-monthly-performance">
    <header class="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
      <div class="flex items-start gap-3">
        <HugeiconsIcon :icon="PyramidStructure01Icon" :size="30" :stroke-width="2" class="shrink-0 text-[#FF6900]" aria-hidden="true" />
        <div>
          <h2 id="finance-monthly-performance" class="text-lg font-extrabold tracking-tight text-slate-900">Monthly Performance</h2>
          <p class="mt-0.5 text-xs font-semibold text-slate-400">{{ mode === 'profit' ? 'Laba REAL vs RKAP kumulatif pada setiap cut-off pelaporan.' : 'Cash Cost REAL vs RKAP per bulan.' }}
            <span class="ml-1 cursor-help rounded-sm text-[var(--finance-accent)] underline decoration-dotted focus-visible:outline-2 focus-visible:outline-[var(--finance-accent)]"
              tabindex="0" title="Strip kebun: Cash Cost mengikuti filter Finance; Laba Operasional memakai Juli 2026 kumulatif agar RKAP kebun dapat dibandingkan."
              aria-label="Info strip kebun: Cash Cost mengikuti filter Finance; Laba Operasional memakai Juli 2026 kumulatif agar RKAP kebun dapat dibandingkan.">ⓘ</span>
          </p>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <div class="finance-segmented inline-flex rounded-xl border border-orange-100 bg-orange-50 p-1 text-[10px] font-bold" role="group" aria-label="Mode Monthly Performance">
          <button type="button" class="rounded-lg px-3 py-1.5 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--finance-accent)]" :class="mode === 'profit' ? 'bg-[var(--finance-accent)] text-white shadow-sm' : 'text-slate-600 hover:bg-white/70'" :aria-pressed="mode === 'profit'" @click="mode = 'profit'">Revenue</button>
          <button type="button" class="rounded-lg px-3 py-1.5 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--finance-accent)]" :class="mode === 'cost' ? 'bg-[var(--finance-accent)] text-white shadow-sm' : 'text-slate-600 hover:bg-white/70'" :aria-pressed="mode === 'cost'" @click="mode = 'cost'">Cost Performance</button>
        </div>
        <span class="hidden rounded-lg bg-slate-100 px-3 py-2 text-[10px] font-bold text-slate-500 sm:inline-flex">{{ mode === 'profit' ? 'YTD per cut-off' : 'Bulanan' }} · {{ financeRangeLabel(props.meta) }}</span>
      </div>
    </header>
    <div class="finance-monthly-grid grid grid-cols-[minmax(0,1fr)] gap-6 p-5 sm:p-6 lg:auto-rows-[var(--finance-monthly-height,640px)] lg:grid-cols-[minmax(390px,42%)_minmax(0,1fr)]">
      <FncSummaryVirtualMarquee :estates="props.marqueeEstates" :error="props.marqueeError" />
      <FncSummaryMonthlyBarChart :data="props.data" :meta="props.meta" :mode="mode" />
    </div>
  </section>
</template>
