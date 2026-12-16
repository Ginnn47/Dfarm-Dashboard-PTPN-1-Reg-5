<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import VChart from 'vue-echarts'
import { RankingIcon } from '@hugeicons/core-free-icons'
import type { RainfallEstateOverview } from '../../../../shared/rainfall/calculator'
import {
  formatDateIndoShort,
  formatRainfallInt,
  formatRainfallNumber,
  getBmkgVisualMeta,
  getQuadrantBmkgColor,
  sortRainfallRanking,
  type RainfallRankingSortMode,
} from '~/utils/rainfallPresentation'

const props = defineProps<{
  estateSummaries: RainfallEstateOverview[]
  selectedYear: 'ALL' | number
}>()

const sortMode = ref<RainfallRankingSortMode>('wettest')

function setPresentationMode(modeIndex: 0 | 1) {
  sortMode.value = modeIndex === 1 ? 'driest' : 'wettest'
}

defineExpose({ setPresentationMode })

const sortTabs: Array<{ key: RainfallRankingSortMode; label: string }> = [
  { key: 'wettest', label: 'Terbasah' },
  { key: 'driest', label: 'Terkering' },
  { key: 'extreme', label: 'Puncak Ekstrem' },
]

const rankedEstates = computed(() => sortRainfallRanking(props.estateSummaries, sortMode.value)
  .filter((estate) => sortMode.value !== 'extreme' || estate.hasDailyPeak))

const VISIBLE_ROWS = 10
const scrollStartIndex = ref(0)
const chartRef = ref<InstanceType<typeof VChart> | null>(null)

const needsScroll = computed(() => rankedEstates.value.length > VISIBLE_ROWS)
const maxStartIndex = computed(() => Math.max(0, rankedEstates.value.length - VISIBLE_ROWS))

const chartHeightPx = computed(() => {
  const visibleRows = Math.min(Math.max(rankedEstates.value.length, 4), VISIBLE_ROWS)
  return Math.max(240, visibleRows * 38 + 44)
})

function syncChartDataZoom(startIdx: number) {
  const instance = chartRef.value as any
  if (!instance || !needsScroll.value) return
  const total = rankedEstates.value.length
  const clampedStart = Math.max(0, Math.min(maxStartIndex.value, startIdx))
  const endVal = Math.min(clampedStart + VISIBLE_ROWS - 1, Math.max(0, total - 1))
  const payload = {
    type: 'dataZoom',
    dataZoomIndex: 0,
    startValue: clampedStart,
    endValue: endVal,
  }
  if (typeof instance.dispatchAction === 'function') {
    instance.dispatchAction(payload)
  } else if (instance.chart && typeof instance.chart.dispatchAction === 'function') {
    instance.chart.dispatchAction(payload)
  }
}

function handleDataZoom(event: any) {
  if (!needsScroll.value) return
  const total = rankedEstates.value.length
  if (total <= VISIBLE_ROWS) {
    scrollStartIndex.value = 0
    return
  }

  let nextStart: number | null = null
  const instance = chartRef.value as any
  const currentOption =
    typeof instance?.getOption === 'function'
      ? instance.getOption()
      : typeof instance?.chart?.getOption === 'function'
        ? instance.chart.getOption()
        : null
  const dzState = Array.isArray(currentOption?.dataZoom) ? currentOption.dataZoom[0] : null

  if (typeof dzState?.startValue === 'number' && Number.isFinite(dzState.startValue)) {
    nextStart = Math.round(dzState.startValue)
  } else {
    const batch = Array.isArray(event?.batch) ? event.batch[0] : event
    if (typeof batch?.startValue === 'number' && Number.isFinite(batch.startValue)) {
      nextStart = Math.round(batch.startValue)
    } else if (typeof batch?.start === 'number' && Number.isFinite(batch.start)) {
      nextStart = Math.round((batch.start / 100) * Math.max(1, total - 1))
    }
  }

  if (nextStart !== null) {
    const clamped = Math.max(0, Math.min(maxStartIndex.value, nextStart))
    if (clamped !== scrollStartIndex.value) {
      scrollStartIndex.value = clamped
    }
  }
}

