<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import VChart from 'vue-echarts'
import { HugeiconsIcon } from '@hugeicons/vue'
import { StraightEdgeIcon } from '@hugeicons/core-free-icons'
import type { FinancePeriodMeta, FinanceProfitLossData } from '../../../../shared/api/finance.ts'
import { formatRupiahCompact } from '~/utils/formatters'
import { financeRangeLabel } from '~/utils/financeRangeLabel'
import { describeProfitWaterfallStage, prepareProfitWaterfall, type ProfitWaterfallBar } from '~/utils/financeProfitWaterfall'

interface WaterfallVisualBar {
  item: ProfitWaterfallBar
  visualStart: number
  visualEnd: number
  verifiedBridge: boolean
  detachedReference: boolean
}

interface StageVisual {
  color: string
  stroke: string
  typeLabel: string
  badgeClass: string
  accentClass: string
  textClass: string
}

const props = defineProps<{ data: FinanceProfitLossData; meta?: FinancePeriodMeta }>()
const basis = ref<'real' | 'rkap'>('real')
function setPresentationMode(index: 0 | 1) {
  basis.value = index === 0 ? 'real' : 'rkap'
}
defineExpose({ setPresentationMode })
const selectedStageId = ref('ebitda')
const reducedMotion = ref(false)
let motionQuery: MediaQueryList | null = null
const onMotionChange = (event: MediaQueryListEvent) => { reducedMotion.value = event.matches }
onMounted(() => {
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  reducedMotion.value = motionQuery.matches
  motionQuery.addEventListener('change', onMotionChange)
})
onBeforeUnmount(() => {
  motionQuery?.removeEventListener('change', onMotionChange)
})
function setBasis(value: string) {
  if (value === 'real' || value === 'rkap') basis.value = value
}
const steps = computed(() => props.data.waterfall)
const chartData = computed(() => prepareProfitWaterfall(steps.value, basis.value))
const visualBars = computed<WaterfallVisualBar[]>(() => {
  const result: WaterfallVisualBar[] = []
  let running: number | null = 0
  for (const item of chartData.value) {
    if (item.step.id === 'depreciation') {
      const magnitude = item.value === null ? 0 : Math.abs(item.step[`${basis.value}SourceValue`] ?? item.value)
      result.push({ item, visualStart: 0, visualEnd: magnitude, verifiedBridge: false, detachedReference: true })
      continue
    }
    const isMovement = item.step.type === 'deduction' || item.step.type === 'adjustment'
    if (!isMovement) {
      result.push({
        item,
        visualStart: 0,
        visualEnd: item.value ?? 0,
        verifiedBridge: item.step[`${basis.value}Reconciliation`] === 'verified',
        detachedReference: false,
      })
      running = item.value
      continue
    }
    if (item.value === null) {
      const anchor = running ?? 0
      result.push({ item, visualStart: anchor, visualEnd: anchor, verifiedBridge: false, detachedReference: false })
      continue
    }
    if (item.connected && item.before !== null && item.cumulative !== null) {
      result.push({ item, visualStart: item.before, visualEnd: item.cumulative, verifiedBridge: true, detachedReference: false })
      running = item.cumulative
      continue
    }
    if (running !== null) {
      const nextRunning = running + item.value
      result.push({ item, visualStart: running, visualEnd: nextRunning, verifiedBridge: false, detachedReference: false })
      running = nextRunning
      continue
    }
    result.push({ item, visualStart: 0, visualEnd: item.value, verifiedBridge: false, detachedReference: false })
  }
  return result
})
const hasBridge = computed(() => chartData.value.some((item) => item.before !== null && item.cumulative !== null
  && ['deduction', 'adjustment'].includes(item.step.type)))
const hasPartialFlow = computed(() => visualBars.value.some((bar) =>
  ['deduction', 'adjustment'].includes(bar.item.step.type) && bar.item.step.id !== 'depreciation'
  && bar.item.value !== null && !bar.verifiedBridge))
const hasData = computed(() => chartData.value.some((item) => item.value !== null))
const selectedIndex = computed(() => {
  const selected = chartData.value.findIndex((item) => item.step.id === selectedStageId.value)
  return selected >= 0 ? selected : chartData.value.findLastIndex((item) => item.value !== null)
})
const selected = computed(() => chartData.value[selectedIndex.value] ?? null)

