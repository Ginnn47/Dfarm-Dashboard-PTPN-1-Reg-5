<script setup lang="ts">
import {
  combineKayuSummaries,
  kayuCompactVolume,
  kayuFormat,
  kayuMatrixAchievementTier,
  kayuPercent,
  kayuSigned,
  kayuVolume,
  sortKayuEstates,
  type KayuFocus,
  type KayuMatrixCell,
  type KayuMatrixMetric,
  type KayuMatrixSort,
  type KayuSummary,
} from '~/data/kayu/analytics'
import type { KayuSpecies } from '../../../../shared/api/kayu'

const props = defineProps<{ cells: KayuMatrixCell[]; estates: string[]; species: KayuSpecies[]; target: string; focus: KayuFocus; externalMetric?: KayuMatrixMetric }>()
const emit = defineEmits<{ select: [estate: string, species: KayuSpecies]; clear: [] }>()

const metric = ref<KayuMatrixMetric>(props.externalMetric ?? 'achievement')
watch(() => props.externalMetric, (next) => { if (next) metric.value = next })
const sortBy = ref<KayuMatrixSort>('default')

const metricTabs: { id: KayuMatrixMetric; label: string }[] = [
  { id: 'achievement', label: 'Capaian (%)' },
  { id: 'actual', label: 'Realisasi (m³)' },
  { id: 'gap', label: 'Selisih (m³)' },
  { id: 'yield', label: 'Rendemen (m³/phn)' },
]
const sortOptions: { id: KayuMatrixSort; label: string }[] = [
  { id: 'default', label: 'Default' },
  { id: 'deficit', label: 'Defisit Terbesar' },
  { id: 'volume', label: 'Volume Terbesar' },
]

const cellsByKey = computed(() => new Map(props.cells.map(c => [`${c.estate}\u0000${c.species}`, c])))
const cell = (estate: string, species: KayuSpecies) => cellsByKey.value.get(`${estate}\u0000${species}`)

const estateTotals = computed(() => {
  const map = new Map<string, KayuSummary>()
  for (const estate of props.estates) {
    const rowCells = props.species.map(kind => cell(estate, kind)).filter((c): c is KayuMatrixCell => Boolean(c))
    map.set(estate, combineKayuSummaries(rowCells))
  }
  return map
})

const speciesTotals = computed(() => {
  const map = new Map<KayuSpecies, KayuSummary>()
  for (const kind of props.species) {
    const colCells = props.estates.map(estate => cell(estate, kind)).filter((c): c is KayuMatrixCell => Boolean(c))
    map.set(kind, combineKayuSummaries(colCells))
  }
  return map
})

const grandTotal = computed(() => combineKayuSummaries(props.cells))
const sortedEstates = computed(() => sortKayuEstates(props.estates, estateTotals.value, sortBy.value))
const maxCellActual = computed(() => Math.max(1, ...props.cells.map(c => c.actual ?? 0)))
const maxAbsDeficit = computed(() => Math.max(1, ...props.cells.map(c => c.gap != null && c.gap < 0 ? Math.abs(c.gap) : 0)))

