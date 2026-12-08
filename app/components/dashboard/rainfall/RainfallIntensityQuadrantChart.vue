<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useElementSize } from '@vueuse/core'
import { format } from 'echarts/core'
import VChart from 'vue-echarts'
import { HugeiconsIcon } from '@hugeicons/vue'
import {
  ArrowLeftRightIcon,
  ArrowUpDownIcon,
  BookOpen01Icon,
  Calendar01Icon,
  Cancel01Icon,
  CircleIcon,
  CloudAngledRainIcon,
  CloudLittleRainIcon,
  FlashIcon,
  GridViewIcon,
  InformationCircleIcon,
  PaintBoardIcon,
  RainIcon,
  Sun01Icon,
} from '@hugeicons/core-free-icons'
import type { RainfallEstateOverview } from '../../../../shared/rainfall/calculator'
import {
  classifyRainfallQuadrant,
  computeQuadrantThresholds,
  formatRainfallInt,
  formatRainfallNumber,
  formatRainfallShortRangeBadge,
  QUADRANT_BUBBLE_PALETTE,
  RAINFALL_QUADRANT_DEFS,
} from '~/utils/rainfallPresentation'
import { formatRainfallQuadrantTooltip } from '~/utils/rainfallQuadrantTooltip'

const props = withDefaults(
  defineProps<{
    quadrantEstates: RainfallEstateOverview[]
    selectedEstate: string
    selectedYear?: 'ALL' | number
    bulanAwal?: number
    bulanAkhir?: number
  }>(),
  {
    selectedYear: 'ALL',
    bulanAwal: 1,
    bulanAkhir: 12,
  },
)

const activeEstates = computed(() =>
  props.quadrantEstates.filter((e) => e.totalRainfallMm > 0),
)

const intensityRange = computed(() => {
  const values = activeEstates.value.map((estate) => estate.intensityMmPerDay)
    .filter((value): value is number => value !== null && Number.isFinite(value))
  return values.length
    ? { min: Math.min(...values), max: Math.max(...values) }
    : { min: 0, max: 1 }
})

const intensityTiers = computed(() => QUADRANT_BUBBLE_PALETTE.map((color, index) => {
  const { min, max } = intensityRange.value
  const low = min + (max - min) * index / 5
  const high = min + (max - min) * (index + 1) / 5
  return { key: index, color, label: `Tingkat ${index + 1}`, rangeLabel: `${formatRainfallNumber(low, 1)}–${formatRainfallNumber(high, 1)}`, needsDarkBorder: index === 1 }
}))

function intensityLevel(value: number | null): number {
  if (value === null) return 0
  const { min, max } = intensityRange.value
  return max <= min ? 2 : Math.min(4, Math.floor((value - min) / (max - min) * 5))
}

function intensityColor(value: number | null): string {
  return QUADRANT_BUBBLE_PALETTE[intensityLevel(value)]!
}

function intensityBubbleSize(value: number | null): number {
  return 15 + intensityLevel(value) * 5
}

const thresholds = computed(() => computeQuadrantThresholds(activeEstates.value))

const isSingleEstateFocus = computed(() => props.selectedEstate !== 'ALL')

const inspectedEstateCode = ref<string | null>(null)
const showGuide = ref(false)
const guideContainerRef = ref<HTMLElement | null>(null)
const chartContainer = ref<HTMLElement | null>(null)
const chartRef = ref<InstanceType<typeof VChart> | null>(null)
const { width: chartWidth } = useElementSize(chartContainer)

const quadrantLabels = {
  hujan_ekstrem_singkat: {
    name: 'Hujan Ekstrem Terkonsentrasi',
    compactName: 'Hujan Ekstrem\nTerkonsentrasi',
    shortRule: 'CH Tinggi, HH Rendah',
    swatchBg: 'bg-rose-100 border-rose-200/80',
  },
  basah_intensif: {
    name: 'Periode Basah Intensif',
    compactName: 'Periode Basah\nIntensif',
    shortRule: 'CH Tinggi, HH Tinggi',
    swatchBg: 'bg-sky-100 border-sky-200/80',
  },
  kering_defisit: {
    name: 'Potensi Kekeringan',
    compactName: 'Potensi\nKekeringan',
    shortRule: 'CH Rendah, HH Rendah',
    swatchBg: 'bg-amber-100 border-amber-200/80',
  },
  hujan_merata: {
    name: 'Hujan Ringan Berulang',
    compactName: 'Hujan Ringan\nBerulang',
    shortRule: 'CH Rendah, HH Tinggi',
    swatchBg: 'bg-emerald-100 border-emerald-200/80',
  },
}

