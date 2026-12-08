<script setup lang="ts">
import { computed } from 'vue'
import { HugeiconsIcon } from '@hugeicons/vue'
import { Chart02Icon, Analytics03Icon } from '@hugeicons/core-free-icons'

const props = defineProps<{
  title: string
  description?: string
  icon?: any
  iconTone?: 'sky' | 'emerald' | 'amber' | 'rose'
  iconSize?: number
  headerVariant?: 'default' | 'prominent'
  state?: 'loading' | 'empty' | 'error' | 'unavailable' | 'populated'
  emptyTitle?: string
  emptyDescription?: string
  errorTitle?: string
  errorDescription?: string
  footer?: string
}>()

defineEmits<{
  retry: []
}>()

const resolvedIcon = computed(() => {
  if (!props.icon) return undefined
  if (typeof props.icon !== 'string') return props.icon
  const key = props.icon.toLowerCase()
  if (key === 'chart' || key === 'trend') return Chart02Icon
  if (key === 'analytics') return Analytics03Icon
  return undefined
})
</script>

<template>
  <div class="flex h-full min-w-0 flex-col border bg-white shadow-sm transition-shadow duration-200 hover:shadow-md" :class="headerVariant === 'prominent' ? 'rounded-2xl border-slate-200/90' : 'rounded-xl border-slate-200'">
    <div class="flex flex-wrap items-start justify-between gap-3 px-4 sm:px-5" :class="headerVariant === 'prominent' ? 'pt-5 pb-3' : 'min-h-[72px] border-b border-slate-100 py-4'">
      <div class="flex min-w-0 items-start" :class="headerVariant === 'prominent' ? 'gap-3' : 'gap-3.5'">
        <!-- Minimalist 32px Bold Icon (No BG container) -->
        <div v-if="resolvedIcon" class="shrink-0 flex items-center justify-center pt-0.5">
          <HugeiconsIcon
            :icon="resolvedIcon"
            :size="iconSize ?? 32"
            :stroke-width="2.2"
            :class="{
              'text-sky-600': iconTone === 'sky',
              'text-emerald-700': !iconTone || iconTone === 'emerald',
              'text-amber-600': iconTone === 'amber',
              'text-rose-600': iconTone === 'rose',
            }"
          />
        </div>
        <div class="min-w-0 break-words">
          <h3 :class="headerVariant === 'prominent' ? 'text-base sm:text-lg font-extrabold tracking-tight text-slate-900 leading-snug' : 'text-sm font-semibold text-slate-800'">{{ title }}</h3>
          <p v-if="description" class="mt-0.5 text-xs text-slate-500">{{ description }}</p>
        </div>
      </div>
      <div class="max-w-full min-w-0">
        <slot name="actions" />
      </div>
    </div>

    <div class="min-w-0 flex-1" :class="headerVariant === 'prominent' ? 'px-4 pb-4 pt-2 sm:px-5 sm:pb-5' : 'p-4 sm:p-5'">
      <SharedVisualizationState
        :state="state || 'populated'"
        :empty-title="emptyTitle"
        :empty-description="emptyDescription"
        :error-title="errorTitle"
        :error-description="errorDescription"
        class="h-full"
        @retry="$emit('retry')"
      >
        <slot />
      </SharedVisualizationState>
    </div>

    <div
      v-if="footer || $slots.footer"
      class="mt-auto flex min-h-[44px] items-center border-t border-slate-100 px-5 py-2.5"
    >
      <slot name="footer">
        <p class="text-xs text-slate-500">{{ footer }}</p>
      </slot>
    </div>
  </div>
</template>
