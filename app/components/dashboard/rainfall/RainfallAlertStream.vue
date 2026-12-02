<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { RainfallAlertItem } from '../../../../shared/api/rainfall'

type AlertFilterKey = 'ALL' | 'EXTREME' | 'WET' | 'DRY'

const props = withDefaults(
  defineProps<{
    alerts: RainfallAlertItem[]
    sourceLabel?: string
    speed?: number
  }>(),
  {
    sourceLabel: 'Development Data',
    speed: 68,
  },
)

const activeFilter = ref<AlertFilterKey>('ALL')

const filterOptions: Array<{ key: AlertFilterKey; label: string }> = [
  { key: 'ALL', label: 'Semua' },
  { key: 'EXTREME', label: 'Ekstrem' },
  { key: 'WET', label: 'Basah' },
  { key: 'DRY', label: 'Kemarau' },
]

const counts = computed<Record<AlertFilterKey, number>>(() => ({
  ALL: props.alerts.length,
  EXTREME: props.alerts.filter((a) => a.severity === 'EXTREME').length,
  WET: props.alerts.filter((a) => a.severity === 'WET').length,
  DRY: props.alerts.filter((a) => a.severity === 'DRY').length,
}))

const filteredAlerts = computed<RainfallAlertItem[]>(() => {
  if (activeFilter.value === 'ALL') return props.alerts
  return props.alerts.filter((a) => a.severity === activeFilter.value)
})

function severityLabel(severity: RainfallAlertItem['severity']): string {
  if (severity === 'EXTREME') return 'EKSTREM'
  if (severity === 'WET') return 'BASAH'
  return 'KEMARAU'
}

function chipClasses(severity: RainfallAlertItem['severity']): {
  badge: string
  border: string
  dot: string
} {
  if (severity === 'EXTREME') {
    return {
      badge: 'bg-rose-500/20 text-rose-200 border-rose-400/45',
      border: 'border-rose-400/30 bg-rose-950/35',
      dot: 'bg-rose-400',
    }
  }
  if (severity === 'WET') {
    return {
      badge: 'bg-sky-500/20 text-sky-200 border-sky-400/45',
      border: 'border-sky-400/30 bg-sky-950/35',
      dot: 'bg-sky-400',
    }
  }
  return {
    badge: 'bg-amber-500/20 text-amber-200 border-amber-400/45',
    border: 'border-amber-400/30 bg-amber-950/35',
    dot: 'bg-amber-400',
  }
}

// Smooth hardware-accelerated marquee with reduced-motion & short-list static fallback
const trackViewportRef = ref<HTMLElement | null>(null)
const singleSetRef = ref<HTMLElement | null>(null)
const isHovered = ref(false)
const isDragging = ref(false)
const prefersReduced = ref(false)
const currentOffset = ref(0)
const measuredSetWidth = ref(0)
const viewportWidth = ref(0)

let lastPointerX = 0
let animationFrameId: number | null = null
let lastTimestamp = 0
let resizeObserver: ResizeObserver | null = null

const shouldMarquee = computed(() => {
  if (prefersReduced.value) return false
  if (filteredAlerts.value.length < 3) return false
  if (measuredSetWidth.value > 0 && viewportWidth.value > 0) {
    return measuredSetWidth.value > viewportWidth.value * 0.72
  }
  return true
})

const repeatCount = computed(() => {
  if (!shouldMarquee.value || filteredAlerts.value.length === 0) return 1
  const est = Math.max(measuredSetWidth.value, filteredAlerts.value.length * 290)
  return Math.max(3, Math.ceil(3600 / est) + 1)
})

function measure() {
  if (singleSetRef.value) {
    const r = singleSetRef.value.getBoundingClientRect()
    if (r.width > 0) measuredSetWidth.value = r.width
  }
  if (trackViewportRef.value) {
    const r = trackViewportRef.value.getBoundingClientRect()
    if (r.width > 0) viewportWidth.value = r.width
  }
}