const quadrantGuideCards = computed(() => {
  const chTh = formatRainfallInt(thresholds.value.yThreshold)
  const hhTh = formatRainfallInt(thresholds.value.xThreshold)
  return [
    {
      name: quadrantLabels.hujan_ekstrem_singkat.name,
      rule: `CH tinggi (≥ ${chTh} mm) · HH rendah (< ${hhTh} hari)`,
      desc: 'Volume hujan besar, namun turun dalam hari hujan yang relatif singkat.',
      cardClass: 'bg-rose-50/90 border-rose-200/70',
      titleClass: 'text-rose-800',
      iconClass: 'text-rose-600',
      icon: FlashIcon,
    },
    {
      name: quadrantLabels.basah_intensif.name,
      rule: `CH tinggi (≥ ${chTh} mm) · HH tinggi (≥ ${hhTh} hari)`,
      desc: 'Curah hujan tinggi dan sering terjadi sepanjang periode analisis.',
      cardClass: 'bg-sky-50/90 border-sky-200/70',
      titleClass: 'text-sky-800',
      iconClass: 'text-sky-600',
      icon: CloudAngledRainIcon,
    },
    {
      name: quadrantLabels.kering_defisit.name,
      rule: `CH rendah (< ${chTh} mm) · HH rendah (< ${hhTh} hari)`,
      desc: 'Total volume dan frekuensi hujan rendah (potensi defisit air atau data parsial).',
      cardClass: 'bg-amber-50/90 border-amber-200/70',
      titleClass: 'text-amber-800',
      iconClass: 'text-amber-600',
      icon: Sun01Icon,
    },
    {
      name: quadrantLabels.hujan_merata.name,
      rule: `CH rendah (< ${chTh} mm) · HH tinggi (≥ ${hhTh} hari)`,
      desc: 'Hujan sering terjadi, tetapi total volumenya moderat dan merata.',
      cardClass: 'bg-emerald-50/90 border-emerald-200/70',
      titleClass: 'text-emerald-800',
      iconClass: 'text-emerald-600',
      icon: CloudLittleRainIcon,
    },
  ]
})

const readingExample = computed(() => {
  const sample = [...activeEstates.value].sort(
    (a, b) => (b.intensityMmPerDay ?? 0) - (a.intensityMmPerDay ?? 0),
  )[0]
  if (!sample) return null

  const quad = classifyRainfallQuadrant(
    sample.totalRainfallMm,
    sample.totalRainyDays,
    thresholds.value.xThreshold,
    thresholds.value.yThreshold,
  )
  const intensityLevelLabel = `Tingkat ${intensityLevel(sample.intensityMmPerDay) + 1}`
  const bubbleColor = intensityColor(sample.intensityMmPerDay)

  let takeaway = 'terdistribusi relatif seimbang.'
  if (quad.id === 'basah_intensif') {
    takeaway = 'sangat tinggi dan sering, sehingga perlu menjaga kelancaran drainase kebun.'
  } else if (quad.id === 'hujan_ekstrem_singkat') {
    takeaway = 'memiliki volume tinggi dalam hari hujan relatif sedikit; kejadian ekstrem harian perlu dicek terpisah.'
  } else if (quad.id === 'kering_defisit') {
    takeaway = 'relatif rendah sehingga perlu dipantau potensi defisit air atau kelengkapan datanya.'
  }

  return {
    estateName: sample.estateName,
    chText: formatRainfallInt(sample.totalRainfallMm),
    hhText: formatRainfallInt(sample.totalRainyDays),
    peakText: formatRainfallNumber(sample.intensityMmPerDay ?? 0, 1),
    quadrantName: quadrantLabels[quad.id].name,
    intensityLevelLabel,
    bubbleColor,
    takeaway,
  }
})

function handleDocKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape' && showGuide.value) {
    showGuide.value = false
  }
}

onMounted(() => {
  document.addEventListener('keydown', handleDocKeyDown)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', handleDocKeyDown)
})

const zoomIds = ['rainfall-quadrant-x', 'rainfall-quadrant-y'] as const
const estateFocusSpan = 50
const pinchDistanceStep = 0.15
const trackpadPinchInterval = 100
let pinchDistance: number | null = null
let pinchGesture = false
let lastTrackpadPinchAt = -Infinity
const insideZoom = {
  type: 'inside',
  filterMode: 'none',
  zoomOnMouseWheel: true,
  moveOnMouseMove: true,
  moveOnMouseWheel: false,
  preventDefaultMouseMove: false,
  throttle: 0,
} as const

const inspectedEstateHtml = computed(() => {
  const estate = activeEstates.value.find((item) => item.estateCode === inspectedEstateCode.value)
  if (!estate) return ''
  const { xThreshold, yThreshold } = thresholds.value
  const quadrant = classifyRainfallQuadrant(estate.totalRainfallMm, estate.totalRainyDays, xThreshold, yThreshold)
  const { name, shortRule } = quadrantLabels[quadrant.id]
  return formatRainfallQuadrantTooltip(estate, `${name} · ${shortRule}`, quadrant.badgeColor)
})

function hideHoverLabel() {
  chartRef.value?.dispatchAction({ type: 'hideTip' })
}

function setZoom(windows: ReadonlyArray<{ start: number; end: number }>) {
  hideHoverLabel()
  chartRef.value?.dispatchAction({
    type: 'dataZoom',
    batch: windows.map((window, index) => ({ dataZoomId: zoomIds[index], ...window })),
  })
}

function resetZoom() {
  setZoom(zoomIds.map(() => ({ start: 0, end: 100 })))
}

