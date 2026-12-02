<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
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
import type { RainfallEstateSummary } from '../../../../shared/api/rainfall'
import {
  classifyRainfallQuadrant,
  computeQuadrantBubbleSize,
  computeQuadrantThresholds,
  formatDateIndoShort,
  formatRainfallInt,
  formatRainfallNumber,
  formatRainfallShortRangeBadge,
  getBmkgVisualMeta,
  getQuadrantBmkgColor,
  QUADRANT_INTENSITY_TIERS,
  RAINFALL_QUADRANT_DEFS,
} from '~/utils/rainfallPresentation'

const props = withDefaults(
  defineProps<{
    quadrantEstates: RainfallEstateSummary[]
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

const thresholds = computed(() => computeQuadrantThresholds(activeEstates.value))

const isSingleEstateFocus = computed(() => props.selectedEstate !== 'ALL')

// Nama kebun pada titik hanya muncul saat titik diklik (pin toggle) atau saat di-hover (via tooltip/emphasis)
const pinnedKey = ref<string | null>(null)
const showGuide = ref(false)
const guideContainerRef = ref<HTMLElement | null>(null)

const quadrantLegendSwatches = [
  {
    id: 'hujan_ekstrem_singkat' as const,
    name: RAINFALL_QUADRANT_DEFS.hujan_ekstrem_singkat.name,
    shortRule: 'CH tinggi, HH rendah',
    swatchBg: 'bg-rose-100 border-rose-200/80',
  },
  {
    id: 'kering_defisit' as const,
    name: RAINFALL_QUADRANT_DEFS.kering_defisit.name,
    shortRule: 'CH rendah, HH rendah',
    swatchBg: 'bg-amber-100 border-amber-200/80',
  },
  {
    id: 'hujan_merata' as const,
    name: RAINFALL_QUADRANT_DEFS.hujan_merata.name,
    shortRule: 'CH rendah, HH tinggi',
    swatchBg: 'bg-emerald-100 border-emerald-200/80',
  },
  {
    id: 'basah_intensif' as const,
    name: RAINFALL_QUADRANT_DEFS.basah_intensif.name,
    shortRule: 'CH tinggi, HH tinggi',
    swatchBg: 'bg-sky-100 border-sky-200/80',
  },
] as const

const quadrantGuideCards = computed(() => {
  const chTh = formatRainfallInt(thresholds.value.yThreshold)
  const hhTh = formatRainfallInt(thresholds.value.xThreshold)
  return [
    {
      name: RAINFALL_QUADRANT_DEFS.hujan_ekstrem_singkat.name,
      rule: `CH tinggi (≥ ${chTh} mm) · HH rendah (< ${hhTh} hari)`,
      desc: 'Volume hujan besar, namun turun dalam hari hujan yang relatif singkat.',
      cardClass: 'bg-rose-50/90 border-rose-200/70',
      titleClass: 'text-rose-800',
      iconClass: 'text-rose-600',
      icon: FlashIcon,
    },
    {
      name: RAINFALL_QUADRANT_DEFS.basah_intensif.name,
      rule: `CH tinggi (≥ ${chTh} mm) · HH tinggi (≥ ${hhTh} hari)`,
      desc: 'Curah hujan tinggi dan sering terjadi sepanjang periode analisis.',
      cardClass: 'bg-sky-50/90 border-sky-200/70',
      titleClass: 'text-sky-800',
      iconClass: 'text-sky-600',
      icon: CloudAngledRainIcon,
    },
    {
      name: RAINFALL_QUADRANT_DEFS.kering_defisit.name,
      rule: `CH rendah (< ${chTh} mm) · HH rendah (< ${hhTh} hari)`,
      desc: 'Total volume dan frekuensi hujan rendah (potensi defisit air atau data parsial).',
      cardClass: 'bg-amber-50/90 border-amber-200/70',
      titleClass: 'text-amber-800',
      iconClass: 'text-amber-600',
      icon: Sun01Icon,
    },
    {
      name: RAINFALL_QUADRANT_DEFS.hujan_merata.name,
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
    (a, b) => (b.maxDailyMm - a.maxDailyMm) || (b.totalRainfallMm - a.totalRainfallMm),
  )[0]
  if (!sample) return null

  const quad = classifyRainfallQuadrant(
    sample.totalRainfallMm,
    sample.totalRainyDays,
    thresholds.value.xThreshold,
    thresholds.value.yThreshold,
  )
  const bmkg = getBmkgVisualMeta(sample.maxDailyBmkg)
  const bubbleColor = getQuadrantBmkgColor(sample.maxDailyBmkg)

  let takeaway = 'terdistribusi relatif seimbang.'
  if (quad.id === 'basah_intensif') {
    takeaway = 'sangat tinggi dan sering, sehingga perlu menjaga kelancaran drainase kebun.'
  } else if (quad.id === 'hujan_ekstrem_singkat') {
    takeaway = 'didominasi lonjakan hujan deras singkat yang berisiko genangan atau banjir kilat.'
  } else if (quad.id === 'kering_defisit') {
    takeaway = 'relatif rendah sehingga perlu dipantau potensi defisit air atau kelengkapan datanya.'
  }

  return {
    estateName: sample.estateName,
    chText: formatRainfallInt(sample.totalRainfallMm),
    hhText: formatRainfallInt(sample.totalRainyDays),
    peakText: formatRainfallNumber(sample.maxDailyMm, 1),
    quadrantName: quad.name,
    bmkgLabel: bmkg?.shortLabel ?? 'Sedang',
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

watch(
  () => [props.selectedEstate, props.selectedYear, props.bulanAwal, props.bulanAkhir],
  () => {
    pinnedKey.value = null
  },
)

function handlePointClick(params: any) {
  const estate: RainfallEstateSummary | undefined = params?.data?.estate
  if (!estate) {
    pinnedKey.value = null
    return
  }
  const key = `${estate.estateCode}|${estate.year}`
  pinnedKey.value = pinnedKey.value === key ? null : key
}

function handleZrClick(event: any) {
  if (!event?.target) {
    pinnedKey.value = null
  }
}

const periodBadgeText = computed(() =>
  formatRainfallShortRangeBadge(props.bulanAwal, props.bulanAkhir, props.selectedYear),
)

const boundaryScopeLabel = computed(() =>
  props.selectedYear === 'ALL' ? 'Analisis Semua Tahun' : `Analisis Tahun ${props.selectedYear}`,
)

const chartOption = computed(() => {
  const list = activeEstates.value
  const { xThreshold, yThreshold } = thresholds.value

  const maxXVal = Math.max(...list.map((e) => e.totalRainyDays), xThreshold * 1.45, 50)
  const maxYVal = Math.max(...list.map((e) => e.totalRainfallMm), yThreshold * 1.45, 1000)

  const xStep = maxXVal > 200 ? 25 : maxXVal > 100 ? 20 : 10
  const xMax = Math.ceil((maxXVal * 1.15) / xStep) * xStep

  const yStep = maxYVal > 3500 ? 500 : maxYVal > 1500 ? 500 : 250
  const yMax = Math.ceil((maxYVal * 1.16) / yStep) * yStep

  const resolveLabelPosition = (estate: RainfallEstateSummary) => {
    if (estate.totalRainfallMm > yMax * 0.84) {
      return estate.totalRainyDays > xMax * 0.65 ? 'left' : 'right'
    }
    if (estate.totalRainyDays > xMax * 0.82) return 'left'
    if (estate.totalRainyDays < xMax * 0.14) return 'right'
    return 'top'
  }

  const backgroundEstates = isSingleEstateFocus.value
    ? list.filter((e) => e.estateCode !== props.selectedEstate)
    : list

  const selectedSpotlightEstates = isSingleEstateFocus.value
    ? list.filter((e) => e.estateCode === props.selectedEstate)
    : []

  const seriesData = backgroundEstates.map((estate) => {
    const rowKey = `${estate.estateCode}|${estate.year}`
    const isPinned = pinnedKey.value === rowKey
    const color = getQuadrantBmkgColor(estate.maxDailyBmkg)
    const size = computeQuadrantBubbleSize(estate.maxDailyMm)
    const labelPos = resolveLabelPosition(estate)
    const calloutText =
      props.selectedYear === 'ALL'
        ? `${estate.estateName} (${estate.year})`
        : estate.estateName

    return {
      value: [estate.totalRainyDays, Number(estate.totalRainfallMm.toFixed(1)), estate.maxDailyMm],
      estate,
      symbolSize: isPinned ? Math.max(size + 5, 22) : size,
      itemStyle: {
        color,
        opacity: isSingleEstateFocus.value ? 0.14 : 0.96,
        borderColor: isPinned ? '#059669' : '#ffffff',
        borderWidth: isPinned ? 3.5 : 2.5,
        shadowBlur: isSingleEstateFocus.value ? 0 : isPinned ? 14 : 8,
        shadowColor: isPinned
          ? 'rgba(5, 150, 105, 0.45)'
          : color === '#fff3b0'
            ? 'rgba(15, 23, 42, 0.28)'
            : 'rgba(15, 23, 42, 0.20)',
        shadowOffsetY: isSingleEstateFocus.value ? 0 : 2,
      },
      label: {
        show: isPinned,
        position: labelPos,
        distance: 10,
        formatter: calloutText,
        color: '#0f172a',
        fontSize: 11,
        fontWeight: 700,
        backgroundColor: '#ffffff',
        borderColor: '#10b981',
        borderWidth: 1.5,
        borderRadius: 8,
        padding: [4, 8],
        shadowBlur: 10,
        shadowColor: 'rgba(15, 23, 42, 0.16)',
        shadowOffsetY: 2,
      },
      emphasis: {
        scale: 1.18,
        itemStyle: {
          opacity: 1,
          borderWidth: 3,
          shadowBlur: 14,
          shadowColor: 'rgba(15, 23, 42, 0.30)',
        },
        label: {
          show: true,
          position: labelPos,
          distance: 10,
          formatter: calloutText,
          color: '#0f172a',
          fontSize: 11,
          fontWeight: 700,
          backgroundColor: '#ffffff',
          borderColor: '#cbd5e1',
          borderWidth: 1,
          borderRadius: 8,
          padding: [4, 8],
          shadowBlur: 10,
          shadowColor: 'rgba(15, 23, 42, 0.16)',
          shadowOffsetY: 2,
        },
      },
    }
  })

  const spotlightHaloData = selectedSpotlightEstates.map((estate) => {
    const size = computeQuadrantBubbleSize(estate.maxDailyMm)
    return {
      value: [estate.totalRainyDays, Number(estate.totalRainfallMm.toFixed(1)), estate.maxDailyMm],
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
    const color = getQuadrantBmkgColor(estate.maxDailyBmkg)
    const size = computeQuadrantBubbleSize(estate.maxDailyMm)
    const labelPos = resolveLabelPosition(estate)
    const calloutText =
      props.selectedYear === 'ALL'
        ? `${estate.estateName} (${estate.year})`
        : estate.estateName

    return {
      value: [estate.totalRainyDays, Number(estate.totalRainfallMm.toFixed(1)), estate.maxDailyMm],
      estate,
      symbolSize: Math.max(size + 8, 26),
      itemStyle: {
        color,
        opacity: 1,
        borderColor: '#ffffff',
        borderWidth: 3.5,
        shadowBlur: 22,
        shadowColor: 'rgba(5, 150, 105, 0.70)',
        shadowOffsetY: 2,
      },
      label: {
        show: true,
        position: labelPos,
        distance: 14,
        formatter: calloutText,
        color: '#ffffff',
        fontSize: 11.5,
        fontWeight: 800,
        backgroundColor: '#047857',
        borderColor: '#ffffff',
        borderWidth: 2,
        borderRadius: 999,
        padding: [5, 11],
        shadowBlur: 14,
        shadowColor: 'rgba(6, 78, 59, 0.36)',
        shadowOffsetY: 3,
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
    animationEasing: 'cubicOut',
    grid: {
      left: 64,
      right: 18,
      top: 16,
      bottom: 46,
      containLabel: false,
    },
    tooltip: {
      trigger: 'item',
      appendToBody: true,
      confine: true,
      backgroundColor: '#ffffff',
      borderColor: '#e2e8f0',
      borderWidth: 1,
      borderRadius: 14,
      padding: [12, 15],
      extraCssText:
        'z-index: 9999; max-width: 275px; white-space: normal; box-shadow: 0 14px 34px rgba(15, 23, 42, 0.18);',
      textStyle: { color: '#0f172a', fontSize: 12 },
      formatter: (params: any) => {
        const estate: RainfallEstateSummary | undefined = params?.data?.estate
        if (!estate) return ''
        const quad = classifyRainfallQuadrant(
          estate.totalRainfallMm,
          estate.totalRainyDays,
          xThreshold,
          yThreshold,
        )
        const bmkgMeta = getBmkgVisualMeta(estate.maxDailyBmkg)
        const intensity =
          estate.intensityMmPerDay !== null
            ? `${formatRainfallNumber(estate.intensityMmPerDay, 1)} mm/HH`
            : '—'
        const peakDate = estate.maxDailyDateIso ? formatDateIndoShort(estate.maxDailyDateIso) : '—'

        return `
          <div style="min-width:205px">
            <div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px">
              <strong style="font-size:15px;font-weight:800;color:#0f172a;letter-spacing:-0.01em">${estate.estateName}</strong>
              <span style="font-size:11px;font-weight:700;color:#64748b">${estate.year}</span>
            </div>
            <div style="margin-top:6px;margin-bottom:10px">
              <span style="display:inline-block;border-radius:999px;background:${quad.badgeColor};color:#ffffff;font-size:11px;font-weight:700;padding:2.5px 10px;line-height:1.35">
                ${quad.name}
              </span>
            </div>
            <div style="border-top:1px solid #e2e8f0;padding-top:8px;display:grid;grid-template-columns:auto 1fr;gap:5px 14px;font-size:12px;line-height:1.4">
              <span style="color:#475569;font-weight:500">CH</span>
              <strong style="text-align:right;color:#0f172a;font-variant-numeric:tabular-nums">${formatRainfallInt(estate.totalRainfallMm)} mm</strong>
              <span style="color:#475569;font-weight:500">HH</span>
              <strong style="text-align:right;color:#0f172a;font-variant-numeric:tabular-nums">${formatRainfallInt(estate.totalRainyDays)} hari</strong>
              <span style="color:#475569;font-weight:500">Max harian</span>
              <strong style="text-align:right;color:#0f172a;font-variant-numeric:tabular-nums">${formatRainfallNumber(estate.maxDailyMm, 1)} mm</strong>
              <span style="color:#475569;font-weight:500">Intensitas</span>
              <strong style="text-align:right;color:#334155;font-variant-numeric:tabular-nums">${intensity}</strong>
            </div>
            <div style="margin-top:8px;padding:6px 8px;border-radius:8px;background:#f8fafc;border:1px solid #e2e8f0;font-size:10.5px;line-height:1.4;color:#475569">
              <span style="font-weight:700;color:#0f172a">${bmkgMeta ? bmkgMeta.shortLabel : '—'}</span>
              <span> (${peakDate}) · ${quad.riskNote}</span>
            </div>
          </div>
        `
      },
    },
    xAxis: {
      type: 'value',
      name: 'Total Hari Hujan (HH)',
      nameLocation: 'middle',
      nameGap: 30,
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
      name: 'Total Curah Hujan (CH) (mm)',
      nameLocation: 'middle',
      nameGap: 50,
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
            [
              {
                coord: [0, yThreshold],
                itemStyle: { color: RAINFALL_QUADRANT_DEFS.hujan_ekstrem_singkat.areaColor },
                label: {
                  show: true,
                  position: 'insideTopLeft',
                  distance: 10,
                  formatter: RAINFALL_QUADRANT_DEFS.hujan_ekstrem_singkat.name,
                  color: '#ffffff',
                  fontSize: 11.5,
                  fontWeight: 800,
                  backgroundColor: RAINFALL_QUADRANT_DEFS.hujan_ekstrem_singkat.badgeColor,
                  borderColor: '#ffffff',
                  borderWidth: 2,
                  borderRadius: 999,
                  padding: [5, 13],
                  shadowBlur: 8,
                  shadowColor: 'rgba(15, 23, 42, 0.16)',
                  shadowOffsetY: 2,
                },
              },
              { coord: [xThreshold, yMax] },
            ],
            [
              {
                coord: [xThreshold, yThreshold],
                itemStyle: { color: RAINFALL_QUADRANT_DEFS.basah_intensif.areaColor },
                label: {
                  show: true,
                  position: 'insideTopRight',
                  distance: 10,
                  formatter: RAINFALL_QUADRANT_DEFS.basah_intensif.name,
                  color: '#ffffff',
                  fontSize: 11.5,
                  fontWeight: 800,
                  backgroundColor: RAINFALL_QUADRANT_DEFS.basah_intensif.badgeColor,
                  borderColor: '#ffffff',
                  borderWidth: 2,
                  borderRadius: 999,
                  padding: [5, 14],
                  shadowBlur: 8,
                  shadowColor: 'rgba(15, 23, 42, 0.16)',
                  shadowOffsetY: 2,
                },
              },
              { coord: [xMax, yMax] },
            ],
            [
              {
                coord: [0, 0],
                itemStyle: { color: RAINFALL_QUADRANT_DEFS.kering_defisit.areaColor },
                label: {
                  show: true,
                  position: 'insideBottomLeft',
                  distance: 10,
                  formatter: RAINFALL_QUADRANT_DEFS.kering_defisit.name,
                  color: '#ffffff',
                  fontSize: 11.5,
                  fontWeight: 800,
                  backgroundColor: RAINFALL_QUADRANT_DEFS.kering_defisit.badgeColor,
                  borderColor: '#ffffff',
                  borderWidth: 2,
                  borderRadius: 999,
                  padding: [5, 13],
                  shadowBlur: 8,
                  shadowColor: 'rgba(15, 23, 42, 0.16)',
                  shadowOffsetY: 2,
                },
              },
              { coord: [xThreshold, yThreshold] },
            ],
            [
              {
                coord: [xThreshold, 0],
                itemStyle: { color: RAINFALL_QUADRANT_DEFS.hujan_merata.areaColor },
                label: {
                  show: true,
                  position: 'insideBottomRight',
                  distance: 10,
                  formatter: RAINFALL_QUADRANT_DEFS.hujan_merata.name,
                  color: '#ffffff',
                  fontSize: 11.5,
                  fontWeight: 800,
                  backgroundColor: RAINFALL_QUADRANT_DEFS.hujan_merata.badgeColor,
                  borderColor: '#ffffff',
                  borderWidth: 2,
                  borderRadius: 999,
                  padding: [5, 14],
                  shadowBlur: 8,
                  shadowColor: 'rgba(15, 23, 42, 0.16)',
                  shadowOffsetY: 2,
                },
              },
              { coord: [xMax, yThreshold] },
            ],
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
    class="relative flex h-full min-w-0 flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm transition-shadow duration-200 hover:shadow-md"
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
            Sebaran kebun berdasarkan total curah hujan, frekuensi hari hujan, dan intensitas puncak harian.
          </p>
        </div>
      </div>

      <div ref="guideContainerRef" class="relative flex shrink-0 flex-wrap items-center gap-2">
        <div class="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-200/90 bg-emerald-50/90 px-3 py-1.5 text-xs font-bold text-emerald-800 shadow-2xs">
          <HugeiconsIcon :icon="Calendar01Icon" :size="14" class="text-emerald-700 shrink-0" aria-hidden="true" />
          <span>{{ periodBadgeText }}</span>
        </div>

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
    <div v-if="activeEstates.length === 0" class="flex h-[320px] items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
      Belum ada kebun aktif melapor pada cakupan filter ini.
    </div>
    <ClientOnly v-else>
      <div class="h-[325px] w-full sm:h-[345px]">
        <VChart
          :option="chartOption"
          autoresize
          class="h-full w-full"
          @click="handlePointClick"
          @zr:click="handleZrClick"
        />
      </div>
      <template #fallback>
        <div class="flex h-[325px] w-full items-center justify-center rounded-xl bg-slate-50 text-xs text-slate-400">
          Menyiapkan kuadran intensitas hujan...
        </div>
      </template>
    </ClientOnly>

    <!-- Clean 2-Column Bottom Legend Bar (Reference Image 3 Style) -->
    <div class="rounded-2xl border border-slate-200/85 bg-white px-4 py-3.5 shadow-2xs">
      <div class="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] xl:divide-x xl:divide-slate-200">
        <!-- Left Column: Warna Bubble -->
        <div class="space-y-2">
          <div>
            <p class="text-xs font-extrabold text-slate-900">Warna Bubble</p>
            <p class="text-[11px] text-slate-500">Intensitas maksimum harian (mm/hari)</p>
          </div>
          <div class="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
            <div
              v-for="tier in QUADRANT_INTENSITY_TIERS"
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
                <span class="block text-[11px] font-bold text-slate-900 tabular-nums">{{ tier.rangeLabel }}</span>
                <span class="block text-[10px] text-slate-500">{{ tier.label }}</span>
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
              v-for="item in quadrantLegendSwatches"
              :key="item.id"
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
                  <text x="144" y="169" text-anchor="middle" font-size="8.5" font-weight="700" fill="#475569">Total Hari Hujan (HH)</text>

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
                    <p class="mt-0.5 text-[11px] text-slate-500">Total akumulasi volume curah hujan pada periode aktif (mm).</p>
                  </div>
                </div>

                <div class="flex items-start gap-2.5 border-t border-slate-100 pt-2.5">
                  <div class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                    <HugeiconsIcon :icon="CircleIcon" :size="16" aria-hidden="true" />
                  </div>
                  <div class="min-w-0 leading-snug">
                    <p class="text-xs font-extrabold text-slate-900">Bubble (Lingkaran)</p>
                    <p class="mt-0.5 text-[11px] text-slate-500">Mewakili 1 kebun; ukuran dan warnanya menandakan puncak hujan harian.</p>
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
                  Makin besar lingkaran, makin tinggi rekor puncak hujan harian (mm/hari) di kebun tersebut.
                </p>
              </div>
              <div class="flex items-end justify-around pt-1 text-center">
                <div class="flex flex-col items-center gap-1.5">
                  <span class="size-5 rounded-full bg-slate-400/70" aria-hidden="true" />
                  <span class="text-[10.5px] font-semibold text-slate-600 leading-tight">Puncak<br>rendah</span>
                </div>
                <div class="flex flex-col items-center gap-1.5">
                  <span class="size-8 rounded-full bg-slate-500/75" aria-hidden="true" />
                  <span class="text-[10.5px] font-semibold text-slate-600 leading-tight">Puncak<br>sedang</span>
                </div>
                <div class="flex flex-col items-center gap-1.5">
                  <span class="size-12 rounded-full bg-slate-600/80" aria-hidden="true" />
                  <span class="text-[10.5px] font-semibold text-slate-600 leading-tight">Puncak<br>tinggi</span>
                </div>
              </div>
            </div>

            <!-- 3. Makna Warna Bubble -->
            <div class="rounded-2xl border border-slate-200/90 bg-white p-4 md:col-span-7 flex flex-col justify-between gap-3">
              <div>
                <div class="flex items-center gap-2">
                  <HugeiconsIcon :icon="PaintBoardIcon" :size="16" class="text-emerald-700 shrink-0" aria-hidden="true" />
                  <h4 class="text-xs sm:text-sm font-extrabold text-slate-900">3. Makna Warna Bubble (Puncak Harian BMKG)</h4>
                </div>
                <p class="mt-1 text-[11px] text-slate-500">
                  Menunjukkan kategori intensitas berdasarkan curah hujan harian maksimum kebun.
                </p>
              </div>
              <div class="grid grid-cols-5 gap-1.5 pt-1 text-center">
                <div
                  v-for="tier in QUADRANT_INTENSITY_TIERS"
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
                {{ readingExample.bmkgLabel }}
              </span>
              (puncak <strong>{{ readingExample.peakText }} mm/hari</strong>) → artinya curah hujan {{ readingExample.takeaway }}
            </p>
            <p v-else class="text-[11.5px] leading-relaxed text-slate-700">
              Lihat posisi kuadran untuk membaca volume vs frekuensi hujan, lalu cek warna dan ukuran bubble untuk menilai risiko puncak hujan harian kebun.
            </p>
            <p class="text-[11px] font-medium text-emerald-800">
              Tips: Arahkan kursor untuk detail angka, atau klik bubble kebun untuk menyematkan label namanya.
            </p>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>