function stageVisual(item: ProfitWaterfallBar | null): StageVisual {
  if (!item || item.value === null) {
    return {
      color: '#cbd5e1', stroke: '#64748b', typeLabel: 'Belum tersedia',
      badgeClass: 'bg-slate-100 text-slate-600', accentClass: 'bg-slate-400', textClass: 'text-slate-500',
    }
  }
  if (item.step.id === 'depreciation') {
    return {
      color: '#64748b', stroke: '#334155', typeLabel: 'Rincian non-kas',
      badgeClass: 'bg-slate-100 text-slate-700', accentClass: 'bg-[#64748b]', textClass: 'text-slate-700',
    }
  }
  if (item.step.type === 'start') {
    return {
      color: '#2563eb', stroke: '#1e3a8a', typeLabel: 'Pendapatan awal',
      badgeClass: 'bg-blue-100 text-blue-900', accentClass: 'bg-[#2563eb]', textClass: 'text-blue-700',
    }
  }
  if (item.step.type === 'total') {
    return item.value < 0
      ? {
          color: '#AC1F2B', stroke: '#7f1d1d', typeLabel: 'Hasil akhir (Rugi)',
          badgeClass: 'bg-rose-100 text-[#9f1239]', accentClass: 'bg-[#AC1F2B]', textClass: 'text-[#AC1F2B]',
        }
      : {
          color: '#166534', stroke: '#14532d', typeLabel: 'Hasil akhir (EBITDA)',
          badgeClass: 'bg-emerald-100 text-emerald-900', accentClass: 'bg-[#166534]', textClass: 'text-[#166534]',
        }
  }
  if (item.step.type === 'subtotal') {
    return item.value < 0
      ? {
          color: '#AC1F2B', stroke: '#7f1d1d', typeLabel: 'Subtotal (Rugi)',
          badgeClass: 'bg-rose-100 text-[#9f1239]', accentClass: 'bg-[#AC1F2B]', textClass: 'text-[#AC1F2B]',
        }
      : {
          color: '#159653', stroke: '#065f46', typeLabel: 'Subtotal laba',
          badgeClass: 'bg-emerald-100 text-emerald-800', accentClass: 'bg-[#159653]', textClass: 'text-[#159653]',
        }
  }
  return item.value < 0
    ? {
        color: '#AC1F2B', stroke: '#7f1d1d', typeLabel: 'Pengurang laba',
        badgeClass: 'bg-rose-100 text-[#9f1239]', accentClass: 'bg-[#AC1F2B]', textClass: 'text-[#AC1F2B]',
      }
    : {
        color: '#22c55e', stroke: '#15803d', typeLabel: 'Penambah laba',
        badgeClass: 'bg-green-100 text-green-800', accentClass: 'bg-[#22c55e]', textClass: 'text-green-700',
      }
}