let wheelDeltaBuffer = 0
let wheelRafId: number | null = null
const WHEEL_STEP_THRESHOLD = 48

function flushWheelScroll() {
  wheelRafId = null
  if (!needsScroll.value || Math.abs(wheelDeltaBuffer) < WHEEL_STEP_THRESHOLD) {
    return
  }
  const rawSteps = Math.trunc(wheelDeltaBuffer / WHEEL_STEP_THRESHOLD)
  wheelDeltaBuffer -= rawSteps * WHEEL_STEP_THRESHOLD
  const clampedSteps = Math.max(-2, Math.min(2, rawSteps))
  if (clampedSteps === 0) return

  const nextStart = Math.max(
    0,
    Math.min(maxStartIndex.value, scrollStartIndex.value + clampedSteps),
  )
  if (nextStart !== scrollStartIndex.value) {
    scrollStartIndex.value = nextStart
    syncChartDataZoom(nextStart)
  }
}

function handleWheel(event: WheelEvent) {
  if (!needsScroll.value || Math.abs(event.deltaY) === 0) return
  const scrollingDown = event.deltaY > 0
  const atBoundary =
    (scrollingDown && scrollStartIndex.value >= maxStartIndex.value) ||
    (!scrollingDown && scrollStartIndex.value <= 0)

  // Page-scroll friendly boundary: release wheel to page when already at top or bottom
  if (atBoundary) {
    wheelDeltaBuffer = 0
    return
  }

  event.preventDefault()
  // Normalize line/page wheel modes to pixels
  const deltaPx =
    event.deltaMode === 1
      ? event.deltaY * 32
      : event.deltaMode === 2
        ? event.deltaY * 240
        : event.deltaY

  // Reset accumulator on direction reversal for crisp responsiveness
  if ((wheelDeltaBuffer > 0 && deltaPx < 0) || (wheelDeltaBuffer < 0 && deltaPx > 0)) {
    wheelDeltaBuffer = 0
  }
  wheelDeltaBuffer += deltaPx

  // Ensure a single standard mouse wheel notch (~100px) moves smoothly on the next frame
  if (Math.abs(wheelDeltaBuffer) >= WHEEL_STEP_THRESHOLD && wheelRafId === null) {
    wheelRafId = window.requestAnimationFrame(flushWheelScroll)
  }
}

onBeforeUnmount(() => {
  if (wheelRafId !== null) {
    window.cancelAnimationFrame(wheelRafId)
    wheelRafId = null
  }
})

watch([sortMode, () => props.estateSummaries], () => {
  scrollStartIndex.value = 0
  nextTick(() => {
    syncChartDataZoom(0)
  })
})

watch(maxStartIndex, (max) => {
  if (scrollStartIndex.value > max) {
    scrollStartIndex.value = max
    nextTick(() => {
      syncChartDataZoom(max)
    })
  }
})

const description = computed(() => {
  if (sortMode.value === 'driest') {
    return 'Satu bar per kebun, diurutkan dari rata-rata curah hujan tahunan terendah.'
  }
  if (sortMode.value === 'extreme') {
    return 'Diurutkan menurut curah hujan harian maksimum yang teramati (mm/hari). Warna batang mengikuti kategori BMKG harian. Bubble kuadran memakai intensitas rata-rata (mm/HH).'
  }
  return 'Satu bar per kebun berdasarkan rata-rata curah hujan per tahun teramati.'
})

const footerText = computed(() => {
  const count = rankedEstates.value.length
  if (count === 0) return 'Belum ada kebun aktif melapor pada filter ini.'
  if (count > 10) {
    return `Menampilkan Top 10 dari ${count} kebun aktif · Gunakan scroll mouse atau slider kanan untuk menelusuri sisanya.`
  }
  return `Menampilkan seluruh ${count} kebun aktif (kebun tanpa observasi valid tidak ikut diperingkatkan).`
})

function reportingLabel(status: RainfallEstateOverview['reportingStatus']): string {
  if (status === 'full') return 'Lapor Penuh'
  if (status === 'partial') return 'Parsial'
  if (status === 'all-zero') return 'Semua Nol'
  return 'Belum Lapor'
}

