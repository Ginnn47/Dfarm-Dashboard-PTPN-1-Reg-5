<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { HugeiconsIcon } from '@hugeicons/vue'
import { TaxesIcon } from '@hugeicons/core-free-icons'
import type { FinancePeriodMeta, FinanceProfitLossData } from '../../../../shared/api/finance.ts'
import { formatRupiahCompact, formatRupiahFull } from '~/utils/formatters'
import { financeRangeLabel } from '~/utils/financeRangeLabel'

const props = defineProps<{ data: FinanceProfitLossData; meta?: FinancePeriodMeta }>()
const basis = ref<'real' | 'rkap'>('real')
function setPresentationMode(index: 0 | 1) {
  basis.value = index === 0 ? 'real' : 'rkap'
}
defineExpose({ setPresentationMode })
const colors = ['#cd001a','#79c300', '#61007d', '#f2cd00','#1961ae']
const reducedMotion = ref(false)
const barsRevealed = ref(false)
const initialRevealDone = ref(false)
let motionQuery: MediaQueryList | null = null
let revealFrameA = 0
let revealFrameB = 0
let revealTimer: ReturnType<typeof setTimeout> | null = null

function handleMotionChange(event: MediaQueryListEvent) {
  reducedMotion.value = event.matches
  if (event.matches) {
    barsRevealed.value = true
    initialRevealDone.value = true
  }
}

function scheduleBarReveal() {
  if (reducedMotion.value) {
    barsRevealed.value = true
    initialRevealDone.value = true
    return
  }
  if (revealFrameA) cancelAnimationFrame(revealFrameA)
  if (revealFrameB) cancelAnimationFrame(revealFrameB)
  if (revealTimer) clearTimeout(revealTimer)
  barsRevealed.value = false
  revealFrameA = requestAnimationFrame(() => {
    revealFrameB = requestAnimationFrame(() => {
      barsRevealed.value = true
      revealTimer = setTimeout(() => { initialRevealDone.value = true }, 950)
    })
  })
}

onMounted(() => {
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  reducedMotion.value = motionQuery.matches
  motionQuery.addEventListener('change', handleMotionChange)
  scheduleBarReveal()
})

onBeforeUnmount(() => {
  motionQuery?.removeEventListener('change', handleMotionChange)
  if (revealFrameA) cancelAnimationFrame(revealFrameA)
  if (revealFrameB) cancelAnimationFrame(revealFrameB)
  if (revealTimer) clearTimeout(revealTimer)
})
const summary = computed(() => props.data.expenseSummary)
const total = computed(() => summary.value?.[basis.value] ?? null)
const status = computed(() => basis.value === 'real'
  ? summary.value?.realStatus ?? 'unavailable' : summary.value?.rkapStatus ?? 'unavailable')
const rows = computed(() => props.data.expenseStructure.map((row, index) => ({
  ...row,
  value: row.metric[basis.value],
  share: basis.value === 'real' ? row.realContributionPercent : row.rkapContributionPercent,
  coverage: basis.value === 'real' ? row.realStatus ?? 'unavailable' : row.rkapStatus ?? 'unavailable',
  color: colors[index % colors.length],
})))
const hasData = computed(() => rows.value.some((row) => row.value !== null))
const depreciation = computed(() => summary.value?.depreciation[basis.value] ?? null)

const dominantRow = computed(() => {
  const candidates = rows.value.filter((row) => row.share != null && row.share >= 50)
  return candidates.length === 1 ? candidates[0]! : null
})
const secondaryRows = computed(() => dominantRow.value
  ? rows.value.filter((row) => row.id !== dominantRow.value!.id)
  : [])
const secondaryTotal = computed(() => {
  const values = secondaryRows.value.map((row) => row.value).filter((value): value is number => value !== null)
  return values.length ? values.reduce((sum, value) => sum + Math.abs(value), 0) : 0
})
const secondaryShareTotal = computed(() => {
  const shares = secondaryRows.value.map((row) => row.share).filter((share): share is number => share != null)
  return shares.length ? shares.reduce((sum, share) => sum + share, 0) : null
})
const useSplitScale = computed(() => dominantRow.value !== null && secondaryRows.value.length > 0 && secondaryTotal.value > 0)

function relativeShare(row: typeof rows.value[number]) {
  if (row.value === null || secondaryTotal.value <= 0) return null
  return (Math.abs(row.value) / secondaryTotal.value) * 100
}
function pct(value: number | null | undefined) {
  return value === null || value === undefined ? '—'
    : `${value.toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`
}
watch(hasData, (available, previous) => {
  if (available && !previous) {
    initialRevealDone.value = false
    scheduleBarReveal()
  }
})

