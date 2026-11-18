<script setup lang="ts">
import MetricCard, { type MetricCardItem } from './MetricCard.vue'

defineProps<{ items: MetricCardItem[]; ariaLabel: string; loading?: boolean }>()
</script>

<template>
  <section :aria-label="ariaLabel" class="metric-grid-auto grid grid-cols-1 gap-4 sm:grid-cols-2" :style="{ '--metric-columns': Math.min(Math.max(items.length, 1), 5) }">
    <MetricCard v-for="item in items" :key="item.id" v-bind="item" :loading="loading || item.loading" />
  </section>
</template>

<style scoped>
@media (min-width: 1280px) {
  .metric-grid-auto { grid-template-columns: repeat(var(--metric-columns), minmax(0, 1fr)); }
}
</style>
