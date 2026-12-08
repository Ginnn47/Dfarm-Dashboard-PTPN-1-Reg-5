<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useElementSize, usePreferredReducedMotion, useRafFn, useTimeoutFn } from '@vueuse/core'
import type { RainfallAlertItem } from '../../../../shared/api/rainfall'
import { formatDateIndoShort } from '~/utils/rainfallPresentation'

type AlertFilterKey = 'ALL' | RainfallAlertItem['severity']

const props = defineProps<{
  alerts: RainfallAlertItem[]
  sourceLabel: string
  dailyYears: number[]
  monthlyYears: number[]
}>()

const activeFilter = ref<AlertFilterKey>('ALL')

const filterOptions: Array<{ key: AlertFilterKey; label: string }> = [
  { key: 'ALL', label: 'Semua' },
  { key: 'EXTREME', label: 'Ekstrem' },
  { key: 'WET', label: 'Basah' },
  { key: 'DRY', label: 'Kemarau' },
]

const severityStyles = {
  EXTREME: { label: 'Ekstrem', badge: 'border-rose-400/45 bg-rose-500/20 text-rose-200', border: 'border-rose-400/35' },
  WET: { label: 'Basah', badge: 'border-sky-400/45 bg-sky-500/20 text-sky-200', border: 'border-sky-400/35' },
  DRY: { label: 'Kemarau', badge: 'border-amber-400/45 bg-amber-500/20 text-amber-200', border: 'border-amber-400/35' },
} as const

const counts = computed(() => {
  const result: Record<AlertFilterKey, number> = { ALL: props.alerts.length, EXTREME: 0, WET: 0, DRY: 0 }
  for (const alert of props.alerts) result[alert.severity]++
  return result
})

const filteredAlerts = computed(() => activeFilter.value === 'ALL'
  ? props.alerts
  : props.alerts.filter(({ severity }) => severity === activeFilter.value),
)
const monthlyOnlyYears = computed(() => props.monthlyYears.filter((year) => !props.dailyYears.includes(year)))
const emptyText = computed(() => {
  if (!props.dailyYears.length && !props.monthlyYears.length) {
    return 'Tidak ada observasi curah hujan valid pada filter ini.'
  }
  if (activeFilter.value === 'EXTREME' && !props.dailyYears.length) {
    return 'Data harian tidak tersedia untuk memeriksa hujan ekstrem pada filter ini.'
  }
  return activeFilter.value === 'ALL'
    ? 'Tidak ada alert yang memenuhi aturan pada data yang tersedia.'
    : `Tidak ada alert ${severityStyles[activeFilter.value].label.toLowerCase()} yang memenuhi aturan pada filter ini.`
})

const viewport = ref<HTMLElement | null>(null)
const firstSet = ref<HTMLElement | null>(null)
const isHovered = ref(false)
const hasFocus = ref(false)
const isTouching = ref(false)
const reducedMotion = usePreferredReducedMotion()
const { width: viewportWidth } = useElementSize(viewport)
const { width: setWidth } = useElementSize(firstSet, undefined, { box: 'border-box' })
const canAnimate = computed(() => reducedMotion.value !== 'reduce' && filteredAlerts.value.length > 0
  && viewportWidth.value > 0 && setWidth.value > 0)
const repeatCount = computed(() => canAnimate.value ? Math.ceil(viewportWidth.value / setWidth.value) + 2 : 1)
const shouldPlay = computed(() => canAnimate.value && !isHovered.value && !hasFocus.value && !isTouching.value)
const touchResume = useTimeoutFn(() => { isTouching.value = false }, 180, { immediate: false })

function setFirstSet(element: unknown) {
  firstSet.value = element as HTMLElement | null
}

function pauseForTouch() {
  touchResume.stop()
  isTouching.value = true
}

function finishTouch(event: TouchEvent) {
  if (event.touches.length === 0) touchResume.start()
}

function waitForTouchMomentum() {
  if (touchResume.isPending.value) touchResume.start()
}

watch(viewport, () => {
  isHovered.value = false
  hasFocus.value = false
  isTouching.value = false
  touchResume.stop()
})

let preciseScrollLeft = 0
let lastWrittenScrollLeft = 0
const { pause, resume } = useRafFn(({ delta }) => {
  const element = viewport.value
  if (!element || !canAnimate.value) return

  // Keep fractional progress between frames but pick up manual scrolling on resume.
  if (element.scrollLeft !== lastWrittenScrollLeft) preciseScrollLeft = element.scrollLeft
  preciseScrollLeft -= Math.min(delta, 50) * 0.042
  if (preciseScrollLeft <= 0) preciseScrollLeft += setWidth.value
  element.scrollLeft = preciseScrollLeft
  lastWrittenScrollLeft = element.scrollLeft
}, { immediate: false })

