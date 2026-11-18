<script setup lang="ts">
import { computed } from 'vue'
import { HugeiconsIcon } from '@hugeicons/vue'
import { FilterEditIcon } from '@hugeicons/core-free-icons'
import FilterDropdown, { type DropdownOption } from './FilterDropdown.vue'
import AnalysisRangePicker, { type AnalysisRangePreset, type AnalysisRangeSelection } from './AnalysisRangePicker.vue'

export type FilterField =
  | { id: string; kind: 'dropdown'; label: string; value: string; options: DropdownOption[]; placeholder?: string; disabled?: boolean }
  | { id: string; kind: 'range'; label: string; preset: AnalysisRangePreset; startMonth: number; endMonth: number; maxMonth: number; disabled?: boolean }

export interface FilterChip { id: string; label: string; value: string; tone?: 'default' | 'warning'; removable?: boolean }

const props = withDefaults(defineProps<{
  fields: FilterField[]
  tone?: 'emerald' | 'sky' | 'orange'
  columns?: 4 | 6
  loading?: boolean
  showReset?: boolean
  statusText?: string
  statusTone?: 'default' | 'warning'
  chips?: FilterChip[]
  ariaLabel?: string
}>(), { tone: 'emerald', columns: 6, loading: false, showReset: false, chips: () => [], ariaLabel: 'Filter Parameter' })

const emit = defineEmits<{
  change: [id: string, value: string]
  rangeChange: [id: string, value: AnalysisRangeSelection]
  removeChip: [id: string]
  reset: []
}>()

const accent = computed(() => ({ emerald: 'text-emerald-600', sky: 'text-sky-600', orange: 'text-orange-600' })[props.tone])
const resetClasses = computed(() => ({ emerald: 'bg-emerald-600 hover:bg-emerald-700', sky: 'bg-sky-600 hover:bg-sky-700', orange: 'bg-orange-600 hover:bg-orange-700' })[props.tone])
</script>

<template>
  <section :aria-label="ariaLabel" class="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-2.5 text-slate-800">
        <HugeiconsIcon :icon="FilterEditIcon" :size="20" :class="accent" aria-hidden="true" />
        <h2 class="text-base font-bold tracking-tight">Filter Parameter</h2>
      </div>
      <div class="flex flex-wrap items-center gap-2.5">
        <span v-if="statusText" role="status" class="inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-xs font-semibold shadow-2xs"
          :class="statusTone === 'warning' ? 'border-amber-300 bg-amber-50 text-amber-900' : tone === 'orange' ? 'border-orange-200 bg-orange-50 text-orange-800' : tone === 'sky' ? 'border-sky-200 bg-sky-50 text-sky-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'">
          <span class="size-2 rounded-full" :class="loading ? 'animate-pulse bg-amber-500' : tone === 'orange' ? 'bg-orange-500' : tone === 'sky' ? 'bg-sky-500' : 'bg-emerald-500'" aria-hidden="true" />{{ statusText }}
        </span>
        <slot name="actions" />
        <button v-if="showReset" type="button" class="flex h-8 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold text-white shadow-2xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2" :class="resetClasses" @click="emit('reset')">↺ Reset Filter</button>
      </div>
    </div>
    <div class="grid grid-cols-1 items-end gap-3.5 border-t border-slate-100 pt-4 sm:grid-cols-2 md:grid-cols-3" :class="columns === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-6'">
      <div v-for="field in fields" :key="field.id" class="min-w-0 space-y-1.5">
        <span class="block text-xs font-semibold text-slate-600">{{ field.label }}</span>
        <FilterDropdown v-if="field.kind === 'dropdown'" :tone="tone" :aria-label="field.label" :model-value="field.value" :options="field.options" :placeholder="field.placeholder" :disabled="loading || field.disabled" @update:model-value="emit('change', field.id, $event)" />
        <AnalysisRangePicker v-else :tone="tone === 'orange' ? 'sky' : tone" :aria-label="field.label" :preset="field.preset" :start-month="field.startMonth" :end-month="field.endMonth" :max-month="field.maxMonth" :disabled="loading || field.disabled" @update:range="emit('rangeChange', field.id, $event)" />
      </div>
    </div>
    <div v-if="chips.length" class="flex flex-wrap items-center gap-2 text-xs">
      <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Filter Aktif:</span>
      <span v-for="chip in chips" :key="chip.id" class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold" :class="chip.tone === 'warning' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-slate-200 bg-slate-50 text-slate-700'">
        {{ chip.label }}: <strong>{{ chip.value }}</strong>
        <button v-if="chip.removable !== false" type="button" class="font-bold hover:opacity-60 focus-visible:outline-2" :aria-label="`Hapus filter ${chip.label}`" @click="emit('removeChip', chip.id)">×</button>
      </span>
    </div>
  </section>
</template>
