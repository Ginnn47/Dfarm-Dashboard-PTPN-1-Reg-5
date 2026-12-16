<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, toRaw, watch } from 'vue'
import VChart from 'vue-echarts'
import { useState } from '#imports'
import { HugeiconsIcon } from '@hugeicons/vue'
import { PieChart02Icon } from '@hugeicons/core-free-icons'
import FncSummaryEstateTrend from './FncSummaryEstateTrend.vue'
import type { FinanceCashCostData, FinanceCommodity, FinancePeriodMeta, FinanceSummaryResponse } from '../../../../shared/api/finance.ts'
import {
  buildContributionModel, contributionSegments, preferredSubset,
  regionalReconciliation, ESTATE_SEEDS, type ContributionColorRegistry, type ContributionMode, type ContributionSubset,
} from '~/utils/financeContributionDonut'
import { estateVarianceFavorability, estateVariancePercent, formatSignedVariancePercent } from '~/utils/financeEstateTrend'
import { formatPercent, formatRupiahCompact, formatRupiahFull } from '~/utils/formatters'
import { financeRangeLabel } from '~/utils/financeRangeLabel'

const props = defineProps<{
  revenue: FinanceSummaryResponse | null
  revenueError?: string | null
  meta?: FinancePeriodMeta
  costData?: FinanceCashCostData | null
  costError?: string | null
}>()

// Nuxt state survives the parent's loading unmount while a new month is fetched.
const mode = useState<ContributionMode>('finance-donut-mode', () => 'cost')
const level = useState<'commodity' | 'estate'>('finance-donut-level', () => 'commodity')
const selectedCommodityId = useState<FinanceCommodity | null>('finance-donut-commodity', () => null)
const selectedEstateId = useState<string | null>('finance-donut-estate', () => null)
const previewCommodityId = ref<FinanceCommodity | null>(null)
const previewEstateId = ref<string | null>(null)
const subset = useState<ContributionSubset>('finance-donut-subset', () => 'positive')
const colorRegistry = useState<ContributionColorRegistry>('finance-donut-colors', () => ({}))
const reducedMotion = ref(false)
const profileListRef = ref<HTMLElement | null>(null)
const isProfileListDragging = ref(false)
let lastProfilePointerY = 0
let motionQuery: MediaQueryList | null = null
const onMotionChange = (event: MediaQueryListEvent) => { reducedMotion.value = event.matches }

onMounted(() => {
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  reducedMotion.value = motionQuery.matches
  motionQuery.addEventListener('change', onMotionChange)
})
onUnmounted(() => motionQuery?.removeEventListener('change', onMotionChange))

const activePeriod = computed(() => mode.value === 'profit' ? props.revenue?.meta.reportingPeriod : props.meta)
const periodLabel = computed(() => mode.value === 'profit' && !activePeriod.value
  ? 'Januari–Juli'
  : financeRangeLabel(activePeriod.value))
const model = computed(() => buildContributionModel(
  mode.value, props.revenue?.data.payload ?? null, props.costData, props.meta?.selectedCommodity ?? 'all',
  activePeriod.value ? !activePeriod.value.completeness.unavailableMonths.includes(activePeriod.value.month) : false,
  toRaw(colorRegistry.value),
))
const selectedCommodity = computed(() => model.value.commodities.find((item) => item.id === selectedCommodityId.value) ?? null)
const profileCommodity = computed(() => model.value.commodities.find((item) => item.id === previewCommodityId.value) ?? selectedCommodity.value)
const selectedEstate = computed(() => selectedCommodity.value?.estates.find((item) => item.id === selectedEstateId.value) ?? null)
const profileEstate = computed(() => {
  const commodity = profileCommodity.value
  if (!commodity) return null
  const estateId = previewEstateId.value ?? (commodity.id === selectedCommodityId.value ? selectedEstateId.value : null)
  return commodity.estates.find((item) => item.id === estateId) ?? null
})
const viewState = computed(() => level.value === 'estate' ? 'estate' : selectedCommodity.value ? 'commodity' : 'regional')
const segments = computed(() => contributionSegments(model.value, level.value === 'estate' ? selectedCommodityId.value : null, subset.value))
const spotlightSegmentId = computed(() => {
  const id = level.value === 'estate' ? selectedEstateId.value : selectedCommodityId.value
  return segments.value.some((segment) => segment.id === id) ? id : null
})
const title = computed(() => mode.value === 'profit' ? 'Kontribusi Laba Kotor' : 'Kontribusi Cash Cost Produksi')
const subtitle = computed(() => mode.value === 'profit' ? `Gross Profit REAL ${periodLabel.value} — EVA` : `Total Cash Cost REAL ${periodLabel.value} — LM 13`)
const negativeTerm = computed(() => mode.value === 'profit' ? 'rugi' : 'penyesuaian negatif')
const centerTotal = computed(() => level.value === 'estate' ? selectedCommodity.value?.real ?? null : model.value.netTotal)
const centerName = computed(() => level.value === 'estate' ? selectedCommodity.value?.name ?? 'Komoditas' : 'Regional')
const subsetLabel = computed(() => subset.value === 'negative'
  ? mode.value === 'profit' ? 'Komposisi rugi' : 'Penyesuaian negatif'
  : mode.value === 'profit' ? 'Komposisi laba positif' : 'Komposisi biaya positif')