watch([filteredAlerts, viewportWidth, setWidth, canAnimate], () => {
  if (!viewport.value) return
  preciseScrollLeft = canAnimate.value ? setWidth.value : 0
  viewport.value.scrollLeft = preciseScrollLeft
  lastWrittenScrollLeft = viewport.value.scrollLeft
}, { flush: 'post' })

watch(shouldPlay, (play) => {
  if (play) resume()
  else pause()
}, { flush: 'post' })
</script>

<template>
  <section
    aria-labelledby="rainfall-alert-heading"
    class="overflow-hidden rounded-2xl border border-emerald-800/80 bg-gradient-to-r from-emerald-950 via-emerald-900 to-emerald-950 shadow-sm"
  >
    <header class="flex flex-wrap items-center justify-between gap-2.5 border-b border-emerald-700/45 px-4 py-2.5 sm:px-5">
      <div class="flex flex-wrap items-center gap-2">
        <h2 id="rainfall-alert-heading" class="text-[11px] font-extrabold uppercase tracking-[0.15em] text-amber-200">
          Rainfall Alert Stream
        </h2>
        <span class="rounded-md border border-emerald-600/60 bg-emerald-950/75 px-2 py-0.5 text-[10px] font-semibold text-emerald-100">
          {{ sourceLabel }}
        </span>
      </div>
      <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Filter kategori alert curah hujan">
        <button
          v-for="option in filterOptions"
          :key="option.key"
          type="button"
          class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold focus-visible:outline-2 focus-visible:outline-emerald-300"
          :class="activeFilter === option.key
            ? 'border-emerald-500 bg-emerald-400 text-emerald-950'
            : 'border-emerald-700/60 bg-emerald-950/60 text-emerald-100 hover:bg-emerald-800'"
          :aria-pressed="activeFilter === option.key"
          @click="activeFilter = option.key"
        >
          {{ option.label }}
          <span class="rounded-full bg-black/15 px-1.5 text-[10px] tabular-nums">{{ counts[option.key] }}</span>
        </button>
      </div>
    </header>

    <div class="space-y-3 px-4 py-3 sm:px-5">
      <p v-if="dailyYears.length || monthlyYears.length" class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-emerald-100">
        <span><strong>Harian</strong> {{ dailyYears.length ? dailyYears.join(', ') : 'tidak tersedia' }}</span>
        <span v-if="monthlyOnlyYears.length"><strong>Bulanan saja</strong> {{ monthlyOnlyYears.join(', ') }}</span>
      </p>

      <p v-if="!filteredAlerts.length" class="py-2 text-center text-xs text-emerald-100" role="status">
        {{ emptyText }}
      </p>

      <div
        v-else
        ref="viewport"
        role="region"
        aria-label="Daftar alert curah hujan, dapat digulir ke kiri dan kanan"
        tabindex="0"
        class="min-w-0 overflow-x-auto pb-1 [scrollbar-color:#34d39950_transparent] [scrollbar-width:thin] focus-visible:rounded-md focus-visible:outline-2 focus-visible:outline-emerald-300"
        @mouseenter="isHovered = true"
        @mouseleave="isHovered = false"
        @focusin="hasFocus = true"
        @focusout="hasFocus = false"
        @touchstart.passive="pauseForTouch"
        @touchend.passive="finishTouch"
        @touchcancel.passive="finishTouch"
        @scroll.passive="waitForTouchMomentum"
      >
        <div class="flex w-max">
          <ul
            v-for="copy in repeatCount"
            :key="copy"
            :ref="copy === 1 ? setFirstSet : undefined"
            :aria-hidden="copy === 1 ? undefined : true"
            class="flex shrink-0 gap-2 pr-2"
          >
            <li
              v-for="alert in filteredAlerts"
              :key="alert.id"
              class="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border bg-emerald-950/60 px-3 py-2 text-xs text-emerald-100"
              :class="severityStyles[alert.severity].border"
            >
              <span class="rounded-md border px-1.5 py-0.5 text-[10px] font-bold" :class="severityStyles[alert.severity].badge">
                {{ severityStyles[alert.severity].label }}
              </span>
              <strong class="text-amber-200">{{ alert.estateName }} <span class="font-medium">({{ alert.estateCode }})</span></strong>
              <time v-if="alert.dateIso" :datetime="alert.dateIso" class="font-semibold tabular-nums">{{ formatDateIndoShort(alert.dateIso) }}</time>
              <span v-else class="font-semibold tabular-nums">{{ alert.year }}</span>
              <span>{{ alert.detail }}</span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </section>
</template>