function progress(value: number | null | undefined) {
  if (!barsRevealed.value) return '0%'
  return `${Math.min(100, Math.max(0, value ?? 0))}%`
}
function barTransitionStyle(index: number) {
  if (reducedMotion.value) return {}
  return {
    transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
    transitionDuration: initialRevealDone.value ? '480ms' : '720ms',
    transitionDelay: initialRevealDone.value ? '0ms' : `${index * 65}ms`,
  }
}
function detail(row: typeof rows.value[number]) {
  const rel = useSplitScale.value && row.id !== dominantRow.value?.id ? relativeShare(row) : null
  return `${row.label}\n${basis.value.toUpperCase()}: ${formatRupiahFull(row.value)}\nPorsi total: ${pct(row.share)} dari ${formatRupiahFull(total.value)}${rel !== null ? `\nPorsi relatif non-dominan: ${pct(rel)}` : ''}${row.coverage === 'complete' ? '' : '\nCakupan parsial / belum tersedia'}`
}
</script>

<template>
  <section class="min-w-0 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6" aria-label="Struktur Beban Profit and Loss">
    <header class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
      <div class="flex items-center gap-3">
        <HugeiconsIcon :icon="TaxesIcon" :size="28" :stroke-width="2" class="shrink-0 text-[#FF6900]" aria-hidden="true" />
        <div>
          <h2 class="text-lg font-extrabold leading-tight tracking-tight text-slate-900 sm:text-xl">Struktur Beban Pajak</h2>
          <p class="mt-0.5 text-xs text-slate-600">Porsi lima akun beban EVA terhadap total beban teramati · {{ financeRangeLabel(meta) }}</p>
        </div>
      </div>
      <div class="inline-flex rounded-xl border border-orange-100 bg-orange-50/80 p-1 text-xs font-bold" role="group" aria-label="Basis Struktur Beban">
        <button v-for="item in ['real', 'rkap'] as const" :key="item" type="button"
          class="rounded-lg px-3.5 py-1.5 transition-colors"
          :class="basis === item ? 'bg-[#FF6900] text-white shadow-xs' : 'text-slate-700 hover:bg-white/80'"
          :aria-pressed="basis === item" @click="basis = item">{{ item.toUpperCase() }}</button>
      </div>
    </header>

    <div v-if="hasData" data-presentation-rows class="mt-4 space-y-5">
      <div>
        <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-slate-600">
          <span>Proporsi 100% terhadap total beban {{ basis.toUpperCase() }}</span>
          <span class="tabular-nums font-bold text-slate-900">Total: {{ formatRupiahCompact(total) }}</span>
        </div>
        <div class="mt-2 flex h-3.5 w-full overflow-hidden rounded-full bg-slate-100" role="img" :aria-label="`Komposisi proporsi total beban ${basis.toUpperCase()}`">
          <div
            v-for="(row, index) in rows.filter((item) => (item.share ?? 0) > 0)"
            :key="`stack-${row.id}`"
            :title="detail(row)"
            class="h-full border-r border-white/80 transition-[width] last:border-r-0"
            :style="{ width: progress(row.share), minWidth: barsRevealed ? '4px' : '0px', backgroundColor: row.color, ...barTransitionStyle(index) }"
          />
        </div>
        <div class="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-slate-700">
          <span v-for="row in rows" :key="`legend-${row.id}`" class="inline-flex items-center gap-1.5">
            <i class="size-2 shrink-0 rounded-full" :style="{ backgroundColor: row.color }" />
            <span class="font-medium">{{ row.label }}</span>
            <strong class="tabular-nums text-slate-900">{{ pct(row.share) }}</strong>
          </span>
        </div>
      </div>

      <div v-if="useSplitScale && dominantRow" class="grid gap-4 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.45fr)]">
        <div class="flex min-w-0 flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
          <div :title="detail(dominantRow)">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-bold uppercase tracking-wide text-slate-500">Beban Dominan</span>
              <span class="rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-800">Skala 0–100% total</span>
            </div>
            <div class="mt-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span class="text-sm font-bold text-slate-900">{{ dominantRow.label }}</span>
              <span class="text-base font-extrabold tabular-nums text-slate-950">{{ formatRupiahCompact(dominantRow.value) }}</span>
            </div>
            <div class="mt-2.5 h-3.5 overflow-hidden rounded-full bg-slate-200/80" role="meter"
              :aria-label="`${dominantRow.label}, ${basis.toUpperCase()}`" :aria-valuenow="dominantRow.share ?? undefined" aria-valuemin="0" aria-valuemax="100">
              <div class="h-full rounded-full transition-[width]" :style="{ width: progress(dominantRow.share), backgroundColor: dominantRow.color, ...barTransitionStyle(0) }" />
            </div>
            <div class="mt-1.5 flex items-center justify-between text-xs text-slate-600">
              <span>Kontribusi terhadap total beban</span>
              <strong class="tabular-nums text-slate-900">{{ pct(dominantRow.share) }}</strong>
            </div>
            <p v-if="dominantRow.coverage === 'partial'" class="mt-1.5 text-[11px] font-medium text-amber-800">Cakupan parsial</p>
          </div>

          <div class="mt-4 rounded-lg border border-slate-200/80 bg-white px-3.5 py-2.5">
            <div class="flex items-baseline justify-between gap-2">
              <span class="text-xs font-semibold text-slate-600">Gabungan 4 beban lainnya</span>
              <strong class="text-sm font-extrabold tabular-nums text-slate-900">{{ formatRupiahCompact(secondaryTotal) }}</strong>
            </div>
            <p class="mt-0.5 text-[11px] text-slate-500">Mewakili <strong class="tabular-nums text-slate-700">{{ pct(secondaryShareTotal) }}</strong> dari total beban; dirinci dengan skala relatif di samping agar perbandingan tetap terbaca.</p>
          </div>
        </div>

        <div class="min-w-0 rounded-xl border border-slate-200/80 bg-white p-4">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <span class="text-xs font-bold text-slate-900">Rincian Beban Skala Kecil</span>
            <span class="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">Bar = skala relatif terhadap {{ formatRupiahCompact(secondaryTotal) }}</span>
          </div>
          <div class="mt-3.5 space-y-3.5">
            <div v-for="(row, index) in secondaryRows" :key="row.id" :title="detail(row)" class="min-w-0">
              <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs">
                <span class="inline-flex items-center gap-2 font-semibold text-slate-800">
                  <i class="size-2 shrink-0 rounded-full" :style="{ backgroundColor: row.color }" />
                  {{ row.label }}
                </span>
                <span class="font-bold tabular-nums text-slate-900">
                  {{ formatRupiahCompact(row.value) }}
                  <span class="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">{{ pct(row.share) }} total</span>
                  <span class="ml-1 text-[11px] font-medium text-slate-500">({{ pct(relativeShare(row)) }} sub)</span>
                </span>
              </div>
              <div class="mt-1.5 h-3 overflow-hidden rounded-full bg-slate-100" role="meter"
                :aria-label="`${row.label}, ${basis.toUpperCase()} relatif terhadap beban non-dominan`" :aria-valuenow="relativeShare(row) ?? undefined" aria-valuemin="0" aria-valuemax="100">
                <div class="h-full rounded-full transition-[width]" :style="{ width: progress(relativeShare(row)), minWidth: barsRevealed && (row.value ?? 0) > 0 ? '6px' : '0px', backgroundColor: row.color, ...barTransitionStyle(index + 1) }" />
              </div>
              <p v-if="row.coverage === 'partial'" class="mt-1 text-[10px] font-medium text-amber-800">Cakupan parsial</p>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="space-y-4">
        <div v-for="(row, index) in rows" :key="row.id" :title="detail(row)" class="min-w-0">
          <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
            <span class="font-semibold text-slate-700">{{ row.label }}</span>
            <span class="font-bold tabular-nums text-slate-900">{{ formatRupiahCompact(row.value) }} <span class="ml-1 font-medium text-slate-600">{{ pct(row.share) }}</span></span>
          </div>
          <div class="mt-2 h-3.5 overflow-hidden rounded-full bg-slate-100" role="meter"
            :aria-label="`${row.label}, ${basis.toUpperCase()}`" :aria-valuenow="row.share ?? undefined" aria-valuemin="0" aria-valuemax="100">
            <div class="h-full rounded-full transition-[width]" :style="{ width: progress(row.share), minWidth: barsRevealed && (row.value ?? 0) > 0 ? '6px' : '0px', backgroundColor: row.color, ...barTransitionStyle(index) }" />
          </div>
          <p v-if="row.coverage === 'partial'" class="mt-1 text-[10px] font-medium text-amber-800">Cakupan parsial</p>
        </div>
      </div>
    </div>
    <div v-else class="mt-5 rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">Rincian beban {{ basis.toUpperCase() }} belum tersedia untuk filter ini.</div>

    <footer class="mt-5 border-t border-slate-100 pt-3.5">
      <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p class="text-[11px] text-slate-600">Cakupan total beban {{ basis.toUpperCase() }} YTD: HPP, pemasaran, administrasi, operasi lainnya, dan keuangan.</p>
        <p v-if="depreciation !== null" class="text-[11px] text-slate-600">Penyusutan &amp; amortisasi: <strong class="tabular-nums text-slate-800">{{ formatRupiahCompact(depreciation) }}</strong> (rincian, tidak dijumlah ulang).</p>
      </div>
      <p v-if="status === 'partial'" class="mt-1.5 text-[11px] font-medium text-amber-800">Total teramati; sebagian akun atau pasangan kebun belum lengkap. Porsi dihitung dari total teramati.</p>
    </footer>
  </section>
</template>
