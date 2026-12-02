<script setup lang="ts">
import { computed } from 'vue'
import VChart from 'vue-echarts'
import { HugeiconsIcon } from '@hugeicons/vue'
import { SparklesIcon } from '@hugeicons/core-free-icons'
import type {
  RainfallBmkgCategory,
  RainfallDailyMonthBucket,
  RainfallDashboardPayload,
  RainfallEstateSummary,
  RainfallMonthlyPoint,
} from '../../../../shared/api/rainfall'
import {
  buildTopExtremeHighlights,
  formatRainfallNumber,
  getPolarVolumeTier,
  POLAR_VOLUME_TIERS,
  RAINFALL_MONTH_SHORT,
} from '~/utils/rainfallPresentation'

const props = defineProps<{
  highlights: RainfallDashboardPayload['highlights']
  polarSeries: RainfallMonthlyPoint[]
  estateSummaries: RainfallEstateSummary[]
  dailyBuckets: Record<string, RainfallDailyMonthBucket>
  selectedEstate: string
  selectedYear: 'ALL' | number
  bulanAwal: number
  bulanAkhir: number
  scopeBadge: string
}>()

const topExtremes = computed(() =>
  buildTopExtremeHighlights({
    estateSummaries: props.estateSummaries,
    dailyBuckets: props.dailyBuckets,
    selectedEstate: props.selectedEstate,
    selectedYear: props.selectedYear,
    bulanAwal: props.bulanAwal,
    bulanAkhir: props.bulanAkhir,
    limit: 5,
  }),
)

const leaderboardTitle = computed(() =>
  topExtremes.value.mode === 'single-estate'
    ? `Top 5 Hari Tertinggi (${topExtremes.value.estateName})`
    : 'Top 5 Puncak Ekstrem (Per Kebun)',
)

function extremePillClass(category: RainfallBmkgCategory | null): string {
  switch (category) {
    case 'ekstrem':
      return 'border-rose-300/40 bg-rose-500/25 text-rose-100'
    case 'sangat_lebat':
      return 'border-indigo-300/40 bg-indigo-400/25 text-indigo-100'
    case 'lebat':
      return 'border-sky-300/40 bg-sky-400/25 text-sky-100'
    case 'sedang':
      return 'border-amber-300/40 bg-amber-400/20 text-amber-100'
    default:
      return 'border-emerald-300/35 bg-emerald-400/20 text-emerald-100'
  }
}

const hasPolarData = computed(() => props.polarSeries.some((p) => p.rainfallMm > 0))

const BRIGHT_PETAL_COLORS = new Set(['#4ade80', '#a3e635', '#facc15'])

