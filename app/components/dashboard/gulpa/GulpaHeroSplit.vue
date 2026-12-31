<script setup lang="ts">
import {
  Analytics03Icon,
  UserGroupIcon,
  Tree04Icon,
  DashboardSpeed01Icon,
  ActivityCircleIcon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/vue'
import type { GulpaEstate } from '../../../../shared/api/gulpa'
import { GULPA_ESTATE_SHORT, GULPA_NORMATIVE_YIELD } from '../../../../shared/api/gulpa'
import {
  gulpaCompactShort,
  gulpaFormat,
  gulpaPercent,
  gulpaSigned,
  type GulpaEstateCard,
  type GulpaScopeSummary,
} from '~/data/gulpa/analytics'

const props = defineProps<{
  summary: GulpaScopeSummary
  estates: GulpaEstateCard[]
  selectedEstate: GulpaEstate | null
  latestLabel: string
}>()

const emit = defineEmits<{
  selectEstate: [estate: GulpaEstate | null]
}>()

const scopeTitle = computed(() =>
  props.selectedEstate ? `Fokus kebun ${GULPA_ESTATE_SHORT[props.selectedEstate]}` : 'Agregat 7 kebun Regional 5',
)

const cukaiWidth = computed(() => {
  if (props.summary.bruto <= 0) return 50
  return Math.max(14, Math.min(100, props.summary.cukaiShare))
})

const yieldOk = computed(() => (props.summary.yieldPerTree ?? 0) >= GULPA_NORMATIVE_YIELD - 0.002)
</script>

<template>
  <div class="space-y-3">
    <!-- Asymmetric 7:5 Hero Split Bagi Hasil + 4 Operational Tiles -->
    <div class="grid min-w-0 gap-4 xl:grid-cols-12">
      <div class="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm xl:col-span-7">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div class="flex items-start gap-3">
            <HugeiconsIcon :icon="Analytics03Icon" :size="30" :stroke-width="2.1" class="mt-0.5 shrink-0 text-emerald-700" />
            <div>
              <h2 class="text-sm font-bold text-slate-900 sm:text-base">Nilai Produksi Bruto · Bagi Hasil Cukai PTPN vs Petani</h2>
              <p class="mt-0.5 text-xs text-slate-500">{{ scopeTitle }} · YTD s.d. {{ latestLabel }}</p>
            </div>
          </div>
          <span
            v-if="summary.achievement == null"
            class="inline-flex items-center rounded-full bg-violet-100 px-2.5 py-1 text-[11px] font-bold text-violet-800"
          >
            Di luar target (RKAP = 0)
          </span>
          <span
            v-else
            class="inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold"
            :class="summary.achievement >= 100 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'"
          >
            {{ gulpaPercent(summary.achievement) }} vs RKAP Cukai
          </span>
        </div>

        <div class="mt-4">
          <div class="flex flex-wrap items-baseline gap-2.5">
            <p class="text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums">
              {{ gulpaFormat(summary.bruto / 1000, 1) }}
              <span class="text-sm font-semibold text-slate-500">Ton Bruto</span>
            </p>
            <span class="text-xs font-medium text-slate-500 tabular-nums">
              ({{ gulpaFormat(summary.bruto, 0) }} Kg total produksi lapangan)
            </span>
          </div>

          <!-- Proportional Cukai vs Petani Split Bar -->
          <div
            class="mt-3 flex h-9 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
            role="img"
            :aria-label="`Cukai PTPN ${gulpaPercent(summary.cukaiShare)} dan Bagian Petani ${gulpaPercent(summary.petaniShare)}`"
          >
            <div
              class="flex items-center justify-center truncate bg-gradient-to-r from-[#1b6e33] to-[#279947] px-2.5 text-xs font-extrabold text-white transition-all duration-300"
              :style="{ width: `${cukaiWidth}%` }"
            >
              Cukai PTPN · {{ gulpaPercent(summary.cukaiShare) }} ({{ gulpaCompactShort(summary.cukai) }})
            </div>
            <div
              v-if="summary.petani > 0"
              class="flex flex-1 items-center justify-center truncate bg-gradient-to-r from-amber-300 to-amber-400 px-2.5 text-xs font-extrabold text-amber-950 transition-all duration-300"
            >
              Petani · {{ gulpaPercent(summary.petaniShare) }} ({{ gulpaCompactShort(summary.petani) }})
            </div>
          </div>
        </div>

        <div class="mt-4 grid grid-cols-3 gap-3 border-t border-slate-100 pt-3.5">
          <div>
            <p class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Realisasi Cukai</p>
            <p class="mt-0.5 text-sm font-extrabold text-emerald-700 tabular-nums sm:text-base">{{ gulpaFormat(summary.cukai, 0) }} Kg</p>
            <p class="text-[11px] text-slate-500 tabular-nums">RKAP: {{ summary.rkap > 0 ? `${gulpaFormat(summary.rkap, 0)} Kg` : '—' }}</p>
          </div>
          <div>
            <p class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Selisih RKAP</p>
            <p
              class="mt-0.5 text-sm font-extrabold tabular-nums sm:text-base"
              :class="summary.gap >= 0 ? 'text-emerald-700' : 'text-rose-600'"
            >
              {{ gulpaSigned(summary.gap, 0) }} Kg
            </p>
            <p class="text-[11px] text-slate-500">{{ summary.gap >= 0 ? 'Surplus target' : 'Defisit target' }}</p>
          </div>
          <div>
            <p class="text-[11px] font-bold uppercase tracking-wider text-slate-400">YoY vs 2024</p>
            <p
              class="mt-0.5 text-sm font-extrabold tabular-nums sm:text-base"
              :class="summary.yoy == null ? 'text-slate-500' : summary.yoy >= 0 ? 'text-emerald-700' : 'text-rose-600'"
            >
              {{ summary.yoy == null ? '—' : `${gulpaSigned(summary.yoy, 1)}%` }}
            </p>
            <p class="text-[11px] text-slate-500 tabular-nums">2024: {{ summary.y24 > 0 ? `${gulpaFormat(summary.y24, 0)} Kg` : '—' }}</p>
          </div>
        </div>
      </div>

      <!-- 4 Operational Tiles (Right 5/12) -->
      <div class="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm xl:col-span-5">
        <div class="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 transition-colors hover:border-emerald-200 hover:bg-emerald-50/30">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Penderes Aktif</span>
            <HugeiconsIcon :icon="UserGroupIcon" :size="18" class="text-sky-600" />
          </div>
          <p class="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
            {{ gulpaFormat(summary.avgPenderes, 1) }}
            <span class="text-xs font-semibold text-slate-500">org/hr</span>
          </p>
          <p class="mt-1 text-[11px] text-slate-500 tabular-nums">{{ gulpaFormat(summary.hokPenderes, 0) }} HOK terakumulasi</p>
        </div>

        <div class="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 transition-colors hover:border-emerald-200 hover:bg-emerald-50/30">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Hanca Beban</span>
            <HugeiconsIcon :icon="Tree04Icon" :size="18" class="text-emerald-700" />
          </div>
          <p class="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
            {{ gulpaFormat(summary.hanca, 1) }}
            <span class="text-xs font-semibold text-slate-500">ph/org</span>
          </p>
          <p class="mt-1 text-[11px] text-slate-500 tabular-nums">{{ gulpaFormat(summary.avgPohon, 0) }} pohon aktif/hari</p>
        </div>

        <div
          class="flex flex-col justify-between rounded-xl border p-3.5 transition-colors"
          :class="yieldOk ? 'border-emerald-200 bg-emerald-50/70' : 'border-amber-200 bg-amber-50/70'"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-bold uppercase tracking-wider" :class="yieldOk ? 'text-emerald-800' : 'text-amber-900'">Yield Cukai</span>
            <HugeiconsIcon :icon="DashboardSpeed01Icon" :size="18" :class="yieldOk ? 'text-emerald-700' : 'text-amber-700'" />
          </div>
          <p class="mt-2 text-2xl font-extrabold tabular-nums" :class="yieldOk ? 'text-emerald-900' : 'text-amber-950'">
            {{ gulpaFormat(summary.yieldPerTree, 3) }}
            <span class="text-xs font-semibold">Kg/ph</span>
          </p>
          <p class="mt-1 text-[11px] font-medium" :class="yieldOk ? 'text-emerald-700' : 'text-amber-800'">
            Standar normatif: {{ gulpaFormat(GULPA_NORMATIVE_YIELD, 3) }} Kg/ph
          </p>
        </div>

        <div class="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 transition-colors hover:border-emerald-200 hover:bg-emerald-50/30">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Output / Penderes</span>
            <HugeiconsIcon :icon="ActivityCircleIcon" :size="18" class="text-amber-600" />
          </div>
          <p class="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
            {{ gulpaFormat(summary.outputPerPenderes, 1) }}
            <span class="text-xs font-semibold text-slate-500">Kg/org</span>
          </p>
          <p class="mt-1 text-[11px] text-slate-500 tabular-nums">Bruto/hari · {{ summary.dapur }} dapur aktif</p>
        </div>
      </div>
    </div>

    <!-- Micro-Strip: Porsi Bagi Hasil Cukai PTPN per Kebun (Clickable Focus Filter) -->
    <div class="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200/90 bg-white px-4 py-2.5 shadow-xs">
      <span class="text-xs font-bold text-slate-700">Porsi Cukai PTPN antar Kebun:</span>
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          v-for="item in estates"
          :key="item.estate"
          type="button"
          class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-all cursor-pointer"
          :class="[
            selectedEstate === item.estate
              ? 'border-[#279947] bg-[#279947] text-white shadow-xs'
              : item.cukaiShare >= 70
                ? 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100'
                : item.cukaiShare >= 25
                  ? 'border-emerald-200 bg-[#DFF4E5] text-[#1B6E33] hover:bg-emerald-100'
                  : 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100',
          ]"
          @click="emit('selectEstate', item.estate)"
        >
          <span>{{ item.shortName }}</span>
          <span class="tabular-nums opacity-90">{{ gulpaFormat(item.cukaiShare, 0) }}%</span>
        </button>
        <button
          v-if="selectedEstate"
          type="button"
          class="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
          @click="emit('selectEstate', null)"
        >
          ✕ Semua Kebun
        </button>
      </div>
    </div>
  </div>
</template>