function wrapOffset() {
  const w = measuredSetWidth.value
  if (w <= 0) return
  while (currentOffset.value < 0) currentOffset.value += w
  while (currentOffset.value >= w) currentOffset.value -= w
}

function tick(timestamp: number) {
  if (!lastTimestamp) lastTimestamp = timestamp
  const elapsed = Math.min((timestamp - lastTimestamp) / 1000, 0.1)
  lastTimestamp = timestamp

  if (shouldMarquee.value && !isHovered.value && !isDragging.value && filteredAlerts.value.length > 0) {
    if (measuredSetWidth.value <= 0) measure()
    const w = measuredSetWidth.value
    if (w > 0) {
      currentOffset.value += props.speed * elapsed
      while (currentOffset.value >= w) currentOffset.value -= w
    }
  }

  animationFrameId = requestAnimationFrame(tick)
}

function onPointerDown(e: PointerEvent) {
  if (!shouldMarquee.value || filteredAlerts.value.length === 0) return
  isDragging.value = true
  lastPointerX = e.clientX
  try {
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  } catch {}
}

function onPointerMove(e: PointerEvent) {
  if (!isDragging.value) return
  const dx = e.clientX - lastPointerX
  lastPointerX = e.clientX
  currentOffset.value -= dx
  wrapOffset()
}

function onPointerUp(e: PointerEvent) {
  if (!isDragging.value) return
  isDragging.value = false
  try {
    ;(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId)
  } catch {}
}

watch([filteredAlerts, activeFilter], () => {
  currentOffset.value = 0
  lastTimestamp = 0
  nextTick(() => {
    measure()
  })
})

onMounted(() => {
  if (typeof window !== 'undefined' && window.matchMedia) {
    prefersReduced.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }
  nextTick(() => {
    measure()
    if (typeof ResizeObserver !== 'undefined' && trackViewportRef.value) {
      resizeObserver = new ResizeObserver(() => measure())
      resizeObserver.observe(trackViewportRef.value)
      if (singleSetRef.value) resizeObserver.observe(singleSetRef.value)
    }
    animationFrameId = requestAnimationFrame(tick)
  })
})

onBeforeUnmount(() => {
  if (animationFrameId !== null) cancelAnimationFrame(animationFrameId)
  if (resizeObserver) resizeObserver.disconnect()
})
</script>

