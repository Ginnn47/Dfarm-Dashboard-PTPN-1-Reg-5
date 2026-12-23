<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import VChart from 'vue-echarts'
import type { EChartsOption } from 'echarts'
import { HugeiconsIcon } from '@hugeicons/vue'
import { ImageActualSizeIcon } from '@hugeicons/core-free-icons'
import type { FinanceCashCostData, FinanceCostDetailItem, FinancePeriodMeta } from '../../../../shared/api/finance.ts'
import { formatPercent, formatRupiahCompact, formatRupiahFull } from '~/utils/formatters'
import { financeRangeLabel } from '~/utils/financeRangeLabel'
import { usePresentationMode } from '~/composables/usePresentationMode'
import { computeExploreStepIndex } from '~/utils/presentationChartExplore'

const props = defineProps<{ data?: FinanceCashCostData | null; meta?: FinancePeriodMeta }>()
const presentation = usePresentationMode()
function splitCostItemsByContribution<T extends { real: number | null; code: string }>(items: T[], subtotal: number | null | undefined) {
  const treemapItems: T[] = []
  const smallContributionItems: T[] = []
  for (const item of items) {
    if (item.real === null || !Number.isFinite(item.real) || item.real <= 0) continue
    if (typeof subtotal === 'number' && Number.isFinite(subtotal) && subtotal > 0 && item.real / subtotal * 100 < 3) {
      smallContributionItems.push(item)
    } else {
      treemapItems.push(item)
    }
  }
  return { treemapItems, smallContributionItems }
}
type GroupId = 'plant' | 'processing'
type Focus = GroupId | null
const focus = ref<Focus>(null)
const selectedComponentCode = ref<string | null>(null)
const chart = ref<InstanceType<typeof VChart> | null>(null)
const chartArea = ref<HTMLElement | null>(null)
const reducedMotion = ref(false)
let motionQuery: MediaQueryList | null = null
let frame = 0
let resizeStart = 0
let chartObserver: ResizeObserver | null = null
let disposed = false

interface TileRect { code: string; x: number; y: number; width: number; height: number }
interface TileFontFit { fontSize: number; amountFontSize: number; amountFits: boolean }
const tileRects = ref<TileRect[]>([])
const chartWidth = ref(0)
const fontRevision = ref(0)
const CALLOUT_ROW_HEIGHT = 86
const TILE_FONT = { minName: 10, maxName: 30, minAmount: 10, maxAmount: 23 } as const
const textContext = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')

const palette = {
  plant: { base: '#A62327', children: ['#A62327', '#D95C0F', '#E58B24', '#F0A128', '#F8BE4E', '#B64824'] },
  processing: { base: '#0C5963', children: ['#0C5963', '#256C91', '#16845B', '#70518C', '#32999D', '#304C82'] },
} as const

const groups = computed(() => {
  const hierarchy = props.data?.costHierarchy
  return [
    { id: 'plant' as const, name: 'Biaya Tanaman', subtotal: hierarchy?.plantCost.subtotal, items: hierarchy?.plantCost.items ?? [] },
    { id: 'processing' as const, name: 'Biaya Pengolahan', subtotal: hierarchy?.processingCost.subtotal, items: hierarchy?.processingCost.items ?? [] },
  ]
})
const cashTotal = computed(() => props.data?.costHierarchy.cashCost.real ?? null)
const activeGroup = computed(() => groups.value.find((group) => group.id === focus.value) ?? groups.value[0]!)
const periodLabel = computed(() => financeRangeLabel(props.meta))
const valid = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value)
const positive = (value: number | null | undefined): value is number => valid(value) && value > 0
const share = (numerator: number | null | undefined, denominator: number | null | undefined) =>
  valid(numerator) && positive(denominator) ? numerator / denominator * 100 : null
const comparable = (item: FinanceCostDetailItem | undefined) =>
  Boolean(item && item.status === 'complete' && valid(item.real) && positive(item.rkap))

const reconciliation = computed(() => {
  const plant = groups.value[0]?.subtotal?.real
  const processing = groups.value[1]?.subtotal?.real
  return valid(plant) && valid(processing) && valid(cashTotal.value)
    ? plant + processing - cashTotal.value : null
})
const groupSharesValid = computed(() => reconciliation.value !== null && Math.abs(reconciliation.value) <= 1)
const groupShare = (item: FinanceCostDetailItem | undefined) =>
  groupSharesValid.value ? share(item?.real, cashTotal.value) : null

