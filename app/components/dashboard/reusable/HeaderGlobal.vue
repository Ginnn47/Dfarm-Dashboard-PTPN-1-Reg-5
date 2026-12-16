<script setup lang="ts">
import { computed } from 'vue'
import { HugeiconsIcon } from '@hugeicons/vue'
import { ArrowUpRight01Icon } from '@hugeicons/core-free-icons'

export interface HeaderCrumb {
  label: string
  to?: string
  icon?: any
}

const props = withDefaults(defineProps<{
  breadcrumbs: HeaderCrumb[]
  title: string
  sourceLink: string
  sourceLinkLabel: string
  sourceName: string
  sourceDetail: string
  sourceTone?: 'success' | 'warning' | 'error' | 'neutral'
  tone?: 'emerald' | 'sky' | 'orange'
  sourceLoading?: boolean
  updatedAt?: string | null
  iconStrokeWidth?: number
}>(), { tone: 'sky', sourceTone: 'neutral', sourceLoading: false, updatedAt: null })

const theme = computed(() => ({
  emerald: { surface: 'bg-emerald-50/70', accent: 'text-emerald-700 hover:text-emerald-800', outline: 'border-emerald-500 text-emerald-700 hover:bg-emerald-50 focus-visible:outline-emerald-600' },
  sky: { surface: 'bg-sky-50/70', accent: 'text-sky-700 hover:text-sky-800', outline: 'border-sky-500 text-sky-700 hover:bg-sky-50 focus-visible:outline-sky-600' },
  orange: { surface: 'bg-orange-50/70', accent: 'text-orange-600 hover:text-orange-700', outline: 'border-orange-500 text-orange-600 hover:bg-orange-50 focus-visible:outline-orange-600' },
})[props.tone])
const sourceClasses = computed(() => ({
  success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  warning: 'border-rose-200 bg-rose-50 text-rose-800',
  error: 'border-rose-200 bg-rose-50 text-rose-800',
  neutral: 'border-slate-200 bg-slate-50 text-slate-600',
})[props.sourceTone])
const dotClasses = computed(() => ({ success: 'bg-emerald-500', warning: 'bg-rose-500', error: 'bg-rose-500', neutral: 'bg-slate-400' })[props.sourceTone])
const sourceLabel = computed(() => props.sourceName === 'DataDev' ? 'Data Development:'
  : props.sourceTone === 'success' ? 'Active sheets:'
    : props.sourceTone === 'error' ? 'Sheet tidak terhubung:' : 'Menghubungkan sheet:')
const latestUpdate = computed(() => {
  if (!props.updatedAt) return 'Belum tersedia'
  const date = new Date(props.updatedAt)
  if (Number.isNaN(date.getTime())) return 'Belum tersedia'
  return `${new Intl.DateTimeFormat('id-ID', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    hour12: false, timeZone: 'Asia/Jakarta',
  }).format(date)} WIB`
})
</script>

<template>
  <header data-presentation-header class="rounded-[28px] p-1.5 sm:p-2" :class="theme.surface">
    <div data-presentation-header-inner class="grid min-w-0 gap-4 rounded-[23px] border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-7">
      <div class="min-w-0">
        <nav data-presentation-hide aria-label="Breadcrumb" class="flex flex-wrap items-center gap-2 text-[15px] font-bold text-slate-500 sm:text-13px">
          <template v-for="(crumb, index) in breadcrumbs" :key="`${index}-${crumb.label}`">
            <span v-if="index" class="px-1 text-slate-300" aria-hidden="true">/</span>
            <NuxtLink v-if="crumb.to" :to="crumb.to" class="inline-flex items-center gap-2 transition-colors focus-visible:rounded focus-visible:outline-2" :class="theme.accent">
              <HugeiconsIcon v-if="crumb.icon" :icon="crumb.icon" :size="15" :stroke-width="iconStrokeWidth" aria-hidden="true" />
              {{ crumb.label }}
            </NuxtLink>
            <span v-else :class="theme.accent">{{ crumb.label }}</span>
          </template>
        </nav>
        <h1 data-presentation-header-title class="mt-3 text-xl font-extrabold tracking-tight text-slate-950 sm:text-[35px] sm:leading-tight">{{ title }}</h1>
      </div>

      <div data-presentation-header-meta class="flex min-w-0 flex-col items-start gap-2 lg:items-end">
        <div data-presentation-hide class="flex flex-wrap items-center gap-2">
          <slot name="actions" />
          <NuxtLink :to="sourceLink" class="inline-flex min-h-9 items-center justify-center gap-2 rounded-full border bg-white px-3.5 py-1.5 text-[12px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2" :class="theme.outline">
            <HugeiconsIcon :icon="ArrowUpRight01Icon" :size="14" :stroke-width="iconStrokeWidth" aria-hidden="true" />
            {{ sourceLinkLabel }}
          </NuxtLink>
        </div>
        <div class="inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-full border px-3.5 py-1.5 text-[12px] font-semibold sm:text-[12px]" :class="sourceClasses" role="status" aria-label="Status sumber data">
          <span class="size-2 shrink-0 rounded-full" :class="[dotClasses, sourceLoading && 'animate-pulse']" aria-hidden="true" />
          <span class="font-bold">{{ sourceLabel }}</span>
          <span class="min-w-0 break-words">{{ sourceDetail }}</span>
        </div>
        <div class="flex items-center gap-2 text-[10px] font-medium tabular-nums text-slate-500 sm:text-[11px]" :title="updatedAt || undefined">
          <svg class="size-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" :stroke-width="iconStrokeWidth ?? 1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          <span>Update terakhir: {{ latestUpdate }}</span>
        </div>
        <slot name="status-extra" />
      </div>
    </div>
  </header>
</template>