<template>
  <section
    aria-label="Rainfall Alert Stream"
    class="overflow-hidden rounded-2xl border border-emerald-800/80 shadow-sm"
    style="background: linear-gradient(90deg, #022c22 0%, #064e3b 50%, #022c22 100%)"
  >
    <!-- Top Bar: Stream Identity & Filter Pills -->
    <div class="flex flex-wrap items-center justify-between gap-2.5 border-b border-emerald-700/45 px-4 py-2.5 sm:px-5">
      <div class="flex flex-wrap items-center gap-2">
        <span class="relative flex size-2.5 shrink-0" aria-hidden="true">
          <span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span class="relative inline-flex size-2.5 rounded-full bg-emerald-400" />
        </span>
        <span class="text-[11px] font-extrabold uppercase tracking-[0.15em] text-amber-200">
          RAINFALL ALERT STREAM
        </span>
        <span class="rounded-md border border-emerald-600/60 bg-emerald-950/75 px-2 py-0.5 text-[10px] font-semibold text-emerald-100">
          {{ sourceLabel }}
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Filter kategori alert curah hujan">
        <button
          v-for="opt in filterOptions"
          :key="opt.key"
          type="button"
          class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-300"
          :class="
            activeFilter === opt.key
              ? 'bg-emerald-500 text-emerald-950 shadow-xs'
              : 'bg-emerald-950/60 text-emerald-100/80 hover:bg-emerald-900/80 hover:text-white border border-emerald-700/50'
          "
          :aria-pressed="activeFilter === opt.key"
          @click="activeFilter = opt.key"
        >
          <span>{{ opt.label }}</span>
          <span
            class="rounded-full px-1.5 text-[10px] tabular-nums"
            :class="activeFilter === opt.key ? 'bg-emerald-950/20 text-emerald-950' : 'bg-white/10 text-emerald-200'"
          >
            {{ counts[opt.key] }}
          </span>
        </button>
      </div>
    </div>

    <!-- Stream Body -->
    <div
      ref="trackViewportRef"
      class="relative overflow-hidden px-4 py-3 sm:px-5"
      :class="shouldMarquee ? 'cursor-grab active:cursor-grabbing select-none' : ''"
      @mouseenter="isHovered = true"
      @mouseleave="isHovered = false"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
    >
      <div
        v-if="filteredAlerts.length === 0"
        class="flex items-center justify-center py-1 text-xs font-medium text-emerald-100/80"
      >
        Tidak ada anomali cuaca aktif pada cakupan filter ini.
      </div>

      <!-- Static graceful wrap for reduced motion or small lists -->
      <div
        v-else-if="!shouldMarquee"
        class="flex flex-wrap items-center gap-2.5"
      >
        <div
          v-for="alert in filteredAlerts"
          :key="alert.id"
          class="inline-flex items-center gap-2.5 rounded-xl border px-3 py-1.5 text-xs text-white"
          :class="chipClasses(alert.severity).border"
        >
          <span
            class="inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide"
            :class="chipClasses(alert.severity).badge"
          >
            <span class="size-1.5 rounded-full" :class="chipClasses(alert.severity).dot" />
            {{ severityLabel(alert.severity) }}
          </span>
          <span class="font-bold text-amber-200 whitespace-nowrap">
            {{ alert.estateName }} ({{ alert.year }})
          </span>
          <span class="text-emerald-100/85 whitespace-nowrap">
            {{ alert.detail }}
          </span>
        </div>
      </div>

      <!-- Smooth infinite ticker -->
      <div
        v-else
        class="flex w-max will-change-transform"
        :style="{ transform: `translate3d(-${currentOffset}px, 0, 0)` }"
      >
        <div ref="singleSetRef" class="flex shrink-0 items-center gap-3 pr-3">
          <div
            v-for="alert in filteredAlerts"
            :key="alert.id"
            class="inline-flex shrink-0 items-center gap-2.5 rounded-xl border px-3 py-1.5 text-xs text-white"
            :class="chipClasses(alert.severity).border"
          >
            <span
              class="inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide"
              :class="chipClasses(alert.severity).badge"
            >
              <span class="size-1.5 rounded-full" :class="chipClasses(alert.severity).dot" />
              {{ severityLabel(alert.severity) }}
            </span>
            <span class="font-bold text-amber-200 whitespace-nowrap">
              {{ alert.estateName }} ({{ alert.year }})
            </span>
            <span class="text-emerald-100/85 whitespace-nowrap">
              {{ alert.detail }}
            </span>
          </div>
        </div>

        <div
          v-for="copyIdx in repeatCount - 1"
          :key="`clone-${copyIdx}`"
          class="flex shrink-0 items-center gap-3 pr-3"
          aria-hidden="true"
        >
          <div
            v-for="alert in filteredAlerts"
            :key="`${copyIdx}-${alert.id}`"
            class="inline-flex shrink-0 items-center gap-2.5 rounded-xl border px-3 py-1.5 text-xs text-white"
            :class="chipClasses(alert.severity).border"
          >
            <span
              class="inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide"
              :class="chipClasses(alert.severity).badge"
            >
              <span class="size-1.5 rounded-full" :class="chipClasses(alert.severity).dot" />
              {{ severityLabel(alert.severity) }}
            </span>
            <span class="font-bold text-amber-200 whitespace-nowrap">
              {{ alert.estateName }} ({{ alert.year }})
            </span>
            <span class="text-emerald-100/85 whitespace-nowrap">
              {{ alert.detail }}
            </span>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>