function focusEstate(estate: RainfallEstateOverview) {
  const currentZoom = chartRef.value?.getOption()?.dataZoom as Array<{
    id: string
    start: number
    end: number
  }> | undefined
  const { xMax, yMax } = axisBounds.value
  const centers = [estate.totalRainyDays / xMax, estate.totalRainfallMm / yMax]
  setZoom(centers.map((center, index) => {
    const zoom = currentZoom?.find(({ id }) => id === zoomIds[index])
    const span = zoom ? Math.min(estateFocusSpan, zoom.end - zoom.start) : estateFocusSpan
    const start = Math.max(0, Math.min(100 - span, center * 100 - span / 2))
    return { start, end: start + span }
  }))
}

function isOnPlot(clientX: number, clientY: number) {
  const rect = chartContainer.value?.getBoundingClientRect()
  return rect && chartRef.value?.containPixel({ gridIndex: 0 }, [clientX - rect.left, clientY - rect.top])
}

function touchDistance(a: Touch, b: Touch) {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
}

function handleTouchStart(event: TouchEvent) {
  const [a, b] = Array.from(event.touches)
  pinchGesture = Boolean(b)
  pinchDistance = a && b && isOnPlot((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2)
    ? touchDistance(a, b)
    : null
}

function handleTouchMove(event: TouchEvent) {
  const [a, b] = Array.from(event.touches)
  if (!a || !b || !pinchDistance) return
  if (event.cancelable) event.preventDefault()
  const distance = touchDistance(a, b)
  // ECharts applies a fixed zoom step per pinch event. Let small finger movements accumulate first.
  if (Math.abs(distance / pinchDistance - 1) < pinchDistanceStep) {
    event.stopPropagation()
    return
  }
  pinchDistance = distance
}

function endPinch() {
  pinchDistance = null
}

function handleTrackpadPinch(event: WheelEvent) {
  if (!event.ctrlKey || !isOnPlot(event.clientX, event.clientY)) return
  if (event.timeStamp - lastTrackpadPinchAt < trackpadPinchInterval) {
    if (event.cancelable) event.preventDefault()
    event.stopPropagation()
    return
  }
  lastTrackpadPinchAt = event.timeStamp
}

watch(
  () => [props.selectedEstate, props.selectedYear, props.bulanAwal, props.bulanAkhir, props.quadrantEstates],
  () => {
    inspectedEstateCode.value = null
    resetZoom()
  },
  { flush: 'post' },
)

function handlePointClick(params: { data?: unknown; event?: { event?: { type?: string } } }) {
  if (pinchGesture && params.event?.event?.type === 'touchend') return
  const estate = (params.data as { estate?: RainfallEstateOverview } | undefined)?.estate
  if (!estate) return
  inspectedEstateCode.value = estate.estateCode
  focusEstate(estate)
}

function closeInspector() {
  inspectedEstateCode.value = null
  chartContainer.value?.focus({ preventScroll: true })
}

const periodBadgeText = computed(() =>
  formatRainfallShortRangeBadge(props.bulanAwal, props.bulanAkhir, props.selectedYear),
)

const boundaryScopeLabel = computed(() =>
  props.selectedYear === 'ALL' ? 'Analisis Semua Tahun' : `Analisis Tahun ${props.selectedYear}`,
)

const axisBounds = computed(() => {
  const list = activeEstates.value
  const { xThreshold, yThreshold } = thresholds.value

  const maxXVal = Math.max(...list.map((e) => e.totalRainyDays), xThreshold * 1.45, 50)
  const maxYVal = Math.max(...list.map((e) => e.totalRainfallMm), yThreshold * 1.45, 1000)

  const xStep = maxXVal > 200 ? 25 : maxXVal > 100 ? 20 : 10
  const xMax = Math.ceil((maxXVal * 1.15) / xStep) * xStep

  const yStep = maxYVal > 3500 ? 500 : maxYVal > 1500 ? 500 : 250
  const yMax = Math.ceil((maxYVal * 1.16) / yStep) * yStep
  return { xMax, yMax }
})

const chartOption = computed(() => {
  const list = activeEstates.value
  const { xThreshold, yThreshold } = thresholds.value
  const { xMax, yMax } = axisBounds.value
  const compactLabels = chartWidth.value > 0 && chartWidth.value < 410

  function quadrantArea(
    id: keyof typeof quadrantLabels,
    position: 'insideTopLeft' | 'insideTopRight' | 'insideBottomLeft' | 'insideBottomRight',
    from: [number, number],
    to: [number, number],
  ) {
    const colors = RAINFALL_QUADRANT_DEFS[id]
    const { name, compactName } = quadrantLabels[id]
    return [
      {
        coord: from,
        itemStyle: { color: colors.areaColor },
        label: {
          show: true,
          position,
          distance: 5,
          formatter: compactLabels ? compactName : name,
          color: '#ffffff',
          fontSize: 10.5,
          fontWeight: 700,
          lineHeight: 13,
          backgroundColor: colors.badgeColor,
          borderRadius: 7,
          padding: [4, 9],
        },
      },
      { coord: to },
    ]
  }

  const backgroundEstates = isSingleEstateFocus.value
    ? list.filter((e) => e.estateCode !== props.selectedEstate)
    : list

  const selectedSpotlightEstates = isSingleEstateFocus.value
    ? list.filter((e) => e.estateCode === props.selectedEstate)
    : []

  const seriesData = backgroundEstates.map((estate) => {
    const isInspected = inspectedEstateCode.value === estate.estateCode
    const color = intensityColor(estate.intensityMmPerDay)
    const size = intensityBubbleSize(estate.intensityMmPerDay)

    return {
      value: [estate.totalRainyDays, estate.totalRainfallMm, estate.intensityMmPerDay ?? 0],
      estate,
      symbolSize: isInspected ? Math.max(size + 5, 22) : size,
      itemStyle: {
        color,
        opacity: isSingleEstateFocus.value && !isInspected ? 0.14 : 0.96,
        borderColor: isInspected ? '#059669' : '#ffffff',
        borderWidth: isInspected ? 3.5 : 2.5,
        shadowBlur: isInspected ? 14 : isSingleEstateFocus.value ? 0 : 8,
        shadowColor: isInspected
          ? 'rgba(5, 150, 105, 0.45)'
          : color === '#fff3b0'
            ? 'rgba(15, 23, 42, 0.28)'
            : 'rgba(15, 23, 42, 0.20)',
        shadowOffsetY: isSingleEstateFocus.value ? 0 : 2,
      },
      emphasis: {
        scale: 1.18,
        itemStyle: {
          opacity: 1,
          borderWidth: 3,
          shadowBlur: 14,
          shadowColor: 'rgba(15, 23, 42, 0.30)',
        },
      },
    }
  })

  const spotlightHaloData = selectedSpotlightEstates.map((estate) => {
    const size = intensityBubbleSize(estate.intensityMmPerDay)
    return {
      value: [estate.totalRainyDays, estate.totalRainfallMm, estate.intensityMmPerDay ?? 0],
      symbolSize: Math.max(size + 26, 48),
      itemStyle: {
        color: 'rgba(16, 185, 129, 0.22)',
        borderColor: '#059669',
        borderWidth: 2.5,
        borderType: 'dashed',
      },
    }
  })

  const spotlightSeriesData = selectedSpotlightEstates.map((estate) => {
    const isInspected = inspectedEstateCode.value === estate.estateCode
    const color = intensityColor(estate.intensityMmPerDay)
    const size = intensityBubbleSize(estate.intensityMmPerDay)

    return {
      value: [estate.totalRainyDays, estate.totalRainfallMm, estate.intensityMmPerDay ?? 0],
      estate,
      symbolSize: Math.max(size + 8, 26),
      itemStyle: {
        color,
        opacity: 1,
        borderColor: isInspected ? '#059669' : '#ffffff',
        borderWidth: 3.5,
        shadowBlur: 22,
        shadowColor: 'rgba(5, 150, 105, 0.70)',
        shadowOffsetY: 2,
      },
      emphasis: {
        scale: 1.15,
        itemStyle: {
          borderWidth: 4,
          shadowBlur: 26,
          shadowColor: 'rgba(5, 150, 105, 0.85)',
        },
      },
    }
  })

  return {
    animationDuration: 550,
    animationDurationUpdate: 0,
    animationEasing: 'cubicOut' as const,
    grid: {
      left: 51,
      right: 14,
      top: 8,
      bottom: 35,
    },
    dataZoom: [
      { ...insideZoom, id: zoomIds[0], xAxisIndex: 0 },
      { ...insideZoom, id: zoomIds[1], yAxisIndex: 0 },
    ],
    tooltip: {
      trigger: 'item',
      triggerOn: 'mousemove',
      position: 'top',
      confine: true,
      transitionDuration: 0,
      hideDelay: 0,
      backgroundColor: '#ffffff',
      borderColor: '#cbd5e1',
      borderWidth: 1,
      borderRadius: 6,
      padding: [3, 7],
      extraCssText: 'max-width: min(16rem, 80vw); white-space: normal; overflow-wrap: anywhere;',
      textStyle: { color: '#0f172a', fontSize: 11, fontWeight: 600 },
      formatter: (params: { data?: unknown }) => {
        const estate = (params.data as { estate?: RainfallEstateOverview } | undefined)?.estate
        return estate ? format.encodeHTML(`${estate.estateName} · ${estate.estateCode}`) : ''
      },
    },
    xAxis: {
      type: 'value',
      name: 'Rata-rata HH / tahun',
      nameLocation: 'middle',
      nameGap: 23,
      min: 0,
      max: xMax,
      nameTextStyle: { color: '#0f172a', fontSize: 12, fontWeight: 700 },
      axisLine: { show: true, lineStyle: { color: '#334155', width: 1.2 } },
      axisTick: { show: true, lineStyle: { color: '#475569' }, length: 4 },
      splitLine: { show: true, lineStyle: { color: 'rgba(15, 23, 42, 0.06)', width: 1 } },
      axisLabel: { color: '#1e293b', fontSize: 11, fontWeight: 500 },
    },
    yAxis: {
      type: 'value',
      name: 'Rata-rata CH / tahun (mm)',
      nameLocation: 'middle',
      nameGap: 40,
      min: 0,
      max: yMax,
      nameTextStyle: { color: '#0f172a', fontSize: 12, fontWeight: 700 },
      axisLine: { show: true, lineStyle: { color: '#334155', width: 1.2 } },
      axisTick: { show: true, lineStyle: { color: '#475569' }, length: 4 },
      splitLine: { show: true, lineStyle: { color: 'rgba(15, 23, 42, 0.06)', width: 1 } },
      axisLabel: {
        color: '#1e293b',
        fontSize: 11,
        fontWeight: 500,
        formatter: (v: number) => v.toLocaleString('id-ID'),
      },
    },
    series: [
      {
        type: 'scatter',
        z: 12,
        cursor: 'pointer',
        data: seriesData,
        markLine: {
          symbol: ['none', 'none'],
          silent: true,
          animation: false,
          z: 2,
          lineStyle: { color: '#1e293b', type: 'dashed', width: 1.8 },
          label: { show: false },
          data: [{ xAxis: xThreshold }, { yAxis: yThreshold }],
        },
        markArea: {
          silent: true,
          animation: false,
          z: 1,
          data: [
            quadrantArea('hujan_ekstrem_singkat', 'insideTopLeft', [0, yThreshold], [xThreshold, yMax]),
            quadrantArea('basah_intensif', 'insideTopRight', [xThreshold, yThreshold], [xMax, yMax]),
            quadrantArea('kering_defisit', 'insideBottomLeft', [0, 0], [xThreshold, yThreshold]),
            quadrantArea('hujan_merata', 'insideBottomRight', [xThreshold, 0], [xMax, yThreshold]),
          ],
        },
      },
      ...(spotlightHaloData.length
        ? [
            {
              type: 'scatter',
              z: 22,
              silent: true,
              animation: false,
              tooltip: { show: false },
              data: spotlightHaloData,
            },
            {
              type: 'scatter',
              z: 30,
              cursor: 'pointer',
              data: spotlightSeriesData,
            },
          ]
        : []),
    ],
  }
})
</script>

<template>
  <section
    aria-label="Kuadran Intensitas Hujan (CH vs Hari Hujan)"
    class="relative flex h-full min-w-0 flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-3 shadow-sm transition-shadow duration-200 hover:shadow-md sm:p-4"
  >
    <!-- Header matching reference layout -->
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="flex min-w-0 items-start gap-3">
        <div class="shrink-0 pt-0.5 text-emerald-700" aria-hidden="true">
          <HugeiconsIcon :icon="RainIcon" :size="30" :stroke-width="1.8" />
        </div>
        <div class="min-w-0">
          <h3 class="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 leading-snug">
            Kuadran Intensitas Hujan (CH vs Hari Hujan)
          </h3>
          <p class="mt-0.5 text-xs text-slate-500">
            Satu bubble per kebun: rata-rata tahunan CH dan HH, warna berdasarkan intensitas CH / HH.
          </p>
        </div>
      </div>

      <div ref="guideContainerRef" class="relative flex shrink-0 flex-wrap items-center gap-2">
        <div class="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-200/90 bg-emerald-50/90 px-3 py-1.5 text-xs font-bold text-emerald-800 shadow-2xs">
          <HugeiconsIcon :icon="Calendar01Icon" :size="14" class="text-emerald-700 shrink-0" aria-hidden="true" />
          <span>{{ periodBadgeText }}</span>
        </div>

        <button
          v-if="activeEstates.length"
          type="button"
          class="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-600 hover:border-emerald-300 hover:text-emerald-700 focus-visible:outline-2 focus-visible:outline-emerald-600"
          @click="resetZoom"
        >
          Reset Zoom
        </button>

        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-600"
          :class="
            showGuide
              ? 'border-emerald-500 bg-emerald-50 text-emerald-800 shadow-2xs'
              : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:bg-emerald-50/60 hover:text-emerald-700'
          "
          :aria-expanded="showGuide"
          aria-label="Panduan membaca diagram kuadran intensitas hujan"
          @click="showGuide = true"
        >
          <HugeiconsIcon :icon="InformationCircleIcon" :size="14" class="shrink-0" aria-hidden="true" />
          <span>Panduan</span>
        </button>
      </div>
    </div>

    <!-- Main Quadrant Scatter Canvas -->
    <div v-if="activeEstates.length === 0" class="flex h-[clamp(22rem,49vh,30rem)] items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
      Belum ada kebun aktif melapor pada cakupan filter ini.
    </div>
    <ClientOnly v-else>
      <div
        ref="chartContainer"
        tabindex="-1"
        class="h-[clamp(22rem,49vh,30rem)] w-full touch-pan-y"
        @wheel.capture="handleTrackpadPinch"
        @touchstart.capture="handleTouchStart"
        @touchmove.capture="handleTouchMove"
        @touchend.capture="endPinch"
        @touchcancel.capture="endPinch"
      >
        <VChart
          ref="chartRef"
          :option="chartOption"
          autoresize
          class="h-full w-full"
          @click="handlePointClick"
          @datazoom="hideHoverLabel"
        />
      </div>
      <template #fallback>
        <div class="flex h-[clamp(22rem,49vh,30rem)] w-full items-center justify-center rounded-xl bg-slate-50 text-xs text-slate-400">
          Menyiapkan kuadran intensitas hujan...
        </div>
      </template>
    </ClientOnly>

    <section
      v-if="inspectedEstateHtml"
      aria-label="Detail kebun terpilih"
      class="relative rounded-2xl border border-slate-200/85 bg-white p-3 shadow-2xs"
      @keydown.esc.stop="closeInspector"
    >
      <button
        type="button"
        aria-label="Tutup detail kebun"
        class="absolute right-3 top-3 inline-flex size-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-emerald-600"
        @click="closeInspector"
      >
        <HugeiconsIcon :icon="Cancel01Icon" :size="14" aria-hidden="true" />
      </button>
      <div class="[&>div]:w-full [&>div]:max-w-none [&>div>div:first-child]:pr-9" v-html="inspectedEstateHtml" />
    </section>

    <div v-else class="rounded-2xl border border-slate-200/85 bg-white px-4 py-3.5 shadow-2xs">
      <div class="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] xl:divide-x xl:divide-slate-200">
        <!-- Left Column: Warna Bubble -->
        <div class="space-y-2">
          <div>
            <p class="text-xs font-extrabold text-slate-900">Warna Bubble</p>
            <p class="text-[11px] text-slate-500">Intensitas rata-rata (mm/HH), skala relatif</p>
          </div>
          <div class="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
            <div
              v-for="tier in intensityTiers"
              :key="tier.key"
              class="flex items-center gap-2"
            >
              <span
                class="size-3.5 shrink-0 rounded-full shadow-2xs"
                :class="tier.needsDarkBorder ? 'border border-amber-400/90' : 'border border-white'"
                :style="{ backgroundColor: tier.color }"
                aria-hidden="true"
              />
              <div class="min-w-0 leading-tight">
                <span class="block text-[11px] font-bold text-slate-900">{{ tier.label }}</span>
                <span class="block text-[10px] tabular-nums text-slate-500">{{ tier.rangeLabel }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Right Column: Warna Kuadran -->
        <div class="space-y-2 xl:pl-4">
          <div>
            <p class="text-xs font-extrabold text-slate-900">Warna Kuadran</p>
            <p class="text-[11px] text-slate-500">Makna area pada sebaran CH vs Hari Hujan</p>
          </div>
          <div class="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
            <div
              v-for="(item, id) in quadrantLabels"
              :key="id"
              class="flex items-center gap-2.5"
            >
              <span
                class="size-7 shrink-0 rounded-lg border"
                :class="item.swatchBg"
                aria-hidden="true"
              />
              <div class="min-w-0 leading-tight">
                <span class="block text-[11.5px] font-bold text-slate-900">{{ item.name }}</span>
                <span class="block text-[10.5px] text-slate-500">{{ item.shortRule }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Visual Guide Modal (Reference Image 4 Style) -->
    <Teleport to="body">
      <div
        v-if="showGuide"
        role="dialog"
        aria-modal="true"
        aria-label="Panduan Membaca Diagram Kuadran Intensitas Hujan"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 backdrop-blur-2xs sm:p-5"
        @click.self="showGuide = false"
      >
        <div class="max-h-[90vh] w-full max-w-[740px] overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6 space-y-4">
          <!-- Modal Header -->
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-start gap-3">
              <div class="flex size-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200/80 bg-emerald-50 text-emerald-700">
                <HugeiconsIcon :icon="BookOpen01Icon" :size="20" :stroke-width="2" aria-hidden="true" />
              </div>
              <div>
                <h3 class="text-base sm:text-lg font-extrabold tracking-tight text-slate-900">
                  Panduan Membaca Diagram Kuadran Intensitas Hujan
                </h3>
                <p class="mt-0.5 text-xs text-slate-500">
                  Memahami posisi kuadran, ukuran, dan warna setiap bubble kebun secara cepat.
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Tutup panduan"
              class="inline-flex size-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
              @click="showGuide = false"
            >
              <HugeiconsIcon :icon="Cancel01Icon" :size="16" aria-hidden="true" />
            </button>
          </div>

          <!-- 1. Komponen Diagram -->
          <div class="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-3">
            <h4 class="text-sm font-extrabold text-slate-900">1. Komponen Diagram</h4>
            <div class="grid grid-cols-1 items-center gap-4 md:grid-cols-12">
              <!-- Mini Visual Quadrant Diagram -->
              <div class="md:col-span-6">
                <svg viewBox="0 0 260 175" class="w-full max-w-[280px] mx-auto" aria-hidden="true">
                  <!-- Axis captions -->
                  <text x="14" y="88" transform="rotate(-90 14 88)" text-anchor="middle" font-size="8.5" font-weight="700" fill="#475569">Total Curah Hujan (CH)</text>
                  <text x="144" y="169" text-anchor="middle" font-size="8.5" font-weight="700" fill="#475569">Rata-rata HH / tahun</text>

                  <!-- 4 Pastel Quadrants -->
                  <rect x="44" y="12" width="98" height="68" fill="#ffe4e6" fill-opacity="0.7" />
                  <rect x="142" y="12" width="102" height="68" fill="#e0f2fe" fill-opacity="0.75" />
                  <rect x="44" y="80" width="98" height="68" fill="#fef3c7" fill-opacity="0.72" />
                  <rect x="142" y="80" width="102" height="68" fill="#d1fae5" fill-opacity="0.72" />

                  <!-- Axes -->
                  <line x1="44" y1="12" x2="44" y2="148" stroke="#64748b" stroke-width="1.2" />
                  <line x1="44" y1="148" x2="244" y2="148" stroke="#64748b" stroke-width="1.2" />

                  <!-- Dashed Dynamic Threshold Crosshairs -->
                  <line x1="142" y1="12" x2="142" y2="148" stroke="#1e293b" stroke-width="1.2" stroke-dasharray="3.5 3" />
                  <line x1="44" y1="80" x2="244" y2="80" stroke="#1e293b" stroke-width="1.2" stroke-dasharray="3.5 3" />

                  <!-- Threshold Labels -->
                  <text x="40" y="83" text-anchor="end" font-size="7.5" font-weight="800" fill="#0f172a">{{ formatRainfallInt(thresholds.yThreshold) }}</text>
                  <text x="142" y="158" text-anchor="middle" font-size="7.5" font-weight="800" fill="#0f172a">{{ formatRainfallInt(thresholds.xThreshold) }}</text>

                  <!-- Sample Bubbles using our exact 5-color palette -->
                  <circle cx="98" cy="36" r="10" fill="#540b0e" stroke="#ffffff" stroke-width="1.4" />
                  <circle cx="76" cy="58" r="6.5" fill="#e09f3e" stroke="#ffffff" stroke-width="1.2" />
                  <circle cx="212" cy="34" r="11" fill="#335c67" stroke="#ffffff" stroke-width="1.4" />
                  <circle cx="176" cy="52" r="7.5" fill="#335c67" stroke="#ffffff" stroke-width="1.2" />
                  <circle cx="158" cy="64" r="5" fill="#e09f3e" stroke="#ffffff" stroke-width="1.1" />
                  <circle cx="74" cy="126" r="5" fill="#9e2a2b" stroke="#ffffff" stroke-width="1.1" />
                  <circle cx="102" cy="108" r="6" fill="#fff3b0" stroke="#d97706" stroke-width="1" />
                  <circle cx="192" cy="112" r="7" fill="#e09f3e" stroke="#ffffff" stroke-width="1.2" />
                  <circle cx="164" cy="128" r="5" fill="#fff3b0" stroke="#d97706" stroke-width="1" />
                </svg>
              </div>

              <!-- 3 Axis/Bubble Explanations -->
              <div class="space-y-3 md:col-span-6">
                <div class="flex items-start gap-2.5">
                  <div class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                    <HugeiconsIcon :icon="ArrowLeftRightIcon" :size="16" aria-hidden="true" />
                  </div>
                  <div class="min-w-0 leading-snug">
                    <p class="text-xs font-extrabold text-slate-900">Sumbu X – Hari Hujan (HH)</p>
                    <p class="mt-0.5 text-[11px] text-slate-500">Frekuensi terjadinya hujan dalam periode analisis (hari).</p>
                  </div>
                </div>

                <div class="flex items-start gap-2.5 border-t border-slate-100 pt-2.5">
                  <div class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                    <HugeiconsIcon :icon="ArrowUpDownIcon" :size="16" aria-hidden="true" />
                  </div>
                  <div class="min-w-0 leading-snug">
                    <p class="text-xs font-extrabold text-slate-900">Sumbu Y – Curah Hujan (CH)</p>
                    <p class="mt-0.5 text-[11px] text-slate-500">Rata-rata total curah hujan per tahun teramati pada rentang aktif (mm).</p>
                  </div>
                </div>

                <div class="flex items-start gap-2.5 border-t border-slate-100 pt-2.5">
                  <div class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                    <HugeiconsIcon :icon="CircleIcon" :size="16" aria-hidden="true" />
                  </div>
                  <div class="min-w-0 leading-snug">
                    <p class="text-xs font-extrabold text-slate-900">Bubble (Lingkaran)</p>
                    <p class="mt-0.5 text-[11px] text-slate-500">Mewakili 1 kebun; ukuran dan warnanya menandakan intensitas rata-rata (mm/HH).</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 2. Ukuran Bubble & 3. Warna Bubble -->
          <div class="grid grid-cols-1 gap-3.5 md:grid-cols-12">
            <!-- 2. Makna Ukuran Bubble -->
            <div class="rounded-2xl border border-slate-200/90 bg-white p-4 md:col-span-5 flex flex-col justify-between gap-3">
              <div>
                <div class="flex items-center gap-2">
                  <HugeiconsIcon :icon="CircleIcon" :size="16" class="text-emerald-700 shrink-0" aria-hidden="true" />
                  <h4 class="text-xs sm:text-sm font-extrabold text-slate-900">2. Makna Ukuran Bubble</h4>
                </div>
                <p class="mt-1 text-[11px] text-slate-500">
                  Makin besar lingkaran, makin tinggi intensitas rata-rata per hari hujan (mm/HH).
                </p>
              </div>
              <div class="flex items-end justify-around pt-1 text-center">
                <div class="flex flex-col items-center gap-1.5">
                  <span class="size-5 rounded-full bg-slate-400/70" aria-hidden="true" />
                  <span class="text-[10.5px] font-semibold text-slate-600 leading-tight">Intensitas<br>rendah</span>
                </div>
                <div class="flex flex-col items-center gap-1.5">
                  <span class="size-8 rounded-full bg-slate-500/75" aria-hidden="true" />
                  <span class="text-[10.5px] font-semibold text-slate-600 leading-tight">Intensitas<br>sedang</span>
                </div>
                <div class="flex flex-col items-center gap-1.5">
                  <span class="size-12 rounded-full bg-slate-600/80" aria-hidden="true" />
                  <span class="text-[10.5px] font-semibold text-slate-600 leading-tight">Intensitas<br>tinggi</span>
                </div>
              </div>
            </div>

            <!-- 3. Makna Warna Bubble -->
            <div class="rounded-2xl border border-slate-200/90 bg-white p-4 md:col-span-7 flex flex-col justify-between gap-3">
              <div>
                <div class="flex items-center gap-2">
                  <HugeiconsIcon :icon="PaintBoardIcon" :size="16" class="text-emerald-700 shrink-0" aria-hidden="true" />
                  <h4 class="text-xs sm:text-sm font-extrabold text-slate-900">3. Makna Warna Bubble (Intensitas Rata-rata)</h4>
                </div>
                <p class="mt-1 text-[11px] text-slate-500">
                  Lima tingkat relatif dari intensitas rata-rata kebun pada filter aktif; ini bukan kategori BMKG harian.
                </p>
              </div>
              <div class="grid grid-cols-5 gap-1.5 pt-1 text-center">
                <div
                  v-for="tier in intensityTiers"
                  :key="tier.key"
                  class="flex flex-col items-center gap-1.5"
                >
                  <span
                    class="size-7 rounded-full shadow-2xs"
                    :class="tier.needsDarkBorder ? 'border border-amber-400/90' : 'border border-white'"
                    :style="{ backgroundColor: tier.color }"
                    aria-hidden="true"
                  />
                  <div class="leading-tight">
                    <span class="block text-[10.5px] font-extrabold text-slate-800">{{ tier.label }}</span>
                    <span class="block text-[9.5px] text-slate-500 tabular-nums">{{ tier.rangeLabel }}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 4. Makna Warna Kuadran -->
          <div class="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-3">
            <div>
              <div class="flex items-center gap-2">
                <HugeiconsIcon :icon="GridViewIcon" :size="16" class="text-emerald-700 shrink-0" aria-hidden="true" />
                <h4 class="text-xs sm:text-sm font-extrabold text-slate-900">4. Makna Warna Kuadran (Kondisi Curah Hujan Kebun)</h4>
              </div>
              <p class="mt-1 text-[11px] text-slate-500">
                Batas garis putus-putus saat ini ({{ boundaryScopeLabel }}):
                <strong class="text-slate-800">CH {{ formatRainfallInt(thresholds.yThreshold) }} mm</strong> dan
                <strong class="text-slate-800">HH {{ formatRainfallInt(thresholds.xThreshold) }} hari</strong>.
              </p>
            </div>

            <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div
                v-for="card in quadrantGuideCards"
                :key="card.name"
                class="flex items-start gap-2.5 rounded-xl border p-3"
                :class="card.cardClass"
              >
                <div class="mt-0.5 shrink-0" :class="card.iconClass">
                  <HugeiconsIcon :icon="card.icon" :size="20" :stroke-width="2" aria-hidden="true" />
                </div>
                <div class="min-w-0 leading-snug">
                  <p class="text-xs font-extrabold" :class="card.titleClass">{{ card.name }}</p>
                  <p class="mt-0.5 text-[10.5px] font-bold text-slate-700">{{ card.rule }}</p>
                  <p class="mt-1 text-[11px] text-slate-600">{{ card.desc }}</p>
                </div>
              </div>
            </div>
          </div>

          <!-- 5. Contoh Pembacaan Cepat -->
          <div class="rounded-2xl border border-emerald-200/90 bg-emerald-50/75 px-4 py-3 text-xs text-slate-700 space-y-1">
            <div class="flex items-center gap-1.5 font-extrabold text-emerald-900">
              <HugeiconsIcon :icon="InformationCircleIcon" :size="16" class="text-emerald-700 shrink-0" aria-hidden="true" />
              <span>Contoh Pembacaan Cepat</span>
            </div>
            <p v-if="readingExample" class="text-[11.5px] leading-relaxed text-slate-700">
              Kebun <strong class="text-slate-900">{{ readingExample.estateName }}</strong> berada di area
              <strong class="text-slate-900">{{ readingExample.quadrantName }}</strong>
              (CH <strong>{{ readingExample.chText }} mm</strong>, <strong>{{ readingExample.hhText }} HH</strong>)
              dengan bubble kategori
              <span class="inline-flex items-center gap-1 align-middle font-bold text-slate-900">
                <span class="inline-block size-2.5 rounded-full border border-white/80" :style="{ backgroundColor: readingExample.bubbleColor }" />
                {{ readingExample.intensityLevelLabel }}
              </span>
              (intensitas <strong>{{ readingExample.peakText }} mm/HH</strong>) → artinya curah hujan {{ readingExample.takeaway }}
            </p>
            <p v-else class="text-[11.5px] leading-relaxed text-slate-700">
              Lihat posisi kuadran untuk membaca volume vs frekuensi hujan, lalu cek warna dan ukuran bubble untuk membandingkan intensitas rata-rata antar kebun.
            </p>
            <p class="text-[11px] font-medium text-emerald-800">
              Arahkan kursor ke bubble untuk melihat identitas kebun. Klik atau ketuk bubble untuk memperbesar area kebun dan membuka detail.
              Gunakan roda mouse di area plot atau cubit untuk zoom, lalu geser plot untuk menelusurinya.
            </p>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>
