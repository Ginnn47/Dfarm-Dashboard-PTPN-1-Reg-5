<script setup lang="ts">
import VChart from 'vue-echarts'
import { kayuFormat, kayuVolume, type KayuGroup } from '~/data/kayu/analytics'
const props = defineProps<{ groups: KayuGroup[]; total: number | null; focus: string }>()
const emit = defineEmits<{ select: [name: string] }>()
const option = computed(() => ({
  title: { text: kayuFormat(props.total, 0), subtext: 'Realisasi · m³', left: 'center', top: '43%', textStyle: { fontSize: 23, fontWeight: 700, color: '#0f172a' }, subtextStyle: { color: '#64748b', fontSize: 11 } },
  tooltip: { trigger: 'item', confine: true, valueFormatter: (value: number) => kayuVolume(value) },
  series: [{ type: 'pie', radius: ['64%', '87%'], center: ['50%', '50%'], label: { show: false }, labelLine: { show: false }, stillShowZeroSum: false,
    data: props.groups.filter(g => (g.actual ?? 0) > 0).map(g => ({ name: g.name, value: g.actual, itemStyle: { color: g.color, opacity: props.focus && props.focus !== g.name ? .3 : 1, borderColor: '#fff', borderWidth: 2 } })),
    emphasis: { scaleSize: 5 } }],
}))
</script>
<template>
  <VChart v-if="(total ?? 0) > 0" class="w-full" style="height: 235px" :option="option" autoresize @click="(e: { name: string }) => emit('select', e.name)" />
  <div v-else class="grid h-[235px] place-items-center text-sm text-slate-500">Belum ada volume produksi</div>
</template>
