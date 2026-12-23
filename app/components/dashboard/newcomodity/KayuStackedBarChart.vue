<script setup lang="ts">
import VChart from 'vue-echarts'
import { groupKayu, kayuPercent, kayuRatio, kayuVolume, type KayuGroup, type KayuLevel, type KayuPeriod } from '~/data/kayu/analytics'
import type { KayuTarget } from '../../../../shared/api/kayu'
const props = defineProps<{ periods: KayuPeriod[]; groups: KayuGroup[]; level: KayuLevel; share: boolean; focus: string; target: KayuTarget; selectedDay: number | null }>()
const emit = defineEmits<{ select: [key: number] }>()
const option = computed(() => {
  const names = props.groups.map(g => g.name)
  const buckets = props.periods.map(period => new Map(groupKayu(period.records, props.level, names, props.target).map(g => [g.name, g.actual])))
  return {
    grid: { left: 55, right: 15, top: 18, bottom: 32 },
    tooltip: { trigger: 'axis', confine: true, valueFormatter: (value: number | null) => props.share ? kayuPercent(value) : kayuVolume(value) },
    xAxis: { type: 'category', data: props.periods.map(p => p.label), axisLabel: { color: '#64748b', interval: 'auto' }, axisLine: { lineStyle: { color: '#cbd5e1' } } },
    yAxis: { type: 'value', max: props.share ? 100 : undefined, axisLabel: { color: '#64748b', formatter: props.share ? '{value}%' : undefined }, splitLine: { lineStyle: { color: '#e2e8f0' } } },
    series: props.groups.map(group => ({
      name: group.name, type: 'bar', stack: 'volume', barMaxWidth: 28,
      itemStyle: { color: group.color, opacity: props.focus && props.focus !== group.name ? .24 : 1 },
      data: buckets.map((bucket, i) => {
        const value = bucket.get(group.name) ?? null
        return props.share ? kayuRatio(value, props.periods[i]!.actual) : value
      }),
    })),
  }
})
</script>
<template>
  <VChart class="w-full" style="height: 235px" :option="option" autoresize @click="(e: { dataIndex: number }) => periods[e.dataIndex] && emit('select', periods[e.dataIndex]!.key)" />
</template>
