<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import VChart from 'vue-echarts'
import { RankingIcon } from '@hugeicons/core-free-icons'
import type { RainfallEstateSummary } from '../../../../shared/api/rainfall'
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
  estateSummaries: RainfallEstateSummary[]
  selectedYear: 'ALL' | number
}>()

const sortMode = ref<RainfallRankingSortMode>('wettest')

const sortTabs: Array<{ key: RainfallRankingSortMode; label: string }> = [
  { key: 'wettest', label: 'Terbasah' },
  { key: 'driest', label: 'Terkering' },
  { key: 'extreme', label: 'Puncak Ekstrem' },
]

const rankedEstates = computed(() => sortRainfallRanking(props.estateSummaries, sortMode.value))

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
    return 'Urutan kebun aktif melapor dari total curah hujan terendah (indikasi potensi defisit air).'
  }
  if (sortMode.value === 'extreme') {
    return 'Urutan kebun aktif melapor berdasarkan rekor curah hujan harian tertinggi (mm/hari).'
  }
  return 'Urutan kebun aktif melapor berdasarkan total volume curah hujan tertinggi pada rentang aktif.'
})

const footerText = computed(() => {
  const count = rankedEstates.value.length
  if (count === 0) return 'Belum ada kebun aktif melapor pada filter ini.'
  if (count > 10) {
    return `Menampilkan Top 10 dari ${count} kebun-tahun aktif melapor · Gunakan scroll mouse atau slider kanan untuk menelusuri sisanya.`
  }
  return `Menampilkan seluruh ${count} kebun-tahun aktif melapor (kebun 0 / blank tidak ikut diperingkatkan).`
})

function reportingLabel(status: RainfallEstateSummary['reportingStatus']): string {
  if (status === 'full') return 'Lapor Penuh'
  if (status === 'partial') return 'Parsial'
  if (status === 'all-zero') return 'Semua Nol'
  return 'Belum Lapor'
}