const showSubsetToggle = computed(() => level.value === 'estate' && !!selectedCommodity.value
  && selectedCommodity.value.estatePositiveTotal > 0 && selectedCommodity.value.estateNegativeMagnitude > 0)

interface TableRow {
  id: string
  name: string
  real: number | null
  rkap: number | null
  achievementPercent: number | null
  color: string
  share: number | null
  shareKind: 'positive' | 'negative' | 'none'
  isAdjustment: boolean
  commodityId: FinanceCommodity
  estateId: string | null
}
const rows = computed<TableRow[]>(() => {
  if (level.value === 'commodity') return model.value.commodities.map((item) => ({
    id: item.id, name: item.name, real: item.real, rkap: item.rkap,
    achievementPercent: item.achievementPercent, color: item.color,
    share: item.real !== null && item.real < 0 ? item.negativeShare : item.positiveShare,
    shareKind: item.real === null || item.real === 0 ? 'none' : item.real < 0 ? 'negative' : 'positive',
    isAdjustment: false, commodityId: item.id, estateId: null,
  }))
  return selectedCommodity.value?.estates.map((item) => ({
    id: item.id, name: item.name, real: item.real, rkap: item.rkap,
    achievementPercent: item.achievementPercent, color: item.color,
    share: item.real !== null && item.real < 0 ? item.negativeShare : item.positiveShare,
    shareKind: item.real === null || item.real === 0 ? 'none' : item.real < 0 ? 'negative' : 'positive',
    isAdjustment: item.isAdjustment, commodityId: selectedCommodity.value!.id, estateId: item.id,
  })) ?? []
})
const hasRkap = computed(() => rows.value.some((row) => row.rkap !== null && row.achievementPercent !== null))
const validCommodities = computed(() => model.value.commodities.filter((item) => item.real !== null && Number.isFinite(item.real)))
const positiveCommodities = computed(() => validCommodities.value.filter((item) => item.real! > 0))
const negativeCommodities = computed(() => validCommodities.value.filter((item) => item.real! < 0))
const validEstates = computed(() => profileCommodity.value?.estates.filter((item) => item.real !== null && Number.isFinite(item.real)) ?? [])
const validEstateRecords = computed(() => validEstates.value.filter((item) => !item.isAdjustment))
const selectedEstateStatus = computed(() => {
  if (!profileEstate.value || profileEstate.value.real === null) return 'Data belum tersedia'
  if (profileEstate.value.real < 0) return mode.value === 'profit' ? 'Rugi' : 'Penyesuaian biaya negatif'
  if (profileEstate.value.real > 0) return mode.value === 'profit' ? 'Laba positif' : 'Biaya positif'
  return 'Nol'
})
const profileColor = computed(() => profileCommodity.value?.color ?? '#F88F58')
const profileName = computed(() => profileEstate.value?.name ?? profileCommodity.value?.name ?? 'Regional')
const profileReal = computed(() => profileEstate.value
  ? profileEstate.value.real : profileCommodity.value?.real ?? model.value.netTotal)
const profileShare = computed(() => profileCommodity.value
    ? profileCommodity.value.real !== null && profileCommodity.value.real < 0
      ? profileCommodity.value.negativeShare : profileCommodity.value.positiveShare
    : null)
const profileStatus = computed(() => profileEstate.value ? selectedEstateStatus.value
  : profileCommodity.value?.real === null ? 'Data belum tersedia'
  : profileCommodity.value?.real !== undefined && profileCommodity.value.real < 0
    ? mode.value === 'profit' ? 'Rugi' : 'Penyesuaian negatif'
    : profileCommodity.value?.real === 0 ? 'Nol' : 'Positif')
const estateVariance = computed(() => profileEstate.value
  ? mode.value === 'profit' && profileEstate.value.rkapStatus !== 'complete' ? null
    : estateVariancePercent(profileEstate.value.real, profileEstate.value.rkap) : null)
const estateFavorability = computed(() => profileEstate.value
  ? mode.value === 'profit' && profileEstate.value.rkapStatus !== 'complete' ? 'unavailable'
    : estateVarianceFavorability(profileEstate.value.real, profileEstate.value.rkap, mode.value) : 'unavailable')
const trendRealColor = computed(() => profileCommodity.value ? ESTATE_SEEDS[profileCommodity.value.id][0]! : '#353774')
const trendRkapColor = computed(() => profileCommodity.value
  ? ESTATE_SEEDS[profileCommodity.value.id][profileCommodity.value.id === 'karet' ? 1 : 4]! : '#A1A3D2')
