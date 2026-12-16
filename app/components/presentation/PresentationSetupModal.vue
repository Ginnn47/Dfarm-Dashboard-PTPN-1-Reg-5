<script setup lang="ts">
import { computed, ref } from 'vue'
import { HugeiconsIcon } from '@hugeicons/vue'
import {
  SwitchCameraIcon,
  PlayIcon,
  ArrowUp01Icon,
  ArrowDown01Icon,
  FilterHorizontalIcon,
  Cancel01Icon,
  RefreshIcon,
} from '@hugeicons/core-free-icons'
import { usePresentationMode } from '~/composables/usePresentationMode'
import {
  buildDefaultFilters,
  getDashboardDefinition,
  hasCustomFilters,
  type PresentationDashboardId,
  type PresentationPlaylistItem,
} from '~/utils/presentationScenes'

const {
  settings,
  isSetupOpen,
  activePlaylist,
  totalCycleMinutes,
  closeSetup,
  startPresentation,
  movePlaylistItem,
  resetSettingsToDefault,
} = usePresentationMode()

const expandedFilterId = ref<PresentationDashboardId | null>(null)

function toggleFilterEditor(id: PresentationDashboardId) {
  expandedFilterId.value = expandedFilterId.value === id ? null : id
}

function resetItemFilters(item: PresentationPlaylistItem) {
  const def = getDashboardDefinition(item.id)
  item.filters = buildDefaultFilters(def)
}

function updateDuration(item: PresentationPlaylistItem, rawValue: number) {
  if (!Number.isFinite(rawValue)) return
  item.durationMinutes = Math.max(1, Math.min(60, Math.round(rawValue)))
}

const canStart = computed(() => activePlaylist.value.length > 0 && totalCycleMinutes.value > 0)
</script>

