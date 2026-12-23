<script setup lang="ts">
import KayuDonutchart from './KayuDonutchart.vue'
import KayuStackedBarChart from './KayuStackedBarChart.vue'
import { kayuPercent, kayuRatio, kayuSigned, kayuVolume, type KayuGroup, type KayuLevel, type KayuPeriod, type KayuSummary } from '~/data/kayu/analytics'
import type { KayuTarget } from '../../../../shared/api/kayu'
defineProps<{ groups: KayuGroup[]; periods: KayuPeriod[]; summary: KayuSummary; level: KayuLevel; share: boolean; focus: string; target: KayuTarget; daily: boolean; selectedDay: number | null }>()
const emit = defineEmits<{ level: [value: KayuLevel]; share: [value: boolean]; select: [name: string]; period: [key: number] }>()
</script>
<template>
  <div>
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
      <span class="text-xs text-slate-500">Pilih kategori untuk menyorot kontribusi dan menelusuri hasil tebangan.</span>
      <div class="flex flex-wrap gap-2">
        <div class="inline-flex rounded-lg bg-slate-100 p-0.5"><button v-for="mode in (['species','estate'] as const)" :key="mode" type="button" :aria-pressed="level === mode" class="rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors" :class="level === mode ? 'bg-[#279947] text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'" @click="emit('level',mode)">{{ mode === 'species' ? 'Jenis Kayu' : 'Kebun' }}</button></div>
        <div class="inline-flex rounded-lg bg-slate-100 p-0.5"><button v-for="mode in [false,true]" :key="String(mode)" type="button" :aria-pressed="share === mode" class="rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors" :class="share === mode ? 'bg-[#DFF4E5] text-[#1B6E33] ring-1 ring-[#279947]/25 shadow-sm' : 'text-slate-600 hover:text-slate-900'" @click="emit('share',mode)">{{ mode ? '%' : 'm³' }}</button></div>
      </div>
    </div>
    <div class="grid min-w-0 gap-4 lg:grid-cols-[minmax(175px,1fr)_minmax(0,2.3fr)]">
      <div class="min-w-0"><h4 class="text-xs font-bold text-slate-700">Porsi produksi</h4><KayuDonutchart :groups="groups" :total="summary.actual" :focus="focus" @select="emit('select',$event)" /></div>
      <div class="min-w-0"><h4 class="text-xs font-bold text-slate-700">Komposisi per {{ daily ? 'hari' : 'bulan' }} · {{ share ? '%' : 'm³' }}</h4><KayuStackedBarChart :periods="periods" :groups="groups" :level="level" :share="share" :focus="focus" :target="target" :selected-day="selectedDay" @select="emit('period',$event)" /></div>
    </div>
    <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      <button v-for="group in groups" :key="group.name" type="button" :aria-pressed="focus === group.name" class="flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition hover:bg-slate-50" :class="focus === group.name ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200'" @click="emit('select',group.name)">
        <span class="size-2.5 shrink-0 rounded-sm" :style="{ backgroundColor: group.color }" /><span class="min-w-0 flex-1 font-semibold text-slate-700">{{ group.name }}</span>
        <span class="shrink-0 text-right"><strong class="block text-slate-800">{{ share ? kayuPercent(kayuRatio(group.actual, summary.actual)) : kayuVolume(group.actual, 0) }}</strong><span class="block text-[10px]" :class="(group.gap ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'">Δ {{ kayuSigned(group.gap,0) }} m³ · {{ kayuPercent(group.achievement) }}</span></span>
      </button>
    </div>
  </div>
</template>