const polarChartOption = computed(() => {
  const ordered = Array.from({ length: 12 }, (_, idx) => {
    const m = idx + 1
    return (
      props.polarSeries.find((p) => p.month === m) ?? {
        month: m,
        monthLabel: RAINFALL_MONTH_SHORT[idx] ?? `B${m}`,
        rainfallMm: 0,
        rainyDays: 0,
        intensityMmPerDay: null,
        maxDailyMm: 0,
        peakEstateName: null,
        reportingEstateCount: 0,
        monthClass: 'kering' as const,
      }
    )
  })

  const maxVal = Math.max(...ordered.map((p) => p.rainfallMm), 250)
  const radiusMax = Math.ceil((maxVal * 1.08) / 50) * 50

  return {
    animationDuration: 600,
    animationEasing: 'cubicOut',
    tooltip: {
      trigger: 'item',
      appendToBody: true,
      confine: true,
      backgroundColor: '#ffffff',
      borderColor: '#e2e8f0',
      borderWidth: 1,
      borderRadius: 12,
      padding: [10, 14],
      extraCssText: 'z-index: 9999; box-shadow: 0 12px 30px rgba(15, 23, 42, 0.20);',
      textStyle: { color: '#0f172a', fontSize: 12 },
      formatter: (params: any) => {
        const pt = ordered[params.dataIndex]
        if (!pt) return ''
        const tier = getPolarVolumeTier(pt.rainfallMm)
        return `
          <div style="min-width:190px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:7px;padding-bottom:5px;border-bottom:1px solid #f1f5f9">
              <strong style="font-size:13px;font-weight:800;color:#0f172a">${pt.monthLabel}</strong>
              <span style="display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;color:#334155">
                <span style="width:8px;height:8px;border-radius:99px;background:${tier.color};border:1px solid rgba(15,23,42,0.12);display:inline-block"></span>
                ${tier.label}
              </span>
            </div>
            <div style="display:grid;grid-template-columns:1fr auto;gap:4px 12px;font-size:12px;line-height:1.45">
              <span style="color:#64748b">Curah Hujan</span>
              <strong style="color:#0f172a;font-variant-numeric:tabular-nums">${formatRainfallNumber(pt.rainfallMm, 1)} mm</strong>
              <span style="color:#64748b">Hari Hujan</span>
              <strong style="color:#0f172a;font-variant-numeric:tabular-nums">${formatRainfallNumber(pt.rainyDays, 1)} HH</strong>
              <span style="color:#64748b">Skala Volume</span>
              <strong style="color:#475569;font-variant-numeric:tabular-nums">${tier.rangeLabel}</strong>
            </div>
          </div>
        `
      },
    },
    polar: {
      center: ['50%', '50%'],
      radius: ['16%', '73%'],
    },
    angleAxis: {
      type: 'category',
      data: RAINFALL_MONTH_SHORT.slice(),
      startAngle: 105,
      clockwise: true,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: {
        color: '#f0fdf4',
        fontSize: 11.5,
        fontWeight: 700,
        margin: 16,
      },
    },
    radiusAxis: {
      min: 0,
      max: radiusMax,
      splitNumber: 2,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { show: false },
      splitLine: { lineStyle: { color: 'rgba(255,255,255,0.16)', type: 'dashed' } },
    },
    graphic: [
      {
        type: 'group',
        left: 'center',
        top: 'middle',
        silent: true,
        z: 10,
        children: [
          {
            type: 'circle',
            shape: { cx: 0, cy: 0, r: 21 },
            style: {
              fill: '#042f24',
              stroke: 'rgba(110, 231, 183, 0.42)',
              lineWidth: 1.3,
            },
          },
          {
            type: 'text',
            style: {
              text: 'mm',
              fill: '#fde68a',
              fontSize: 11.5,
              fontWeight: 800,
              textAlign: 'center',
              textVerticalAlign: 'middle',
            },
          },
        ],
      },
    ],
    series: [
      {
        type: 'bar',
        coordinateSystem: 'polar',
        barCategoryGap: '15%',
        label: { show: false },
        data: ordered.map((pt) => {
          const tier = getPolarVolumeTier(pt.rainfallMm)
          const hasValue = pt.rainfallMm > 0
          return {
            value: Number(pt.rainfallMm.toFixed(1)),
            itemStyle: {
              color: tier.color,
              opacity: hasValue ? 0.96 : 0.16,
              borderColor: '#043825',
              borderWidth: 1.3,
            },
          }
        }),
      },
      {
        type: 'scatter',
        coordinateSystem: 'polar',
        symbolSize: 0,
        silent: true,
        tooltip: { show: false },
        z: 15,
        data: ordered
          .map((pt, idx) => {
            if (pt.rainfallMm <= 0) return null
            const tier = getPolarVolumeTier(pt.rainfallMm)
            const formatted = Math.round(pt.rainfallMm).toLocaleString('id-ID')
            const isTallPetal = pt.rainfallMm >= radiusMax * 0.52
            const isBrightPetal = BRIGHT_PETAL_COLORS.has(tier.color)
            const labelRadius = isTallPetal
              ? pt.rainfallMm * 0.72
              : Math.min(radiusMax * 0.96, pt.rainfallMm + radiusMax * 0.14)

            return {
              value: [Number(labelRadius.toFixed(1)), idx],
              label: {
                show: true,
                position: 'inside',
                formatter: formatted,
                color: isTallPetal ? (isBrightPetal ? '#052e16' : '#ffffff') : '#ffffff',
                fontSize: 11,
                fontWeight: 800,
                fontFamily: 'inherit',
                textShadowColor:
                  isTallPetal && isBrightPetal
                    ? 'rgba(255,255,255,0.18)'
                    : 'rgba(2, 44, 34, 0.85)',
                textShadowBlur: isTallPetal && isBrightPetal ? 1 : 3,
              },
            }
          })
          .filter(Boolean),
      },
    ],
  }
})
</script>

