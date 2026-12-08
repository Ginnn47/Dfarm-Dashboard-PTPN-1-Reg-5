<script setup lang="ts">
import { computed } from 'vue'
import type { RainfallSchmidtFergusonType } from '../../../../shared/api/rainfall'
import { formatRainfallNumber, RAINFALL_CLIMATE_TYPES } from '~/utils/rainfallPresentation'

const props = defineProps<{
  type: RainfallSchmidtFergusonType
  schmidtQ?: number | null
}>()

const climate = computed(() => props.type === 'N/A' ? null : RAINFALL_CLIMATE_TYPES[props.type])
</script>

<template>
  <UTooltip
    :content="{ side: 'top', sideOffset: 8, collisionPadding: 12 }"
    :ui="{ content: 'block h-auto max-h-none w-60 max-w-[calc(100vw-24px)] overflow-hidden whitespace-normal rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-lg' }"
  >
    <span tabindex="0" class="inline-flex cursor-help rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600">
      <slot />
    </span>
    <template #content>
      <div v-if="climate">
        <div class="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
          <span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: climate.color }" aria-hidden="true" />
          <strong>Tipe {{ climate.type }} · {{ climate.label }}</strong>
        </div>
        <dl class="space-y-1.5 px-3 py-2.5 text-[11px] leading-snug text-slate-700">
          <div class="flex justify-between gap-2">
            <dt>Rentang Q (%)</dt>
            <dd class="font-semibold tabular-nums text-slate-900">{{ climate.range }}</dd>
          </div>
          <div v-if="schmidtQ != null" class="flex justify-between gap-2">
            <dt>Q kebun</dt>
            <dd class="font-semibold tabular-nums text-slate-900">{{ formatRainfallNumber(schmidtQ, 1) }}%</dd>
          </div>
          <div class="border-t border-slate-100 pt-1.5">
            <dt class="font-semibold">Vegetasi umum</dt>
            <dd>{{ climate.vegetation }}</dd>
          </div>
        </dl>
      </div>
      <p v-else class="px-3 py-2.5 text-[11px]">N/A · Tipe iklim belum terklasifikasi.</p>
    </template>
  </UTooltip>
</template>