const profileCount = computed(() => validEstateRecords.value.length)
const profileRows = computed(() => profileCommodity.value
  ? [...validEstateRecords.value]
    .sort((a, b) => Math.abs(b.real!) - Math.abs(a.real!))
    .map((item) => ({ id: item.id, name: item.name, color: item.color, real: item.real!,
      share: item.real! < 0 ? item.negativeShare : item.positiveShare,
      negative: item.real! < 0, rkap: item.rkap,
    }))
  : [...validCommodities.value]
    .sort((a, b) => Math.abs(b.real!) - Math.abs(a.real!))
    .map((item) => ({ id: item.id, name: item.name, color: item.color, real: item.real!,
      share: item.real! < 0 ? item.negativeShare : item.positiveShare,
      negative: item.real! < 0, rkap: item.rkap,
    })))
const emptyMessage = computed(() => {
  if (mode.value === 'profit' && !props.revenue) {
    return props.revenueError ? 'Data Revenue Januari–Juli gagal dimuat.' : 'Memuat data Revenue Januari–Juli…'
  }
  if (mode.value === 'cost' && props.costError) return props.costError
  if (model.value.state === 'unavailable') return `${model.value.metricName} REAL belum tersedia untuk ${periodLabel.value}.`
  if (level.value === 'estate' && !selectedCommodity.value) return 'Rincian komoditas belum tersedia.'
  if (level.value === 'estate') return `Tidak ada ${subset.value === 'negative' ? negativeTerm.value : 'kontribusi positif'} yang dapat digambar untuk komoditas ini.`
  return `Tidak ada kontribusi positif yang dapat digambar untuk ${periodLabel.value}. Nilai bertanda tetap tersedia dalam tabel.`
})

watch(mode, () => backToRegional())
watch(model, (next) => {
  if (mode.value === 'cost' && !props.costData) return
  const commodity = next.commodities.find((item) => item.id === selectedCommodityId.value)
  if (selectedCommodityId.value && !commodity) { backToRegional(); return }
  if (level.value !== 'estate' || !commodity) return
  if (selectedEstateId.value && !commodity.estates.some((item) => item.id === selectedEstateId.value)) {
    selectedEstateId.value = null
    level.value = 'commodity'
    return
  }
  if (subset.value === 'negative' && commodity.estateNegativeMagnitude === 0 && commodity.estatePositiveTotal > 0) subset.value = 'positive'
  if (subset.value === 'positive' && commodity.estatePositiveTotal === 0 && commodity.estateNegativeMagnitude > 0) subset.value = 'negative'
}, { immediate: true })