const selectedVisual = computed(() => stageVisual(selected.value))
const descriptions: Record<string, string> = {
  sales: 'Pendapatan bersih yang menjadi titik awal pembentukan laba.',
  cogs: 'Beban pokok yang mengurangi Penjualan Bersih menjadi Laba Kotor.',
  'gross-profit': 'Laba (atau rugi) setelah Beban Pokok Penjualan diperhitungkan.',
  'selling-expense': 'Beban kegiatan pemasaran dan penjualan dalam laporan EVA.',
  'admin-expense': 'Beban umum dan administrasi dalam laporan EVA.',
  'other-operating-expense': 'Beban operasi lain yang dicatat terpisah dalam laporan EVA.',
  'operating-profit': 'Hasil kegiatan usaha setelah beban operasi diperhitungkan.',
  'other-income': 'Pendapatan (atau beban bersih) di luar kegiatan usaha utama.',
  'finance-expense': 'Beban keuangan yang memengaruhi laba sebelum pajak.',
  'profit-before-tax': 'Hasil usaha dan pos di luar usaha sebelum PPh.',
  depreciation: 'Rincian beban penyusutan & amortisasi (non-kas). Ditampilkan terpisah sebagai referensi add-back EBITDA karena sudah tercakup di beban operasional/HPP.',
  ebitda: 'Laba sebelum bunga, pajak, penyusutan, dan amortisasi (Laba Operasi + Penyusutan & Amortisasi).',
}
function amount(value: number | null) { return formatRupiahCompact(value) }
function displayStageAmount(item: ProfitWaterfallBar | null) {
  if (!item || item.value === null) return amount(null)
  if (item.step.id === 'depreciation') return amount(Math.abs(item.step[`${basis.value}SourceValue`] ?? item.value))
  return amount(item.value)
}
function finalAmount(value: number | null) {
  return value === null ? 'Tidak tersedia' : amount(value).replace(' Miliar', ' M')
}
const selectedDetail = computed(() => {
  if (selected.value?.step.id === 'depreciation' && selected.value.value !== null) {
    const magnitude = Math.abs(selected.value.step[`${basis.value}SourceValue`] ?? selected.value.value)
    return {
      formula: 'Rincian beban non-kas (add-back EBITDA)',
      substitution: `Sudah tercakup di HPP/OpEx; menjadi komponen add-back EBITDA (${amount(magnitude)})`,
      result: magnitude,
      before: null,
      after: null,
    }
  }
  return describeProfitWaterfallStage(chartData.value, selected.value, basis.value, amount)
})
const selectedSource = computed(() => {
  const source = selected.value?.step.sourceRef?.split(' · ').slice(0, 2).join(' · ') ?? 'EVA'
  return `${source} (${basis.value.toUpperCase()})`
})
function selectStage(params: any) {
  const index = params.data?.stepIndex
  if (index !== undefined && chartData.value[index]) selectedStageId.value = chartData.value[index]!.step.id
}
const option = computed(() => {
  const values = visualBars.value.flatMap((bar) => bar.item.value === null ? [] : [bar.visualStart, bar.visualEnd])
  const low = Math.min(0, ...values)
  const high = Math.max(0, ...values)
  const padding = Math.max((high - low) * 0.12, 1_000_000)
  const labels = steps.value.map((step) => step.label.replace(' dan ', ' & '))
  const ebitdaIndex = chartData.value.findIndex((item) => item.step.id === 'ebitda')
  const ebitdaBar = ebitdaIndex >= 0 ? chartData.value[ebitdaIndex] : null
  const ebitdaNegative = ebitdaBar?.value !== null && ebitdaBar?.value !== undefined && ebitdaBar.value < 0
  return {
    animation: !reducedMotion.value,
    animationDuration: reducedMotion.value ? 0 : 600,
    animationEasing: 'cubicOut',
    animationDurationUpdate: reducedMotion.value ? 0 : 480,
    animationEasingUpdate: 'cubicInOut',
    grid: { left: 56, right: 16, top: 52, bottom: 92, containLabel: false },
    tooltip: {
      trigger: 'item', confine: true, backgroundColor: '#fff', borderColor: '#e2e8f0', borderWidth: 1,
      extraCssText: 'border-radius:12px;box-shadow:0 12px 28px rgba(15,23,42,.16);max-width:240px;',
      formatter: (params: { data?: { stepIndex?: number } }) => {
        const bar = visualBars.value[params.data?.stepIndex ?? -1]
        if (!bar) return ''
        const { item } = bar
        const visual = stageVisual(item)
        const status = item.step[`${basis.value}Status`] ?? (item.value === null ? 'unavailable' : 'complete')
        const origin = item.step[`${basis.value}Origin`]
        const reconciliation = item.step[`${basis.value}Reconciliation`] ?? 'unavailable'
        const dataStatus = item.value === null ? 'Belum tersedia' : origin === 'fallback' ? 'Fallback dari akun EVA'
          : status === 'partial' ? 'Parsial' : reconciliation === 'unreconciled' ? 'Belum cocok'
            : item.step.id === 'depreciation' ? 'Rincian non-kas EVA'
              : reconciliation === 'unavailable' ? 'Belum terverifikasi' : 'Tersedia'
        const saldo = item.cumulative === null ? 'Belum dapat dihitung' : amount(item.cumulative)
        const before = item.before === null ? 'Belum tersedia' : amount(item.before)
        const original = item.step[`${basis.value}SourceValue`]
        const sourceLine = item.step.id !== 'depreciation' && original !== undefined && original !== null && original !== item.value
          ? `<div>Nilai sumber: <b>${amount(original)}</b></div>` : ''
        const context = item.step.id === 'depreciation' ? 'Sudah tercakup di HPP; referensi add-back EBITDA'
          : item.step.type === 'total' ? 'Subtotal EBITDA resmi'
            : item.connected ? 'Saldo + dampak terekonsiliasi' : 'Alur visual dari saldo teramati'
        return `<div style="min-width:190px;font-size:11px;line-height:1.5;color:#0f172a"><strong style="font-size:12px">${item.step.label}</strong><br/><span style="color:#64748b">${visual.typeLabel} · ${basis.value.toUpperCase()}</span><div style="margin:6px 0;border-top:1px solid #e2e8f0"></div>${sourceLine}<div>Nilai / dampak: <b style="color:${visual.color}">${displayStageAmount(item)}</b></div>${item.step.id === 'depreciation' ? '' : `<div>Saldo sebelum: <b>${before}</b></div><div>Saldo sesudah: <b>${saldo}</b></div>`}<div style="margin-top:4px;color:#64748b">${dataStatus} · ${context}</div></div>`
      },
    },
    xAxis: { type: 'category', data: labels, axisLabel: { color: '#334155', fontSize: 10, lineHeight: 13, interval: 0,
      formatter: (value: string) => value.split(' ').reduce((lines: string[], word: string) => {
        if (!lines.length || lines.at(-1)!.length + word.length > 12) lines.push(word)
        else lines[lines.length - 1] += ` ${word}`
        return lines
      }, []).join('\n') }, axisLine: { lineStyle: { color: '#cbd5e1' } }, axisTick: { show: false } },
    yAxis: { type: 'value', min: low - padding, max: high + padding, name: 'Rp Miliar',
      nameTextStyle: { color: '#64748b', fontSize: 10 },
      axisLabel: { color: '#64748b', fontSize: 10, formatter: (value: number) => (value / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 }) },
      splitLine: { lineStyle: { color: '#edf0f4' } } },
    media: [{
      query: { maxWidth: 600 },
      option: {
        grid: { left: 38, right: 10, top: 36, bottom: 100 },
        xAxis: { axisLabel: { rotate: 58, fontSize: 9, hideOverlap: true } },
      },
    }, {
      option: {
        grid: { left: 56, right: 16, top: 52, bottom: 92 },
        xAxis: { axisLabel: { rotate: 0, fontSize: 10, hideOverlap: false } },
      },
    }],
    series: [{
      id: 'pnl-waterfall-ebitda-zone', type: 'custom', coordinateSystem: 'cartesian2d',
      silent: true, tooltip: { show: false }, z: -1,
      animation: !reducedMotion.value,
      animationDuration: reducedMotion.value ? 0 : 520,
      animationDelay: reducedMotion.value ? 0 : 480,
      animationEasing: 'cubicOut',
      data: ebitdaIndex < 0 ? [] : [[ebitdaIndex, 0]],
      renderItem: (params: { coordSys: { y: number; height: number } }, api: any) => {
        const center = api.coord([Number(api.value(0)), 0])[0]
        const categoryWidth = Math.abs(api.size([1, 0])[0])
        const width = categoryWidth * 0.9
        return { type: 'rect', name: 'ebitda-zone', silent: true,
          transition: ['shape', 'style'],
          enterFrom: { style: { opacity: 0 } },
          shape: { x: center - width / 2, y: params.coordSys.y, width,
            height: params.coordSys.height, r: 10 },
          style: { fill: ebitdaNegative ? 'rgba(255, 241, 242, 0.72)' : 'rgba(236, 253, 245, 0.72)', opacity: 1 } }
      },
    }, {
      id: 'pnl-waterfall-value', type: 'custom',
      animation: !reducedMotion.value,
      animationDuration: reducedMotion.value ? 0 : 560,
      animationEasing: 'cubicOut',
      animationDelay: (index: number) => reducedMotion.value ? 0 : index * 65,
      animationDurationUpdate: reducedMotion.value ? 0 : 480,
      animationEasingUpdate: 'cubicInOut',
      animationDelayUpdate: (index: number) => reducedMotion.value ? 0 : index * 25,
      data: visualBars.value.map((bar, stepIndex) => ({
        value: [stepIndex, bar.visualStart, bar.visualEnd],
        stepIndex,
      })),
      renderItem: (_params: { coordSys: { y: number; height: number } }, api: any) => {
        const stepIndex = Number(api.value(0))
        const barData = visualBars.value[stepIndex]
        if (!barData) return null
        const { item, verifiedBridge, detachedReference } = barData
        const visual = stageVisual(item)
        const start = api.coord([stepIndex, api.value(1)])
        const end = api.coord([stepIndex, api.value(2)])
        const width = Math.min(54, api.size([1, 0])[0] * 0.68)
        const barY = Math.min(start[1], end[1]) - (item.value === null ? 3 : 0)
        const barHeight = item.value === null ? 6 : Math.max(3, Math.abs(start[1] - end[1]))
        const isSelected = item.step.id === selected.value?.step.id
        const isPartialBar = item.value !== null && !detachedReference
          && (item.step[`${basis.value}Status`] === 'partial' || (!verifiedBridge && ['deduction', 'adjustment'].includes(item.step.type)))
        const bar = { type: 'rect', name: 'bar',
          transition: ['shape', 'style'],
          enterFrom: { shape: { y: start[1], height: 0 }, style: { opacity: 0 } },
          shape: { x: start[0] - width / 2, y: barY, width, height: barHeight, r: 3 },
          style: {
            fill: visual.color,
            opacity: item.value === null ? 0.65 : detachedReference ? 0.85 : isPartialBar ? 0.78 : 1,
            stroke: isSelected ? visual.stroke : detachedReference ? '#334155' : visual.color,
            lineWidth: isSelected ? 2 : detachedReference ? 1.25 : 0,
            lineDash: !isSelected && detachedReference ? [4, 3] : undefined,
          } }
        const nextBar = visualBars.value[stepIndex + 1]
        const next = nextBar?.item
        const joinedToMovement = item.value !== null && item.cumulative !== null && next?.connected === true
        const joinedToSubtotal = item.value !== null && item.connected && item.cumulative !== null
          && next?.step.type === 'subtotal' && next.value !== null && next.step[`${basis.value}Reconciliation`] === 'verified'
        const joined = Boolean(next && next.step.id !== 'depreciation' && (joinedToMovement || joinedToSubtotal))
        const connectorStartX = start[0] + width / 2
        const connectorY = item.cumulative !== null ? api.coord([stepIndex, item.cumulative])[1] : end[1]
        const connector = joined ? { type: 'line', name: 'connector', silent: true,
          transition: ['shape', 'style'],
          enterFrom: { shape: { x2: connectorStartX }, style: { opacity: 0 } },
          shape: { x1: connectorStartX, y1: connectorY,
            x2: api.coord([stepIndex + 1, item.cumulative ?? api.value(2)])[0] - width / 2, y2: connectorY },
          style: { stroke: '#94a3b8', lineWidth: 1.5, opacity: 1 } } : null
        const separator = detachedReference ? { type: 'line', name: 'detached-separator', silent: true,
          transition: ['shape', 'style'],
          enterFrom: { style: { opacity: 0 } },
          shape: {
            x1: start[0] - Math.abs(api.size([1, 0])[0]) / 2,
            y1: _params.coordSys.y + 8,
            x2: start[0] - Math.abs(api.size([1, 0])[0]) / 2,
            y2: _params.coordSys.y + _params.coordSys.height,
          },
          style: { stroke: '#cbd5e1', lineWidth: 1, lineDash: [4, 4], opacity: 0.9 } } : null
        const finalAccent = item.value !== null && item.value < 0 ? '#AC1F2B' : '#166534'
        const showFinalAnnotation = item.step.id === 'ebitda' && width >= 36
        const finalTitle = showFinalAnnotation ? { type: 'text', name: 'final-title', silent: true,
          transition: ['style'],
          enterFrom: { style: { opacity: 0 } },
          style: { x: start[0], y: _params.coordSys.y + 53, text: 'EBITDA', opacity: 1,
            fill: finalAccent, font: '600 12px sans-serif', align: 'center', verticalAlign: 'middle' } } : null
        const finalValue = showFinalAnnotation ? { type: 'text', name: 'final-value', silent: true,
          transition: ['style'],
          enterFrom: { style: { opacity: 0 } },
          style: { x: start[0], y: _params.coordSys.y + 78, text: finalAmount(item.value), opacity: 1,
            fill: item.value === null ? '#64748b' : item.value < 0 ? '#AC1F2B' : '#14532d',
            font: item.value === null ? '600 10px sans-serif' : '700 13px sans-serif',
            align: 'center', verticalAlign: 'middle' } } : null
        const finalDivider = showFinalAnnotation ? { type: 'line', name: 'final-divider', silent: true,
          transition: ['shape', 'style'],
          enterFrom: { shape: { x1: start[0], x2: start[0] }, style: { opacity: 0 } },
          shape: { x1: start[0] - 24, y1: _params.coordSys.y + 97,
            x2: start[0] + 24, y2: _params.coordSys.y + 97 },
          style: { stroke: finalAccent, lineWidth: 2, opacity: 1 } } : null
        return { type: 'group', children: [bar, ...(connector ? [connector] : []),
          ...(separator ? [separator] : []),
          ...(finalTitle ? [finalTitle, finalValue, finalDivider] : [])] }
      },
      z: 2,
    }],
  }
})
</script>