function groupWidth(id: GroupId): string {
  if (focus.value) return id === focus.value ? '78%' : '22%'
  const plant = groups.value[0]?.subtotal?.real
  const processing = groups.value[1]?.subtotal?.real
  const sum = (positive(plant) ? plant : 0) + (positive(processing) ? processing : 0)
  if (!sum) return '50%'
  const amount = id === 'plant' ? plant : processing
  // Both positive groups retain their exact financial proportion. A zero or
  // unavailable group gets only a narrow navigation footprint.
  if (positive(plant) && positive(processing)) return `${(amount as number) / sum * 100}%`
  return positive(amount) ? '90%' : '10%'
}

const childCoverage = computed(() => {
  const subtotal = activeGroup.value.subtotal?.real
  const items = activeGroup.value.items
  const values = items.filter((item) => valid(item.real)).map((item) => item.real as number)
  const observed = values.reduce((sum, value) => sum + value, 0)
  return {
    difference: valid(subtotal) && values.length === items.length ? observed - subtotal : null,
    observed: values.length,
    expected: items.length,
  }
})
const nonAreaItems = computed(() => activeGroup.value.items.filter((item) => !positive(item.real)))
const contributionSplit = computed(() => splitCostItemsByContribution(activeGroup.value.items, activeGroup.value.subtotal?.real))
const smallContributionItems = computed(() => contributionSplit.value.smallContributionItems)
const positiveItems = computed(() => contributionSplit.value.treemapItems)

function contributionLabel(value: number | null): string {
  return value == null || !Number.isFinite(value)
    ? '—'
    : `${value.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`
}

function textLines(value: string, maxWidth: number, fontSize: number): number {
  if (!textContext || !chartArea.value || maxWidth < 14) return Infinity
  textContext.font = `700 ${fontSize}px ${getComputedStyle(chartArea.value).fontFamily}`
  let lines = 1
  let current = ''
  for (const word of value.split(/\s+/)) {
    const candidate = current ? `${current} ${word}` : word
    if (textContext.measureText(candidate).width <= maxWidth) {
      current = candidate
      continue
    }
    if (current) { lines++; current = '' }
    if (textContext.measureText(word).width <= maxWidth) { current = word; continue }
    let fragment = ''
    for (const character of word) {
      if (fragment && textContext.measureText(fragment + character).width > maxWidth) {
        lines++
        fragment = character
      } else fragment += character
    }
    current = fragment
  }
  return lines
}

function badgeColor(hex: string): string {
  const channel = (offset: number) => Math.round(parseInt(hex.slice(offset, offset + 2), 16) * .48).toString(16).padStart(2, '0')
  return `#${channel(1)}${channel(3)}${channel(5)}`
}

function badgeWidth(value: string): number {
  if (!textContext) return 66
  textContext.font = '700 11px sans-serif'
  return Math.ceil(textContext.measureText(value).width) + 18
}