function backToRegional() {
  clearPreview()
  level.value = 'commodity'
  selectedCommodityId.value = null
  selectedEstateId.value = null
  subset.value = 'positive'
}
function selectCommodity(id: FinanceCommodity) {
  const commodity = model.value.commodities.find((item) => item.id === id)
  if (!commodity) return
  selectedCommodityId.value = id
  selectedEstateId.value = null
  subset.value = preferredSubset(commodity)
  level.value = 'commodity'
}
function selectRow(row: TableRow) {
  if (row.estateId) selectEstate(row.estateId)
  else selectCommodity(row.commodityId)
}
function previewRow(row: TableRow) {
  previewCommodityId.value = row.commodityId
  previewEstateId.value = row.estateId
}
function isRowSelected(row: TableRow): boolean {
  return row.estateId ? row.id === selectedEstateId.value : row.id === selectedCommodityId.value
}
function isRowPreviewed(row: TableRow): boolean {
  return row.estateId ? row.id === previewEstateId.value
    : row.commodityId === previewCommodityId.value && previewEstateId.value === null
}
function clearPreview() {
  previewCommodityId.value = null
  previewEstateId.value = null
}
function onProfilePointerDown(event: PointerEvent) {
  const list = profileListRef.value
  if (event.pointerType === 'touch' || !list || list.scrollHeight <= list.clientHeight) return
  isProfileListDragging.value = true
  lastProfilePointerY = event.clientY
  try { list.setPointerCapture(event.pointerId) }
  catch { isProfileListDragging.value = false }
}
function onProfilePointerMove(event: PointerEvent) {
  if (!isProfileListDragging.value || !profileListRef.value) return
  event.preventDefault()
  profileListRef.value.scrollTop += lastProfilePointerY - event.clientY
  lastProfilePointerY = event.clientY
}
function onProfilePointerUp(event: PointerEvent) {
  isProfileListDragging.value = false
  const list = profileListRef.value
  if (list?.hasPointerCapture(event.pointerId)) list.releasePointerCapture(event.pointerId)
}
function openEstateDetail() {
  const commodity = selectedCommodity.value
  if (!commodity) return
  const preferred = preferredSubset(commodity)
  subset.value = preferred
  const candidates = [...commodity.estates]
    .filter((estate) => estate.real !== null && (preferred === 'positive' ? estate.real > 0 : estate.real < 0))
    .sort((a, b) => Math.abs(b.real!) - Math.abs(a.real!))
  const first = candidates.find((estate) => estate.monthlyTrend.some((point) => point.real !== null || point.rkap !== null))
    ?? candidates[0] ?? commodity.estates.find((estate) => estate.real !== null)
  selectedEstateId.value = first?.id ?? null
  level.value = 'estate'
}
function setPresentationMode(index: 0 | 1) {
  mode.value = index === 0 ? 'profit' : 'cost'
}
function setPresentationDetail(index: number | null) {
  if (!index) return backToRegional()
  const commodity = [...validCommodities.value]
    .filter(item => item.estates.some(estate => estate.real !== null))
    .sort((first, second) => Math.abs(second.real!) - Math.abs(first.real!))[0]
  if (!commodity) return
  selectCommodity(commodity.id)
  if (index === 2) openEstateDetail()
}
defineExpose({ setPresentationMode, setPresentationDetail })
function selectEstate(id: string) {
  const estate = selectedCommodity.value?.estates.find((item) => item.id === id)
  if (!estate) return
  selectedEstateId.value = id
  if (estate.real !== null && estate.real !== 0) subset.value = estate.real < 0 ? 'negative' : 'positive'
}
function changeSubset(next: ContributionSubset) {
  subset.value = next
  if (selectedEstate.value?.real !== null && selectedEstate.value
    && (next === 'positive' ? selectedEstate.value.real! < 0 : selectedEstate.value.real! > 0)) {
    const candidates = [...(selectedCommodity.value?.estates ?? [])]
      .filter((estate) => estate.real !== null && (next === 'positive' ? estate.real > 0 : estate.real < 0))
      .sort((a, b) => Math.abs(b.real!) - Math.abs(a.real!))
    selectedEstateId.value = (candidates.find((estate) => estate.monthlyTrend.some((point) => point.real !== null || point.rkap !== null)) ?? candidates[0])?.id ?? null
  }
}
function handleChartClick(params: { data?: unknown }) {
  const data = params.data
  if (!data || typeof data !== 'object' || !('commodityId' in data) || typeof data.commodityId !== 'string') return
  const commodity = model.value.commodities.find((item) => item.id === data.commodityId)
  if (!commodity) return
  if (level.value === 'commodity') {
    selectCommodity(commodity.id)
    if (commodity.estates.some(estate => estate.real !== null)) openEstateDetail()
  }
  else if ('estateId' in data && typeof data.estateId === 'string') selectEstate(data.estateId)
}
const option = computed(() => ({
  animation: !reducedMotion.value,
  animationDuration: reducedMotion.value ? 0 : 380,
  animationDurationUpdate: reducedMotion.value ? 0 : 380,
  animationEasingUpdate: 'cubicInOut' as const,
  tooltip: { show: false },
  series: [{
    id: 'finance-contribution-donut', name: model.value.metricName, type: 'pie' as const,
    radius: ['56%', '82%'], center: ['50%', '50%'], stillShowZeroSum: false,
    avoidLabelOverlap: true, label: { show: false }, labelLine: { show: false },
    emphasis: { disabled: true },
    universalTransition: { enabled: !reducedMotion.value, divideShape: 'clone' as const },
    data: segments.value.map((segment) => ({
      ...segment, groupId: segment.commodityId,
      itemStyle: { ...segment.itemStyle,
        opacity: spotlightSegmentId.value && segment.id !== spotlightSegmentId.value ? 0.62 : 1,
        borderWidth: segment.id === spotlightSegmentId.value ? 4 : segment.itemStyle.borderWidth },
    })),
  }],
}))
</script>

