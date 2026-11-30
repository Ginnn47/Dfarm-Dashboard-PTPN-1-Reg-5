<script setup lang="ts">
import { BanknoteArrowUpIcon, SavingsIcon, DashboardCircleIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/vue'
import type { FinanceSection } from '~/composables/useFinanceDashboard'

defineProps<{
  modelValue: FinanceSection
}>()

const emit = defineEmits<{
  'update:modelValue': [value: FinanceSection]
}>()

const sections: Array<{ value: FinanceSection; label: string; icon: any; maintenance?: boolean }> = [
  { value: 'summary', label: 'Summary', icon: DashboardCircleIcon },
  { value: 'cash-cost', label: 'Cash Cost', icon: SavingsIcon },
  { value: 'profit-loss', label: 'Profit & Loss', icon: BanknoteArrowUpIcon },
]
</script>

<template>
  <nav class="border-b border-slate-200/80" aria-label="Finance sections">
    <div class="flex flex-wrap items-center gap-1">
      <button
        v-for="section in sections"
        :key="section.value"
        type="button"
        class="relative inline-flex min-h-11 items-center gap-2 px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--finance-accent)] sm:px-4 sm:text-sm"
        :class="modelValue === section.value ? 'text-[var(--finance-accent)]' : 'text-slate-500 hover:text-slate-800'"
        :aria-current="modelValue === section.value ? 'page' : undefined"
        :title="section.maintenance ? 'Profit & Loss sedang dalam maintenance' : undefined"
        @click="emit('update:modelValue', section.value)"
      >
        <HugeiconsIcon :icon="section.icon" :size="16" :stroke-width="2" />
        <span>{{ section.label }}</span>
        <span v-if="section.maintenance" class="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-400">Maintenance</span>
        <span v-if="modelValue === section.value" class="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[var(--finance-accent)]" aria-hidden="true" />
      </button>
    </div>
  </nav>
</template>
