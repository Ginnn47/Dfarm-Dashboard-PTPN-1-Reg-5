<script setup lang="ts">
import { computed, ref } from 'vue'
import VChart from 'vue-echarts'
import { HugeiconsIcon } from '@hugeicons/vue'
import {
  Cancel01Icon,
  Download01Icon,
  ArrowUp01Icon,
  Calendar03Icon,
  ChartBarLineIcon,
} from '@hugeicons/core-free-icons'
import type {
  RainfallDailyMonthBucket,
  RainfallEstateSummary,
} from '../../../../shared/api/rainfall'
import { buildDailyBucketCsv } from '~/composables/useRainfallDashboard'
import {
  BMKG_VISUAL_MAP,
  buildMonthlyCalendarGrid,
  formatDateIndo,
  formatDateIndoShort,
  formatRainfallInt,
  formatRainfallNumber,
  getBmkgVisualMeta,
  getDaysInCalendarMonth,
  RAINFALL_DAY_HEADERS,
  RAINFALL_MONTH_FULL,
  RAINFALL_MONTH_SHORT,
} from '~/utils/rainfallPresentation'

type DrawerTab = 'hydrograph' | 'calendar'
type CalendarScope = 'month' | 'year'

const props = defineProps<{
  summary: RainfallEstateSummary
  month: number
  dailyBuckets: Record<string, RainfallDailyMonthBucket>
  trackedYears?: number[]
}>()

const emit = defineEmits<{
  close: []
  selectMonth: [month: number]
  selectYear: [year: number]
}>()

const effectiveTrackedYears = computed<number[]>(() => {
  if (props.trackedYears && props.trackedYears.length > 0) {
    return props.trackedYears
  }
  return [props.summary.year]
})

const activeTab = ref<DrawerTab>('hydrograph')
const calendarScope = ref<CalendarScope>('month')
const hoveredSpotlightText = ref<string | null>(null)

const monthLabel = computed(() => RAINFALL_MONTH_FULL[props.month - 1] ?? `Bulan ${props.month}`)
const monthShort = computed(() => RAINFALL_MONTH_SHORT[props.month - 1] ?? `B${props.month}`)

const bucketKey = computed(() => `${props.summary.estateCode}|${props.summary.year}|${props.month}`)

const activeBucket = computed<RainfallDailyMonthBucket | null>(() => {
  return props.dailyBuckets[bucketKey.value] ?? null
})

const calendarGrid = computed(() =>
  buildMonthlyCalendarGrid(props.summary.year, props.month, activeBucket.value),
)

const calendarTrailingBlanks = computed(() => {
  const totalSlots = calendarGrid.value.leadingBlanks + calendarGrid.value.cells.length
  const rem = totalSlots % 7
  return rem === 0 ? 0 : 7 - rem
})

function isDarkCalendarCell(category: RainfallEstateSummary['maxDailyBmkg']): boolean {
  return category === 'sangat_lebat' || category === 'ekstrem'
}

function getCalendarTileClass(
  rainfallMm: number | null,
  category: RainfallEstateSummary['maxDailyBmkg'],
): string {
  if (rainfallMm === null) {
    return 'border-slate-200/85 bg-slate-50/75'
  }
  switch (category) {
    case 'ekstrem':
      return 'border-rose-500 bg-gradient-to-br from-rose-400 via-rose-500 to-red-600 text-white shadow-xs'
    case 'sangat_lebat':
      return 'border-purple-500 bg-gradient-to-br from-purple-400 via-purple-500 to-purple-700 text-white shadow-xs'
    case 'lebat':
      return 'border-blue-400/85 bg-gradient-to-br from-blue-100/90 via-blue-200/75 to-blue-400/70'
    case 'sedang':
      return 'border-sky-300/90 bg-gradient-to-br from-sky-50 via-sky-200/65 to-cyan-300/75'
    case 'ringan':
      return 'border-sky-200/90 bg-gradient-to-br from-white via-sky-50/75 to-sky-100/85'
    case 'kering':
    default:
      return 'border-slate-200/90 bg-gradient-to-br from-white to-slate-100/85'
  }
}

