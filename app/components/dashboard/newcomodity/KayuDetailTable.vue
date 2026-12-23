<script setup lang="ts">
import { KAYU_GRADES } from '../../../../shared/api/kayu'
import { kayuFormat, kayuPercent, kayuSigned, type KayuDetail } from '~/data/kayu/analytics'
const props = defineProps<{ rows: KayuDetail[]; target: string; externalMode?: 'production' | 'quality' | 'grades' }>()
const mode = ref<'production' | 'quality' | 'grades'>(props.externalMode ?? 'production')
watch(() => props.externalMode, (next) => { if (next) mode.value = next })
const page = ref(1), size = 12
const sorted = computed(() => props.rows.slice().sort((a,b)=>(b.actual ?? -1)-(a.actual ?? -1)))
const pages = computed(() => Math.max(1,Math.ceil(sorted.value.length/size)))
const visible = computed(() => sorted.value.slice((page.value-1)*size,page.value*size))
watch(() => props.rows, () => { page.value = 1 })
const columns = computed(() => mode.value === 'production' ? ['Realisasi',props.target,'Capaian','Selisih'] : mode.value === 'quality' ? ['Pohon ditebang','Fresh','Afkir','Rendemen (m³/pohon)'] : [...KAYU_GRADES])
const values = (r: KayuDetail) => mode.value === 'production' ? [kayuFormat(r.actual),kayuFormat(r.target),kayuPercent(r.achievement),kayuSigned(r.gap)] : mode.value === 'quality' ? [kayuFormat(r.trees,3),kayuFormat(r.fresh),kayuFormat(r.afkir),kayuFormat(r.yield,4)] : r.grades.map(v => kayuFormat(v))
</script>
<template>
  <div>
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2"><p class="text-xs text-slate-500">Satuan volume m³ · {{ rows.length.toLocaleString('id-ID') }} kombinasi</p><div class="inline-flex rounded-lg bg-slate-100 p-0.5"><button v-for="item in ([['production','Produksi'],['quality','Mutu'],['grades','Kelas']] as const)" :key="item[0]" :aria-pressed="mode === item[0]" type="button" class="rounded-md px-3 py-1.5 text-xs font-semibold" :class="mode === item[0] ? 'bg-white shadow-sm text-slate-800' : 'text-slate-500'" @click="mode = item[0]">{{ item[1] }}</button></div></div>
    <div class="overflow-x-auto"><table class="w-full min-w-[650px] border-collapse text-xs">
      <thead class="bg-slate-100/80 text-slate-600"><tr><th scope="col" class="px-3 py-3 text-left">Kebun</th><th scope="col" class="px-3 py-3 text-left">Jenis Kayu</th><th v-for="col in columns" :key="col" scope="col" class="px-3 py-3 text-right whitespace-nowrap">{{ col }}</th></tr></thead>
      <tbody><tr v-for="row in visible" :key="row.estate + row.species" class="border-b border-slate-100 text-slate-700 odd:bg-slate-50/60 hover:bg-emerald-50/50"><th scope="row" class="px-3 py-3 text-left font-semibold text-slate-800">{{ row.estate }}</th><td class="px-3 py-3">{{ row.species }}</td><td v-for="(value,index) in values(row)" :key="index" class="px-3 py-3 text-right tabular-nums" :class="mode === 'production' && index >= 2 && row.achievement != null ? row.achievement >= 100 ? 'text-emerald-700' : 'text-rose-600' : ''">{{ value }}</td></tr></tbody>
    </table></div>
    <div v-if="!visible.length" class="py-8 text-center text-sm text-slate-500">Tidak ada data pada cakupan ini.</div>
    <div class="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500"><span>{{ rows.length ? (page-1)*size+1 : 0 }}–{{ Math.min(page*size,rows.length) }} dari {{ rows.length }}</span><div class="flex items-center gap-3"><button class="rounded-md border border-slate-200 px-3 py-1.5 disabled:opacity-40" type="button" :disabled="page===1" @click="page--">← Prev</button><span>Halaman {{ page }} dari {{ pages }}</span><button class="rounded-md border border-slate-200 px-3 py-1.5 disabled:opacity-40" type="button" :disabled="page===pages" @click="page++">Next →</button></div></div>
  </div>
</template>
