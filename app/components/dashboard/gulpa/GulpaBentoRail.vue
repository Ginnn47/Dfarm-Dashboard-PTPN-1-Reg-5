<script setup lang="ts">
import type { GulpaEstate } from '../../../../shared/api/gulpa'
import { gulpaCompactShort, gulpaFormat, gulpaPercent, type GulpaEstateCard } from '~/data/gulpa/analytics'

const props = defineProps<{
  estates: GulpaEstateCard[]
  selectedEstate: GulpaEstate | null
}>()

const emit = defineEmits<{
  select: [estate: GulpaEstate]
}>()

function sparkPoints(series: number[]): string {
  const max = Math.max(1, ...series)
  return series.map((v, i) => `${i * 8.5 + 2},${22 - (v / max) * 18}`).join(' ')
}
</script>

<template>
  <div class="flex max-h-[372px] flex-col gap-2 overflow-y-auto pr-1" data-presentation-rows>
    <button
      v-for="item in estates"
      :key="item.estate"
      type="button"
      class="group w-full rounded-xl border p-3 text-left transition-all cursor-pointer"
      :class="selectedEstate === item.estate
        ? 'border-[#279947] bg-emerald-50/80 ring-1 ring-[#279947]/30'
        : 'border-slate-200/80 bg-slate-50/60 hover:border-emerald-300 hover:bg-white'"
      @click="emit('select', item.estate)"
    >
      <div class="flex items-center justify-between gap-2">
        <div class="flex min-w-0 items-center gap-1.5">
          <span class="truncate text-xs font-extrabold text-slate-900">{{ item.shortName }}</span>
          <span
            v-if="item.pattern === 'Berkala'"
            class="shrink-0 rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800"
          >
            Berkala
          </span>
          <span
            v-if="item.isLagged"
            class="shrink-0 rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700"
          >
            Putus Lapor
          </span>
        </div>

        <span
          v-if="item.achievement == null"
          class="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-[10.5px] font-bold text-violet-800"
        >
          Luar Target
        </span>
        <span
          v-else
          class="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold tabular-nums"
          :class="item.achievement >= 100 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'"
        >
          {{ gulpaPercent(item.achievement, 0) }}
        </span>
      </div>

      <div class="mt-1.5 flex items-end justify-between gap-3">
        <div class="min-w-0">
          <p class="text-base font-extrabold leading-tight text-slate-900 tabular-nums">
            {{ gulpaCompactShort(item.cukai) }}
            <span class="text-[11px] font-medium text-slate-500">cukai</span>
          </p>
          <p class="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            {{ gulpaFormat(item.avgPenderes, 1) }} org/hr · Cukai {{ gulpaFormat(item.cukaiShare, 0) }}%
          </p>
        </div>

        <svg width="98" height="24" viewBox="0 0 98 24" class="shrink-0" aria-hidden="true">
          <polyline
            fill="none"
            :stroke="item.achievement != null && item.achievement < 100 ? '#e11d48' : '#279947'"
            stroke-width="1.9"
            stroke-linecap="round"
            stroke-linejoin="round"
            :points="sparkPoints(item.monthlySeries)"
          />
        </svg>
      </div>

      <p class="mt-2 border-t border-dashed border-slate-200 pt-1.5 text-[11px] leading-snug text-slate-600">
        {{ item.diagnosis }}
      </p>
    </button>
  </div>
</template>