const tileLabels = computed(() => {
  // Re-evaluate text fit after web fonts finish loading.
  void fontRevision.value
  const group = activeGroup.value
  const colors = palette[group.id].children
  return tileRects.value.flatMap((rect) => {
    const index = group.items.findIndex((item) => item.code === rect.code)
    if (index < 0) return []
    const item = group.items[index]!
    const percent = contributionLabel(share(item.real, group.subtotal?.real))
    const badgeFits = rect.width >= badgeWidth(percent) + 18 && rect.height >= 30
    const textWidth = rect.width - 20
    const textInset = badgeFits ? 32 : 8
    const textHeight = rect.height - textInset * 2
    const amount = formatRupiahCompact(item.real)
    const maxSize = Math.max(TILE_FONT.minName, Math.min(TILE_FONT.maxName, Math.round(Math.min(
      Math.sqrt(rect.width * rect.height) * .12, rect.width * .15, rect.height * .135,
    ))))
    let nameOnly: TileFontFit | null = null
    let withAmount: TileFontFit | null = null
    for (let size = maxSize; size >= TILE_FONT.minName; size--) {
      const nameLines = textLines(item.label, textWidth, size)
      if (nameLines > 4) continue
      const nameHeight = nameLines * Math.ceil(size * 1.25)
      if (nameHeight > textHeight) continue
      const amountSize = Math.max(TILE_FONT.minAmount, Math.min(TILE_FONT.maxAmount, Math.round(size * .8)))
      nameOnly ??= { fontSize: size, amountFontSize: amountSize, amountFits: false }
      const amountLines = textLines(amount, textWidth, amountSize)
      if (rect.width >= 115 && amountLines <= 2 && nameHeight + 6 + amountLines * Math.ceil(amountSize * 1.25) <= textHeight) {
        withAmount = { fontSize: size, amountFontSize: amountSize, amountFits: true }
        break
      }
    }
    const fitted = withAmount ?? nameOnly
    return [{ ...rect, item, percent, color: colors[index % colors.length]!,
      fontSize: fitted?.fontSize ?? TILE_FONT.minName,
      amountFontSize: fitted?.amountFontSize ?? TILE_FONT.minAmount,
      badgeFits, nameFits: Boolean(fitted), amountFits: fitted?.amountFits ?? false }]
  })
})
const callouts = computed(() => tileLabels.value.filter((tile) => !tile.nameFits).sort((a, b) => a.x - b.x))
const calloutColumns = computed(() => Math.max(1, Math.min(callouts.value.length, Math.floor(chartWidth.value / 145) || 1)))
const calloutHeight = computed(() => callouts.value.length ? Math.ceil(callouts.value.length / calloutColumns.value) * CALLOUT_ROW_HEIGHT : 0)
function calloutPath(tile: (typeof tileLabels.value)[number], index: number): string {
  const column = index % calloutColumns.value
  const row = Math.floor(index / calloutColumns.value)
  const targetX = (column + .5) * chartWidth.value / calloutColumns.value
  const chartTop = chartArea.value?.offsetTop ?? 0
  const chartBottom = chartTop + (chartArea.value?.clientHeight ?? 0)
  return `M ${tile.x + tile.width / 2} ${chartTop + tile.y + tile.height - 3} L ${targetX} ${chartBottom + row * CALLOUT_ROW_HEIGHT + 5}`
}

// ECharts exposes rendered treemap nodes through its model at runtime, but
// marks getModel private in TypeScript. Keep that access in one adapter.
function renderedTreemapData(): any {
  const instance = chart.value?.chart
  return (instance as any)?.getModel()?.getSeriesByIndex(0)?.getData()
}

// Treemap node geometry is taken from its rendered ECharts graphic element.
// The labels are HTML overlays; they do not change the financial tile areas.
function measureTiles() {
  const area = chartArea.value
  if (!area || disposed) return
  const data = renderedTreemapData()
  if (!data?.tree) return
  const next: TileRect[] = []
  for (const item of activeGroup.value.items) {
    const node = data.tree.getNodeById(item.code)
    const element = node && data.getItemGraphicEl(node.dataIndex)
    if (!element) continue
    const rect = element.getBoundingRect().clone()
    const transform = element.getComputedTransform()
    if (transform) rect.applyTransform(transform)
    if (rect.width > 0 && rect.height > 0) next.push({ code: item.code, x: rect.x, y: rect.y, width: rect.width, height: rect.height })
  }
  chartWidth.value = area.clientWidth
  if (next.length !== tileRects.value.length || next.some((tile, index) => {
    const old = tileRects.value[index]
    return !old || old.code !== tile.code || Math.abs(old.x - tile.x) + Math.abs(old.y - tile.y) + Math.abs(old.width - tile.width) + Math.abs(old.height - tile.height) > .5
  })) tileRects.value = next
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
}
function metricRows(item: FinanceCostDetailItem): string {
  const rkap = valid(item.rkap) ? `<div>RKAP${item.status === 'partial' ? ' (parsial)' : ''}: <strong>${escapeHtml(formatRupiahFull(item.rkap))}</strong></div>` : ''
  if (!comparable(item)) return `${rkap}<div class="text-slate-500">Perbandingan RKAP belum sebanding.</div>`
  const difference = (item.real as number) - (item.rkap as number)
  const tone = difference < 0 ? '#16845B' : difference > 0 ? '#B42328' : '#64748B'
  const status = difference < 0 ? 'Di bawah anggaran' : difference > 0 ? 'Di atas anggaran' : 'Sesuai anggaran'
  return `${rkap}<div>Variance: <strong style="color:${tone}">${escapeHtml(formatRupiahFull(difference))}</strong></div><div>Capaian: <strong>${escapeHtml(formatPercent((item.real as number) / (item.rkap as number) * 100))}</strong></div><div style="color:${tone}">${status}</div>`
}
function tooltipHtml(item: FinanceCostDetailItem, groupName?: string, groupTotal?: number | null, displayName?: string): string {
  const ownShare = groupName ? share(item.real, groupTotal) : groupShare(item)
  const basis = groupName ?? 'Total Cash Cost'
  const totalShare = groupName ? groupShare(item) : null
  return `<div style="min-width:220px;max-width:290px;line-height:1.55;font-size:12px;color:#334155">
    <strong style="font-size:13px;color:#0f172a">${escapeHtml(displayName ?? item.label)}</strong>
    ${groupName ? `<div>Kelompok: ${escapeHtml(groupName)}</div>` : ''}
    <div style="color:#64748b">${escapeHtml(periodLabel.value)}</div>
    <div>REAL: <strong>${escapeHtml(formatRupiahFull(item.real))}</strong></div>
    <div>Porsi ${escapeHtml(basis)}: <strong>${escapeHtml(contributionLabel(ownShare))}</strong></div>
    ${groupName ? `<div>Porsi Total Cash Cost: <strong>${escapeHtml(contributionLabel(totalShare))}</strong></div>` : ''}
    ${metricRows(item)}
  </div>`
}