function resolveBarColor(estate: RainfallEstateSummary): string {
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
  const labels = list.map((e, idx) =>
    props.selectedYear === 'ALL'
      ? `#${idx + 1} ${e.estateName} (${e.year})`
      : `#${idx + 1} ${e.estateName}`,
  )

  const avgTotalRain = list.length
    ? list.reduce((sum, e) => sum + e.totalRainfallMm, 0) / list.length
    : 0
  const avgMaxDaily = list.length
    ? list.reduce((sum, e) => sum + e.maxDailyMm, 0) / list.length
    : 0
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
        const estate: RainfallEstateSummary | undefined = item?.data?.estate
        if (!estate) return ''
        const rankNo = (item?.dataIndex ?? 0) + 1
        const bmkgMeta = getBmkgVisualMeta(estate.maxDailyBmkg)
        const peakDate = estate.maxDailyDateIso ? formatDateIndoShort(estate.maxDailyDateIso) : '—'
        const intensity =
          estate.intensityMmPerDay !== null
            ? `${formatRainfallNumber(estate.intensityMmPerDay, 1)} mm/HH`
            : '—'
        const diffAvgPct =
          avgTotalRain > 0 ? ((estate.totalRainfallMm - avgTotalRain) / avgTotalRain) * 100 : 0
        const diffSign = diffAvgPct >= 0 ? '+' : ''

        if (sortMode.value === 'wettest') {
          const isVeryWet = estate.totalRainfallMm >= 3000
          const badgeBg = isVeryWet ? '#e0f2fe' : '#ecfdf5'
          const badgeBorder = isVeryWet ? '#7dd3fc' : '#a7f3d0'
          const badgeColor = isVeryWet ? '#0369a1' : '#047857'
          const statusTitle = isVeryWet ? 'Curah Hujan Sangat Tinggi' : 'Curah Hujan Tinggi'
          const insight = isVeryWet
            ? `Volume hujan ${diffSign}${formatRainfallNumber(diffAvgPct, 0)}% dari rata-rata kebun aktif (${formatRainfallInt(avgTotalRain)} mm). Perlu perhatian ekstra pada kelancaran drainase, erosi, dan jadwal panen/sadap.`
            : `Tercatat ${diffSign}${formatRainfallNumber(diffAvgPct, 0)}% dibanding rata-rata kebun aktif (${formatRainfallInt(avgTotalRain)} mm), dengan ritme hujan ${estate.totalRainyDays} hari hujan.`

          return `
            <div style="min-width:255px">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:7px;padding-bottom:6px;border-bottom:1px solid #f1f5f9">
                <div>
                  <div style="font-size:13.5px;font-weight:800;color:#0f172a">#${rankNo} ${estate.estateName} <span style="font-weight:600;color:#64748b">(${estate.year})</span></div>
                  <div style="margin-top:3px"><span style="display:inline-block;font-size:10.5px;font-weight:700;color:${badgeColor};background:${badgeBg};border:1px solid ${badgeBorder};border-radius:999px;padding:1px 8px">${statusTitle}</span></div>
                </div>
                <span style="font-size:10.5px;font-weight:700;color:#475569;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:2px 6px">${estate.estateCode}</span>
              </div>
              <div style="display:grid;grid-template-columns:1fr auto;gap:4px 12px;font-size:12px;line-height:1.45">
                <span style="color:#64748b">Total Curah Hujan</span>
                <strong style="color:#0284c7;font-variant-numeric:tabular-nums">${formatRainfallInt(estate.totalRainfallMm)} mm</strong>
                <span style="color:#64748b">Frekuensi &amp; Intensitas</span>
                <strong style="color:#0f172a;font-variant-numeric:tabular-nums">${estate.totalRainyDays} HH (${intensity})</strong>
                <span style="color:#64748b">Tipe Iklim</span>
                <strong style="color:#334155">Tipe ${estate.climateType} (· ${estate.climateLabel})</strong>
              </div>
              <div style="margin-top:8px;padding:7px 9px;border-radius:9px;background:#f0f9ff;border:1px solid #bae6fd;font-size:11px;line-height:1.45;color:#0c4a6e">
                ${insight}
              </div>
            </div>
          `
        }

        if (sortMode.value === 'driest') {
          const isPartial = estate.reportingStatus === 'partial'
          const badgeBg = isPartial ? '#fef3c7' : '#ffedd5'
          const badgeBorder = isPartial ? '#fcd34d' : '#fdba74'
          const badgeColor = isPartial ? '#92400e' : '#c2410c'
          const statusTitle = isPartial
            ? `Laporan Parsial (${estate.monthsReported}/12 bln)`
            : 'Indikasi Relatif Kering'
          const insight = isPartial
            ? `Total terlihat rendah sebagian karena baru tercatat ${estate.monthsReported} dari 12 bulan. Lengkapi pelaporan bulan kosong sebelum menyimpulkan defisit tahunan.`
            : `Curah hujan ${Math.abs(Math.round(diffAvgPct))}% di bawah rata-rata kebun aktif (${formatRainfallInt(avgTotalRain)} mm) dengan ${estate.bulanKering} bulan kering. Pantau kelembapan tanah dan konservasi air.`

          return `
            <div style="min-width:255px">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:7px;padding-bottom:6px;border-bottom:1px solid #f1f5f9">
                <div>
                  <div style="font-size:13.5px;font-weight:800;color:#0f172a">#${rankNo} ${estate.estateName} <span style="font-weight:600;color:#64748b">(${estate.year})</span></div>
                  <div style="margin-top:3px"><span style="display:inline-block;font-size:10.5px;font-weight:700;color:${badgeColor};background:${badgeBg};border:1px solid ${badgeBorder};border-radius:999px;padding:1px 8px">${statusTitle}</span></div>
                </div>
                <span style="font-size:10.5px;font-weight:700;color:#475569;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:2px 6px">${estate.estateCode}</span>
              </div>
              <div style="display:grid;grid-template-columns:1fr auto;gap:4px 12px;font-size:12px;line-height:1.45">
                <span style="color:#64748b">Total Curah Hujan</span>
                <strong style="color:#d97706;font-variant-numeric:tabular-nums">${formatRainfallInt(estate.totalRainfallMm)} mm</strong>
                <span style="color:#64748b">Sebaran Bulan</span>
                <strong style="color:#0f172a;font-variant-numeric:tabular-nums">${estate.bulanKering} bln kering · ${estate.bulanBasah} bln basah</strong>
                <span style="color:#64748b">Status Pelaporan</span>
                <strong style="color:#334155">${reportingLabel(estate.reportingStatus)} (${estate.monthsReported}/12 bln)</strong>
              </div>
              <div style="margin-top:8px;padding:7px 9px;border-radius:9px;background:#fffbeb;border:1px solid #fde68a;font-size:11px;line-height:1.45;color:#78350f">
                ${insight}
              </div>
            </div>
          `
        }

        // Mode: extreme (Puncak Ekstrem)
        const isExtremeDay = estate.maxDailyMm > 150
        const isVeryHeavyDay = estate.maxDailyMm > 100
        const badgeBg = isExtremeDay ? '#ffe4e6' : isVeryHeavyDay ? '#e0e7ff' : '#fef3c7'
        const badgeBorder = isExtremeDay ? '#fda4af' : isVeryHeavyDay ? '#a5b4fc' : '#fcd34d'
        const badgeColor = isExtremeDay ? '#be123c' : isVeryHeavyDay ? '#4338ca' : '#b45309'
        const bmkgLabel = bmkgMeta ? bmkgMeta.shortLabel : 'Hujan'
        const sharePct = estate.totalRainfallMm > 0 ? (estate.maxDailyMm / estate.totalRainfallMm) * 100 : 0
        const insight = isExtremeDay
          ? `Melampaui ambang BMKG Ekstrem (&gt;150 mm/hari) dan jauh di atas rata-rata puncak regional (${formatRainfallNumber(avgMaxDaily, 1)} mm). Berisiko tinggi memicu genangan mendadak atau banjir kilat.`
          : isVeryHeavyDay
            ? `Masuk kategori Sangat Lebat (100–150 mm/hari). Satu hari puncak menyumbang ${formatRainfallNumber(sharePct, 1)}% dari total hujan periode ini; siagakan saluran pembuangan.`
            : `Puncak harian masih di bawah ambang Sangat Lebat (rata-rata puncak kebun aktif ${formatRainfallNumber(avgMaxDaily, 1)} mm/hari), risiko limpasan mendadak relatif terkendali.`

        return `
          <div style="min-width:255px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:7px;padding-bottom:6px;border-bottom:1px solid #f1f5f9">
              <div>
                <div style="font-size:13.5px;font-weight:800;color:#0f172a">#${rankNo} ${estate.estateName} <span style="font-weight:600;color:#64748b">(${estate.year})</span></div>
                <div style="margin-top:3px"><span style="display:inline-block;font-size:10.5px;font-weight:700;color:${badgeColor};background:${badgeBg};border:1px solid ${badgeBorder};border-radius:999px;padding:1px 8px">BMKG: ${bmkgLabel}</span></div>
              </div>
              <span style="font-size:10.5px;font-weight:700;color:#475569;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:2px 6px">${estate.estateCode}</span>
            </div>
            <div style="display:grid;grid-template-columns:1fr auto;gap:4px 12px;font-size:12px;line-height:1.45">
              <span style="color:#64748b">Rekor Puncak Harian</span>
              <strong style="color:#e11d48;font-variant-numeric:tabular-nums">${formatRainfallNumber(estate.maxDailyMm, 1)} mm/hari</strong>
              <span style="color:#64748b">Tanggal Kejadian</span>
              <strong style="color:#0f172a">${peakDate}</strong>
              <span style="color:#64748b">Total Periode</span>
              <strong style="color:#334155;font-variant-numeric:tabular-nums">${formatRainfallInt(estate.totalRainfallMm)} mm (${estate.totalRainyDays} HH)</strong>
            </div>
            <div style="margin-top:8px;padding:7px 9px;border-radius:9px;background:#fff1f2;border:1px solid #fecdd3;font-size:11px;line-height:1.45;color:#881337">
              ${insight}
            </div>
          </div>
        `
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
            const estate: RainfallEstateSummary | undefined = params?.data?.estate
            if (!estate) return ''
            if (isExtreme) {
              return `${formatRainfallNumber(estate.maxDailyMm, 1)} mm/hr`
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
    empty-title="Belum ada kebun aktif untuk diperingkatkan"
    empty-description="Tidak ditemukan kebun yang melaporkan curah hujan aktif pada filter ini."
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