<script setup lang="ts">
import KayuTreemapChart from './KayuTreemapChart.vue'
import { KAYU_GRADES } from '../../../../shared/api/kayu'
import { KAYU_GRADE_COLORS, kayuFormat, kayuPercent, kayuRatio, kayuVolume, type KayuGroup, type KayuSummary } from '~/data/kayu/analytics'
const props = defineProps<{ summary: KayuSummary; estates: KayuGroup[]; scope: string }>()
const picked = ref<number | null>(null), share = ref(true)
const active = computed(() => picked.value ?? props.summary.grades.reduce<number>((best, value, i) => (value ?? 0) > (props.summary.grades[best] ?? 0) ? i : best, 0))
const activeVolume = computed(() => props.summary.grades[active.value] ?? null)
const rows = computed(() => props.estates.slice().sort((a,b) => (b.grades[active.value] ?? 0) - (a.grades[active.value] ?? 0)))
const max = computed(() => Math.max(1,...rows.value.map(r => r.grades[active.value] ?? 0)))
const unitValue = (value: number | null, total: number | null) => share.value ? kayuPercent(kayuRatio(value,total)) : kayuVolume(value)
const selectedColor = computed(() => KAYU_GRADE_COLORS[active.value] ?? '#94a3b8')
function choose(grade: number) { picked.value = active.value === grade ? -1 : grade }
const cards = computed(() => [
  {
    title: 'Pohon ditebang',
    value: kayuFormat(props.summary.trees, 3),
    badge: null as string | null,
    context: 'Batang pohon',
    cardClass: 'border-emerald-200/80 border-l-emerald-500 bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/50 hover:border-emerald-300 hover:shadow-emerald-100/80',
    titleClass: 'text-emerald-800/80',
    badgeClass: '',
    contextClass: 'text-emerald-700/75',
  },
  {
    title: 'Fresh',
    value: kayuVolume(props.summary.fresh),
    badge: kayuPercent(kayuRatio(props.summary.fresh, props.summary.actual)),
    context: 'Volume kayu layak',
    cardClass: 'border-sky-200/80 border-l-sky-500 bg-gradient-to-br from-sky-50/90 via-white to-cyan-50/50 hover:border-sky-300 hover:shadow-sky-100/80',
    titleClass: 'text-sky-800/80',
    badgeClass: 'border-sky-200 bg-sky-100/80 text-sky-800',
    contextClass: 'text-sky-700/75',
  },
  {
    title: 'Afkir',
    value: kayuVolume(props.summary.afkir),
    badge: kayuPercent(kayuRatio(props.summary.afkir, props.summary.actual)),
    context: 'Kayu bakar dari total',
    cardClass: 'border-amber-200/80 border-l-amber-500 bg-gradient-to-br from-amber-50/90 via-white to-orange-50/50 hover:border-amber-300 hover:shadow-amber-100/80',
    titleClass: 'text-amber-800/80',
    badgeClass: 'border-amber-200 bg-amber-100/80 text-amber-800',
    contextClass: 'text-amber-700/75',
  },
  {
    title: 'Rendemen',
    value: props.summary.yield == null ? '—' : `${kayuFormat(props.summary.yield, 4)} m³/phn`,
    badge: null as string | null,
    context: 'Rata-rata volume per batang',
    cardClass: 'border-violet-200/80 border-l-violet-500 bg-gradient-to-br from-violet-50/90 via-white to-indigo-50/50 hover:border-violet-300 hover:shadow-violet-100/80',
    titleClass: 'text-violet-800/80',
    badgeClass: '',
    contextClass: 'text-violet-700/75',
  },
])
</script>
<template>
  <div>
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2"><div><p class="text-sm font-bold text-slate-800">{{ scope }}</p><p class="text-xs text-slate-500">Total hasil {{ kayuVolume(summary.actual) }}</p></div><div class="inline-flex rounded-lg bg-slate-100 p-0.5"><button v-for="mode in [false,true]" :key="String(mode)" :aria-pressed="share === mode" type="button" class="rounded-md px-3 py-1.5 text-xs font-semibold transition-colors" :class="share === mode ? 'bg-[#DFF4E5] text-[#1B6E33] ring-1 ring-[#279947]/25 shadow-sm' : 'text-slate-600 hover:text-slate-900'" @click="share = mode">{{ mode ? '%' : 'm³' }}</button></div></div>
    <div class="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"><div v-for="card in cards" :key="card.title" class="rounded-xl border border-l-4 p-3.5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md" :class="card.cardClass"><div class="flex items-center justify-between gap-2"><p class="text-xs font-semibold" :class="card.titleClass">{{ card.title }}</p><span v-if="card.badge && card.badge !== '—'" class="rounded-full border px-2 py-0.5 text-[10px] font-bold tabular-nums" :class="card.badgeClass">{{ card.badge }}</span></div><p class="mt-1 text-lg font-bold tracking-tight tabular-nums text-slate-900">{{ card.value }}</p><p class="mt-0.5 text-[11px] font-medium" :class="card.contextClass">{{ card.context }}</p></div></div>
    <div class="grid min-w-0 gap-0 overflow-hidden rounded-xl border border-slate-200 lg:grid-cols-[minmax(0,1.12fr)_minmax(275px,1fr)]">
      <div class="flex min-w-0 flex-col p-3"><div class="mb-2 flex flex-wrap justify-between gap-1"><h4 class="text-xs font-bold text-slate-700">Komposisi kelas</h4><span class="text-[11px] text-slate-500">Pilih petak</span></div><KayuTreemapChart class="flex-1" :values="summary.grades" :total="summary.actual" :active="active" :share="share" @select="choose" /></div>
      <div class="min-w-0 border-t border-slate-200 lg:border-l lg:border-t-0">
        <div v-if="active >= 0" class="border-t-[3px] bg-slate-50/80 p-3" :style="{borderTopColor:selectedColor}">
          <div class="flex items-start justify-between gap-2"><div><p class="flex items-center gap-1.5 text-xs font-semibold text-slate-700"><span class="size-2.5 rounded-sm" :style="{backgroundColor:selectedColor}" />Kelas {{ KAYU_GRADES[active] }}</p><h4 class="text-sm font-bold text-slate-800">Distribusi per kebun</h4></div><button type="button" class="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs" @click="picked = -1">Tutup ×</button></div>
          <p class="my-3 text-lg font-bold text-slate-800">{{ kayuVolume(activeVolume) }} <small class="text-xs font-normal text-slate-500">· {{ kayuPercent(kayuRatio(activeVolume,summary.actual)) }} total</small></p>
          <div class="max-h-[320px] space-y-2 overflow-y-auto pr-1">
            <div class="grid grid-cols-[minmax(70px,1fr)_minmax(40px,1.2fr)_auto] gap-2 text-[10px] text-slate-500"><span>Kebun</span><span>{{ share ? 'Porsi kelas' : 'Volume' }}</span><span>Porsi di kebun</span></div>
            <div v-for="row in rows" :key="row.name" class="grid grid-cols-[minmax(70px,1fr)_minmax(40px,1.2fr)_auto] items-center gap-2 text-[11px]">
              <span class="font-medium text-slate-700">{{ row.name }}</span>
              <div><div class="h-2.5 overflow-hidden rounded-full bg-slate-200"><div class="h-full rounded-full" :style="{ backgroundColor:selectedColor, width:(share ? kayuRatio(row.grades[active] ?? null,activeVolume) ?? 0 : (row.grades[active] ?? 0)/max*100)+'%' }" /></div><span class="font-semibold text-slate-700">{{ unitValue(row.grades[active] ?? null,activeVolume) }}</span></div>
              <span class="text-right text-slate-600">{{ kayuPercent(kayuRatio(row.grades[active] ?? null,row.actual)) }}</span>
            </div>
          </div>
        </div>
        <p v-else class="p-4 text-center text-xs text-slate-500">Pilih kelas kayu untuk membuka distribusi per kebun.</p>
        <div class="border-t border-slate-200 p-3"><h4 class="mb-2 text-xs font-bold text-slate-700">Legenda kelas kayu</h4><div class="grid gap-1.5 sm:grid-cols-2"><button v-for="(grade,index) in KAYU_GRADES" :key="grade" type="button" :aria-pressed="active === index" class="flex items-center gap-1.5 rounded-lg border p-2 text-left text-[11px]" :class="active === index ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200 hover:bg-slate-50'" @click="choose(index)"><span class="size-2.5 shrink-0 rounded-sm" :style="{backgroundColor:KAYU_GRADE_COLORS[index]}" /><span class="flex-1 font-semibold text-slate-700">{{ grade }}</span><span class="shrink-0 font-semibold">{{ unitValue(summary.grades[index] ?? null,summary.actual) }}</span></button></div></div>
      </div>
    </div>
  </div>
</template>
