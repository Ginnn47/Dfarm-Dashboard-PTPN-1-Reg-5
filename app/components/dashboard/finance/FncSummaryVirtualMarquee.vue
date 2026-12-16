<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type ComponentPublicInstance } from 'vue'
import { FINANCE_COMMODITY_LIST, type FinanceEstateFinancialStripItem, type FinanceMetricComparison } from '#shared/api/finance'
import { formatPercent, formatRupiahFull } from '~/utils/formatters'

const props = defineProps<{
  estates: FinanceEstateFinancialStripItem[] | null
  error?: string | null
}>()

const items = computed(() => [...(props.estates || [])]
  .filter((estate) => estate.cashCost.real != null || estate.operatingProfit.real != null)
  .sort((a, b) => (b.cashCost.real ?? -Infinity) - (a.cashCost.real ?? -Infinity)))
const commodityNames = new Map(FINANCE_COMMODITY_LIST.map(({ id, name }) => [id, name]))

function commodityLabel(estate: FinanceEstateFinancialStripItem): string {
  return estate.commodities.map((id) => commodityNames.get(id) ?? id).join(' · ')
}

useHead({ link: [{ rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Manrope:wght@700&display=swap' }] })

function compactIdr(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—'
  const abs = Math.abs(value)
  const sign = value < 0 ? '−' : ''
  if (abs >= 1_000_000_000_000) return `${sign}Rp ${(abs / 1_000_000_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} T`
  if (abs >= 1_000_000_000) return `${sign}Rp ${(abs / 1_000_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} M`
  if (abs >= 1_000_000) return `${sign}Rp ${(abs / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} Jt`
  return formatRupiahFull(value)
}

function achievementTone(metric: FinanceMetricComparison, kind: 'cost' | 'profit'): string {
  const ratio = metric.achievementPercent
  if (ratio == null || !Number.isFinite(ratio)) return 'text-[#F4BC99]'
  const threshold = kind === 'cost' ? 100 : 0
  if (ratio === threshold) return 'text-white'
  const favorable = ratio > threshold
  return favorable ? 'text-[#8BE3AA]' : 'text-[#FFAAA5]'
}

function tooltipAchievementTone(metric: FinanceMetricComparison, kind: 'cost' | 'profit'): string {
  const ratio = metric.achievementPercent
  if (ratio == null || !Number.isFinite(ratio)) return 'text-slate-500'
  const threshold = kind === 'cost' ? 100 : 0
  if (ratio === threshold) return 'text-slate-600'
  return ratio > threshold ? 'text-emerald-700' : 'text-rose-700'
}

function tooltipMetrics(estate: FinanceEstateFinancialStripItem) {
  return [
    { label: 'Cash Cost', metric: estate.cashCost, kind: 'cost' as const },
    { label: 'Laba Operasional', metric: estate.operatingProfit, kind: 'profit' as const },
  ]
}

// Same measured-set + requestAnimationFrame loop as ProductionDataStream, on the Y axis.
const SCROLL_SPEED_PX_PER_SECOND = 28
const viewportRef = ref<HTMLElement | null>(null)
const firstSetRef = ref<HTMLElement | null>(null)
const offset = ref(0)
const setHeight = ref(0)
const viewportHeight = ref(0)
const isHovered = ref(false)
const hasFocus = ref(false)
const isDragging = ref(false)
const prefersReducedMotion = ref(false)
const repeatCount = computed(() => prefersReducedMotion.value ? 1 : setHeight.value > 0
  ? Math.max(2, Math.ceil(viewportHeight.value / setHeight.value) + 2)
  : 2)

let frameId: number | null = null
let lastTimestamp = 0
let resizeObserver: ResizeObserver | null = null
let motionQuery: MediaQueryList | null = null
let isDisposed = false
let lastPointerY = 0

function setFirstSet(element: Element | ComponentPublicInstance | null) {
  firstSetRef.value = element instanceof HTMLElement ? element : null
}

function measure() {
  setHeight.value = firstSetRef.value?.getBoundingClientRect().height ?? 0
  viewportHeight.value = viewportRef.value?.clientHeight ?? 0
  wrapOffset()
}

function wrapOffset() {
  if (setHeight.value <= 0) return
  offset.value = ((offset.value % setHeight.value) + setHeight.value) % setHeight.value
}

function onPointerDown(event: PointerEvent) {
  if (prefersReducedMotion.value || !setHeight.value) return
  isDragging.value = true
  lastPointerY = event.clientY
  try {
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  } catch {
    isDragging.value = false
  }
}

function onPointerMove(event: PointerEvent) {
  if (!isDragging.value) return
  event.preventDefault()
  offset.value -= event.clientY - lastPointerY
  lastPointerY = event.clientY
  wrapOffset()
}

function onPointerUp(event: PointerEvent) {
  if (!isDragging.value) return
  isDragging.value = false
  const target = event.currentTarget as HTMLElement
  if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId)
}

function onWheel(event: WheelEvent) {
  if (prefersReducedMotion.value || !setHeight.value) return
  event.preventDefault()
  offset.value += event.deltaY
  wrapOffset()
}

function observeSizes() {
  resizeObserver?.disconnect()
  if (typeof ResizeObserver === 'undefined') return
  resizeObserver ??= new ResizeObserver(measure)
  if (firstSetRef.value) resizeObserver.observe(firstSetRef.value)
  if (viewportRef.value) resizeObserver.observe(viewportRef.value)
}

function tick(timestamp: number) {
  if (isDisposed) return
  if (!lastTimestamp) lastTimestamp = timestamp
  const elapsed = Math.min((timestamp - lastTimestamp) / 1000, 0.1)
  lastTimestamp = timestamp

  if (items.value.length && setHeight.value > 0 && !isHovered.value && !hasFocus.value && !isDragging.value && !prefersReducedMotion.value) {
    offset.value = (offset.value + SCROLL_SPEED_PX_PER_SECOND * elapsed) % setHeight.value
  }
  frameId = requestAnimationFrame(tick)
}

function updateMotionPreference(event: MediaQueryListEvent) {
  prefersReducedMotion.value = event.matches
  if (event.matches) offset.value = 0
}

watch(items, async () => {
  offset.value = 0
  lastTimestamp = 0
  await nextTick()
  if (isDisposed) return
  measure()
  observeSizes()
}, { flush: 'post' })

onMounted(async () => {
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  prefersReducedMotion.value = motionQuery.matches
  motionQuery.addEventListener('change', updateMotionPreference)
  await nextTick()
  if (isDisposed) return
  measure()
  observeSizes()
  frameId = requestAnimationFrame(tick)
})

onBeforeUnmount(() => {
  isDisposed = true
  if (frameId != null) cancelAnimationFrame(frameId)
  resizeObserver?.disconnect()
  motionQuery?.removeEventListener('change', updateMotionPreference)
})
</script>

<template>
  <UApp :toaster="null">
  <aside
    class="finance-marquee-frame h-[540px] min-h-0 min-w-0 overflow-hidden rounded-xl bg-[#742607] text-white lg:h-full"
    aria-label="Ringkasan keuangan kebun"
  >
    <div
      v-if="items.length"
      ref="viewportRef"
      class="finance-estate-viewport h-full overflow-hidden p-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#8BE3AA]"
      :class="[isDragging ? 'cursor-grabbing select-none' : 'cursor-grab', prefersReducedMotion ? 'overflow-y-auto' : '']"
      role="region"
      aria-label="Ringkasan keuangan kebun. Fokus untuk menjeda gerakan."
      tabindex="0"
      @mouseenter="isHovered = true"
      @mouseleave="isHovered = false"
      @focusin="hasFocus = true"
      @focusout="hasFocus = false"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @wheel="onWheel"
    >
      <div class="flex w-full flex-col will-change-transform" :style="{ transform: prefersReducedMotion ? 'none' : `translate3d(0, -${offset}px, 0)` }">
        <div
          v-for="copyIndex in repeatCount"
          :key="copyIndex"
          :ref="copyIndex === 1 ? setFirstSet : undefined"
          class="w-full shrink-0"
          :role="copyIndex === 1 ? 'list' : undefined"
          :aria-hidden="copyIndex > 1 ? 'true' : undefined"
        >
          <UTooltip
            v-for="estate in items"
            :key="`${estate.estateCode}-${estate.commodities[0]}`"
            :content="{ side: 'right', sideOffset: 10, collisionPadding: 12 }"
            :ui="{ content: 'block h-auto w-[min(320px,calc(100vw-24px))] max-h-none max-w-none rounded-lg border border-slate-200 bg-white p-0 text-slate-800 shadow-xl whitespace-normal select-text' }"
          >
            <article
              class="grid h-[72px] w-full grid-cols-[32%_33%_35%] items-center border-b border-[#B66643]/70 bg-[#953B16]/65 text-center tabular-nums first:rounded-t-md last:rounded-b-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#8BE3AA]"
              :role="copyIndex === 1 ? 'listitem' : undefined"
              :tabindex="copyIndex === 1 ? 0 : -1"
            >
              <div class="min-w-0 px-1 sm:px-2">
                <h3 class="estate-name text-[12px] font-bold uppercase leading-tight tracking-[0.04em] text-white sm:text-[13px]">{{ estate.estateName }}</h3>
                <p class="mt-1 text-[9px] leading-3 text-[#F4BC99] sm:text-[10px]" :aria-label="`Komoditas: ${commodityLabel(estate)}`">{{ commodityLabel(estate) }}</p>
              </div>
              <div class="flex h-[42px] min-w-0 flex-col items-center justify-center border-l border-[#B66643] px-0.5 sm:px-1">
                <span class="text-[10px] leading-4 text-[#F4BC99] sm:text-[11px]">Cash Cost</span>
                <span class="finance-metric-pair flex max-w-full items-center justify-center gap-1 whitespace-nowrap leading-5">
                  <strong class="text-[11px] font-bold text-white sm:text-[12px]">{{ compactIdr(estate.cashCost.real) }}</strong>
                  <span class="finance-metric-divider text-[#B66643]" aria-hidden="true">|</span>
                  <span class="text-[10px] font-semibold sm:text-[11px]" :class="achievementTone(estate.cashCost, 'cost')" :aria-label="`Capaian Cash Cost ${formatPercent(estate.cashCost.achievementPercent)}`">{{ formatPercent(estate.cashCost.achievementPercent) }}</span>
                </span>
              </div>
              <div class="flex h-[42px] min-w-0 flex-col items-center justify-center border-l border-[#B66643] px-0.5 sm:px-1">
                <span class="text-[10px] leading-4 text-[#F4BC99] sm:text-[11px]">Laba Operasional</span>
                <span class="finance-metric-pair flex max-w-full items-center justify-center gap-1 whitespace-nowrap leading-5">
                  <strong class="text-[11px] font-bold text-white sm:text-[12px]">{{ compactIdr(estate.operatingProfit.real) }}</strong>
                  <span class="finance-metric-divider text-[#B66643]" aria-hidden="true">|</span>
                  <span class="text-[10px] font-semibold sm:text-[11px]" :class="achievementTone(estate.operatingProfit, 'profit')" :aria-label="`Capaian Laba Operasional ${formatPercent(estate.operatingProfit.achievementPercent)}`">{{ formatPercent(estate.operatingProfit.achievementPercent) }}</span>
                </span>
              </div>
            </article>

            <template #content>
              <div class="w-[min(320px,calc(100vw-24px))] p-3 text-left text-xs leading-5 text-slate-700 tabular-nums">
                <p class="text-[13px] font-extrabold leading-tight text-slate-900">{{ estate.estateName }}</p>
                <p class="mt-0.5 text-[11px] font-medium text-slate-500">{{ commodityLabel(estate) }}</p>
                <div v-for="detail in tooltipMetrics(estate)" :key="detail.kind" class="mt-2.5 border-t border-slate-200 pt-2">
                  <p class="mb-1 font-bold text-slate-800">{{ detail.label }}</p>
                  <dl class="grid grid-cols-[76px_minmax(0,1fr)] gap-x-2 gap-y-0.5">
                    <dt class="text-slate-500">REAL</dt><dd class="text-right font-semibold text-slate-900">{{ formatRupiahFull(detail.metric.real) }}</dd>
                    <dt class="text-slate-500">RKAP</dt><dd class="text-right font-medium text-slate-700">{{ formatRupiahFull(detail.metric.rkap) }}</dd>
                    <dt class="text-slate-500">Capaian</dt><dd class="text-right font-bold" :class="tooltipAchievementTone(detail.metric, detail.kind)">{{ formatPercent(detail.metric.achievementPercent) }}</dd>
                  </dl>
                </div>
              </div>
            </template>
          </UTooltip>
        </div>
      </div>
    </div>

    <div v-else class="flex h-full items-center justify-center p-5 text-center text-sm text-[#F4BC99]">
      {{ props.error || (props.estates === null ? 'Memuat data keuangan kebun…' : 'Data keuangan kebun belum tersedia.') }}
    </div>
  </aside>
  </UApp>
</template>

<style scoped>
.finance-marquee-frame {
  background-image: linear-gradient(90deg, rgb(73 22 6 / 68%), rgb(91 31 8 / 74%)), url('/images/vmbg.png');
  background-size: cover;
  background-position: center;
}
.finance-estate-viewport { scrollbar-width: none; touch-action: pan-x; }
.finance-estate-viewport::-webkit-scrollbar { display: none; }
.finance-estate-viewport.overflow-y-auto { touch-action: pan-y; }
.estate-name { font-family: 'Manrope', sans-serif; }
@media (max-width: 420px) {
  .finance-metric-pair { flex-direction: column; gap: 0; line-height: 1rem; }
  .finance-metric-divider { display: none; }
}
</style>
