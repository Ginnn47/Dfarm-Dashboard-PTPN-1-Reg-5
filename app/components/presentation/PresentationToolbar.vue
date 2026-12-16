<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { HugeiconsIcon } from '@hugeicons/vue'
import {
  PlayIcon,
  PauseIcon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  FilterHorizontalIcon,
  FullScreenIcon,
  ArrowShrinkIcon,
  Cancel01Icon,
  RefreshIcon,
  AlertCircleIcon,
  CheckmarkCircle02Icon,
} from '@hugeicons/core-free-icons'
import { usePresentationMode } from '~/composables/usePresentationMode'
import { formatDurationClock } from '~/utils/presentationScenes'

const {
  status,
  pauseReason,
  isActive,
  isFullscreen,
  isFullscreenSupported,
  fullscreenWarning,
  isFilterPanelOpen,
  activePlaylist,
  currentDashboardIndex,
  currentSceneIndex,
  currentDashboard,
  currentScenes,
  currentScene,
  sceneRemainingSec,
  sceneProgressPct,
  dashboardRemainingSec,
  activeShowcaseRow,
  activeViewModeLabel,
  activeFilterSummary,
  errorMessage,
  skipCountdownSec,
  backoffCountdownSec,
  togglePause,
  resumePresentation,
  toggleFilterPanel,
  toggleFullscreenMode,
  stopPresentation,
  jumpToScene,
  goPrevScene,
  goNextScene,
  goNextDashboard,
  retryCurrentDashboard,
  startPresentation,
} = usePresentationMode()

const toolbarVisible = ref(true)
const toolbarHovered = ref(false)
let hideTimer: ReturnType<typeof setTimeout> | null = null

function scheduleAutoHide() {
  if (hideTimer) clearTimeout(hideTimer)
  if (status.value === 'playing' && !toolbarHovered.value && !isFilterPanelOpen.value) {
    hideTimer = setTimeout(() => {
      if (status.value === 'playing' && !toolbarHovered.value && !isFilterPanelOpen.value) {
        toolbarVisible.value = false
      }
    }, 5500)
  }
}

function revealToolbar() {
  toolbarVisible.value = true
  scheduleAutoHide()
}

watch([status, toolbarHovered, isFilterPanelOpen], () => {
  if (status.value !== 'playing' || toolbarHovered.value || isFilterPanelOpen.value) {
    if (hideTimer) clearTimeout(hideTimer)
    toolbarVisible.value = true
  } else {
    scheduleAutoHide()
  }
})

function onPointerMove() {
  if (isActive.value) revealToolbar()
}

onMounted(() => {
  window.addEventListener('pointermove', onPointerMove, { passive: true })
})

onBeforeUnmount(() => {
  if (hideTimer) clearTimeout(hideTimer)
  window.removeEventListener('pointermove', onPointerMove)
})

const pauseReasonLabel = computed(() => {
  if (pauseReason.value === 'filter') return 'Dijeda · Filter Terbuka'
  if (pauseReason.value === 'manual') return 'Dijeda · Interaksi Manual'
  if (pauseReason.value === 'fullscreen-exit') return 'Dijeda · Keluar Fullscreen'
  return 'Dijeda'
})

const showcaseBadgeText = computed(() => {
  if (activeShowcaseRow.value === null || !currentScene.value?.showcaseRows) return null
  const label = currentScene.value.showcaseLabel || 'Detail'
  return `${label} ${activeShowcaseRow.value + 1}/${currentScene.value.showcaseRows}`
})
</script>