function getCalendarPillClass(
  rainfallMm: number | null,
  category: RainfallEstateSummary['maxDailyBmkg'],
): string {
  if (rainfallMm === null) {
    return 'bg-slate-200/75 text-slate-600 border-slate-300/60'
  }
  switch (category) {
    case 'ekstrem':
      return 'bg-white/95 text-rose-700 border-white/60'
    case 'sangat_lebat':
      return 'bg-purple-950/35 text-white border-white/25'
    case 'lebat':
      return 'bg-white/90 text-blue-800 border-blue-300/70'
    case 'sedang':
      return 'bg-white/90 text-sky-800 border-sky-300/75'
    case 'ringan':
      return 'bg-white/85 text-sky-700 border-sky-200/80'
    case 'kering':
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200'
  }
}

function getCalendarDotColor(category: RainfallEstateSummary['maxDailyBmkg']): string | null {
  switch (category) {
    case 'ekstrem':
      return '#9f1239'
    case 'sangat_lebat':
      return '#581c87'
    case 'lebat':
      return '#1d4ed8'
    case 'sedang':
      return '#0284c7'
    default:
      return null
  }
}

const peakBmkgMeta = computed(() => {
  const b = activeBucket.value
  if (!b || b.maxDailyDay === null) return null
  const peakDay = b.days.find((d) => d.day === b.maxDailyDay)
  return getBmkgVisualMeta(peakDay?.bmkgCategory)
})

const rainyRatioPct = computed(() => {
  const b = activeBucket.value
  if (!b || b.calendarDaysCount <= 0) return 0
  return Math.min(100, (b.rainyDays / b.calendarDaysCount) * 100)
})

function rawStatusNote(rawStatus: RainfallDailyMonthBucket['days'][number]['rawStatus']): string {
  if (rawStatus === 'dash') return 'Catatan sumber: tanda "-" dinormalisasi menjadi 0 mm'
  if (rawStatus === 'blank') return 'Catatan sumber: sel kosong (belum diisi)'
  if (rawStatus === 'invalid-value') return 'Catatan sumber: nilai sumber tidak valid'
  return ''
}