<template>
  <aside
    aria-label="Sorotan Analisis & Kompas Musim Hujan"
    class="flex h-full min-w-0 flex-col justify-between gap-3.5 overflow-hidden rounded-2xl border border-emerald-800 bg-[#006e2d] p-5 text-white shadow-sm"
    style="background-image: linear-gradient(150deg, rgba(0, 56, 26, 0.86), rgba(0, 78, 38, 0.72)), url('/images/emerald-gold-botanical-waves.png'); background-position: 22% center; background-size: cover"
  >
    <!-- Top Section: Header + Compact Puncak Strip + Top 5 Ekstrem Leaderboard -->
    <div class="space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-1.5">
          <HugeiconsIcon :icon="SparklesIcon" :size="15" class="text-emerald-300 shrink-0" aria-hidden="true" />
          <span class="text-[11px] font-extrabold uppercase tracking-[0.15em] text-amber-200">
            SOROTAN ANALISIS
          </span>
        </div>
        <span class="rounded-full border border-white/15 bg-emerald-950/45 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-100">
          {{ scopeBadge }}
        </span>
      </div>

      <!-- 1. Compact Horizontal Strip — Puncak Musim Hujan -->
      <div class="flex items-center justify-between gap-3 rounded-xl border border-white/15 bg-emerald-950/45 px-3.5 py-2.5 backdrop-blur-2xs">
        <div class="min-w-0">
          <p class="text-[10px] font-bold uppercase tracking-wider text-amber-200/95">
            Puncak Musim Hujan
          </p>
          <p class="mt-0.5 text-sm font-extrabold leading-tight tracking-tight text-white">
            {{ highlights.peakWetMonth ? highlights.peakWetMonth.monthLabel : '—' }}
          </p>
        </div>
        <div class="shrink-0 text-right tabular-nums">
          <template v-if="highlights.peakWetMonth">
            <p class="text-sm font-extrabold leading-tight text-white">
              {{ formatRainfallNumber(highlights.peakWetMonth.rainfallMm, 1) }}
              <span class="text-[10.5px] font-semibold text-emerald-200/90">mm</span>
            </p>
            <p class="mt-0.5 text-[10.5px] font-semibold text-emerald-100/80">
              {{ formatRainfallNumber(highlights.peakWetMonth.rainyDays, 1) }} HH
            </p>
          </template>
          <p v-else class="text-[11px] font-medium text-emerald-100/75">
            Belum ada observasi
          </p>
        </div>
      </div>

      <!-- 2. Full-Width Leaderboard — Top 5 Puncak Cuaca Ekstrem -->
      <div class="rounded-xl border border-white/15 bg-emerald-950/45 p-3 backdrop-blur-2xs">
        <div class="mb-2 flex items-center justify-between gap-2">
          <p class="truncate text-[10.5px] font-extrabold uppercase tracking-wider text-rose-200">
            {{ leaderboardTitle }}
          </p>
          <span class="shrink-0 text-[10px] font-semibold text-emerald-100/70">
            mm/hari
          </span>
        </div>

        <ol v-if="topExtremes.items.length > 0" class="space-y-1.5">
          <li
            v-for="item in topExtremes.items"
            :key="`${item.rank}-${item.estateCode}-${item.dateIso || 'na'}`"
            class="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-emerald-950/40 px-2.5 py-1.5"
          >
            <div class="flex min-w-0 items-center gap-2">
              <span
                class="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[10px] font-extrabold tabular-nums"
                :class="
                  item.rank === 1
                    ? 'bg-rose-500/35 text-rose-100 ring-1 ring-rose-300/40'
                    : 'bg-white/10 text-emerald-100/90'
                "
              >
                #{{ item.rank }}
              </span>
              <div class="min-w-0 leading-tight">
                <p
                  v-if="topExtremes.mode === 'regional'"
                  class="truncate text-[11.5px] font-bold text-white"
                >
                  {{ item.estateName }}
                </p>
                <p
                  v-else
                  class="truncate text-[11.5px] font-bold text-white"
                >
                  {{ item.dateLabel }}
                </p>
                <p
                  v-if="topExtremes.mode === 'regional'"
                  class="text-[10px] font-medium text-emerald-100/75"
                >
                  {{ item.dateLabel }}
                </p>
              </div>
            </div>

            <div class="flex shrink-0 items-center gap-1.5">
              <span class="text-[11.5px] font-extrabold tabular-nums text-white">
                {{ formatRainfallNumber(item.rainfallMm, 1) }}
                <span class="text-[10px] font-semibold text-emerald-100/80">mm</span>
              </span>
              <span
                class="rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold leading-none whitespace-nowrap"
                :class="extremePillClass(item.bmkgCategory)"
              >
                {{ item.bmkgShortLabel }}
              </span>
            </div>
          </li>
        </ol>
        <p v-else class="py-2 text-center text-[11px] font-medium text-emerald-100/75">
          Belum ada kejadian hujan tercatat pada cakupan filter aktif.
        </p>
      </div>
    </div>

    <!-- Bottom Section: Polar Rose inside the SAME Dark Botanical Card -->
    <div class="flex flex-1 flex-col justify-between gap-2 border-t border-white/15 pt-3.5">
      <div>
        <h3 class="text-xs font-extrabold uppercase tracking-wider text-emerald-100">
          Kompas Musim Hujan (12 Bulan)
        </h3>
        <p class="mt-0.5 text-[11px] text-emerald-100/75">
          Tingkatan volume bulanan (Hijau Rendah → Kuning Waspada → Merah Sangat Tinggi).
        </p>
      </div>

      <ClientOnly>
        <div v-if="hasPolarData" class="h-[300px] w-full">
          <VChart :option="polarChartOption" autoresize class="h-full w-full" />
        </div>
        <div
          v-else
          class="flex h-[300px] w-full items-center justify-center rounded-xl border border-white/10 bg-emerald-950/30 text-xs text-emerald-100/75"
        >
          Belum ada profil 12 bulan aktif
        </div>
        <template #fallback>
          <div class="flex h-[300px] w-full items-center justify-center text-xs text-emerald-100/70">
            Memuat kompas musim...
          </div>
        </template>
      </ClientOnly>

      <!-- Compact Horizontal Color-Tier Legend -->
      <div class="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 border-t border-white/15 pt-2.5 text-[10px] font-bold text-emerald-50/90">
        <span
          v-for="tier in POLAR_VOLUME_TIERS"
          :key="tier.tier"
          class="inline-flex items-center gap-1"
        >
          <span
            class="size-2 rounded-full shrink-0"
            :style="{ backgroundColor: tier.color }"
            aria-hidden="true"
          />
          <span>{{ tier.rangeLabel }}</span>
        </span>
      </div>
    </div>
  </aside>
</template>
