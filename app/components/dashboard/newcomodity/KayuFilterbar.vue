<script setup lang="ts">
import type { KayuDataset, KayuSpecies } from '../../../../shared/api/kayu'
import { KAYU_FULL_MONTHS, type KayuFilters } from '~/data/kayu/analytics'
import { FilterEditIcon } from '@hugeicons/core-free-icons'

const props = defineProps<{ modelValue: KayuFilters; dataset: KayuDataset }>()
const emit = defineEmits<{ 'update:modelValue': [value: KayuFilters]; reset: [] }>()
const cutoff = computed(() => Number(props.dataset.reportDate.slice(5, 7)))
const edit = (value: Partial<KayuFilters>) => emit('update:modelValue', { ...props.modelValue, ...value })
function pick(kind: KayuSpecies) {
  const all = props.modelValue.species
  edit({ species: all.includes(kind) ? all.filter(k => k !== kind) : [...all, kind] })
}
</script>

<template>
  <section class="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5" aria-label="Filter Kayu">
    <div class="flex items-center justify-between gap-3">
      <h2 class="flex items-center gap-2 text-base font-bold text-slate-800"><HugeiconsIcon :icon="FilterEditIcon" :size="20" class="text-emerald-600" />Filter Parameter</h2>
      <button type="button" class="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700" @click="emit('reset')">↺ Reset Filter</button>
    </div>
    <div class="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-5">
      <label class="space-y-1.5 text-xs font-semibold text-slate-600"><span>Tahun</span><select class="kayu-input" disabled :value="dataset.reportingYear"><option :value="dataset.reportingYear">{{ dataset.reportingYear }}</option></select></label>
      <label class="space-y-1.5 text-xs font-semibold text-slate-600"><span>Periode</span><select class="kayu-input" :value="modelValue.month ?? ''" @change="edit({ month: ($event.target as HTMLSelectElement).value ? Number(($event.target as HTMLSelectElement).value) : null, day: null })"><option value="">YTD {{ dataset.reportingYear }}</option><option v-for="month in cutoff" :key="month" :value="month">{{ KAYU_FULL_MONTHS[month - 1] }}</option></select></label>
      <label class="space-y-1.5 text-xs font-semibold text-slate-600"><span>Kebun</span><select class="kayu-input" :value="modelValue.estate" @change="edit({ estate: ($event.target as HTMLSelectElement).value })"><option value="">Semua Kebun</option><option v-for="estate in dataset.estates" :key="estate" :value="estate">{{ estate }}</option></select></label>
      <div class="space-y-1.5 text-xs font-semibold text-slate-600"><span>Jenis Kayu</span>
        <details class="relative z-20">
          <summary class="kayu-input flex cursor-pointer list-none items-center justify-between"><span class="truncate">{{ modelValue.species.length === 1 ? modelValue.species[0] : modelValue.species.length ? modelValue.species.length + ' jenis dipilih' : 'Semua Jenis' }}</span><span aria-hidden="true">⌄</span></summary>
          <div class="absolute left-0 top-full mt-1 w-full min-w-48 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
            <button class="w-full rounded-md px-2 py-2 text-left hover:bg-emerald-50" type="button" @click="edit({ species: [] })">Semua Jenis</button>
            <label v-for="kind in dataset.species" :key="kind" class="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-emerald-50"><input type="checkbox" class="accent-emerald-600" :checked="modelValue.species.includes(kind)" @change="pick(kind)">{{ kind }}</label>
          </div>
        </details>
      </div>
      <label class="space-y-1.5 text-xs font-semibold text-slate-600"><span>Pembanding</span><select class="kayu-input" :value="modelValue.target" @change="edit({ target: ($event.target as HTMLSelectElement).value === 'rko' ? 'rko' : 'rkap' })"><option value="rkap">RKAP</option><option value="rko">RKO</option></select></label>
    </div>
    <div v-if="modelValue.species.length || modelValue.day" class="flex flex-wrap gap-2">
      <button v-for="kind in modelValue.species" :key="kind" class="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800" type="button" @click="pick(kind)">{{ kind }} ×</button>
      <button v-if="modelValue.day" class="rounded-full border border-slate-200 px-2.5 py-1 text-xs font-semibold" type="button" @click="edit({ day: null })">Tanggal {{ modelValue.day }} ×</button>
    </div>
  </section>
</template>

<style scoped>
.kayu-input { width: 100%; min-width: 0; min-height: 38px; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 12px; background: white; color: #334155; font-size: 13px; font-weight: 500; }
.kayu-input:focus-visible { outline: 2px solid #059669; outline-offset: 2px; }
</style>
