<script setup lang="ts">
import type { GulpaEstate } from '../../../../shared/api/gulpa'
import { GULPA_NORMATIVE_YIELD } from '../../../../shared/api/gulpa'
import { gulpaFormat, gulpaPercent, gulpaSigned, type GulpaEstateCard, type GulpaScopeSummary } from '~/data/gulpa/analytics'

const props = defineProps<{
  rows: GulpaEstateCard[]
  total: GulpaScopeSummary
  selectedEstate: GulpaEstate | null
}>()

const emit = defineEmits<{
  select: [estate: GulpaEstate]
}>()

type SortKey = 'cukai' | 'petani' | 'achievement' | 'yieldPerTree' | 'outputPerPenderes' | 'yoy'
const sortKey = ref<SortKey>('cukai')
const sortAsc = ref(false)

function toggleSort(key: SortKey) {
  if (sortKey.value === key) sortAsc.value = !sortAsc.value
  else {
    sortKey.value = key
    sortAsc.value = false
  }
}

const sortedRows = computed(() => {
  return [...props.rows].sort((a, b) => {
    const va = a[sortKey.value] ?? -Infinity
    const vb = b[sortKey.value] ?? -Infinity
    return sortAsc.value ? va - vb : vb - va
  })
})
</script>

<template>
  <div class="overflow-x-auto" data-presentation-rows>
    <table class="w-full min-w-[920px] border-collapse text-xs">
      <thead>
        <tr class="border-b border-slate-200 bg-slate-50/90 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
          <th class="px-3 py-2.5 text-left">Kebun</th>
          <th class="px-3 py-2.5 text-left">Pola</th>
          <th class="px-3 py-2.5 text-right">Penderes &amp; Hanca</th>
          <th class="cursor-pointer px-3 py-2.5 text-right hover:text-slate-900" @click="toggleSort('cukai')">Cukai (Kg) ↕</th>
          <th class="cursor-pointer px-3 py-2.5 text-right hover:text-slate-900" @click="toggleSort('petani')">Petani (Kg) ↕</th>
          <th class="px-3 py-2.5 text-right">RKAP (Kg)</th>
          <th class="cursor-pointer px-3 py-2.5 text-right hover:text-slate-900" @click="toggleSort('achievement')">Capaian ↕</th>
          <th class="cursor-pointer px-3 py-2.5 text-right hover:text-slate-900" @click="toggleSort('yieldPerTree')">Yield Kg/ph ↕</th>
          <th class="cursor-pointer px-3 py-2.5 text-right hover:text-slate-900" @click="toggleSort('outputPerPenderes')">Output/Org ↕</th>
          <th class="cursor-pointer px-3 py-2.5 text-right hover:text-slate-900" @click="toggleSort('yoy')">YoY 2024 ↕</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100">
        <tr
          v-for="row in sortedRows"
          :key="row.estate"
          class="cursor-pointer transition-colors hover:bg-emerald-50/50"
          :class="selectedEstate === row.estate ? 'bg-emerald-50/80' : ''"
          @click="emit('select', row.estate)"
        >
          <td class="px-3 py-2.5">
            <div class="font-bold text-slate-900">{{ row.shortName }}</div>
            <div class="text-[10.5px] text-slate-500">{{ row.activeDays }} hr lapor · {{ row.dapur }} dapur</div>
          </td>
          <td class="px-3 py-2.5">
            <span
              class="inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-bold"
              :class="row.pattern === 'Berkala' ? 'bg-sky-100 text-sky-800' : 'bg-slate-100 text-slate-600'"
            >
              {{ row.pattern }}
            </span>
          </td>
          <td class="px-3 py-2.5 text-right tabular-nums">
            <div class="font-semibold text-slate-800">{{ gulpaFormat(row.avgPenderes, 1) }} org</div>
            <div class="text-[10.5px] text-slate-500">{{ gulpaFormat(row.hanca, 1) }} ph/org</div>
          </td>
          <td class="px-3 py-2.5 text-right font-extrabold text-slate-900 tabular-nums">
            {{ gulpaFormat(row.cukai, 0) }}
          </td>
          <td class="px-3 py-2.5 text-right tabular-nums">
            <div class="font-semibold text-slate-700">{{ gulpaFormat(row.petani, 0) }}</div>
            <div class="text-[10.5px] text-slate-500">Cukai {{ gulpaFormat(row.cukaiShare, 0) }}%</div>
          </td>
          <td class="px-3 py-2.5 text-right text-slate-600 tabular-nums">
            {{ row.rkap > 0 ? gulpaFormat(row.rkap, 0) : '—' }}
          </td>
          <td class="px-3 py-2.5 text-right tabular-nums">
            <span
              v-if="row.achievement == null"
              class="inline-flex rounded-full bg-violet-100 px-2 py-0.5 text-[10.5px] font-bold text-violet-800"
            >
              Di luar target
            </span>
            <span
              v-else
              class="inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-bold"
              :class="row.achievement >= 100 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'"
            >
              {{ gulpaPercent(row.achievement) }}
            </span>
          </td>
          <td
            class="px-3 py-2.5 text-right font-bold tabular-nums"
            :class="row.pattern === 'Berkala'
              ? 'text-sky-700'
              : (row.yieldPerTree ?? 0) >= GULPA_NORMATIVE_YIELD - 0.002
                ? 'text-emerald-700'
                : 'text-rose-600'"
          >
            {{ gulpaFormat(row.yieldPerTree, 3) }}
          </td>
          <td class="px-3 py-2.5 text-right font-semibold text-slate-700 tabular-nums">
            {{ gulpaFormat(row.outputPerPenderes, 1) }} Kg/hr
          </td>
          <td
            class="px-3 py-2.5 text-right font-bold tabular-nums"
            :class="row.yoy == null ? 'text-slate-400' : row.yoy >= 0 ? 'text-emerald-700' : 'text-rose-600'"
          >
            {{ row.yoy == null ? '—' : `${gulpaSigned(row.yoy, 1)}%` }}
          </td>
        </tr>
      </tbody>
      <tfoot>
        <tr class="border-t-2 border-slate-200 bg-slate-100/90 font-extrabold text-slate-900">
          <td colspan="2" class="px-3 py-2.5">Total / Rerata Regional 5</td>
          <td class="px-3 py-2.5 text-right tabular-nums">{{ gulpaFormat(total.avgPenderes, 1) }} org · {{ gulpaFormat(total.hanca, 1) }} ph</td>
          <td class="px-3 py-2.5 text-right tabular-nums">{{ gulpaFormat(total.cukai, 0) }}</td>
          <td class="px-3 py-2.5 text-right tabular-nums">{{ gulpaFormat(total.petani, 0) }} ({{ gulpaFormat(total.cukaiShare, 0) }}%)</td>
          <td class="px-3 py-2.5 text-right tabular-nums">{{ gulpaFormat(total.rkap, 0) }}</td>
          <td class="px-3 py-2.5 text-right text-emerald-700 tabular-nums">{{ gulpaPercent(total.achievement) }}</td>
          <td class="px-3 py-2.5 text-right text-emerald-700 tabular-nums">{{ gulpaFormat(total.yieldPerTree, 3) }}</td>
          <td class="px-3 py-2.5 text-right tabular-nums">{{ gulpaFormat(total.outputPerPenderes, 1) }} Kg/hr</td>
          <td class="px-3 py-2.5 text-right tabular-nums" :class="(total.yoy ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'">
            {{ total.yoy == null ? '—' : `${gulpaSigned(total.yoy, 1)}%` }}
          </td>
        </tr>
      </tfoot>
    </table>
  </div>
</template>