const hydrographOption = computed(() => {
  const bucket = activeBucket.value
  const days = bucket?.days ?? []
  const labels = days.map((d) => String(d.day))

  let runningCumulative = 0
  const hasAnyValid = days.some((x) => x.rainfallMm !== null)
  const cumulativeSeries: Array<number | null> = []
  const barSeries = days.map((d) => {
    if (d.rainfallMm !== null) {
      runningCumulative += d.rainfallMm
      cumulativeSeries.push(Number(runningCumulative.toFixed(1)))
    } else {
      cumulativeSeries.push(hasAnyValid ? Number(runningCumulative.toFixed(1)) : null)
    }

    const meta = getBmkgVisualMeta(d.bmkgCategory)
    const color = d.rainfallMm === null ? '#e2e8f0' : (meta?.color ?? '#7dd3fc')
    return {
      value: d.rainfallMm === null ? null : Number(d.rainfallMm.toFixed(1)),
      dayRecord: d,
      itemStyle: {
        color,
        borderRadius: [4, 4, 0, 0],
      },
    }
  })

  const maxDaily = Math.max(bucket?.maxDailyMm ?? 0, 60)
  const leftYMax = Math.ceil((maxDaily * 1.18) / 20) * 20
  const rightYMax = Math.max(Math.ceil(((runningCumulative || 100) * 1.15) / 50) * 50, 50)

  const markLineData: any[] = [
    {
      yAxis: 50,
      lineStyle: { color: '#0284c7', type: 'dashed', width: 1.3 },
      label: {
        show: true,
        position: 'insideEndTop',
        formatter: 'Lebat (50 mm)',
        color: '#0369a1',
        fontSize: 10,
        fontWeight: 700,
        backgroundColor: 'rgba(255,255,255,0.9)',
        padding: [2, 5],
        borderRadius: 4,
      },
    },
  ]

  if ((bucket?.maxDailyMm ?? 0) > 100) {
    markLineData.push({
      yAxis: 150,
      lineStyle: { color: '#e11d48', type: 'dashed', width: 1.4 },
      label: {
        show: true,
        position: 'insideEndTop',
        formatter: 'Ekstrem (150 mm)',
        color: '#be123c',
        fontSize: 10,
        fontWeight: 700,
        backgroundColor: 'rgba(255,255,255,0.9)',
        padding: [2, 5],
        borderRadius: 4,
      },
    })
  }

  return {
    animationDuration: 450,
    grid: {
      left: 48,
      right: 54,
      top: 26,
      bottom: 30,
    },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(15, 23, 42, 0.05)' } },
      backgroundColor: '#ffffff',
      borderColor: '#e2e8f0',
      borderWidth: 1,
      borderRadius: 12,
      padding: [11, 14],
      extraCssText: 'box-shadow: 0 10px 28px rgba(15, 23, 42, 0.14);',
      textStyle: { color: '#0f172a', fontSize: 12 },
      formatter: (params: any) => {
        const list = Array.isArray(params) ? params : [params]
        const idx = list[0]?.dataIndex ?? 0
        const d = days[idx]
        if (!d) return ''
        const cum = cumulativeSeries[idx]
        const meta = getBmkgVisualMeta(d.bmkgCategory)
        const dotColor = meta?.color ?? '#94a3b8'
        const note = rawStatusNote(d.rawStatus)
        return `
          <div style="min-width:225px">
            <div style="font-size:13px;font-weight:800;color:#0f172a;margin-bottom:7px;padding-bottom:6px;border-bottom:1px solid #f1f5f9">
              ${formatDateIndo(d.dateIso)}
            </div>
            <div style="display:grid;grid-template-columns:1fr auto;gap:5px 14px;font-size:12px;line-height:1.45">
              <span style="display:inline-flex;align-items:center;gap:6px;color:#64748b"><span style="width:8px;height:8px;border-radius:99px;background:${dotColor};display:inline-block"></span>Curah Hujan Harian</span>
              <strong style="color:#0f172a;font-variant-numeric:tabular-nums">${d.rainfallMm === null ? 'Belum Lapor (Blank)' : `${formatRainfallNumber(d.rainfallMm, 1)} mm`}</strong>
              <span style="display:inline-flex;align-items:center;gap:6px;color:#64748b"><span style="width:8px;height:8px;border-radius:99px;background:#059669;display:inline-block"></span>Akumulasi Bulanan</span>
              <strong style="color:#0f172a;font-variant-numeric:tabular-nums">${cum === null ? '—' : `${formatRainfallNumber(cum, 1)} mm`}</strong>
              <span style="display:inline-flex;align-items:center;gap:6px;color:#64748b"><span style="width:8px;height:8px;border-radius:99px;background:#0284c7;display:inline-block"></span>Kategori BMKG</span>
              <strong style="color:#334155">${meta ? meta.fullLabel : 'Tidak Tersedia'}</strong>
            </div>
            ${note ? `<div style="margin-top:7px;padding:5px 8px;border-radius:7px;background:#fffbeb;border:1px solid #fde68a;font-size:10.5px;color:#92400e">${note}</div>` : ''}
          </div>
        `
      },
    },
    xAxis: {
      type: 'category',
      data: labels,
      axisLine: { lineStyle: { color: '#cbd5e1' } },
      axisTick: { show: false },
      axisLabel: { color: '#475569', fontSize: 10.5, fontWeight: 600 },
    },
    yAxis: [
      {
        type: 'value',
        name: 'mm/hr',
        min: 0,
        max: leftYMax,
        nameTextStyle: { color: '#64748b', fontSize: 10.5, fontWeight: 600 },
        splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
        axisLabel: { color: '#64748b', fontSize: 10.5 },
      },
      {
        type: 'value',
        name: 'Akum. (mm)',
        min: 0,
        max: rightYMax,
        nameTextStyle: { color: '#059669', fontSize: 10.5, fontWeight: 600 },
        splitLine: { show: false },
        axisLabel: {
          color: '#059669',
          fontSize: 10.5,
          formatter: (v: number) => v.toLocaleString('id-ID'),
        },
      },
    ],
    series: [
      {
        name: 'Harian (mm)',
        type: 'bar',
        barMaxWidth: 18,
        data: barSeries,
        markLine: {
          symbol: ['none', 'none'],
          silent: true,
          animation: false,
          data: markLineData,
        },
      },
      {
        name: 'Akumulasi Bulanan',
        type: 'line',
        yAxisIndex: 1,
        smooth: 0.3,
        symbol: 'circle',
        symbolSize: 5,
        itemStyle: { color: '#059669', borderColor: '#ffffff', borderWidth: 1.5 },
        lineStyle: { color: '#059669', width: 2.2 },
        data: cumulativeSeries,
      },
    ],
  }
})