const chartOption = computed(() => {
  const group = activeGroup.value
  const subtotal = group.subtotal?.real
  const colors = palette[group.id].children
  return {
    animation: !reducedMotion.value,
    animationDurationUpdate: reducedMotion.value ? 0 : 400,
    animationEasingUpdate: 'cubicOut',
    tooltip: {
      trigger: 'item',
      confine: true,
      backgroundColor: '#fff',
      borderColor: '#e2e8f0',
      extraCssText: 'box-shadow:0 12px 30px rgba(15,23,42,.14);border-radius:10px;',
      formatter: (params: any) => {
        const item = group.items.find((candidate) => candidate.code === params.data?.code)
        return item ? tooltipHtml(item, group.name, subtotal) : ''
      },
    },
    series: [{
      type: 'treemap',
      nodeClick: false,
      roam: false,
      breadcrumb: { show: false },
      width: '100%', height: '100%', top: 0, left: 0,
      squareRatio: 1.3,
      sort: 'desc',
      visibleMin: 0,
      itemStyle: { borderColor: '#fff', borderWidth: 4, gapWidth: 4, borderRadius: 9 },
      label: { show: false },
      data: positiveItems.value.map((item) => ({
        id: item.code,
        code: item.code,
        name: item.label,
        value: item.real,
        itemStyle: { color: colors[group.items.findIndex((candidate) => candidate.code === item.code) % colors.length] },
      })),
    }],
  } as EChartsOption
})

function showComponentTooltip(code: string) {
  const instance = chart.value?.chart
  const data = renderedTreemapData()
  const node = data?.tree?.getNodeById(code)
  if (node) instance?.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: node.dataIndex })
}
function hideComponentTooltip() { chart.value?.chart?.dispatchAction({ type: 'hideTip' }) }

const presentationTooltip = computed(() => {
  if (presentation.status.value !== 'playing' || !presentation.settings.value.autoExploreCharts
    || presentation.activeSceneAnchorId.value !== 'fin-sum-dominance') return ''

  const elapsed = presentation.sceneElapsedSec.value
  if (focus.value) {
    const items = [...positiveItems.value, ...smallContributionItems.value]
    const item = items[Math.floor(elapsed / 3) % items.length]
    return item ? tooltipHtml(item, activeGroup.value.name, activeGroup.value.subtotal?.real) : ''
  }
  const available = groups.value.filter(group => valid(group.subtotal?.real))
  const index = computeExploreStepIndex(elapsed, presentation.sceneDurationSec.value, available.length)
  const group = index === null ? undefined : available[index]
  return group?.subtotal ? tooltipHtml(group.subtotal, undefined, undefined, group.name) : ''
})

const selectedComponent = computed(() => activeGroup.value.items.find(item => item.code === selectedComponentCode.value))

function selectComponent(params: { data?: { code?: string } }) {
  const code = params.data?.code
  if (code) selectedComponentCode.value = selectedComponentCode.value === code ? null : code
}

function selectGroup(group: Focus) {
  focus.value = group
  selectedComponentCode.value = null
}

function setPresentationDetail(index: number | null) {
  const availableGroups = groups.value.filter(group => valid(group.subtotal?.real))
  selectGroup(index === null ? null : availableGroups[index === 2 ? 1 : 0]?.id ?? availableGroups[0]?.id ?? null)
  if (index === 1 || index === 2) selectedComponentCode.value = positiveItems.value[0]?.code ?? null
}