function cellTone(summary?: KayuSummary, speciesBenchmark?: number | null) {
  const tier = kayuMatrixAchievementTier(summary)
  if (metric.value === 'achievement') {
    switch (tier) {
      case 'over': return 'bg-emerald-100 text-emerald-900 hover:bg-emerald-200'
      case 'near': return 'bg-lime-100 text-lime-900 hover:bg-lime-200'
      case 'mid': return 'bg-orange-100 text-orange-900 hover:bg-orange-200'
      case 'low': return 'bg-rose-100 text-rose-900 hover:bg-rose-200'
      case 'unplanned': return 'bg-indigo-100 text-indigo-900 hover:bg-indigo-200'
      default: return 'bg-slate-50 text-slate-400 hover:bg-slate-100'
    }
  }
  if (metric.value === 'actual') {
    const val = summary?.actual ?? 0
    if (summary?.actual == null || val <= 0) return 'bg-slate-50 text-slate-400 hover:bg-slate-100'
    const ratio = val / maxCellActual.value
    if (ratio >= 0.55) return 'bg-emerald-200/90 text-emerald-950 hover:bg-emerald-300/80'
    if (ratio >= 0.2) return 'bg-emerald-100 text-emerald-900 hover:bg-emerald-200'
    return 'bg-teal-50 text-teal-900 hover:bg-teal-100'
  }
  if (metric.value === 'gap') {
    if (tier === 'unplanned') return 'bg-indigo-100 text-indigo-900 hover:bg-indigo-200'
    if (summary?.gap == null) return 'bg-slate-50 text-slate-400 hover:bg-slate-100'
    if (summary.gap >= 0) return 'bg-emerald-100 text-emerald-900 hover:bg-emerald-200'
    return Math.abs(summary.gap) / maxAbsDeficit.value >= 0.35
      ? 'bg-rose-100 text-rose-900 hover:bg-rose-200'
      : 'bg-orange-100 text-orange-900 hover:bg-orange-200'
  }
  // yield: apples-to-apples against same-species weighted average
  if (summary?.yield == null) return 'bg-slate-50 text-slate-400 hover:bg-slate-100'
  const bench = speciesBenchmark ?? grandTotal.value.yield
  if (bench == null || bench <= 0) return 'bg-violet-100/80 text-violet-900 hover:bg-violet-200'
  if (summary.yield >= bench * 1.1) return 'bg-emerald-100 text-emerald-900 hover:bg-emerald-200'
  if (summary.yield >= bench * 0.9) return 'bg-violet-100/80 text-violet-900 hover:bg-violet-200'
  return 'bg-amber-100 text-amber-900 hover:bg-amber-200'
}

function compactGap(gap: number | null) {
  if (gap == null) return '—'
  const abs = Math.abs(gap)
  if (abs >= 1000) return `${gap > 0 ? '+' : ''}${kayuFormat(gap / 1000, abs >= 10000 ? 1 : 2)}k`
  return kayuSigned(gap, abs >= 100 ? 0 : 1)
}

function compactTrees(trees: number | null) {
  if (trees == null) return ''
  return trees >= 1000 ? `${kayuFormat(trees / 1000, 1)}k phn` : `${kayuFormat(trees, 0)} phn`
}

function cellLines(summary?: KayuSummary): { main: string; sub: string } {
  if (!summary) return { main: '—', sub: '' }
  const tier = kayuMatrixAchievementTier(summary)
  if (metric.value === 'achievement') {
    if (tier === 'unplanned') return { main: `+${kayuCompactVolume(summary.actual)}`, sub: 'Di luar target' }
    if (summary.achievement == null) return { main: '—', sub: '' }
    return { main: kayuPercent(summary.achievement), sub: summary.actual != null ? kayuCompactVolume(summary.actual) : '' }
  }
  if (metric.value === 'actual') {
    if (summary.actual == null) return { main: '—', sub: '' }
    const sub = summary.achievement != null ? kayuPercent(summary.achievement) : tier === 'unplanned' ? 'Di luar target' : ''
    return { main: kayuCompactVolume(summary.actual), sub }
  }
  if (metric.value === 'gap') {
    if (tier === 'unplanned') return { main: `+${kayuCompactVolume(summary.actual)}`, sub: 'Di luar target' }
    if (summary.gap == null) return { main: '—', sub: '' }
    return { main: `${compactGap(summary.gap)} m³`, sub: summary.achievement != null ? kayuPercent(summary.achievement) : '' }
  }
  if (summary.yield == null) return { main: '—', sub: '' }
  return { main: kayuFormat(summary.yield, 4), sub: compactTrees(summary.trees) }
}