<template>
  <div
    v-if="isSetupOpen"
    data-presentation-ui
    class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 backdrop-blur-xs sm:p-6"
    role="dialog"
    aria-modal="true"
    aria-labelledby="presentation-setup-title"
    @click.self="closeSetup"
  >
    <div class="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
      <!-- Modal Header -->
      <header class="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
        <div class="flex items-center gap-3">
          <div class="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70">
            <HugeiconsIcon :icon="SwitchCameraIcon" :size="20" :stroke-width="2" />
          </div>
          <div>
            <h2 id="presentation-setup-title" class="text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
              Mode Presentasi DFARM
            </h2>
            <p class="mt-0.5 text-xs text-slate-500">
              Putar dashboard DFARM aktual secara otomatis untuk layar rapat &amp; TV 16:9.
            </p>
          </div>
        </div>
        <button
          type="button"
          class="flex size-8 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          aria-label="Tutup pengaturan presentasi"
          @click="closeSetup"
        >
          <HugeiconsIcon :icon="Cancel01Icon" :size="16" :stroke-width="2" />
        </button>
      </header>

      <!-- Modal Body -->
      <div class="flex-1 space-y-5 overflow-y-auto px-5 py-4 sm:px-6">
        <!-- Playlist & Filter Section -->
        <section class="space-y-2.5" aria-label="Playlist Dashboard">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h3 class="text-xs font-extrabold uppercase tracking-[0.12em] text-slate-700">
                Playlist &amp; Filter Dashboard
              </h3>
              <p class="text-[11px] text-slate-500">
                Pilih dashboard, atur urutan, durasi, dan filter awal tiap halaman sebelum mulai.
              </p>
            </div>
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
              @click="resetSettingsToDefault"
            >
              <HugeiconsIcon :icon="RefreshIcon" :size="13" :stroke-width="2" />
              <span>Reset Default</span>
            </button>
          </div>

          <div class="space-y-2">
            <div
              v-for="(item, index) in settings.playlist"
              :key="item.id"
              class="rounded-2xl border transition-colors"
              :class="item.enabled ? 'border-emerald-200/90 bg-emerald-50/25' : 'border-slate-200 bg-slate-50/60 opacity-75'"
            >
              <div class="flex flex-wrap items-center justify-between gap-3 p-3.5">
                <!-- Left: Checkbox + Label -->
                <div class="flex min-w-0 flex-1 items-start gap-3">
                  <input
                    :id="`pres-dash-${item.id}`"
                    v-model="item.enabled"
                    type="checkbox"
                    class="mt-1 size-4 rounded border-slate-300 accent-emerald-600 cursor-pointer"
                  />
                  <label :for="`pres-dash-${item.id}`" class="min-w-0 flex-1 cursor-pointer">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="text-sm font-bold text-slate-900">
                        {{ getDashboardDefinition(item.id).label }}
                      </span>
                      <span
                        class="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800"
                      >
                        {{ getDashboardDefinition(item.id).scenes.length }} scene
                      </span>
                      <span
                        v-if="hasCustomFilters(item)"
                        class="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800"
                      >
                        Filter Kustom
                      </span>
                    </div>
                    <p class="mt-0.5 text-[11px] text-slate-500">
                      {{ getDashboardDefinition(item.id).sectionSummary }}
                    </p>
                  </label>
                </div>

                <!-- Right: Filter Trigger + Duration + Reorder -->
                <div class="flex shrink-0 items-center gap-2">
                  <!-- Dedicated Filter Trigger Button -->
                  <button
                    type="button"
                    class="inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition-colors cursor-pointer"
                    :class="expandedFilterId === item.id || hasCustomFilters(item)
                      ? 'border-sky-300 bg-sky-50 text-sky-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'"
                    :aria-expanded="expandedFilterId === item.id"
                    @click="toggleFilterEditor(item.id)"
                  >
                    <HugeiconsIcon :icon="FilterHorizontalIcon" :size="13" :stroke-width="2" />
                    <span>Filter</span>
                  </button>

                  <!-- Duration Input -->
                  <div class="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-1">
                    <input
                      :value="item.durationMinutes"
                      type="number"
                      min="1"
                      max="60"
                      :aria-label="`Durasi ${getDashboardDefinition(item.id).label} dalam menit`"
                      class="w-10 text-center font-mono text-xs font-bold text-slate-900 outline-none"
                      @change="updateDuration(item, Number(($event.target as HTMLInputElement).value))"
                    />
                    <span class="text-[11px] font-medium text-slate-400">mnt</span>
                  </div>

                  <!-- Order Buttons -->
                  <div class="flex flex-col gap-0.5">
                    <button
                      type="button"
                      class="flex size-5 items-center justify-center rounded border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-35 cursor-pointer"
                      :disabled="index === 0"
                      aria-label="Naikkan urutan"
                      @click="movePlaylistItem(index, -1)"
                    >
                      <HugeiconsIcon :icon="ArrowUp01Icon" :size="12" :stroke-width="2.2" />
                    </button>
                    <button
                      type="button"
                      class="flex size-5 items-center justify-center rounded border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-35 cursor-pointer"
                      :disabled="index === settings.playlist.length - 1"
                      aria-label="Turunkan urutan"
                      @click="movePlaylistItem(index, 1)"
                    >
                      <HugeiconsIcon :icon="ArrowDown01Icon" :size="12" :stroke-width="2.2" />
                    </button>
                  </div>
                </div>
              </div>

              <!-- Collapsible Per-Dashboard Filter Section -->
              <div
                v-if="expandedFilterId === item.id"
                class="border-t border-slate-200/80 bg-white/90 px-4 py-3 rounded-b-2xl"
              >
                <div class="mb-2.5 flex items-center justify-between gap-2">
                  <span class="text-[11px] font-bold text-slate-700">
                    Pengaturan Filter Awal · {{ getDashboardDefinition(item.id).shortLabel }}
                  </span>
                  <button
                    v-if="hasCustomFilters(item)"
                    type="button"
                    class="text-[11px] font-semibold text-sky-700 hover:underline cursor-pointer"
                    @click="resetItemFilters(item)"
                  >
                    Reset ke Default
                  </button>
                </div>

                <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <label
                    v-for="field in getDashboardDefinition(item.id).filterFields"
                    :key="field.key"
                    class="block space-y-1"
                  >
                    <span class="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      {{ field.label }}
                    </span>
                    <select
                      v-model="item.filters[field.key]"
                      class="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-sky-500"
                    >
                      <option v-for="opt in field.options" :key="opt.value" :value="opt.value">
                        {{ opt.label }}
                      </option>
                    </select>
                  </label>
                </div>

                <p class="mt-2 text-[10px] text-slate-400">
                  Filter detail lainnya (mis. Kebun/Afdeling spesifik) juga dapat diubah langsung lewat tombol trigger <strong>Filter</strong> pada toolbar saat presentasi berlangsung.
                </p>
              </div>
            </div>
          </div>
        </section>

        <!-- Playback Options -->
        <section class="grid grid-cols-1 gap-2.5 sm:grid-cols-2" aria-label="Opsi Pemutaran">
          <label class="flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 cursor-pointer">
            <input v-model="settings.autoNavigate" type="checkbox" class="mt-0.5 size-4 rounded accent-emerald-600" />
            <span class="text-xs">
              <strong class="block font-bold text-slate-800">Navigasi Otomatis (~40 dtk/visual)</strong>
              <span class="text-[11px] text-slate-500">Pindah scene &amp; section otomatis</span>
            </span>
          </label>

          <label class="flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 cursor-pointer">
            <input v-model="settings.loop" type="checkbox" class="mt-0.5 size-4 rounded accent-emerald-600" />
            <span class="text-xs">
              <strong class="block font-bold text-slate-800">Loop Siklus</strong>
              <span class="text-[11px] text-slate-500">Ulang ke awal setelah selesai</span>
            </span>
          </label>

          <label class="flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 cursor-pointer">
            <input v-model="settings.autoExploreCharts" type="checkbox" class="mt-0.5 size-4 rounded accent-emerald-600" />
            <span class="text-xs">
              <strong class="block font-bold text-slate-800">Auto-Explore, Switch &amp; Scroll</strong>
              <span class="text-[11px] text-slate-500">Tooltip dan pergantian mode otomatis. Hanya daftar dan tabel yang bergulir atau pindah halaman.</span>
            </span>
          </label>

          <label class="flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 cursor-pointer">
            <input v-model="settings.autoShowcaseDetails" type="checkbox" class="mt-0.5 size-4 rounded accent-emerald-600" />
            <span class="text-xs">
              <strong class="block font-bold text-slate-800">Top-3 Detail Otomatis</strong>
              <span class="text-[11px] text-slate-500">Buka drawer &amp; jurnal 3 baris teratas</span>
            </span>
          </label>
        </section>
      </div>

      <!-- Modal Footer -->
      <footer class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/80 px-5 py-3.5 sm:px-6">
        <div class="text-xs text-slate-600">
          <strong class="font-bold text-slate-900">{{ activePlaylist.length }} dashboard</strong> aktif · Total siklus
          <strong class="font-mono font-bold text-emerald-700">{{ totalCycleMinutes }} menit</strong>
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            class="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 cursor-pointer"
            @click="closeSetup"
          >
            Batal
          </button>
          <button
            type="button"
            :disabled="!canStart"
            class="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            @click="startPresentation"
          >
            <HugeiconsIcon :icon="PlayIcon" :size="15" :stroke-width="2.2" />
            <span>Mulai Presentasi</span>
          </button>
        </div>
      </footer>
    </div>
  </div>
</template>