// 12x31 True Spotlight rows for Mode B
const yearSpotlightRows = computed(() => {
  return Array.from({ length: 12 }, (_, idx) => {
    const m = idx + 1
    const key = `${props.summary.estateCode}|${props.summary.year}|${m}`
    const b = props.dailyBuckets[key] ?? null
    const daysInMonth = getDaysInCalendarMonth(props.summary.year, m)
    const dayMap = new Map(b?.days.map((d) => [d.day, d]) ?? [])

    const cells = Array.from({ length: 31 }, (__, dIdx) => {
      const day = dIdx + 1
      if (day > daysInMonth) {
        return {
          day,
          validCalendarDay: false,
          rainfallMm: null,
          bmkgCategory: null,
          dateIso: '',
          rawStatus: 'invalid-date' as const,
        }
      }
      const entry = dayMap.get(day)
      const dateIso =
        entry?.dateIso ??
        `${props.summary.year}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      return {
        day,
        validCalendarDay: true,
        rainfallMm: entry ? entry.rainfallMm : null,
        bmkgCategory: entry ? entry.bmkgCategory : null,
        dateIso,
        rawStatus: entry ? entry.rawStatus : ('blank' as const),
      }
    })

    return {
      month: m,
      shortLabel: RAINFALL_MONTH_SHORT[idx] ?? `B${m}`,
      fullLabel: RAINFALL_MONTH_FULL[idx] ?? `Bulan ${m}`,
      isActive: m === props.month,
      totalMm: b ? b.totalRainfallMm : (props.summary.monthlyTotals[idx] ?? null),
      hasData: b ? b.validDaysCount > 0 : props.summary.monthlyTotals[idx] !== null,
      maxDailyDay: b?.maxDailyDay ?? null,
      cells,
    }
  })
})

function spotlightCellBgStyle(
  rainfallMm: number | null,
  bmkgCategory: RainfallDailyMonthBucket['days'][number]['bmkgCategory'],
): Record<string, string> {
  if (rainfallMm === null) {
    return { backgroundColor: '#f1f5f9', color: '#94a3b8' }
  }
  if (rainfallMm === 0) {
    return { backgroundColor: '#e2e8f0', color: '#64748b' }
  }
  const color = bmkgCategory ? (BMKG_VISUAL_MAP[bmkgCategory]?.color ?? '#7dd3fc') : '#7dd3fc'
  const darkText = bmkgCategory === 'ringan' || bmkgCategory === 'sedang'
  return {
    backgroundColor: color,
    color: darkText ? '#0c4a6e' : '#ffffff',
  }
}

function spotlightTooltip(cell: {
  dateIso: string
  rainfallMm: number | null
  bmkgCategory: RainfallDailyMonthBucket['days'][number]['bmkgCategory']
}): string {
  const dateText = formatDateIndoShort(cell.dateIso)
  const valText = cell.rainfallMm === null ? 'Belum Lapor' : `${formatRainfallNumber(cell.rainfallMm, 1)} mm`
  const bmkgText = cell.bmkgCategory ? (BMKG_VISUAL_MAP[cell.bmkgCategory]?.shortLabel ?? cell.bmkgCategory) : 'Blank'
  return `${dateText} · ${valText} · ${bmkgText}`
}

function downloadCsv() {
  const bucket = activeBucket.value
  if (!bucket || typeof window === 'undefined') return
  const csv = buildDailyBucketCsv(bucket)
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const mmStr = String(bucket.month).padStart(2, '0')
  const filename = `curah-hujan-${bucket.estateCode}-${bucket.year}-${mmStr}.csv`
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
</script>

<template>
  <div class="w-full min-w-0 max-w-full overflow-hidden rounded-2xl border-2 border-emerald-400/80 bg-gradient-to-br from-emerald-50 via-emerald-100/60 to-teal-50/90 p-4 sm:p-5 space-y-4 shadow-md ring-1 ring-emerald-500/15">
    <!-- Drawer Header (ZERO redundant 12-month chips!) -->
    <div class="flex flex-wrap items-start justify-between gap-3 border-b border-emerald-200/90 pb-3.5">
      <div class="min-w-0 space-y-1">
        <div class="flex flex-wrap items-center gap-2">
          <h4 class="text-sm sm:text-base font-extrabold tracking-tight text-slate-900">
            Rincian Harian: {{ summary.estateName }} — {{ monthLabel }} {{ summary.year }}
          </h4>
          <span class="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
            Tipe {{ summary.climateType }} · {{ summary.climateLabel }}
          </span>

          <!-- Explicit Tracked-Year Explanation Badge / Multi-Year Switch -->
          <div
            v-if="effectiveTrackedYears.length > 1"
            class="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50/90 py-0.5 pl-2.5 pr-1 text-[11px] font-bold text-sky-800"
          >
            <span>Tahun Pencatatan:</span>
            <div
              class="inline-flex rounded-full bg-white p-0.5 shadow-2xs"
              role="group"
              aria-label="Pilih tahun pencatatan kebun"
            >
              <button
                v-for="yr in effectiveTrackedYears"
                :key="yr"
                type="button"
                class="rounded-full px-2 py-0.5 text-[10.5px] font-extrabold tabular-nums transition-colors cursor-pointer"
                :class="
                  yr === summary.year
                    ? 'bg-sky-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                "
                :aria-pressed="yr === summary.year"
                @click="emit('selectYear', yr)"
              >
                {{ yr }}
              </button>
            </div>
          </div>
          <span
            v-else
            class="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-800"
          >
            <HugeiconsIcon :icon="Calendar03Icon" :size="12" aria-hidden="true" />
            <span>Data Tercatat: Tahun {{ summary.year }}</span>
          </span>
        </div>
        <p class="text-xs text-slate-500">
          Klik sel angka bulan lain (Jan–Des) tepat pada baris <strong>{{ summary.estateName }}</strong> di atas untuk berpindah bulan secara instan.
        </p>
      </div>

      <button
        type="button"
        aria-label="Tutup rincian harian"
        class="inline-flex size-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
        @click="emit('close')"
      >
        <HugeiconsIcon :icon="Cancel01Icon" :size="15" />
      </button>
    </div>

    <!-- Empty bucket guard -->
    <div
      v-if="!activeBucket"
      class="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500"
    >
      Belum terdapat catatan pengamatan harian untuk <strong>{{ summary.estateName }}</strong> pada
      <strong>{{ monthLabel }} {{ summary.year }}</strong>. Silakan pilih sel bulan lain yang terisi di atas.
    </div>

    <template v-else>
      <!-- 4 Mini Stat Cards with Colored Bottom Accent Bar (On-Farm Drawer Style) -->
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div class="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs">
          <p class="text-[11px] font-semibold text-slate-500">Total CH ({{ monthLabel }})</p>
          <p class="mt-1 text-lg font-extrabold tabular-nums text-slate-900">
            {{ formatRainfallNumber(activeBucket.totalRainfallMm, 1) }} <span class="text-xs font-semibold text-slate-500">mm</span>
          </p>
          <div class="mt-2.5 h-1 w-full rounded-full bg-sky-500" />
        </div>

        <div class="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs">
          <p class="text-[11px] font-semibold text-slate-500">Hari Hujan (HH)</p>
          <p class="mt-1 text-lg font-extrabold tabular-nums text-slate-900">
            {{ activeBucket.rainyDays }} / {{ activeBucket.calendarDaysCount }} <span class="text-xs font-semibold text-slate-500">Hari</span>
          </p>
          <div class="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-indigo-100">
            <div class="h-full rounded-full bg-indigo-500 transition-all" :style="{ width: `${rainyRatioPct}%` }" />
          </div>
        </div>

        <div class="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs">
          <div class="flex items-center justify-between gap-1.5">
            <p class="text-[11px] font-semibold text-slate-500">
              Puncak Harian
              <span v-if="activeBucket.maxDailyDay !== null" class="font-bold text-slate-700">(Tgl {{ activeBucket.maxDailyDay }})</span>
            </p>
            <span
              v-if="peakBmkgMeta"
              class="rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold leading-none"
              :class="peakBmkgMeta.badgeClass"
            >
              {{ peakBmkgMeta.shortLabel }}
            </span>
          </div>
          <p
            class="mt-1 text-lg font-extrabold tabular-nums"
            :class="activeBucket.maxDailyMm > 150 ? 'text-rose-600' : 'text-slate-900'"
          >
            {{ formatRainfallNumber(activeBucket.maxDailyMm, 1) }} <span class="text-xs font-semibold text-slate-500">mm</span>
          </p>
          <div class="mt-2.5 h-1 w-full rounded-full bg-rose-500" />
        </div>

        <div class="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs">
          <p class="text-[11px] font-semibold text-slate-500">Wet / Dry Streak</p>
          <p class="mt-1 text-lg font-extrabold tabular-nums text-slate-900">
            {{ activeBucket.maxWetStreak }}h Basah · {{ activeBucket.maxDryStreak }}h Kering
          </p>
          <div class="mt-2.5 h-1 w-full rounded-full bg-emerald-500" />
        </div>
      </div>

      <!-- Control Bar: ONLY 2 Clean Pill Tabs + Right-Aligned Completeness & CSV Export -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div
          class="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-bold shadow-2xs"
          role="tablist"
          aria-label="Tampilan rincian harian"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'hydrograph'"
            class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors cursor-pointer"
            :class="activeTab === 'hydrograph' ? 'bg-sky-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'"
            @click="activeTab = 'hydrograph'"
          >
            <HugeiconsIcon :icon="ChartBarLineIcon" :size="14" aria-hidden="true" />
            <span>Hidrograf Harian (1–{{ activeBucket.calendarDaysCount }})</span>
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'calendar'"
            class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors cursor-pointer"
            :class="activeTab === 'calendar' ? 'bg-sky-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'"
            @click="activeTab = 'calendar'"
          >
            <HugeiconsIcon :icon="Calendar03Icon" :size="14" aria-hidden="true" />
            <span>Kalender Harian ({{ monthLabel }})</span>
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-3">
          <span class="text-[11px] font-medium text-slate-500 tabular-nums">
            Kelengkapan bulan ini:
            <strong class="text-slate-800">{{ activeBucket.validDaysCount }}/{{ activeBucket.calendarDaysCount }} hari</strong>
          </span>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-100 cursor-pointer"
            @click="downloadCsv"
          >
            <HugeiconsIcon :icon="Download01Icon" :size="14" aria-hidden="true" />
            <span>Unduh CSV ({{ activeBucket.calendarDaysCount }} Hari)</span>
          </button>
        </div>
      </div>

      <!-- TAB 1: HIDROGRAF HARIAN -->
      <div
        v-if="activeTab === 'hydrograph'"
        class="rounded-xl border border-slate-200 bg-white p-4"
      >
        <div class="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span class="font-semibold text-slate-700">
            Batang Harian (warna BMKG) + Garis Akumulasi Bulanan (mm)
          </span>
          <div class="flex flex-wrap items-center gap-2 font-semibold">
            <span class="inline-flex items-center gap-1"><span class="size-2 rounded-xs bg-sky-300" />Ringan</span>
            <span class="inline-flex items-center gap-1"><span class="size-2 rounded-xs bg-sky-400" />Sedang</span>
            <span class="inline-flex items-center gap-1"><span class="size-2 rounded-xs bg-sky-600" />Lebat</span>
            <span class="inline-flex items-center gap-1"><span class="size-2 rounded-xs bg-indigo-500" />Sgt Lebat</span>
            <span class="inline-flex items-center gap-1"><span class="size-2 rounded-xs bg-rose-600" />Ekstrem</span>
            <span class="inline-flex items-center gap-1 text-emerald-700"><span class="h-0.5 w-3 bg-emerald-600" />Akumulasi</span>
          </div>
        </div>
        <ClientOnly>
          <div class="relative h-[245px] w-full min-w-0 overflow-hidden">
            <VChart :option="hydrographOption" autoresize class="!absolute inset-0 h-full w-full" />
          </div>
          <template #fallback>
            <div class="flex h-[245px] items-center justify-center text-xs text-slate-400">
              Menyiapkan hidrograf harian...
            </div>
          </template>
        </ClientOnly>
      </div>

      <!-- TAB 2: KALENDER HARIAN (DETAIL) <-> PETA 1 TAHUN (12x31 TRUE SPOTLIGHT) -->
      <div
        v-else
        class="rounded-xl border border-slate-200 bg-white p-4 space-y-3.5"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-xs text-slate-600">
            <template v-if="calendarScope === 'month'">
              Kalender <strong>{{ monthLabel }} {{ summary.year }}</strong> — nilai curah hujan harian langsung terbaca tanpa hover.
            </template>
            <template v-else>
              <strong>True Spotlight 12×31</strong> — baris <strong>{{ monthLabel }}</strong> diperbesar penuh; klik baris bulan lain untuk berpindah cepat.
            </template>
          </p>

          <div
            class="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-bold"
            role="group"
            aria-label="Cakupan kalender harian"
          >
            <button
              type="button"
              class="rounded-md px-2.5 py-1 transition-colors cursor-pointer"
              :class="calendarScope === 'month' ? 'bg-emerald-600 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
              :aria-pressed="calendarScope === 'month'"
              @click="calendarScope = 'month'"
            >
              Kalender {{ monthShort }} (Detail)
            </button>
            <button
              type="button"
              class="rounded-md px-2.5 py-1 transition-colors cursor-pointer"
              :class="calendarScope === 'year' ? 'bg-emerald-600 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
              :aria-pressed="calendarScope === 'year'"
              @click="calendarScope = 'year'"
            >
              Peta 1 Tahun (12×31)
            </button>
          </div>
        </div>

        <!-- MODE A (DEFAULT): REAL 7-COLUMN MON-SUN CALENDAR GRID -->
        <div v-if="calendarScope === 'month'" class="overflow-x-auto">
          <div class="min-w-[540px] grid grid-cols-7 gap-1.5">
            <div
              v-for="(dh, idx) in RAINFALL_DAY_HEADERS"
              :key="dh"
              class="pb-1 text-center text-[11px] font-extrabold uppercase tracking-wide"
              :class="idx === 6 ? 'text-rose-600' : 'text-slate-500'"
            >
              {{ dh }}
            </div>

            <div
              v-for="pad in calendarGrid.leadingBlanks"
              :key="`pad-${pad}`"
              class="min-h-[64px] rounded-xl border border-slate-200/70 bg-slate-100/55"
              aria-hidden="true"
            />

            <div
              v-for="cell in calendarGrid.cells"
              :key="cell.dateIso"
              class="min-h-[64px] rounded-xl border p-2 flex flex-col justify-between transition-all"
              :class="[
                getCalendarTileClass(cell.rainfallMm, cell.bmkgCategory),
                cell.isPeak ? 'ring-2 ring-amber-400/90 shadow-sm' : '',
              ]"
              :title="`${formatDateIndo(cell.dateIso)} · ${cell.rainfallMm === null ? 'Belum Lapor (Blank)' : `${formatRainfallNumber(cell.rainfallMm, 1)} mm`} · ${getBmkgVisualMeta(cell.bmkgCategory)?.fullLabel ?? 'Blank'}`"
            >
              <div class="flex items-center justify-between gap-1">
                <span
                  class="text-[11px] font-extrabold tabular-nums leading-none"
                  :class="
                    isDarkCalendarCell(cell.bmkgCategory)
                      ? (cell.isSunday ? 'text-amber-200' : 'text-white')
                      : (cell.isSunday ? 'text-rose-600' : 'text-slate-800')
                  "
                >
                  {{ cell.day }}
                </span>

                <span
                  v-if="cell.isPeak"
                  class="rounded-full bg-amber-400 px-1.5 py-0.5 text-[8.5px] font-extrabold leading-none tracking-wide text-slate-950 shadow-2xs"
                >
                  PUNCAK
                </span>
                <span
                  v-else-if="cell.rainfallMm !== null && cell.rainfallMm > 35 && getCalendarDotColor(cell.bmkgCategory)"
                  class="size-2.5 rounded-full shrink-0 ring-2 ring-white/90"
                  :style="{ backgroundColor: getCalendarDotColor(cell.bmkgCategory) || undefined }"
                  aria-hidden="true"
                />
              </div>

              <div class="mt-1 space-y-1">
                <p
                  class="text-xs font-extrabold tabular-nums leading-none"
                  :class="
                    cell.rainfallMm === null
                      ? 'text-slate-400'
                      : isDarkCalendarCell(cell.bmkgCategory)
                        ? 'text-white'
                        : 'text-slate-900'
                  "
                >
                  {{
                    cell.rainfallMm === null
                      ? '—'
                      : cell.rainfallMm === 0
                        ? '0,0 mm'
                        : `${formatRainfallNumber(cell.rainfallMm, 1)} mm`
                  }}
                </p>
                <span
                  class="inline-block max-w-full truncate rounded-full border px-1.5 py-0.5 text-[9px] font-bold leading-none"
                  :class="getCalendarPillClass(cell.rainfallMm, cell.bmkgCategory)"
                >
                  {{
                    cell.rainfallMm === null
                      ? 'Blank'
                      : cell.rawStatus === 'dash'
                        ? 'Kering'
                        : (getBmkgVisualMeta(cell.bmkgCategory)?.shortLabel ?? 'Kering')
                  }}
                </span>
              </div>
            </div>

            <div
              v-for="padEnd in calendarTrailingBlanks"
              :key="`pad-end-${padEnd}`"
              class="min-h-[64px] rounded-xl border border-slate-200/70 bg-slate-100/55"
              aria-hidden="true"
            />
          </div>
        </div>

        <!-- MODE B: PETA 1 TAHUN (12x31 TRUE SPOTLIGHT) -->
        <div v-else class="space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-[11px]">
            <span class="font-semibold text-slate-700">
              {{ hoveredSpotlightText || `Arahkan kursor ke sel tanggal atau klik baris bulan lain untuk memindahkan spotlight (${summary.estateName} ${summary.year}).` }}
            </span>
            <div class="flex flex-wrap items-center gap-2 text-[10px] font-bold text-slate-500">
              <span class="inline-flex items-center gap-1"><span class="size-2 rounded-xs bg-slate-200" />0</span>
              <span class="inline-flex items-center gap-1"><span class="size-2 rounded-xs bg-sky-300" />Ringan</span>
              <span class="inline-flex items-center gap-1"><span class="size-2 rounded-xs bg-sky-400" />Sedang</span>
              <span class="inline-flex items-center gap-1"><span class="size-2 rounded-xs bg-sky-600" />Lebat</span>
              <span class="inline-flex items-center gap-1"><span class="size-2 rounded-xs bg-indigo-500" />Sgt Lebat</span>
              <span class="inline-flex items-center gap-1"><span class="size-2 rounded-xs bg-rose-600" />Ekstrem</span>
            </div>
          </div>

          <div class="overflow-x-auto pb-1">
            <div class="min-w-[820px] space-y-1">
              <div class="grid grid-cols-[44px_repeat(31,minmax(0,1fr))_58px] gap-0.5 px-1.5 pb-1 text-[10px] font-bold text-slate-400">
                <div>Bln</div>
                <div v-for="d in 31" :key="`h-${d}`" class="text-center tabular-nums">{{ d }}</div>
                <div class="text-right">Total</div>
              </div>

              <div
                v-for="row in yearSpotlightRows"
                :key="row.month"
                role="button"
                tabindex="0"
                :aria-label="`Tampilkan rincian bulan ${row.fullLabel} ${summary.year}`"
                class="grid grid-cols-[44px_repeat(31,minmax(0,1fr))_58px] items-center gap-0.5 rounded-lg px-1.5 transition-all cursor-pointer"
                :class="
                  row.isActive
                    ? 'py-2 opacity-100 ring-2 ring-emerald-500/80 bg-emerald-50/45 shadow-2xs'
                    : 'py-0.5 opacity-35 hover:opacity-85 hover:bg-slate-50'
                "
                @click="emit('selectMonth', row.month)"
                @keydown.enter.prevent="emit('selectMonth', row.month)"
                @keydown.space.prevent="emit('selectMonth', row.month)"
              >
                <div
                  class="text-[11px] font-extrabold"
                  :class="row.isActive ? 'text-emerald-700' : 'text-slate-600'"
                >
                  {{ row.shortLabel }}
                </div>

                <template v-for="cell in row.cells" :key="`${row.month}-${cell.day}`">
                  <div v-if="!cell.validCalendarDay" :class="row.isActive ? 'h-7' : 'h-3.5'" />
                  <div
                    v-else
                    class="flex items-center justify-center rounded-[4px] tabular-nums transition-transform"
                    :class="[
                      row.isActive ? 'h-7 text-[9.5px] font-extrabold' : 'h-3.5',
                      row.isActive && row.maxDailyDay === cell.day ? 'ring-2 ring-amber-400' : '',
                    ]"
                    :style="spotlightCellBgStyle(cell.rainfallMm, cell.bmkgCategory)"
                    :title="spotlightTooltip(cell)"
                    @mouseenter="hoveredSpotlightText = spotlightTooltip(cell)"
                    @mouseleave="hoveredSpotlightText = null"
                  >
                    <template v-if="row.isActive">
                      {{
                        cell.rainfallMm === null
                          ? '·'
                          : cell.rainfallMm === 0
                            ? '0'
                            : Math.round(cell.rainfallMm)
                      }}
                    </template>
                  </div>
                </template>

                <div
                  class="text-right text-[10.5px] font-extrabold tabular-nums"
                  :class="row.isActive ? 'text-emerald-800' : 'text-slate-500'"
                >
                  {{ row.totalMm !== null ? formatRainfallInt(row.totalMm) : '—' }}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- Drawer Footer -->
    <div class="flex justify-end border-t border-slate-200/80 pt-3">
      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 cursor-pointer"
        @click="emit('close')"
      >
        <span>Tutup Rincian</span>
        <HugeiconsIcon :icon="ArrowUp01Icon" :size="14" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>