defineExpose({ setPresentationDetail })

function resizeDuringTransition(timestamp: number) {
  if (!resizeStart) resizeStart = timestamp
  chart.value?.resize()
  if (timestamp - resizeStart < 460) frame = requestAnimationFrame(resizeDuringTransition)
  else { frame = 0; resizeStart = 0 }
}
watch(focus, () => {
  if (typeof window === 'undefined') return
  if (frame) cancelAnimationFrame(frame)
  resizeStart = 0
  frame = requestAnimationFrame(resizeDuringTransition)
})
watch(chartArea, (element) => {
  chartObserver?.disconnect()
  if (!element || typeof ResizeObserver === 'undefined') return
  chartObserver ??= new ResizeObserver(() => requestAnimationFrame(measureTiles))
  chartObserver.observe(element)
  void nextTick(() => requestAnimationFrame(measureTiles))
}, { flush: 'post' })
const onMotionChange = (event: MediaQueryListEvent) => { reducedMotion.value = event.matches }
onMounted(() => {
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  reducedMotion.value = motionQuery.matches
  motionQuery.addEventListener('change', onMotionChange)
  void document.fonts?.ready.then(() => { if (!disposed) fontRevision.value++ })
  requestAnimationFrame(measureTiles)
})
onBeforeUnmount(() => {
  disposed = true
  motionQuery?.removeEventListener('change', onMotionChange)
  chartObserver?.disconnect()
  if (frame) cancelAnimationFrame(frame)
})
</script>