function cellTooltip(label: string, summary?: KayuSummary) {
  if (!summary) return label
  const parts = [
    label,
    `Realisasi: ${kayuVolume(summary.actual)}`,
    `${props.target}: ${kayuVolume(summary.target)}`,
    `Capaian: ${kayuPercent(summary.achievement)}`,
    `Selisih: ${summary.gap == null ? '—' : `${kayuSigned(summary.gap)} m³`}`,
    `Rendemen: ${summary.yield == null ? '—' : `${kayuFormat(summary.yield, 4)} m³/pohon`}`,
  ]
  return parts.join(' · ')
}
</script>
<template>
  <div>
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div class="inline-flex flex-wrap rounded-lg bg-slate-100 p-0.5" role="group" aria-label="Pilih metrik matriks">
        <button
          v-for="tab in metricTabs"
          :key="tab.id"
          type="button"
          :aria-pressed="metric === tab.id"
          class="rounded-md px-2.5 py-1.5 text-xs font-semibold transition"
          :class="metric === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'"
          @click="metric = tab.id"
        >
          {{ tab.label }}
        </button>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <div class="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-xs">
          <span class="px-2 text-[11px] font-medium text-slate-500">Urutkan:</span>
          <button
            v-for="opt in sortOptions"
            :key="opt.id"
            type="button"
            :aria-pressed="sortBy === opt.id"
            class="rounded-md px-2 py-1 text-[11px] font-semibold transition"
            :class="sortBy === opt.id ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'"
            @click="sortBy = opt.id"
          >
            {{ opt.label }}
          </button>
        </div>
        <button v-if="focus.estate || focus.species" type="button" class="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50" @click="emit('clear')">Hapus fokus</button>
      </div>
    </div>

    <p class="mb-2 text-xs text-slate-500">
      {{ metric === 'yield' ? 'Warna membandingkan rendemen tiap kebun terhadap rerata jenis kayu yang sama (apples-to-apples). Klik sel untuk memfilter mutu & rincian.' : 'Klik sel untuk memfilter hasil tebangan dan tabel rincian.' }}
    </p>

    <div class="overflow-x-auto">
      <table class="w-full min-w-[780px] border-separate border-spacing-1 text-xs">
        <thead>
          <tr>
            <th scope="col" class="sticky left-0 z-10 bg-white p-2 text-left text-slate-500">Kebun</th>
            <th v-for="kind in species" :key="kind" scope="col" class="min-w-[82px] p-1 text-center font-semibold text-slate-600">{{ kind }}</th>
            <th scope="col" class="min-w-[92px] border-l border-slate-200 bg-slate-50/90 p-1.5 text-center font-bold text-slate-700">Total Kebun</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="estate in sortedEstates" :key="estate">
            <th scope="row" class="sticky left-0 z-10 max-w-[160px] bg-white p-1.5 text-left font-medium text-slate-700">{{ estate }}</th>
            <td v-for="kind in species" :key="kind" class="p-0">
              <button
                type="button"
                :class="[cellTone(cell(estate, kind), speciesTotals.get(kind)?.yield), focus.estate === estate && focus.species === kind ? 'ring-2 ring-emerald-800 ring-offset-1' : '']"
                :aria-pressed="focus.estate === estate && focus.species === kind"
                :title="cellTooltip(`${estate} · ${kind}`, cell(estate, kind))"
                class="flex min-h-[46px] w-full flex-col items-center justify-center rounded-md px-1.5 py-1.5 transition"
                @click="emit('select', estate, kind)"
              >
                <span class="text-[11px] font-bold leading-tight tabular-nums">{{ cellLines(cell(estate, kind)).main }}</span>
                <span v-if="cellLines(cell(estate, kind)).sub" class="mt-0.5 text-[9.5px] font-medium leading-tight tabular-nums opacity-80">{{ cellLines(cell(estate, kind)).sub }}</span>
              </button>
            </td>
            <td class="border-l border-slate-200 bg-slate-50/60 p-0 pl-1">
              <div
                :title="cellTooltip(`Total ${estate}`, estateTotals.get(estate))"
                class="flex min-h-[46px] w-full flex-col items-center justify-center rounded-md border border-slate-200/80 px-1.5 py-1.5"
                :class="cellTone(estateTotals.get(estate), grandTotal.yield)"
              >
                <span class="text-[11px] font-extrabold leading-tight tabular-nums">{{ cellLines(estateTotals.get(estate)).main }}</span>
                <span v-if="cellLines(estateTotals.get(estate)).sub" class="mt-0.5 text-[9.5px] font-medium leading-tight tabular-nums opacity-80">{{ cellLines(estateTotals.get(estate)).sub }}</span>
              </div>
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr class="border-t border-slate-200">
            <th scope="row" class="sticky left-0 z-10 bg-slate-100/90 p-2 text-left text-xs font-bold text-slate-800">Total Jenis</th>
            <td v-for="kind in species" :key="kind" class="bg-slate-50/80 p-0 pt-1">
              <div
                :title="cellTooltip(`Total ${kind}`, speciesTotals.get(kind))"
                class="flex min-h-[46px] w-full flex-col items-center justify-center rounded-md border border-slate-200/80 px-1.5 py-1.5"
                :class="cellTone(speciesTotals.get(kind), grandTotal.yield)"
              >
                <span class="text-[11px] font-extrabold leading-tight tabular-nums">{{ cellLines(speciesTotals.get(kind)).main }}</span>
                <span v-if="cellLines(speciesTotals.get(kind)).sub" class="mt-0.5 text-[9.5px] font-medium leading-tight tabular-nums opacity-80">{{ cellLines(speciesTotals.get(kind)).sub }}</span>
              </div>
            </td>
            <td class="border-l border-slate-200 bg-slate-100/80 p-0 pt-1 pl-1">
              <div
                :title="cellTooltip('Total Keseluruhan', grandTotal)"
                class="flex min-h-[46px] w-full flex-col items-center justify-center rounded-md border border-emerald-300/80 bg-emerald-950 px-1.5 py-1.5 text-white"
              >
                <span class="text-[11px] font-extrabold leading-tight tabular-nums">{{ cellLines(grandTotal).main }}</span>
                <span v-if="cellLines(grandTotal).sub" class="mt-0.5 text-[9.5px] font-medium leading-tight tabular-nums text-emerald-200">{{ cellLines(grandTotal).sub }}</span>
              </div>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>

    <div class="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
      <template v-if="metric === 'achievement'">
        <span class="flex items-center gap-1"><i class="size-3 rounded bg-emerald-100 border border-emerald-200" /> ≥ 100%</span>
        <span class="flex items-center gap-1"><i class="size-3 rounded bg-lime-100 border border-lime-200" /> 85–99,9%</span>
        <span class="flex items-center gap-1"><i class="size-3 rounded bg-orange-100 border border-orange-200" /> 60–84,9%</span>
        <span class="flex items-center gap-1"><i class="size-3 rounded bg-rose-100 border border-rose-200" /> &lt; 60%</span>
        <span class="flex items-center gap-1"><i class="size-3 rounded bg-indigo-100 border border-indigo-200" /> Di luar target (+m³)</span>
        <span class="flex items-center gap-1"><i class="size-3 rounded bg-slate-100 border border-slate-200" /> Tidak ada data</span>
      </template>
      <template v-else-if="metric === 'actual'">
        <span class="flex items-center gap-1"><i class="size-3 rounded bg-emerald-200 border border-emerald-300" /> Kontribusi tinggi</span>
        <span class="flex items-center gap-1"><i class="size-3 rounded bg-emerald-100 border border-emerald-200" /> Menengah</span>
        <span class="flex items-center gap-1"><i class="size-3 rounded bg-teal-50 border border-teal-200" /> Rendah</span>
      </template>
      <template v-else-if="metric === 'gap'">
        <span class="flex items-center gap-1"><i class="size-3 rounded bg-emerald-100 border border-emerald-200" /> Surplus (≥ 0)</span>
        <span class="flex items-center gap-1"><i class="size-3 rounded bg-orange-100 border border-orange-200" /> Defisit ringan</span>
        <span class="flex items-center gap-1"><i class="size-3 rounded bg-rose-100 border border-rose-200" /> Defisit besar</span>
        <span class="flex items-center gap-1"><i class="size-3 rounded bg-indigo-100 border border-indigo-200" /> Di luar target</span>
      </template>
      <template v-else>
        <span class="flex items-center gap-1"><i class="size-3 rounded bg-emerald-100 border border-emerald-200" /> ≥ +10% di atas rerata jenis</span>
        <span class="flex items-center gap-1"><i class="size-3 rounded bg-violet-100 border border-violet-200" /> Sekitar rerata jenis (±10%)</span>
        <span class="flex items-center gap-1"><i class="size-3 rounded bg-amber-100 border border-amber-200" /> &lt; 90% rerata jenis</span>
      </template>
      <span class="ml-auto font-medium text-slate-500">{{ target }} · {{ metricTabs.find(t => t.id === metric)?.label }}</span>
    </div>
  </div>
</template>