<template>
  <section class="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6" aria-labelledby="finance-contribution-title">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div class="flex items-start gap-3">
        <HugeiconsIcon :icon="PieChart02Icon" :size="30" :stroke-width="2" class="shrink-0 text-[#FF6900]" aria-hidden="true" />
        <div>
          <h2 id="finance-contribution-title" class="text-lg font-extrabold tracking-tight text-slate-900">{{ title }}</h2>
          <p class="mt-0.5 text-xs font-semibold text-slate-500">{{ subtitle }}</p>
          <p class="mt-0.5 text-[11px] text-slate-400">REAL · {{ periodLabel }}</p>
        </div>
      </div>
      <div class="finance-segmented inline-flex rounded-xl border border-orange-100 bg-orange-50 p-1 text-[11px] font-bold" role="group" aria-label="Metrik kontribusi">
        <button v-for="choice in (['profit', 'cost'] as const)" :key="choice" type="button"
          class="rounded-lg px-3 py-1.5 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-[var(--finance-accent)]"
          :class="mode === choice ? 'bg-[var(--finance-accent)] text-white shadow-sm' : 'text-slate-600 hover:bg-white/70'"
          :aria-pressed="mode === choice" @click="mode = choice">{{ choice === 'profit' ? 'Revenue' : 'Cost Performance' }}</button>
      </div>
    </div>

    <div class="finance-contribution-grid mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(300px,1.05fr)_minmax(350px,1.05fr)] xl:items-center">
      <div class="min-w-0 self-stretch">
        <h3 class="text-xs font-extrabold text-slate-700">{{ level === 'commodity' ? 'Kontribusi Komoditas' : `Kontribusi Kebun${mode === 'cost' ? ' dan Penyesuaian' : ''} · ${selectedCommodity?.name ?? ''}` }}</h3>
        <Transition name="context-fade" mode="out-in">
          <div data-presentation-rows :key="`${mode}-${level}-${selectedCommodityId ?? 'regional'}`" class="mt-2 max-h-[350px] overflow-auto px-0 py-2">
            <table class="w-full table-fixed text-center text-[11px]">
              <colgroup>
                <col :style="{ width: hasRkap ? '30%' : '36%' }">
                <col :style="{ width: hasRkap ? '34%' : '40%' }">
                <col :style="{ width: hasRkap ? '17%' : '24%' }">
                <col v-if="hasRkap" style="width: 19%">
              </colgroup>
              <thead class="sticky top-0 z-10 border-b border-slate-200 bg-white text-[10px] uppercase tracking-wide text-slate-400">
                <tr><th scope="col" class="break-words px-1 py-2">{{ level === 'commodity' ? 'Komoditas' : mode === 'cost' ? 'Kebun / Alokasi' : 'Kebun' }}</th><th scope="col" class="px-1 py-2">REAL</th><th scope="col" class="px-1 py-2">Porsi</th><th v-if="hasRkap" scope="col" class="break-words px-1 py-2">vs RKAP</th></tr>
              </thead>
              <tbody>
                <tr v-for="row in rows" :key="row.id" class="finance-contribution-row cursor-pointer border-b border-slate-100"
                  @mouseenter="previewRow(row)" @mouseleave="clearPreview" @click="selectRow(row)"
                  :class="[row.real !== null && row.real < 0 ? 'bg-rose-50/70' : '', { 'is-selected': isRowSelected(row), 'is-preview': isRowPreviewed(row) }]"
                  :style="{ '--spotlight-color': row.color }">
                  <th scope="row" class="px-1 py-2 font-semibold text-slate-700">
                    <button type="button" class="flex w-full flex-col items-center justify-center gap-1 rounded text-center focus-visible:outline-2 focus-visible:outline-orange-500"
                      :aria-label="`${row.estateId ? 'Pilih kebun' : 'Lihat kebun komoditas'} ${row.name}`"
                      :aria-pressed="isRowSelected(row)"
                      @focus="previewRow(row)" @blur="clearPreview">
                      <span class="min-w-0 break-words">{{ row.name }}<span v-if="row.isAdjustment" class="block text-[10px] font-normal text-slate-500">Alokasi khusus</span></span>
                      <span class="block h-0.5 w-8 shrink-0 rounded-full" :style="{ backgroundColor: row.color }" aria-hidden="true" />
                    </button>
                  </th>
                  <td class="break-words px-1 py-2 text-center font-bold tabular-nums" :class="row.real !== null && row.real < 0 ? 'text-rose-700' : 'text-slate-800'">{{ formatRupiahCompact(row.real) }}</td>
                  <td class="break-words px-1 py-2 text-center tabular-nums text-slate-600"><span>{{ formatPercent(row.share) }}</span><span v-if="row.shareKind === 'negative'" class="block text-[9px] text-rose-700">{{ negativeTerm }}</span><span v-else-if="row.shareKind === 'positive'" class="block text-[9px] text-slate-400">positif</span></td>
                  <td v-if="hasRkap" class="break-words px-1 py-2 text-center tabular-nums text-slate-600">{{ row.rkap === null ? '—' : formatPercent(row.achievementPercent) }}</td>
                </tr>
              </tbody>
            </table>
            <p v-if="!rows.length" class="py-6 text-center text-xs text-slate-500">Rincian belum tersedia.</p>
          </div>
        </Transition>
      </div>

      <div class="min-w-0 text-center">
        <nav class="mb-1 flex min-h-5 items-center justify-center gap-1 text-[11px] font-semibold" aria-label="Tingkat kontribusi">
          <button type="button" class="rounded px-1 text-orange-700 hover:underline focus-visible:outline-2 focus-visible:outline-orange-500"
            :disabled="viewState === 'regional'" @click="backToRegional">Regional</button>
          <template v-if="selectedCommodity"><span class="text-slate-400">/</span><span class="text-slate-700">{{ selectedCommodity.name }}</span></template>
          <span v-else tabindex="0" class="ml-1 rounded-full px-1 text-slate-400 focus-visible:outline-2 focus-visible:outline-orange-500"
            :title="regionalReconciliation(model, periodLabel)" :aria-label="regionalReconciliation(model, periodLabel)">ⓘ</span>
        </nav>
        <div class="finance-contribution-chart relative mx-auto size-[290px] max-w-full min-w-0 sm:size-[330px] xl:size-[350px]"
          role="img" :aria-label="`Donut ${model.metricName}, ${centerName}, total bersih ${formatRupiahFull(centerTotal)}. Rincian tersedia pada tabel.`">
          <VChart :option="option" autoresize class="size-full" @click="handleChartClick" />
          <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span class="max-w-[108px] text-[10px] font-bold leading-tight text-slate-600">{{ centerName }}</span>
            <span class="mt-0.5 max-w-[108px] text-[9px] leading-tight text-slate-500">{{ model.metricName }} REAL</span>
            <strong class="mt-1 max-w-[116px] text-balance text-sm font-extrabold leading-tight tabular-nums" :class="centerTotal !== null && centerTotal < 0 ? 'text-rose-700' : 'text-slate-900'"
              :title="level === 'commodity' ? regionalReconciliation(model, periodLabel) : formatRupiahFull(centerTotal)">{{ formatRupiahCompact(centerTotal) }}</strong>
            <span class="mt-1 text-[9px] font-semibold text-slate-500">Bersih · {{ activePeriod?.monthName ?? (mode === 'profit' ? 'Juli' : 'Periode aktif') }}</span>
          </div>
        </div>
        <p v-if="segments.length" class="mt-0.5 text-[11px] font-semibold text-slate-600">{{ level === 'commodity' ? 'Komposisi kontribusi positif' : subsetLabel }}</p>
        <p v-else class="mx-auto mt-1 max-w-[310px] text-xs leading-5 text-slate-600" role="status">{{ emptyMessage }}</p>
        <div v-if="showSubsetToggle" class="finance-segmented mt-2 inline-flex rounded-xl border border-orange-100 bg-orange-50 p-1 text-[10px] font-bold" role="group" aria-label="Jenis kontribusi kebun">
          <button v-for="choice in (['positive', 'negative'] as const)" :key="choice" type="button"
            class="rounded-lg px-3 py-1.5 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-[var(--finance-accent)]"
            :class="subset === choice ? 'bg-[var(--finance-accent)] text-white shadow-sm' : 'text-slate-600 hover:bg-white/70'"
            :aria-pressed="subset === choice" @click="changeSubset(choice)">{{ choice === 'positive' ? 'Positif' : mode === 'profit' ? 'Rugi' : 'Koreksi negatif' }}</button>
        </div>
      </div>

      <aside class="finance-contribution-profile h-[480px] min-w-0 self-stretch overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-label="Profil kontribusi">
        <div data-presentation-rows class="finance-profile-scroll h-full overflow-y-auto">
          <template v-if="profileCommodity">
            <div class="finance-profile-hero px-4 pb-9 pt-5 text-white" :class="profileEstate ? 'text-center' : ''"
              :style="{ background: `radial-gradient(circle 105px at 50% 43%, rgb(255 255 255 / 0.25), transparent 100%), linear-gradient(135deg, ${profileColor}, color-mix(in srgb, ${profileColor} 66%, #302520))` }">
              <p class="text-[10px] font-bold uppercase tracking-[0.17em] text-white/85">{{ profileEstate ? profileEstate.isAdjustment ? 'Profil Penyesuaian' : 'Profil Kebun' : 'Profil Komoditas' }}</p>
              <h3 class="mt-1 text-balance text-lg font-extrabold leading-tight">{{ profileName }}</h3>
              <p v-if="profileEstate" class="mt-1 text-[11px] font-medium text-white/90">{{ profileCommodity.name }} · {{ periodLabel }}</p>
              <button v-else-if="viewState === 'commodity' && selectedCommodityId === profileCommodity.id" type="button"
                class="mt-1 rounded text-left text-[11px] font-bold text-white underline decoration-white/60 underline-offset-4 hover:decoration-white focus-visible:outline-2 focus-visible:outline-white"
                @click="openEstateDetail">Lihat detail ›</button>
              <p v-else class="mt-1 text-[11px] font-medium text-white/90">{{ periodLabel }}</p>
            </div>
            <div class="relative -mt-5 mx-3 rounded-xl border border-slate-100 bg-white p-3 shadow-sm">
              <dl class="grid grid-cols-3 divide-x divide-slate-100 text-center">
                <div class="min-w-0 px-1"><dt class="text-[10px] font-bold uppercase tracking-wide text-slate-400">REAL</dt>
                  <dd class="mt-1 break-words text-[11px] font-extrabold tabular-nums leading-tight" :class="profileReal !== null && profileReal < 0 ? 'text-rose-700' : 'text-slate-800'"
                    :title="formatRupiahFull(profileReal)">{{ formatRupiahCompact(profileReal) }}</dd></div>
                <div v-if="profileEstate" class="min-w-0 px-1"><dt class="text-[10px] font-bold uppercase tracking-wide text-slate-400">RKAP</dt>
                  <dd class="mt-1 break-words text-[11px] font-extrabold tabular-nums leading-tight text-slate-800" :title="formatRupiahFull(profileEstate.rkap)">{{ formatRupiahCompact(profileEstate.rkap) }}</dd></div>
                <div v-else class="min-w-0 px-1"><dt class="text-[10px] font-bold uppercase tracking-wide text-slate-400">Porsi</dt>
                  <dd class="mt-1 text-sm font-extrabold tabular-nums text-slate-800">{{ formatPercent(profileShare) }}</dd></div>
                <div v-if="profileEstate" class="min-w-0 px-1"><dt class="sr-only">Variance</dt>
                  <dd class="mt-1 text-sm font-extrabold tabular-nums" :class="estateFavorability === 'favorable' ? 'text-emerald-700' : estateFavorability === 'unfavorable' ? 'text-rose-700' : 'text-slate-500'">{{ formatSignedVariancePercent(estateVariance) }}</dd></div>
                <div v-else class="min-w-0 px-1"><dt class="text-[10px] font-bold uppercase tracking-wide text-slate-400">Status</dt>
                  <dd class="mt-1 text-[11px] font-bold leading-tight" :class="profileReal !== null && profileReal < 0 ? 'text-rose-700' : 'text-slate-700'">{{ profileStatus }}</dd></div>
              </dl>
              <p v-if="!profileEstate" class="mt-2 text-center text-[10px] leading-tight text-slate-400">Porsi {{ profileCommodity.real !== null && profileCommodity.real < 0 ? negativeTerm : 'kontribusi positif' }}</p>
            </div>
            <div v-if="!profileEstate" class="px-4 pt-3">
              <div class="flex items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold" :style="{ backgroundColor: `color-mix(in srgb, ${profileColor} 13%, white)`, color: `color-mix(in srgb, ${profileColor} 73%, #202020)` }">
                <span>Jumlah Kebun</span><strong class="tabular-nums">{{ profileCount }}</strong>
              </div>
            </div>
            <div v-else class="px-4 pb-4 pt-4">
              <p v-if="profileEstate.rkap === null" class="mb-3 text-[10px] text-amber-700">RKAP pada rentang ini belum tersedia; variance KPI tidak dihitung.</p>
              <p v-else-if="mode === 'profit' && profileEstate.rkapStatus === 'partial'" class="mb-3 text-[10px] text-amber-700">
                RKAP parsial pada rentang ini; variance tidak dihitung.
              </p>
              <FncSummaryEstateTrend :points="profileEstate.monthlyTrend" :cutoff="activePeriod?.month ?? 10"
                :year="activePeriod?.year ?? 2026" :real-color="trendRealColor" :rkap-color="trendRkapColor" />
            </div>
          </template>
          <div v-else>
            <div class="finance-profile-hero px-4 pb-9 pt-5 text-white" style="background: radial-gradient(circle 105px at 50% 43%, rgb(255 255 255 / 0.25), transparent 100%), linear-gradient(135deg, #fb923c, #c2410c)">
              <p class="text-[10px] font-bold uppercase tracking-[0.17em] text-white/85">Ringkasan Kontribusi</p>
              <h3 class="mt-1 text-lg font-extrabold">Regional</h3>
              <p class="mt-1 text-[11px] font-medium text-white/90">{{ periodLabel }}</p>
            </div>
            <div class="relative -mt-5 mx-3 rounded-xl border border-slate-100 bg-white p-3 shadow-sm">
              <dl class="grid grid-cols-3 divide-x divide-slate-100 text-center">
                <div class="min-w-0 px-1"><dt class="text-[10px] font-bold uppercase tracking-wide text-slate-400">REAL</dt>
                  <dd class="mt-1 break-words text-[11px] font-extrabold tabular-nums text-slate-800" :title="formatRupiahFull(model.netTotal)">{{ formatRupiahCompact(model.netTotal) }}</dd></div>
                <div class="min-w-0 px-1"><dt class="text-[10px] font-bold uppercase tracking-wide text-slate-400">Komoditas</dt>
                  <dd class="mt-1 text-sm font-extrabold tabular-nums text-slate-800">{{ validCommodities.length }}</dd></div>
                <div class="min-w-0 px-1"><dt class="text-[10px] font-bold uppercase tracking-wide text-slate-400">Status</dt>
                  <dd class="mt-1 text-[11px] font-bold text-slate-700">{{ model.state === 'unavailable' ? 'Belum ada data' : model.state === 'mismatch' ? 'Perlu cek' : 'Tersedia' }}</dd></div>
              </dl>
            </div>
            <div class="px-4 pt-3 text-[11px]">
              <div class="flex items-center justify-between rounded-lg bg-orange-50 px-3 py-2 font-semibold text-orange-800"><span>Positif / {{ negativeTerm }}</span><strong class="tabular-nums">{{ positiveCommodities.length }} / {{ negativeCommodities.length }}</strong></div>
            </div>
          </div>
          <div v-if="!profileEstate" class="px-4 pb-4 pt-4">
            <div class="flex items-end justify-between gap-2">
              <h4 class="text-[11px] font-extrabold uppercase tracking-wide text-slate-700">{{ profileCommodity ? 'Kontribusi Kebun' : 'Kontribusi Komoditas' }}</h4>
              <span class="text-[10px] text-slate-400">{{ profileRows.length > 3 ? 'Geser untuk lainnya' : `${profileRows.length} tersedia` }}</span>
            </div>
            <p class="mt-1 text-[10px] text-slate-400">Porsi positif dan {{ negativeTerm }} dihitung terpisah.</p>
            <ol :key="`${mode}-${profileCommodity?.id ?? 'regional'}`" ref="profileListRef"
              class="finance-profile-scroll mt-3 h-[150px] space-y-3 overflow-y-auto overscroll-contain pr-1 hover:cursor-grab focus-visible:outline-2 focus-visible:outline-orange-500"
              :class="isProfileListDragging ? 'cursor-grabbing select-none' : ''" tabindex="0"
              aria-label="Daftar persentase kontribusi. Arahkan kursor lalu gulir atau geser untuk melihat baris lain."
              @pointerdown="onProfilePointerDown" @pointermove="onProfilePointerMove"
              @pointerup="onProfilePointerUp" @pointercancel="onProfilePointerUp">
              <li v-for="row in profileRows" :key="row.id" class="min-w-0" :title="`${row.name}: ${formatRupiahFull(row.real)}${row.rkap !== null ? ` · RKAP ${formatRupiahFull(row.rkap)}` : ''}`">
                <div class="flex items-baseline justify-between gap-2 text-[11px]">
                  <span class="min-w-0 truncate font-semibold text-slate-700">{{ row.name }}</span>
                  <span class="shrink-0 font-extrabold tabular-nums" :class="row.negative ? 'text-rose-700' : 'text-slate-700'">{{ formatPercent(row.share) }}</span>
                </div>
                <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div class="h-full rounded-full" :style="{ width: `${Math.min(100, Math.max(0, row.share ?? 0))}%`, backgroundColor: row.color }" /></div>
                <p class="mt-0.5 text-right text-[10px] tabular-nums" :class="row.negative ? 'text-rose-600' : 'text-slate-500'">{{ formatRupiahCompact(row.real) }}{{ row.negative ? ` · ${negativeTerm}` : '' }}</p>
              </li>
              <li v-if="!profileRows.length" class="py-4 text-center text-xs text-slate-500">Rincian belum tersedia.</li>
            </ol>
            <p v-if="profileCommodity && profileCommodity.coverage !== 'complete'" class="mt-2 text-[10px] text-amber-700">Rincian kebun belum sepenuhnya cocok dengan total komoditas.</p>
          </div>
          </div>
      </aside>
    </div>
    <p v-if="model.state === 'partial' || model.state === 'mismatch'" class="mt-3 text-[11px] leading-4 text-amber-700" role="status">{{ model.state === 'mismatch' ? 'Total regional dan komoditas belum cocok.' : model.netTotal === null ? 'Total regional belum lengkap; sebagian komoditas belum tersedia.' : 'Sebagian rincian kebun belum lengkap atau belum cocok.' }} Nilai yang tersedia tetap ditampilkan sesuai API.</p>
    <p v-if="model.sourceWarnings.length" class="mt-2 text-[11px] leading-4 text-amber-700">{{ model.sourceWarnings.join(' ') }}</p>
    <p class="mt-2 text-[10px] text-slate-400">Sumber: {{ model.sourceSheets.join(', ') || 'Belum tersedia' }}. Sudut donut menunjukkan porsi {{ level === 'estate' && subset === 'negative' ? negativeTerm : 'kontribusi positif' }}; nilai tengah tetap bersih bertanda.</p>
  </section>
