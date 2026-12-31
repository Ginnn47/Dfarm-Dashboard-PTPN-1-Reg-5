<script setup lang="ts">
import { ArrowLeft01Icon, ArrowRight01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/vue'
import type { GulpaEstate } from '../../../../shared/api/gulpa'
import { GULPA_NORMATIVE_YIELD } from '../../../../shared/api/gulpa'
import {
  GULPA_FULL_MONTHS,
  GULPA_MONTHS,
  gulpaCompactShort,
  gulpaFormat,
  gulpaPercent,
  gulpaSigned,
  sortGulpaEstates,
  type GulpaDailyMatrixCell,
  type GulpaDailyMetric,
  type GulpaDailyRowTotal,
  type GulpaEstateCard,
  type GulpaMatrixLayer,
  type GulpaMatrixSort,
  type GulpaMonthlyMatrixCell,
  type GulpaMonthlyMetric,
} from '~/data/gulpa/analytics'

const props = defineProps<{
  layer: GulpaMatrixLayer
  activeMonth: number
  latestMonth: number
  estates: GulpaEstateCard[]
  selectedEstate: GulpaEstate | null
  monthlyCells: Map<string, GulpaMonthlyMatrixCell>
  monthTotals: Map<number, { cukai: number; petani: number; rkap: number; pohon: number; penderes: number; achievement: number | null }>
  dailyDays: number[]
  dailyDaysInMonth: number
  dailyCells: Map<string, GulpaDailyMatrixCell>
  dailyRowTotals: Map<GulpaEstate, GulpaDailyRowTotal>
  dailyColTotals: Map<number, { cukai: number; petani: number; penderes: number; pohon: number }>
  reportingYear: number
}>()

const emit = defineEmits<{
  diveMonth: [month: number]
  riseMonthly: []
  selectEstate: [estate: GulpaEstate]
}>()

// Single unit/metric switch per layer (DFARM mint tint #DFF4E5)
const monthlyMetric = ref<GulpaMonthlyMetric>('achievement')
const dailyMetric = ref<GulpaDailyMetric>('yield')
const sortBy = ref<GulpaMatrixSort>('default')

const inspectedMonthCell = ref<{ estate: GulpaEstate; month: number } | null>(null)
const inspectedDayCell = ref<{ estate: GulpaEstate; day: number } | null>(null)

const monthlyUnitTabs: { id: GulpaMonthlyMetric; label: string }[] = [
  { id: 'achievement', label: 'Capaian (%)' },
  { id: 'cukai', label: 'Cukai (Kg)' },
  { id: 'gap', label: 'Selisih (Kg)' },
  { id: 'yield', label: 'Yield (Kg/ph)' },
]

const dailyUnitTabs: { id: GulpaDailyMetric; label: string }[] = [
  { id: 'yield', label: 'Kepatuhan (Kg/ph)' },
  { id: 'cukai', label: 'Cukai (Kg)' },
  { id: 'petani', label: 'Petani (Kg)' },
]

const sortedEstates = computed(() => sortGulpaEstates(props.estates, sortBy.value))
const grandMonthlyCukai = computed(() => props.estates.reduce((s, e) => s + e.cukai, 0))
const grandMonthlyRkap = computed(() => props.estates.reduce((s, e) => s + e.rkap, 0))
const grandMonthlyAch = computed(() => grandMonthlyRkap.value > 0 ? (grandMonthlyCukai.value / grandMonthlyRkap.value) * 100 : null)
const grandDailyCukai = computed(() => [...props.dailyRowTotals.values()].reduce((s, r) => s + r.cukai, 0))
const grandDailyPetani = computed(() => [...props.dailyRowTotals.values()].reduce((s, r) => s + r.petani, 0))

const maxDailyCukai = computed(() => Math.max(1, ...[...props.dailyCells.values()].map(c => c.cukai)))
const maxDailyPetani = computed(() => Math.max(1, ...[...props.dailyCells.values()].map(c => c.petani)))

const activeMonthlyInspector = computed(() => {
  const pick = inspectedMonthCell.value ?? (sortedEstates.value[0] ? { estate: sortedEstates.value[0].estate, month: props.latestMonth } : null)
  if (!pick) return null
  return props.monthlyCells.get(`${pick.estate}:${pick.month}`) ?? null
})

const activeDailyInspector = computed(() => {
  const defaultDay = props.dailyDays[props.dailyDays.length - 1] ?? 1
  const pick = inspectedDayCell.value ?? (sortedEstates.value[0] ? { estate: sortedEstates.value[0].estate, day: defaultDay } : null)
  if (!pick) return null
  return props.dailyCells.get(`${pick.estate}:${pick.day}`) ?? null
})

watch(() => props.activeMonth, () => {
  inspectedDayCell.value = null
})

function monthlyCellTone(cell?: GulpaMonthlyMatrixCell, pattern?: string) {
  if (!cell) return 'bg-slate-50 text-slate-400'
  if (monthlyMetric.value === 'achievement') {
    switch (cell.tier) {
      case 'over': return 'bg-[#279947] text-white hover:bg-[#1f803b]'
      case 'near': return 'bg-emerald-100 text-emerald-950 hover:bg-emerald-200'
      case 'mid': return 'bg-amber-100 text-amber-950 hover:bg-amber-200'
      case 'low': return 'bg-orange-100 text-orange-950 hover:bg-orange-200'
      case 'very-low': return 'bg-rose-100 text-rose-900 hover:bg-rose-200'
      case 'unplanned': return 'bg-violet-100 text-violet-900 ring-1 ring-inset ring-violet-200 hover:bg-violet-200'
      default: return 'bg-slate-50 text-slate-400'
    }
  }
  if (monthlyMetric.value === 'cukai') {
    if (cell.cukai <= 0) return 'bg-slate-50 text-slate-400'
    if (cell.tier === 'unplanned') return 'bg-violet-100 text-violet-900 hover:bg-violet-200'
    if (cell.rkap > 0 && cell.cukai >= cell.rkap) return 'bg-[#279947] text-white hover:bg-[#1f803b]'
    if (cell.rkap > 0 && cell.cukai >= cell.rkap * 0.8) return 'bg-emerald-100 text-emerald-950 hover:bg-emerald-200'
    return 'bg-amber-100 text-amber-950 hover:bg-amber-200'
  }
  if (monthlyMetric.value === 'gap') {
    if (cell.tier === 'unplanned') return 'bg-violet-100 text-violet-900 hover:bg-violet-200'
    if (cell.gap >= 1000) return 'bg-[#279947] text-white hover:bg-[#1f803b]'
    if (cell.gap >= 0) return 'bg-emerald-100 text-emerald-950 hover:bg-emerald-200'
    if (cell.gap >= -1000) return 'bg-orange-100 text-orange-950 hover:bg-orange-200'
    return 'bg-rose-100 text-rose-900 hover:bg-rose-200'
  }
  // yield
  if (cell.yieldPerTree == null) return 'bg-slate-50 text-slate-400'
  if (pattern === 'Berkala') return 'bg-sky-600 text-white hover:bg-sky-700'
  if (cell.yieldPerTree >= GULPA_NORMATIVE_YIELD - 0.002) return 'bg-[#279947] text-white hover:bg-[#1f803b]'
  if (cell.yieldPerTree >= 0.13) return 'bg-emerald-100 text-emerald-950 hover:bg-emerald-200'
  if (cell.yieldPerTree >= 0.11) return 'bg-amber-100 text-amber-950 hover:bg-amber-200'
  return 'bg-rose-100 text-rose-900 hover:bg-rose-200'
}

function monthlyCellLines(cell?: GulpaMonthlyMatrixCell, pattern?: string): { main: string; sub: string } {
  if (!cell) return { main: '—', sub: '' }
  if (monthlyMetric.value === 'achievement') {
    if (cell.tier === 'unplanned') return { main: `+${gulpaCompactShort(cell.cukai)}`, sub: 'Luar Tgt' }
    if (cell.achievement == null) return { main: '—', sub: '' }
    return { main: `${gulpaFormat(cell.achievement, 0)}%`, sub: gulpaCompactShort(cell.cukai) }
  }
  if (monthlyMetric.value === 'cukai') {
    if (cell.cukai <= 0) return { main: '—', sub: '' }
    return { main: gulpaCompactShort(cell.cukai), sub: cell.achievement != null ? `${gulpaFormat(cell.achievement, 0)}%` : 'Luar Tgt' }
  }
  if (monthlyMetric.value === 'gap') {
    if (cell.tier === 'unplanned') return { main: `+${gulpaCompactShort(cell.cukai)}`, sub: 'No RKAP' }
    const abs = Math.abs(cell.gap)
    const main = abs >= 1000 ? `${cell.gap > 0 ? '+' : ''}${gulpaFormat(cell.gap / 1000, 1)}t` : gulpaSigned(cell.gap, 0)
    return { main, sub: cell.achievement != null ? `${gulpaFormat(cell.achievement, 0)}%` : '' }
  }
  if (cell.yieldPerTree == null) return { main: '—', sub: '' }
  return { main: gulpaFormat(cell.yieldPerTree, pattern === 'Berkala' ? 2 : 3), sub: pattern === 'Berkala' ? 'Berkala' : gulpaCompactShort(cell.cukai) }
}

function dailyCellTone(cell?: GulpaDailyMatrixCell) {
  if (!cell) return 'bg-slate-50 text-slate-400'
  if (cell.status === 'missing') return 'bg-rose-100 text-rose-800 ring-1 ring-inset ring-rose-300 hover:bg-rose-200'
  if (cell.status === 'zero') return 'bg-slate-50 text-slate-300 border border-dashed border-slate-200 hover:bg-slate-100'
  if (dailyMetric.value === 'yield') {
    if (cell.status === 'periodic') return 'bg-sky-600 text-white hover:bg-sky-700'
    if (cell.status === 'compliant') return 'bg-[#279947] text-white hover:bg-[#1f803b]'
    if (cell.status === 'near') return 'bg-emerald-100 text-emerald-950 hover:bg-emerald-200'
    return 'bg-amber-200 text-amber-950 hover:bg-amber-300'
  }
  if (dailyMetric.value === 'cukai') {
    if (cell.cukai <= 0) return 'bg-slate-50 text-slate-300'
    const ratio = cell.cukai / maxDailyCukai.value
    if (ratio >= 0.45) return 'bg-[#279947] text-white'
    if (ratio >= 0.15) return 'bg-emerald-100 text-emerald-950'
    return 'bg-teal-50 text-teal-900'
  }
  if (cell.petani <= 0) return 'bg-slate-50 text-slate-300'
  const ratio = cell.petani / maxDailyPetani.value
  if (ratio >= 0.45) return 'bg-amber-400 text-amber-950'
  if (ratio >= 0.12) return 'bg-amber-100 text-amber-950'
  return 'bg-yellow-50 text-amber-900'
}

function dailyCellLines(cell?: GulpaDailyMatrixCell): { main: string; sub: string } {
  if (!cell) return { main: '·', sub: '' }
  if (cell.status === 'missing') return { main: '!', sub: '0' }
  if (cell.status === 'zero') return { main: '·', sub: '' }
  if (dailyMetric.value === 'yield') {
    if (cell.status === 'periodic') return { main: gulpaFormat(cell.cukai, 0), sub: 'bkl' }
    const y = cell.yieldPerTree != null ? gulpaFormat(cell.yieldPerTree, 2).replace('0,', '.') : '—'
    return { main: y, sub: gulpaFormat(cell.cukai, 0) }
  }
  if (dailyMetric.value === 'cukai') {
    return { main: gulpaCompactShort(cell.cukai), sub: `${gulpaFormat(cell.penderes, 0)}p` }
  }
  return { main: cell.petani > 0 ? gulpaCompactShort(cell.petani) : '·', sub: cell.petani > 0 ? gulpaCompactShort(cell.cukai) : '' }
}

function stepMonth(delta: number) {
  const next = props.activeMonth + delta
  if (next >= 1 && next <= 12) emit('diveMonth', next)
}
</script>

<template>
  <div class="space-y-3">
    <!-- Top Toolbar: Contextual Back Trail (Layer 2 only) + Single Unit Switch + Sort -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2 text-xs">
        <p v-if="layer === 'monthly'" class="text-slate-500">
          Klik nama bulan atau tombol <strong class="font-semibold text-slate-700">Buka Detak Harian</strong> di bawah untuk menelusuri rincian harian.
        </p>

        <template v-else>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-700 shadow-2xs transition hover:border-emerald-300 hover:text-emerald-800 cursor-pointer"
            @click="emit('riseMonthly')"
          >
            <HugeiconsIcon :icon="ArrowLeft01Icon" :size="14" />
            Kembali ke 12 Bulan
          </button>

          <span class="inline-flex items-center gap-1.5 rounded-lg bg-[#279947] px-2.5 py-1 font-bold text-white shadow-xs">
            <span class="size-1.5 rounded-full bg-emerald-200" />
            Detak Harian · {{ GULPA_FULL_MONTHS[activeMonth - 1] }} {{ reportingYear }}
            <span class="opacity-85">({{ dailyDays.length }}/{{ dailyDaysInMonth }} hr)</span>
          </span>

          <div class="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              class="rounded px-1.5 py-0.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
              :disabled="activeMonth <= 1"
              title="Bulan sebelumnya"
              @click="stepMonth(-1)"
            >
              ‹
            </button>
            <button
              type="button"
              class="rounded px-1.5 py-0.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
              :disabled="activeMonth >= 12"
              title="Bulan berikutnya"
              @click="stepMonth(1)"
            >
              ›
            </button>
          </div>
        </template>
      </div>

      <!-- Single Unit Switch (DFARM light mint tint #DFF4E5) + Quick Sort -->
      <div class="flex flex-wrap items-center gap-2">
        <div
          v-if="layer === 'monthly'"
          class="inline-flex rounded-lg border border-slate-200 bg-white p-0.5"
          role="tablist"
          aria-label="Satuan matriks bulanan"
        >
          <button
            v-for="tab in monthlyUnitTabs"
            :key="tab.id"
            type="button"
            role="tab"
            :aria-selected="monthlyMetric === tab.id"
            class="rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer"
            :class="monthlyMetric === tab.id ? 'bg-[#DFF4E5] text-[#1B6E33] ring-1 ring-[#279947]/25' : 'text-slate-500 hover:text-slate-800'"
            @click="monthlyMetric = tab.id"
          >
            {{ tab.label }}
          </button>
        </div>

        <div
          v-else
          class="inline-flex rounded-lg border border-slate-200 bg-white p-0.5"
          role="tablist"
          aria-label="Satuan detak harian"
        >
          <button
            v-for="tab in dailyUnitTabs"
            :key="tab.id"
            type="button"
            role="tab"
            :aria-selected="dailyMetric === tab.id"
            class="rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer"
            :class="dailyMetric === tab.id ? 'bg-[#DFF4E5] text-[#1B6E33] ring-1 ring-[#279947]/25' : 'text-slate-500 hover:text-slate-800'"
            @click="dailyMetric = tab.id"
          >
            {{ tab.label }}
          </button>
        </div>

        <select
          v-model="sortBy"
          aria-label="Urutkan kebun"
          class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700"
        >
          <option value="default">Urut: Volume</option>
          <option value="deficit">Urut: Defisit Terbesar</option>
          <option value="volume">Urut: Volume Terbesar</option>
        </select>
      </div>
    </div>

    <!-- LAYER 1: 12-Month Matrix (7 Estates x Jan-Des) -->
    <Transition name="layer-fade" mode="out-in">
      <div v-if="layer === 'monthly'" key="layer-monthly" class="space-y-3">
        <div class="overflow-x-auto pb-1">
          <table class="w-full min-w-[920px] border-separate border-spacing-1">
            <thead>
              <tr>
                <th class="sticky left-0 z-10 bg-white px-2 py-1.5 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Kebun
                </th>
                <th v-for="(mLabel, idx) in GULPA_MONTHS" :key="mLabel" class="px-1 py-1 text-center">
                  <button
                    type="button"
                    class="group inline-flex items-center gap-0.5 rounded-md px-2 py-1 text-[11px] font-bold text-slate-600 transition hover:bg-emerald-50 hover:text-emerald-800 cursor-pointer"
                    :title="`Klik untuk membuka Lapisan 2 Detak Harian ${GULPA_FULL_MONTHS[idx]}`"
                    @click="emit('diveMonth', idx + 1)"
                  >
                    <span>{{ mLabel }}</span>
                    <span class="text-[9px] text-emerald-600 opacity-50 group-hover:opacity-100">↘</span>
                  </button>
                </th>
                <th class="rounded-lg bg-slate-100 px-2.5 py-1.5 text-center text-[11px] font-bold text-slate-700">
                  Total YTD
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="est in sortedEstates"
                :key="est.estate"
                :class="selectedEstate && selectedEstate !== est.estate ? 'opacity-35 transition-opacity' : 'transition-opacity'"
              >
                <td class="sticky left-0 z-10 bg-white pr-2 text-xs font-bold text-slate-800">
                  <button
                    type="button"
                    class="flex items-center gap-1.5 text-left hover:text-emerald-700 cursor-pointer"
                    @click="emit('selectEstate', est.estate)"
                  >
                    <span class="truncate">{{ est.shortName }}</span>
                    <span v-if="est.pattern === 'Berkala'" class="rounded bg-sky-50 px-1 text-[9px] font-bold text-sky-700">Bkl</span>
                  </button>
                </td>
                <td v-for="m in 12" :key="m" class="p-0">
                  <button
                    type="button"
                    class="flex w-full flex-col items-center justify-center rounded-lg px-1.5 py-1.5 text-center transition-transform hover:scale-[1.03] cursor-pointer"
                    :class="[
                      monthlyCellTone(monthlyCells.get(`${est.estate}:${m}`), est.pattern),
                      activeMonthlyInspector?.estate === est.estate && activeMonthlyInspector?.month === m ? 'ring-2 ring-slate-900 ring-offset-1' : '',
                    ]"
                    :title="`${est.shortName} · ${GULPA_FULL_MONTHS[m - 1]} (Klik: inspeksi · Klik ganda: Detak Harian)`"
                    @click="inspectedMonthCell = { estate: est.estate, month: m }"
                    @dblclick="emit('diveMonth', m)"
                  >
                    <span class="text-[11px] font-extrabold leading-tight tabular-nums">{{ monthlyCellLines(monthlyCells.get(`${est.estate}:${m}`), est.pattern).main }}</span>
                    <span class="mt-0.5 text-[9.5px] leading-tight opacity-85 tabular-nums">{{ monthlyCellLines(monthlyCells.get(`${est.estate}:${m}`), est.pattern).sub || ' ' }}</span>
                  </button>
                </td>
                <td class="p-0">
                  <div class="rounded-lg bg-slate-100 px-2 py-1.5 text-center">
                    <div class="text-[11px] font-extrabold text-slate-900 tabular-nums">{{ gulpaCompactShort(est.cukai) }}</div>
                    <div
                      class="text-[9.5px] font-bold tabular-nums"
                      :class="est.achievement == null ? 'text-violet-700' : est.achievement >= 100 ? 'text-emerald-700' : 'text-rose-600'"
                    >
                      {{ est.achievement == null ? 'Luar Tgt' : gulpaPercent(est.achievement, 0) }}
                    </div>
                  </div>
                </td>
              </tr>

              <!-- Bottom Marginal Total Row -->
              <tr>
                <td class="sticky left-0 z-10 rounded-lg bg-slate-100 px-2 py-1.5 text-xs font-extrabold text-slate-800">
                  Total Bulanan
                </td>
                <td v-for="m in 12" :key="m" class="p-0">
                  <button
                    type="button"
                    class="w-full rounded-lg bg-slate-100 px-1.5 py-1.5 text-center transition hover:bg-emerald-50 cursor-pointer"
                    :title="`Buka Detak Harian ${GULPA_FULL_MONTHS[m - 1]}`"
                    @click="emit('diveMonth', m)"
                  >
                    <div class="text-[10.5px] font-extrabold text-slate-900 tabular-nums">{{ gulpaCompactShort(monthTotals.get(m)?.cukai ?? 0) }}</div>
                    <div
                      class="text-[9.5px] font-bold tabular-nums"
                      :class="(monthTotals.get(m)?.achievement ?? 0) >= 100 ? 'text-emerald-700' : 'text-rose-600'"
                    >
                      {{ gulpaPercent(monthTotals.get(m)?.achievement ?? null, 0) }}
                    </div>
                  </button>
                </td>
                <td class="p-0">
                  <div class="rounded-lg bg-emerald-950 px-2 py-1.5 text-center text-white">
                    <div class="text-[11px] font-extrabold tabular-nums">{{ gulpaCompactShort(grandMonthlyCukai) }}</div>
                    <div class="text-[9.5px] font-bold text-emerald-300 tabular-nums">{{ gulpaPercent(grandMonthlyAch, 1) }}</div>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Layer 1 Inspector + Direct Dive CTA -->
        <div
          v-if="activeMonthlyInspector"
          class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/90 px-4 py-2.5 text-xs"
        >
          <div class="flex flex-wrap items-center gap-2">
            <span class="rounded-full bg-emerald-100 px-2.5 py-0.5 font-bold text-emerald-800">
              {{ sortedEstates.find(e => e.estate === activeMonthlyInspector?.estate)?.shortName }} · {{ GULPA_FULL_MONTHS[activeMonthlyInspector.month - 1] }}
            </span>
            <span class="font-semibold text-slate-700 tabular-nums">
              Cukai <b>{{ gulpaFormat(activeMonthlyInspector.cukai, 0) }} Kg</b> ·
              RKAP <b>{{ activeMonthlyInspector.rkap > 0 ? `${gulpaFormat(activeMonthlyInspector.rkap, 0)} Kg` : '—' }}</b> ·
              Petani <b>{{ gulpaFormat(activeMonthlyInspector.petani, 0) }} Kg</b> ·
              HOK <b>{{ gulpaFormat(activeMonthlyInspector.penderes, 0) }}</b> ·
              Yield <b>{{ gulpaFormat(activeMonthlyInspector.yieldPerTree, 3) }} Kg/ph</b>
            </span>
          </div>
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded-lg bg-[#279947] px-3 py-1.5 text-[11px] font-bold text-white shadow-2xs transition hover:bg-[#1f803b] cursor-pointer"
            @click="emit('diveMonth', activeMonthlyInspector.month)"
          >
            <span>Buka Detak Harian {{ GULPA_MONTHS[activeMonthlyInspector.month - 1] }}</span>
            <HugeiconsIcon :icon="ArrowRight01Icon" :size="14" />
          </button>
        </div>
      </div>

      <!-- LAYER 2: Daily Detak LHP Matrix (7 Estates x 1..displayDays) -->
      <div
        v-else
        key="layer-daily"
        class="space-y-3 rounded-xl border border-emerald-200/80 bg-emerald-50/20 p-3"
      >
        <div class="overflow-x-auto pb-1">
          <table class="w-full min-w-[880px] border-separate border-spacing-[3px]">
            <thead>
              <tr>
                <th class="sticky left-0 z-10 bg-[#f6fbf8] px-2 py-1 text-left text-[10.5px] font-bold uppercase tracking-wider text-slate-600">
                  Kebun
                </th>
                <th v-for="d in dailyDays" :key="d" class="px-0.5 py-1 text-center text-[10px] font-bold text-slate-500 tabular-nums">
                  {{ d }}
                </th>
                <th class="rounded-md bg-white px-2 py-1 text-center text-[10.5px] font-bold text-slate-700 shadow-2xs">
                  Total {{ GULPA_MONTHS[activeMonth - 1] }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="est in sortedEstates"
                :key="est.estate"
                :class="selectedEstate && selectedEstate !== est.estate ? 'opacity-35 transition-opacity' : 'transition-opacity'"
              >
                <td class="sticky left-0 z-10 bg-[#f6fbf8] pr-2 text-[11.5px] font-bold text-slate-800 whitespace-nowrap">
                  <button
                    type="button"
                    class="flex items-center gap-1 text-left hover:text-emerald-700 cursor-pointer"
                    @click="emit('selectEstate', est.estate)"
                  >
                    <span>{{ est.shortName }}</span>
                    <span class="text-[9.5px] font-medium text-slate-400">({{ est.pattern === 'Berkala' ? 'Bkl' : 'Hr' }})</span>
                  </button>
                </td>
                <td v-for="d in dailyDays" :key="d" class="p-0">
                  <button
                    type="button"
                    class="flex min-w-[30px] w-full flex-col items-center justify-center rounded-md px-0.5 py-1 text-center transition-transform hover:scale-110 cursor-pointer"
                    :class="[
                      dailyCellTone(dailyCells.get(`${est.estate}:${d}`)),
                      activeDailyInspector?.estate === est.estate && activeDailyInspector?.day === d ? 'ring-2 ring-slate-900 ring-offset-1' : '',
                    ]"
                    :title="`${est.shortName} · Tgl ${d} ${GULPA_MONTHS[activeMonth - 1]}`"
                    @click="inspectedDayCell = { estate: est.estate, day: d }"
                  >
                    <span class="text-[10px] font-extrabold leading-none tabular-nums">{{ dailyCellLines(dailyCells.get(`${est.estate}:${d}`)).main }}</span>
                    <span class="mt-0.5 text-[8.5px] leading-none opacity-80 tabular-nums">{{ dailyCellLines(dailyCells.get(`${est.estate}:${d}`)).sub || ' ' }}</span>
                  </button>
                </td>
                <td class="p-0">
                  <div class="rounded-md bg-white px-2 py-1 text-center shadow-2xs">
                    <div class="text-[10.5px] font-extrabold text-slate-900 tabular-nums">
                      {{ gulpaCompactShort(dailyMetric === 'petani' ? (dailyRowTotals.get(est.estate)?.petani ?? 0) : (dailyRowTotals.get(est.estate)?.cukai ?? 0)) }}
                    </div>
                    <div class="text-[9px] font-semibold text-slate-500 tabular-nums">{{ dailyRowTotals.get(est.estate)?.activeDays ?? 0 }} hr</div>
                  </div>
                </td>
              </tr>

              <!-- Daily Bottom Marginal Total -->
              <tr>
                <td class="sticky left-0 z-10 rounded-md bg-white px-2 py-1 text-[11px] font-extrabold text-slate-800">
                  Total Harian
                </td>
                <td v-for="d in dailyDays" :key="d" class="p-0">
                  <div class="rounded-md bg-white/90 px-0.5 py-1 text-center text-[9px] font-extrabold text-slate-700 tabular-nums">
                    {{ gulpaCompactShort(dailyMetric === 'petani' ? (dailyColTotals.get(d)?.petani ?? 0) : (dailyColTotals.get(d)?.cukai ?? 0)) }}
                  </div>
                </td>
                <td class="p-0">
                  <div class="rounded-md bg-emerald-950 px-2 py-1 text-center text-[10.5px] font-extrabold text-emerald-100 tabular-nums">
                    {{ gulpaCompactShort(dailyMetric === 'petani' ? grandDailyPetani : grandDailyCukai) }}
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Layer 2 Daily Cell Inspector -->
        <div
          v-if="activeDailyInspector"
          class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-4 py-2.5 text-xs"
        >
          <div class="flex flex-wrap items-center gap-2">
            <span
              class="rounded-full px-2.5 py-0.5 font-bold"
              :class="activeDailyInspector.status === 'missing'
                ? 'bg-rose-100 text-rose-800'
                : activeDailyInspector.status === 'low'
                  ? 'bg-amber-100 text-amber-900'
                  : activeDailyInspector.status === 'periodic'
                    ? 'bg-sky-100 text-sky-800'
                    : 'bg-emerald-100 text-emerald-800'"
            >
              {{ sortedEstates.find(e => e.estate === activeDailyInspector?.estate)?.shortName }} · {{ activeDailyInspector.day }} {{ GULPA_MONTHS[activeMonth - 1] }} {{ reportingYear }}
            </span>
            <span class="font-semibold text-slate-700">
              {{
                activeDailyInspector.note
                  ? `Catatan: ${activeDailyInspector.note}`
                  : activeDailyInspector.status === 'missing'
                    ? 'Tidak ada laporan di akhir bulan (putus lapor)'
                    : activeDailyInspector.status === 'periodic'
                      ? 'Setoran berkala / akumulasi'
                      : activeDailyInspector.status === 'compliant'
                        ? 'Memenuhi standar cukai ≥ 0,15 Kg/ph'
                        : activeDailyInspector.status === 'zero'
                          ? 'Tidak ada setoran pada tanggal ini'
                          : 'Di bawah standar cukai 0,15 Kg/ph'
              }}
            </span>
          </div>
          <div class="flex flex-wrap items-center gap-3 text-slate-600 tabular-nums">
            <span>Penderes: <b class="text-slate-900">{{ gulpaFormat(activeDailyInspector.penderes, 0) }} org</b></span>
            <span>Pohon: <b class="text-slate-900">{{ gulpaFormat(activeDailyInspector.pohon, 0) }} ph</b></span>
            <span>Cukai: <b class="text-emerald-700">{{ gulpaFormat(activeDailyInspector.cukai, 1) }} Kg</b></span>
            <span>Petani: <b class="text-amber-700">{{ gulpaFormat(activeDailyInspector.petani, 1) }} Kg</b></span>
            <span>Yield: <b class="text-slate-900">{{ gulpaFormat(activeDailyInspector.yieldPerTree, 3) }} Kg/ph</b></span>
          </div>
        </div>
      </div>
    </Transition>

    <!-- Compact Color Legend -->
    <div class="flex flex-wrap items-center gap-1.5 text-[10.5px] font-semibold text-slate-500">
      <span class="rounded-full bg-[#279947] px-2 py-0.5 text-white">≥ 100% / ≥ 0,15</span>
      <span class="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-900">85–99% / 0,13–0,14</span>
      <span class="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">65–84% / &lt; 0,13</span>
      <span class="rounded-full bg-rose-100 px-2 py-0.5 text-rose-900">&lt; 45% / Putus Lapor</span>
      <span class="rounded-full bg-violet-100 px-2 py-0.5 text-violet-900">Di luar target</span>
      <span class="rounded-full bg-sky-600 px-2 py-0.5 text-white">Setor Berkala</span>
    </div>
  </div>
</template>

<style scoped>
.layer-fade-enter-active,
.layer-fade-leave-active {
  transition: opacity 180ms ease, transform 180ms ease;
}
.layer-fade-enter-from {
  opacity: 0;
  transform: translateY(6px);
}
.layer-fade-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
</style>