function resolveBarColor(estate: RainfallEstateOverview): string {
  if (sortMode.value === 'driest') {
    return estate.totalRainfallMm < 1500 ? '#ea580c' : '#f59e0b'
  }
  if (sortMode.value === 'extreme') {
    return getQuadrantBmkgColor(estate.maxDailyBmkg)
  }
  return estate.totalRainfallMm >= 3000 ? '#0284c7' : '#059669'
}

const chartOption = computed(() => {
  const list = rankedEstates.value
  const isExtreme = sortMode.value === 'extreme'
  const labels = list.map((e, idx) => `#${idx + 1} ${e.estateName}`)

  const maxMetric = Math.max(...list.map((e) => (isExtreme ? e.maxDailyMm : e.totalRainfallMm)), 100)
  const xMax = Math.ceil((maxMetric * 1.18) / 50) * 50

  const barData = list.map((estate) => {
    const val = isExtreme ? estate.maxDailyMm : estate.totalRainfallMm
    return {
      value: Number(val.toFixed(1)),
      estate,
      itemStyle: {
        color: resolveBarColor(estate),
        borderRadius: [0, 6, 6, 0],
      },
    }
  })

  return {
    animationDuration: 520,
    animationDurationUpdate: 0,
    grid: {
      left: 196,
      right: needsScroll.value ? 106 : 86,
      top: 14,
      bottom: 28,
      containLabel: false,
    },
    tooltip: {
      trigger: 'axis',
      appendToBody: true,
      confine: true,
      axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(15, 23, 42, 0.05)' } },
      backgroundColor: '#ffffff',
      borderColor: '#e2e8f0',
      borderWidth: 1,
      borderRadius: 14,
      padding: [12, 15],
      extraCssText: 'z-index: 9999; max-width: 310px; white-space: normal; box-shadow: 0 12px 30px rgba(15, 23, 42, 0.16);',
      textStyle: { color: '#0f172a', fontSize: 12 },
      formatter: (params: any) => {
        const item = Array.isArray(params) ? params[0] : params
        const estate: RainfallEstateOverview | undefined = item?.data?.estate
        if (!estate) return ''
        const rank = (item?.dataIndex ?? 0) + 1
        const metric = isExtreme
          ? `${formatRainfallNumber(estate.maxDailyMm, 1)} mm/hari (puncak)`
          : `${formatRainfallNumber(estate.totalRainfallMm, 1)} mm/tahun (rata-rata)`
        const rows = estate.history.map((year) => {
          if (!year.monthsReported) return `<div style="color:#94a3b8">${year.year}: tanpa observasi bulanan</div>`
          const intensity = year.totalRainyDays > 0
            ? `${formatRainfallNumber(year.totalRainfallMm / year.totalRainyDays, 1)} mm/HH`
            : '-'
          return `<div style="display:flex;justify-content:space-between;gap:12px"><span>${year.year} (${year.monthsReported} bln)</span><strong>${formatRainfallInt(year.totalRainfallMm)} mm / ${formatRainfallNumber(year.totalRainyDays, 1)} HH / ${intensity}</strong></div>`
        }).join('')
        const peakCategory = getBmkgVisualMeta(estate.maxDailyBmkg)?.shortLabel
        const peak = estate.hasDailyPeak
          ? `<div style="margin-top:5px;color:#475569">Puncak harian: ${formatRainfallNumber(estate.maxDailyMm, 1)} mm pada ${formatDateIndoShort(estate.maxDailyDateIso)}${isExtreme && peakCategory ? ` · BMKG: ${peakCategory}` : ''}</div>`
          : ''
        return `<div style="min-width:265px;max-width:420px"><div style="font-weight:800;color:#0f172a">#${rank} ${estate.estateName} <span style="color:#64748b;font-weight:600">${estate.estateCode}</span></div><div style="margin:5px 0;color:#0369a1;font-weight:800">${metric}</div><div style="font-size:11px;color:#475569">${estate.observedYears} tahun teramati; intensitas gabungan ${estate.intensityMmPerDay === null ? '-' : `${formatRainfallNumber(estate.intensityMmPerDay, 1)} mm/HH`}</div><div style="margin-top:7px;padding-top:6px;border-top:1px solid #e2e8f0;font-size:10.5px;line-height:1.65;color:#334155">${rows}</div>${peak}</div>`
      },
    },
    xAxis: {
      type: 'value',
      min: 0,
      max: xMax,
      splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
      axisLabel: {
        color: '#64748b',
        fontSize: 11,
        formatter: (v: number) => `${v.toLocaleString('id-ID')} mm`,
      },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: labels,
      axisLine: { lineStyle: { color: '#e2e8f0' } },
      axisTick: { show: false },
      axisLabel: {
        color: '#1e293b',
        fontSize: 11.5,
        fontWeight: 600,
        width: 184,
        overflow: 'truncate',
      },
    },
    dataZoom: needsScroll.value
      ? [
          {
            id: 'ranking-y-slider',
            type: 'slider',
            yAxisIndex: 0,
            right: 6,
            top: 14,
            bottom: 28,
            width: 14,
            startValue: 0,
            endValue: Math.min(VISIBLE_ROWS - 1, Math.max(0, list.length - 1)),
            zoomLock: true,
            realtime: true,
            brushSelect: false,
            showDetail: false,
            borderColor: '#e2e8f0',
            backgroundColor: '#f8fafc',
            fillerColor: 'rgba(5, 150, 105, 0.28)',
            handleStyle: { color: '#059669', borderColor: '#047857' },
          },
        ]
      : [],
    series: [
      {
        type: 'bar',
        barMaxWidth: 22,
        data: barData,
        label: {
          show: true,
          position: 'right',
          distance: 6,
          color: '#334155',
          fontSize: 11,
          fontWeight: 700,
          formatter: (params: any) => {
            const estate: RainfallEstateOverview | undefined = params?.data?.estate
            if (!estate) return ''
            if (isExtreme) {
              return `${formatRainfallNumber(estate.maxDailyMm, 1)} mm/hari`
            }
            return `${formatRainfallInt(estate.totalRainfallMm)} mm · ${estate.totalRainyDays} HH`
          },
        },
      },
    ],
  }
})
</script>