</template>

<style scoped>
.finance-contribution-row > th, .finance-contribution-row > td { transition: background-color .16s ease, box-shadow .16s ease; }
.finance-contribution-row:hover > th, .finance-contribution-row:hover > td,
.finance-contribution-row.is-preview:not(.is-selected) > th, .finance-contribution-row.is-preview:not(.is-selected) > td {
  background-color: color-mix(in srgb, var(--spotlight-color) 9%, white);
}
.finance-contribution-row.is-selected > th, .finance-contribution-row.is-selected > td {
  background-color: color-mix(in srgb, var(--spotlight-color) 18%, white);
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--spotlight-color) 42%, white),
    inset 0 -1px 0 color-mix(in srgb, var(--spotlight-color) 42%, white);
}
.finance-contribution-row.is-selected > :first-child,
.finance-contribution-row.is-preview > :first-child { border-radius: 8px 0 0 8px; }
.finance-contribution-row.is-selected > :last-child,
.finance-contribution-row.is-preview > :last-child { border-radius: 0 8px 8px 0; }
.finance-profile-scroll { scrollbar-width: none; touch-action: pan-y; }
.finance-profile-hero { background-repeat: no-repeat; background-size: 100% 100%; transition: background-color .22s ease; }
.finance-profile-scroll::-webkit-scrollbar { display: none; }
.context-fade-enter-active, .context-fade-leave-active { transition: opacity .18s ease; }
.context-fade-enter-from, .context-fade-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .finance-contribution-row > th, .finance-contribution-row > td { transition: none; }
  .context-fade-enter-active, .context-fade-leave-active { transition: none; }
}
</style>