<template>
  <section class="min-w-0 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs" aria-label="Pembentukan Laba hingga EBITDA">
    <header class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
      <div class="flex items-center gap-3">
        <HugeiconsIcon :icon="StraightEdgeIcon" :size="28" :stroke-width="2" class="shrink-0 text-[#FF6900]" aria-hidden="true" />
        <div>
          <h2 class="text-lg font-extrabold leading-tight tracking-tight text-slate-900 sm:text-xl">Komposisi Pembentukan Laba</h2>
          <p class="mt-0.5 text-xs text-slate-600">Visual pembentukan laba dari Penjualan Bersih hingga EBITDA · {{ financeRangeLabel(meta) }}</p>
        </div>
      </div>
      <div class="inline-flex rounded-xl border border-orange-100 bg-orange-50/80 p-1 text-xs font-bold" role="group" aria-label="Basis waterfall">
        <button v-for="item in [{ id: 'real', label: 'REAL' }, { id: 'rkap', label: 'RKAP' }]" :key="item.id" type="button" class="rounded-lg px-3.5 py-1.5 transition-colors" :class="basis === item.id ? 'bg-[#FF6900] text-white shadow-xs' : 'text-slate-700 hover:bg-white/80'" :aria-pressed="basis === item.id" @click="setBasis(item.id)">{{ item.label }}</button>
      </div>
    </header>

    <div class="min-w-0 px-4 pb-3 pt-4 sm:px-5">
      <div class="flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-xs font-semibold text-slate-700">
        <span class="flex items-center gap-2"><i class="size-2.5 rounded-full bg-[#2563eb]" />Pendapatan awal</span>
        <span class="flex items-center gap-2"><i class="size-2.5 rounded-full bg-[#AC1F2B]" />Pengurang laba / rugi</span>
        <span class="flex items-center gap-2"><i class="size-2.5 rounded-full bg-[#22c55e]" />Penambah laba</span>
        <span class="flex items-center gap-2"><i class="size-2.5 rounded-full bg-[#159653]" />Subtotal laba</span>
        <span class="flex items-center gap-2"><i class="size-2.5 rounded-full bg-[#166534]" />Hasil akhir (EBITDA)</span>
        <span class="flex items-center gap-2"><i class="size-2.5 rounded-full border border-dashed border-slate-700 bg-[#64748b]" />Rincian non-kas</span>
      </div>
      <div v-if="hasData" class="mt-2 min-w-0">
        <div class="finance-waterfall-chart h-[350px] w-full sm:h-[460px]"><VChart :option="option" :update-options="{ notMerge: false }" autoresize class="h-full w-full" @mouseover="selectStage($event)" @click="selectStage($event)" /></div>
      </div>
      <div v-else class="mt-6 rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">Nilai EVA {{ basis.toUpperCase() }} untuk tahap waterfall belum tersedia pada cakupan ini.</div>
      <p v-if="hasData && (!hasBridge || hasPartialFlow)" class="mt-2 text-[11px] text-slate-500">Sebagian akun bersifat parsial/fallback; batang beban tetap mengikuti alur saldo teramati tanpa garis rekonsiliasi penuh. Penyusutan &amp; Amortisasi ditampilkan terpisah sebagai rincian non-kas (add-back EBITDA).</p>
    </div>

    <div class="grid min-w-0 gap-3 border-t border-slate-100 p-4 lg:grid-cols-[minmax(0,1.63fr)_minmax(0,1fr)] lg:gap-4">
      <div class="flex min-w-0 flex-col gap-2.5">
        <div class="relative min-w-0 rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 pl-6 sm:pl-7">
          <span class="absolute inset-y-3 left-2.5 w-1 rounded-full sm:left-3"
            :class="selectedVisual.accentClass"
            aria-hidden="true" />
          <div v-if="selected" class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 class="min-w-0 text-base font-extrabold leading-tight text-slate-900 sm:text-lg">{{ selected.step.label }}</h3>
            <span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold" :class="selectedVisual.badgeClass">{{ selectedVisual.typeLabel }}</span>
          </div>
          <h3 v-else class="text-base font-extrabold text-slate-900">Pilih komponen</h3>
          <p class="mt-1 text-xs leading-4 text-slate-600">{{ selected ? descriptions[selected.step.id] ?? 'Akun dari laporan EVA.' : 'Pilih salah satu batang waterfall untuk melihat rinciannya.' }}</p>
        </div>

        <div class="min-w-0 rounded-xl border border-slate-200/80 bg-slate-50 px-4 py-3">
          <h4 class="text-xs font-bold uppercase tracking-wide text-slate-600">Perhitungan</h4>
          <div class="mt-1.5 flex min-w-0 flex-wrap items-end justify-between gap-x-3 gap-y-2">
            <div class="min-w-0 flex-1 basis-[18rem]">
              <p class="break-words text-xs font-bold leading-4 text-slate-900">{{ selectedDetail.formula }}</p>
              <p v-if="selectedDetail.substitution" class="mt-0.5 break-words text-[11px] leading-4 tabular-nums text-slate-600">{{ selectedDetail.substitution }}</p>
            </div>
            <strong v-if="selectedDetail.result !== null" class="max-w-full shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-right text-sm font-extrabold leading-5 tabular-nums sm:text-base" :class="selected?.step.id === 'depreciation' ? 'text-slate-700' : selected?.step.type === 'start' ? 'text-blue-700' : selectedDetail.result < 0 ? 'text-[#AC1F2B]' : 'text-[#159653]'">= {{ selected?.step.id === 'depreciation' ? displayStageAmount(selected) : amount(selectedDetail.result) }}</strong>
          </div>
        </div>
      </div>

      <div data-presentation-rows class="min-w-0 self-stretch rounded-xl border border-slate-200 bg-white px-3 py-1.5 sm:px-4">
        <table class="w-full table-fixed text-left text-xs leading-4">
          <tbody class="divide-y divide-slate-100">
            <tr class="bg-slate-50/90">
              <th scope="row" class="w-[42%] px-2 py-2.5 font-semibold text-slate-700">Nilai {{ basis.toUpperCase() }}</th>
              <td class="break-words px-2 py-2.5 text-right text-sm font-extrabold tabular-nums sm:text-base" :class="selectedVisual.textClass">{{ displayStageAmount(selected) }}</td>
            </tr>
            <tr>
              <th scope="row" class="px-2 py-2.5 font-medium text-slate-600">Saldo sebelum</th>
              <td class="break-words px-2 py-2.5 text-right font-bold tabular-nums text-slate-900">{{ amount(selectedDetail.before) }}</td>
            </tr>
            <tr>
              <th scope="row" class="px-2 py-2.5 font-medium text-slate-600">Saldo sesudah</th>
              <td class="break-words px-2 py-2.5 text-right font-bold tabular-nums text-slate-900">{{ amount(selectedDetail.after) }}</td>
            </tr>
            <tr>
              <th scope="row" class="px-2 py-2.5 font-medium text-slate-600">Sumber</th>
              <td class="break-words px-2 py-2.5 text-right font-medium text-slate-600">{{ selectedSource }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>