<template>
  <UApp :toaster="null">
    <section class="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs" aria-labelledby="finance-cost-dominance">
      <header class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
        <div class="flex items-start gap-3">
          <HugeiconsIcon :icon="ImageActualSizeIcon" :size="30" :stroke-width="2.2" class="shrink-0 text-[#FF6900]" aria-hidden="true" />
          <div>
            <h2 id="finance-cost-dominance" class="text-lg font-extrabold tracking-tight text-slate-900">Rincian Distribusi Beban Produksi</h2>
            <p class="mt-0.5 text-xs text-slate-500">Komposisi Cash Cost · pilih kelompok untuk melihat rincian.</p>
          </div>
        </div>
        <button v-if="focus" type="button" class="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500" @click="selectGroup(null)">Ringkas</button>
      </header>

      <div v-if="!props.data" class="flex h-72 items-center justify-center p-6 text-center text-sm text-slate-500">Memuat rincian Cash Cost…</div>
      <div v-else-if="!groups.some((group) => valid(group.subtotal?.real))" class="flex h-72 items-center justify-center p-6 text-center text-sm text-slate-500">Data komposisi Cash Cost belum tersedia.</div>
      <div v-else class="overflow-x-auto p-3 sm:p-4">
        <div class="cost-surface relative flex min-w-0 overflow-hidden rounded-xl bg-slate-50" :class="{ 'reduce-motion': reducedMotion }" :style="{ '--callout-height': `${calloutHeight}px` }" role="group" aria-label="Dominasi Biaya Tanaman dan Biaya Pengolahan">
          <div v-if="presentationTooltip" role="tooltip" class="pointer-events-none absolute right-2 top-2 z-30 max-w-[calc(100%-1rem)] rounded-xl border border-slate-200 bg-white p-3 text-slate-800 shadow-lg" v-html="presentationTooltip" />
          <div v-for="group in groups" :key="group.id" class="cost-group relative h-full min-w-0 overflow-hidden border-[3px] border-white text-white" :style="{ width: groupWidth(group.id), backgroundColor: palette[group.id].base }">
            <UTooltip :content="{ side: 'top', sideOffset: 8, collisionPadding: 12 }" :ui="{ content: 'block h-auto max-h-none w-auto max-w-[min(320px,calc(100vw-24px))] rounded-xl border border-slate-200 bg-white p-0 text-slate-800 shadow-xl whitespace-normal select-text' }">
              <button type="button" class="flex h-full w-full flex-col items-center justify-center p-3 text-center tabular-nums transition-opacity sm:p-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-white" :class="focus === group.id ? 'pointer-events-none opacity-0' : 'opacity-100'" :aria-label="`${group.name}, REAL ${formatRupiahFull(group.subtotal?.real)}, lihat rincian`" :tabindex="focus === group.id ? -1 : 0" @click="selectGroup(group.id)">
                <span class="group-title font-extrabold leading-tight">{{ group.name }}</span>
                <strong class="group-value mt-2 leading-tight">{{ formatRupiahCompact(group.subtotal?.real) }}</strong>
                <span class="mt-2 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-extrabold leading-4 text-slate-800">{{ contributionLabel(groupShare(group.subtotal)) }}</span>
                <span class="mt-1 text-[10px] leading-tight text-white/85 sm:text-xs">dari Total Cash Cost</span>
                <span class="mt-5 text-[10px] font-bold uppercase tracking-wide text-white/80">{{ focus ? 'Lihat detail →' : 'Klik untuk rincian →' }}</span>
              </button>
              <template #content><div class="p-3" v-html="group.subtotal ? tooltipHtml(group.subtotal, undefined, undefined, group.name) : ''" /></template>
            </UTooltip>
          </div>
          <div class="cost-detail absolute inset-y-0 z-10 flex flex-col overflow-hidden border-[3px] border-white bg-white" :class="focus ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'" :style="{ left: focus === 'processing' ? '22%' : '0%', width: '78%' }" :aria-hidden="!focus">
            <div class="flex shrink-0 items-center justify-between gap-2 px-3 py-2 text-xs font-extrabold text-slate-800 sm:px-4">
              <span>{{ activeGroup.name }} <span class="font-medium text-slate-500">· {{ formatRupiahCompact(activeGroup.subtotal?.real) }}</span></span>
              <span class="hidden text-[10px] font-medium text-slate-500 sm:inline">Porsi dalam kelompok</span>
            </div>
            <div v-if="selectedComponent" class="flex shrink-0 flex-wrap gap-x-3 border-y border-orange-100 bg-orange-50 px-3 py-2 text-xs text-slate-700" aria-live="polite">
              <strong>{{ selectedComponent.label }}</strong>
              <span>REAL {{ formatRupiahCompact(selectedComponent.real) }}</span>
              <span>RKAP {{ formatRupiahCompact(selectedComponent.rkap) }}</span>
            </div>
            <div ref="chartArea" class="relative min-h-0 w-full flex-1">
              <VChart v-if="positiveItems.length" ref="chart" :option="chartOption" :update-options="{ notMerge: false }" autoresize class="absolute inset-0 h-full w-full" :aria-label="`Rincian ${activeGroup.name}`" @rendered="measureTiles" @click="selectComponent" />
              <div v-else class="flex h-full items-center justify-center p-4 text-center text-sm text-slate-500">Tidak ada komponen dengan REAL positif untuk ditampilkan sebagai area.</div>
              <div v-for="tile in tileLabels" :key="tile.code" class="pointer-events-none absolute z-10 overflow-hidden text-center text-white tabular-nums" :style="{ left: `${tile.x}px`, top: `${tile.y}px`, width: `${tile.width}px`, height: `${tile.height}px` }" aria-hidden="true">
                <span v-if="tile.badgeFits" class="absolute right-2 top-2 z-10 rounded-full bg-white px-2 py-0.5 text-[11px] font-extrabold leading-4 shadow-sm" :style="{ color: badgeColor(tile.color) }">{{ tile.percent }}</span>
                <div v-if="tile.nameFits" class="absolute inset-x-2 flex flex-col items-center justify-center" :style="{ top: tile.badgeFits ? '32px' : '8px', bottom: tile.badgeFits ? '32px' : '8px' }">
                  <span class="w-full font-bold" :style="{ fontSize: `${tile.fontSize}px`, lineHeight: 1.25, overflowWrap: 'anywhere' }">{{ tile.item.label }}</span>
                  <span v-if="tile.amountFits" class="mt-1 w-full font-semibold text-white/95" :style="{ fontSize: `${tile.amountFontSize}px`, lineHeight: 1.25, overflowWrap: 'anywhere' }">{{ formatRupiahCompact(tile.item.real) }}</span>
                </div>
              </div>
            </div>
            <svg v-if="callouts.length" class="pointer-events-none absolute inset-0 z-10 h-full w-full" aria-hidden="true">
              <path v-for="(tile, index) in callouts" :key="tile.code" :d="calloutPath(tile, index)" :stroke="tile.color" stroke-width="1.5" fill="none" />
            </svg>
            <div v-if="callouts.length" class="relative z-20 grid shrink-0 gap-1 border-t border-slate-200 bg-slate-50 p-1" :style="{ height: `${calloutHeight}px`, gridTemplateColumns: `repeat(${calloutColumns}, minmax(0, 1fr))` }">
              <button v-for="tile in callouts" :key="tile.code" type="button" class="flex min-w-0 flex-col items-start justify-center gap-1 rounded-md border border-slate-200 border-t-2 bg-white px-2 py-1 text-left text-[11px] font-bold leading-tight text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500" :style="{ borderTopColor: tile.color }" :aria-label="`${tile.item.label}, kontribusi ${tile.percent}, REAL ${formatRupiahFull(tile.item.real)}`" @mouseenter="showComponentTooltip(tile.code)" @mouseleave="hideComponentTooltip" @focus="showComponentTooltip(tile.code)" @blur="hideComponentTooltip" @click="selectComponent({ data: { code: tile.code } })">
                <span class="min-w-0" style="overflow-wrap:anywhere">{{ tile.item.label }}</span>
                <span v-if="!tile.badgeFits" class="shrink-0 rounded-full bg-white px-1.5 py-0.5 text-[10px] font-extrabold shadow-sm ring-1 ring-slate-200" :style="{ color: badgeColor(tile.color) }">{{ tile.percent }}</span>
              </button>
            </div>
          </div>
        </div>
        <div v-if="focus && smallContributionItems.length" class="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
          <h3 class="text-xs font-bold text-slate-700">Beban Produksi Lainnya (&lt;3%)</h3>
          <p v-if="!positiveItems.length" class="mt-1 text-xs text-slate-500">Semua komponen berada di bawah 3% dari subtotal kelompok.</p>
          <div class="mt-2 divide-y divide-slate-100 text-xs">
            <div v-for="item in smallContributionItems" :key="item.code" class="flex min-w-0 items-start justify-between gap-3 py-1.5">
              <span class="min-w-0 break-words text-slate-700">{{ item.label }}</span>
              <strong class="shrink-0 tabular-nums text-slate-800">{{ contributionLabel(share(item.real, activeGroup.subtotal?.real)) }}</strong>
            </div>
          </div>
        </div>
        <div v-if="reconciliation === null || Math.abs(reconciliation) > 1" class="mt-2 text-xs text-amber-700">Subtotal kelompok belum cocok dengan Total Cash Cost; persentase total belum tersedia{{ reconciliation === null ? '.' : ` (selisih ${formatRupiahFull(reconciliation)}).` }}</div>
        <div v-if="focus && (childCoverage.observed < childCoverage.expected || childCoverage.difference === null || Math.abs(childCoverage.difference) > 1)" class="mt-2 text-xs text-amber-700">Cakupan komponen {{ activeGroup.name }}: {{ childCoverage.observed }}/{{ childCoverage.expected }} nilai REAL tersedia{{ childCoverage.difference === null ? '.' : `; selisih terhadap subtotal ${formatRupiahFull(childCoverage.difference)}.` }}</div>
        <div v-if="focus && nonAreaItems.length" class="mt-2 text-xs text-slate-600">Di luar luas treemap: {{ nonAreaItems.map((item) => `${item.label} (${formatRupiahFull(item.real)})`).join(' · ') }}.</div>
        <div v-if="props.meta?.dataStatus === 'partial'" class="mt-2 text-xs text-slate-500">Periode ini memiliki cakupan sumber parsial; perbandingan RKAP hanya tampil bila setara.</div>
      </div>
    </section>
  </UApp>
</template>

<style scoped>
.cost-surface { height: calc(360px + var(--callout-height, 0px)); transition: height 250ms ease; }
.cost-group, .cost-detail { transition: width 400ms cubic-bezier(.22,1,.36,1), left 400ms cubic-bezier(.22,1,.36,1), opacity 220ms ease; }
.cost-group { container-type: inline-size; }
.group-title { font-size: clamp(12px, 4.5cqw, 28px); }
.group-value { font-size: clamp(14px, 5.8cqw, 34px); }
@media (max-width: 639px) {
  .cost-surface { min-width: 580px; height: calc(370px + var(--callout-height, 0px)); }
  .cost-group button { padding-inline: 8px; }
  .cost-group strong { overflow-wrap: anywhere; }
}
@media (prefers-reduced-motion: reduce) {
  .cost-surface, .cost-group, .cost-detail, .cost-group button { transition: none !important; }
}
</style>
