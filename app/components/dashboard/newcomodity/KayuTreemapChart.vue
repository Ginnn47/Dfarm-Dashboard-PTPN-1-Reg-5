<script setup lang="ts">
import VChart from 'vue-echarts'
import { KAYU_GRADES } from '../../../../shared/api/kayu'
import { KAYU_GRADE_COLORS, kayuPercent, kayuRatio, kayuVolume } from '~/data/kayu/analytics'
const props = defineProps<{ values: (number | null)[]; total: number | null; active: number; share: boolean }>()
const emit = defineEmits<{ select: [grade: number] }>()
const option = computed(() => ({
  tooltip: { trigger: 'item', valueFormatter: (v: number) => kayuVolume(v), confine: true },
  series: [{
    type: 'treemap', left: 0, right: 0, top: 0, bottom: 0, roam: false, nodeClick: false, breadcrumb: { show: false },
    label: { show: true, color: '#0f172a', fontSize: 13, fontWeight: 600, overflow: 'truncate', formatter: (p: { name: string; value: number }) => `${p.name}\n${props.share ? kayuPercent(kayuRatio(p.value, props.total)) : kayuVolume(p.value, 0)}` },
    itemStyle: { borderColor: '#fff', borderWidth: 2, gapWidth: 2 },
    emphasis: { itemStyle: { borderColor: '#334155', borderWidth: 2 } },
    data: KAYU_GRADES.flatMap((name, index) => (props.values[index] ?? 0) > 0 ? [{ name, value: props.values[index], label: { color: index === 1 ? '#fff' : '#0f172a' }, itemStyle: { color: KAYU_GRADE_COLORS[index], borderColor: props.active === index ? '#0f172a' : '#fff' } }] : []),
  }],
}))
function choose(event: { name: string }) { const index = KAYU_GRADES.findIndex(g => g === event.name); if (index >= 0) emit('select', index) }
</script>
<template>
  <div class="relative min-h-[300px] w-full">
    <VChart v-if="values.some(v => (v ?? 0) > 0)" class="absolute inset-0" style="height: 100%; width: 100%" :option="option" autoresize @click="choose" />
    <div v-else class="grid min-h-[300px] place-items-center text-sm text-slate-500">Belum ada volume kelas kayu</div>
  </div>
</template>
