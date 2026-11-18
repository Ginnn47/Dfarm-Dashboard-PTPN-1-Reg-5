<script setup lang="ts">
import { RefreshIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/vue'

withDefaults(defineProps<{
  title: string
  description: string
  tone?: 'empty' | 'error' | 'maintenance'
  retryable?: boolean
}>(), {
  tone: 'empty',
  retryable: false,
})

defineEmits<{
  retry: []
}>()
</script>

<template>
  <section
    class="rounded-2xl border bg-white p-8 text-center shadow-xs sm:p-10"
    :class="tone === 'error' ? 'border-rose-200' : tone === 'maintenance' ? 'border-amber-200' : 'border-slate-200/80'"
    role="status"
  >
    <span
      class="inline-flex rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-wider"
      :class="tone === 'error' ? 'bg-rose-50 text-rose-700' : tone === 'maintenance' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'"
    >
      {{ tone === 'error' ? 'Data error' : tone === 'maintenance' ? 'Maintenance' : 'Belum tersedia' }}
    </span>
    <h2 class="mt-3 text-lg font-extrabold tracking-tight text-slate-900">{{ title }}</h2>
    <p class="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-500">{{ description }}</p>
    <button
      v-if="retryable"
      type="button"
      class="mt-5 inline-flex items-center gap-2 rounded-xl bg-orange-500 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
      @click="$emit('retry')"
    >
      <HugeiconsIcon :icon="RefreshIcon" :size="15" :stroke-width="2.2" />
      Coba lagi
    </button>
  </section>
</template>