<template>
  <DashboardReusableChartCard
    title="Peringkat Curah Hujan per Kebun"
    :description="description"
    :icon="RankingIcon"
    icon-tone="emerald"
    :icon-size="30"
    header-variant="prominent"
    :state="rankedEstates.length ? 'populated' : 'empty'"
    :empty-title="sortMode === 'extreme' ? 'Belum ada puncak harian teramati' : 'Belum ada kebun aktif untuk diperingkatkan'"
    :empty-description="sortMode === 'extreme' ? 'Mode ini membutuhkan data harian; data historis bulanan tetap tersedia pada mode Terbasah dan Terkering.' : 'Tidak ditemukan kebun yang melaporkan curah hujan aktif pada filter ini.'"
    :footer="footerText"
  >
    <template #actions>
      <div
        class="inline-flex rounded-xl border border-slate-200 bg-slate-100/90 p-0.5 text-xs font-bold"
        role="group"
        aria-label="Urutkan peringkat kebun"
      >
        <button
          v-for="tab in sortTabs"
          :key="tab.key"
          type="button"
          class="rounded-lg px-3 py-1 transition-all cursor-pointer"
          :class="
            sortMode === tab.key
              ? tab.key === 'extreme'
                ? 'bg-rose-600 text-white shadow-xs'
                : tab.key === 'driest'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-500 hover:text-slate-800'
          "
          :aria-pressed="sortMode === tab.key"
          @click="sortMode = tab.key"
        >
          {{ tab.label }}
        </button>
      </div>
    </template>

    <ClientOnly>
      <div
        class="w-full"
        :style="{ height: `${chartHeightPx}px` }"
        @wheel="handleWheel"
      >
        <VChart
          ref="chartRef"
          :option="chartOption"
          autoresize
          class="h-full w-full"
          @datazoom="handleDataZoom"
        />
      </div>
      <template #fallback>
        <div class="flex h-[320px] w-full items-center justify-center rounded-xl bg-slate-50 text-xs text-slate-400">
          Menyiapkan peringkat kebun...
        </div>
      </template>
    </ClientOnly>
  </DashboardReusableChartCard>
</template>