<template>
  <template v-if="isActive">
    <!-- Bottom hover sensor to wake hidden toolbar instantly -->
    <div
      v-if="!toolbarVisible"
      data-presentation-ui
      class="fixed inset-x-0 bottom-0 z-30 h-10"
      @pointerenter="revealToolbar"
    />

    <!-- Subtle Fullscreen Fallback Notice -->
    <div
      v-if="fullscreenWarning"
      data-presentation-ui
      class="fixed right-4 top-4 z-40 max-w-xs rounded-xl border border-amber-200 bg-amber-50/95 px-3.5 py-2 text-[11px] font-medium text-amber-900 shadow-md backdrop-blur-md"
      role="status"
    >
      {{ fullscreenWarning }}
    </div>

    <!-- Filter Panel Active Hint Banner -->
    <div
      v-if="isFilterPanelOpen"
      data-presentation-ui
      class="fixed left-1/2 top-4 z-40 flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-sky-200 bg-white/95 px-4 py-2 text-xs text-slate-700 shadow-lg backdrop-blur-md"
      role="status"
    >
      <HugeiconsIcon :icon="FilterHorizontalIcon" :size="15" :stroke-width="2.2" class="text-sky-600" />
      <span>Filter aktif ditampilkan di atas layar. Sesuaikan filter, lalu klik <strong>Lanjutkan</strong>.</span>
      <button
        type="button"
        class="rounded-lg bg-emerald-700 px-3 py-1 text-[11px] font-bold text-white hover:bg-emerald-800 cursor-pointer"
        @click.stop="resumePresentation"
      >
        Terapkan &amp; Lanjutkan
      </button>
    </div>

    <!-- Error-Skip / All-Failed / Completed Overlay -->
    <div
      v-if="status === 'error-skip' || status === 'all-failed' || status === 'completed'"
      data-presentation-ui
      class="fixed inset-x-4 bottom-28 z-40 mx-auto max-w-lg rounded-2xl border bg-white/95 p-4 shadow-xl backdrop-blur-md"
      :class="status === 'completed' ? 'border-emerald-200' : 'border-rose-200'"
      role="alert"
    >
      <div class="flex items-start gap-3">
        <div
          class="flex size-9 shrink-0 items-center justify-center rounded-xl"
          :class="status === 'completed' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-600'"
        >
          <HugeiconsIcon
            :icon="status === 'completed' ? CheckmarkCircle02Icon : AlertCircleIcon"
            :size="20"
            :stroke-width="2"
          />
        </div>
        <div class="min-w-0 flex-1">
          <h3 class="text-sm font-bold text-slate-900">
            <template v-if="status === 'completed'">Siklus Presentasi Selesai</template>
            <template v-else-if="status === 'all-failed'">Seluruh Sumber Dashboard Bermasalah</template>
            <template v-else>Dashboard {{ currentDashboard?.shortLabel }} Gagal Dimuat</template>
          </h3>
          <p class="mt-0.5 text-xs text-slate-600">
            <template v-if="status === 'completed'">
              Semua dashboard pada playlist telah selesai ditampilkan.
            </template>
            <template v-else-if="status === 'all-failed'">
              {{ errorMessage || 'Semua dashboard gagal memuat data.' }} Mencoba ulang otomatis dalam
              <strong class="font-mono text-slate-900">{{ formatDurationClock(backoffCountdownSec) }}</strong>.
            </template>
            <template v-else>
              {{ errorMessage }} Melewati ke dashboard berikutnya dalam
              <strong class="font-mono text-rose-700">{{ Math.ceil(skipCountdownSec) }} detik</strong>.
            </template>
          </p>

          <div class="mt-3 flex flex-wrap items-center gap-2">
            <button
              v-if="status === 'completed'"
              type="button"
              class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
              @click.stop="startPresentation"
            >
              <HugeiconsIcon :icon="RefreshIcon" :size="14" :stroke-width="2" />
              <span>Putar Ulang</span>
            </button>
            <template v-else>
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                @click.stop="retryCurrentDashboard"
              >
                <HugeiconsIcon :icon="RefreshIcon" :size="14" :stroke-width="2" />
                <span>Coba Lagi</span>
              </button>
              <button
                v-if="status === 'error-skip' && activePlaylist.length > 1"
                type="button"
                class="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                @click.stop="goNextDashboard"
              >
                Lewati Sekarang →
              </button>
            </template>
            <button
              type="button"
              class="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              @click.stop="stopPresentation"
            >
              Keluar Presentasi
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Floating Minimal TV Toolbar -->
    <div
      data-presentation-ui
      class="fixed bottom-4 left-1/2 z-40 w-[min(calc(100%-1.5rem),64rem)] -translate-x-1/2 transition-all duration-300"
      :class="toolbarVisible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0'"
      @pointerenter="toolbarHovered = true; toolbarVisible = true"
      @pointerleave="toolbarHovered = false"
    >
      <div class="overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-2xl backdrop-blur-xl">
        <!-- Slim Scene Progress Bar -->
        <div class="h-1 w-full bg-slate-100">
          <div
            class="h-full bg-emerald-600 transition-[width] duration-200"
            :style="{ width: `${sceneProgressPct}%` }"
          />
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4">
          <!-- Left: Status + Dashboard + Scene Identity -->
          <div class="flex min-w-0 items-center gap-2.5">
            <span
              class="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider"
              :class="status === 'playing'
                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                : status === 'preparing' || status === 'transitioning'
                  ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
                  : status === 'error-skip' || status === 'all-failed'
                    ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                    : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'"
            >
              <span
                class="size-1.5 rounded-full"
                :class="status === 'playing' ? 'bg-emerald-500 animate-pulse' : status === 'preparing' ? 'bg-sky-500 animate-pulse' : 'bg-amber-500'"
              />
              <template v-if="status === 'playing'">TV Mode</template>
              <template v-else-if="status === 'preparing'">Memuat Data</template>
              <template v-else-if="status === 'transitioning'">Berpindah</template>
              <template v-else-if="status === 'paused'">{{ pauseReasonLabel }}</template>
              <template v-else-if="status === 'completed'">Selesai</template>
              <template v-else>Error</template>
            </span>

            <div class="min-w-0">
              <div class="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <span class="truncate">{{ currentDashboard?.shortLabel || 'DFARM' }}</span>
                <span v-if="currentScene?.sectionLabel" class="hidden text-slate-400 sm:inline">·</span>
                <span v-if="currentScene?.sectionLabel" class="hidden truncate font-semibold text-sky-700 sm:inline">
                  {{ currentScene.sectionLabel }}
                </span>
                <span class="shrink-0 font-mono text-[10px] font-semibold text-slate-400">
                  ({{ currentSceneIndex + 1 }}/{{ Math.max(1, currentScenes.length) }})
                </span>
              </div>
              <div class="flex items-center gap-2 text-[11px] text-slate-500">
                <span class="truncate">{{ currentScene?.label || 'Menyiapkan tampilan...' }}</span>
                <span
                  v-if="activeViewModeLabel"
                  class="shrink-0 rounded bg-emerald-100 px-1.5 py-0.2 text-[10px] font-bold text-emerald-800"
                >
                  {{ activeViewModeLabel }}
                </span>
                <span
                  v-if="showcaseBadgeText"
                  class="shrink-0 rounded bg-sky-100 px-1.5 py-0.2 text-[10px] font-bold text-sky-800"
                >
                  {{ showcaseBadgeText }}
                </span>
                <span
                  v-else-if="activeFilterSummary"
                  class="hidden shrink-0 rounded bg-slate-100 px-1.5 py-0.2 text-[10px] font-semibold text-slate-600 md:inline"
                >
                  {{ activeFilterSummary }}
                </span>
              </div>
            </div>
          </div>

          <!-- Center: Direct Scene Stepper Dots -->
          <div
            v-if="currentScenes.length > 1"
            class="hidden items-center gap-1 lg:flex"
            role="tablist"
            aria-label="Navigasi scene"
          >
            <button
              v-for="(scene, idx) in currentScenes"
              :key="scene.id"
              type="button"
              role="tab"
              :aria-selected="idx === currentSceneIndex"
              :title="`${idx + 1}. ${scene.label}`"
              class="h-2 rounded-full transition-all cursor-pointer"
              :class="idx === currentSceneIndex
                ? 'w-6 bg-emerald-600'
                : idx < currentSceneIndex
                  ? 'w-2 bg-emerald-300 hover:bg-emerald-400'
                  : 'w-2 bg-slate-200 hover:bg-slate-300'"
              @click.stop="jumpToScene(idx)"
            />
          </div>

          <!-- Right: Timer + Playback Controls + Filter Trigger + Fullscreen + Exit -->
          <div class="flex shrink-0 items-center gap-1.5">
            <!-- Countdown -->
            <div
              class="mr-1 hidden rounded-lg bg-slate-100/90 px-2.5 py-1 text-right font-mono sm:block"
              title="Sisa waktu scene / sisa waktu dashboard"
            >
              <span class="text-xs font-extrabold text-slate-900 tabular-nums">
                {{ formatDurationClock(sceneRemainingSec) }}
              </span>
              <span class="ml-1 text-[10px] text-slate-400 tabular-nums">
                / {{ formatDurationClock(dashboardRemainingSec) }}
              </span>
            </div>

            <!-- Prev Scene -->
            <button
              type="button"
              class="flex size-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 active:scale-95 cursor-pointer"
              title="Scene sebelumnya (←)"
              aria-label="Scene sebelumnya"
              @click.stop="goPrevScene"
            >
              <HugeiconsIcon :icon="ArrowLeft01Icon" :size="15" :stroke-width="2.2" />
            </button>

            <!-- Play / Pause -->
            <button
              type="button"
              class="flex size-8 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-xs transition-colors hover:bg-emerald-800 active:scale-95 cursor-pointer"
              :title="status === 'playing' ? 'Jeda (Space)' : 'Lanjutkan (Space)'"
              :aria-label="status === 'playing' ? 'Jeda presentasi' : 'Lanjutkan presentasi'"
              @click.stop="togglePause"
            >
              <HugeiconsIcon :icon="status === 'playing' ? PauseIcon : PlayIcon" :size="15" :stroke-width="2.2" />
            </button>

            <!-- Next Scene -->
            <button
              type="button"
              class="flex size-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 active:scale-95 cursor-pointer"
              title="Scene berikutnya (→)"
              aria-label="Scene berikutnya"
              @click.stop="goNextScene"
            >
              <HugeiconsIcon :icon="ArrowRight01Icon" :size="15" :stroke-width="2.2" />
            </button>

            <!-- Next Dashboard (only when >1 dashboard active) -->
            <button
              v-if="activePlaylist.length > 1"
              type="button"
              class="hidden rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-600 transition-colors hover:bg-slate-100 md:inline-flex cursor-pointer"
              title="Dashboard berikutnya (Shift + →)"
              @click.stop="goNextDashboard"
            >
              {{ currentDashboardIndex + 1 }}/{{ activePlaylist.length }} »
            </button>

            <span class="mx-0.5 h-5 w-px bg-slate-200" aria-hidden="true" />

            <!-- Dedicated Filter Trigger Button -->
            <button
              type="button"
              class="inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-bold transition-colors active:scale-95 cursor-pointer"
              :class="isFilterPanelOpen
                ? 'border-sky-500 bg-sky-600 text-white shadow-xs'
                : activeFilterSummary
                  ? 'border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'"
              title="Tampilkan / sembunyikan filter dashboard (F)"
              aria-label="Atur filter dashboard aktif"
              :aria-pressed="isFilterPanelOpen"
              @click.stop="toggleFilterPanel"
            >
              <HugeiconsIcon :icon="FilterHorizontalIcon" :size="14" :stroke-width="2.1" />
              <span class="hidden sm:inline">Filter</span>
            </button>

            <!-- Fullscreen Toggle -->
            <button
              v-if="isFullscreenSupported"
              type="button"
              class="flex size-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 active:scale-95 cursor-pointer"
              :title="isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'"
              :aria-label="isFullscreen ? 'Keluar layar penuh' : 'Masuk layar penuh'"
              @click.stop="toggleFullscreenMode"
            >
              <HugeiconsIcon :icon="isFullscreen ? ArrowShrinkIcon : FullScreenIcon" :size="15" :stroke-width="2" />
            </button>

            <!-- Exit -->
            <button
              type="button"
              class="inline-flex h-8 items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 transition-colors hover:bg-rose-100 active:scale-95 cursor-pointer"
              title="Hentikan presentasi"
              aria-label="Keluar dari mode presentasi"
              @click.stop="stopPresentation"
            >
              <HugeiconsIcon :icon="Cancel01Icon" :size="14" :stroke-width="2.2" />
              <span class="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </template>
</template>
