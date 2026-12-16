<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { EChartsOption } from 'echarts'
import { format } from 'echarts/core'
import VChart from 'vue-echarts'
import { HugeiconsIcon } from '@hugeicons/vue'
import { Cancel01Icon, InformationCircleIcon, MoonCloudFastWindIcon } from '@hugeicons/core-free-icons'
import type { RainfallDashboardPayload, RainfallEstateSummary } from '../../../../shared/api/rainfall'
import {
  BMKG_VISUAL_MAP,
  RAINFALL_CLIMATE_TYPES,
  formatRainfallInt,
  formatRainfallNumber,
  summarizeAnnualRainfallClimateComposition,
} from '~/utils/rainfallPresentation'
import RainfallClimateTypeTooltip from './RainfallClimateTypeTooltip.vue'

type ClimateViewMode = 'annual' | 'daily'

const props = defineProps<{
  climateMonthly: RainfallDashboardPayload['climateMonthly']
  climateDailyBmkg: RainfallDashboardPayload['climateDailyBmkg']
  estateSummaries: RainfallEstateSummary[]
  dailyAvailable: boolean
  selectedYear: 'ALL' | number
  selectedEstate: string
  bulanAwal: number
  bulanAkhir: number
}>()

const mode = ref<ClimateViewMode>('daily')
const forcedAnnualFallback = ref(false)
const showInfo = ref(false)
const infoContainerRef = ref<HTMLElement | null>(null)

watch(() => props.dailyAvailable, (available) => {
  if (!available && mode.value === 'daily') {
    mode.value = 'annual'
    forcedAnnualFallback.value = true
  } else if (available && forcedAnnualFallback.value) {
    mode.value = 'daily'
    forcedAnnualFallback.value = false
  }
}, { immediate: true })

function selectMode(next: ClimateViewMode) {
  if (next === 'daily' && !props.dailyAvailable) return
  mode.value = next
  forcedAnnualFallback.value = false
}

function setPresentationMode(modeIndex: 0 | 1) {
  if (modeIndex === 1) selectMode('annual')
  else selectMode(props.dailyAvailable ? 'daily' : 'annual')
}

defineExpose({ setPresentationMode })

const schmidtTypesInfo = Object.values(RAINFALL_CLIMATE_TYPES)
const climateCategories = [...schmidtTypesInfo, { type: 'N/A', label: 'Belum terklasifikasi', color: '#64748b' }] as const

const bmkgClassesInfo = [
  { key: 'kering' as const, label: 'Kering', range: '0 mm/hari' },
  { key: 'ringan' as const, label: 'Ringan', range: '0,1–20 mm/hari' },
  { key: 'sedang' as const, label: 'Sedang', range: '20,1–50 mm/hari' },
  { key: 'lebat' as const, label: 'Lebat', range: '50,1–100 mm/hari' },
  { key: 'sangat_lebat' as const, label: 'Sangat Lebat', range: '100,1–150 mm/hari' },
  { key: 'ekstrem' as const, label: 'Ekstrem', range: '> 150 mm/hari' },
] as const

function handleDocMouseDown(event: MouseEvent) {
  if (!showInfo.value) return
  const target = event.target as Node | null
  if (infoContainerRef.value && target && !infoContainerRef.value.contains(target)) {
    showInfo.value = false
  }
}

function handleDocKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape' && showInfo.value) {
    showInfo.value = false
  }
}

onMounted(() => {
  document.addEventListener('mousedown', handleDocMouseDown)
  document.addEventListener('keydown', handleDocKeyDown)
})

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', handleDocMouseDown)
  document.removeEventListener('keydown', handleDocKeyDown)
})


const dailyRows = computed(() =>
  bmkgClassesInfo.map((category) => {
    const observed = props.climateDailyBmkg.categories.find(({ category: key }) => key === category.key)
    return {
      ...category,
      days: observed?.days ?? 0,
      percentage: observed?.percentage ?? 0,
      color: BMKG_VISUAL_MAP[category.key].color,
    }
  }),
)

const compositionBuckets = computed(() => summarizeAnnualRainfallClimateComposition(
  props.estateSummaries, props.selectedYear, props.bulanAwal, props.bulanAkhir,
))
const visibleClimateCategories = computed(() => climateCategories.filter(({ type }) =>
  compositionBuckets.value.some((bucket) => bucket.counts[type] > 0),
))

const hasData = computed(() => {
  if (mode.value === 'annual') return compositionBuckets.value.length > 0
  return props.climateDailyBmkg.totalValidDays > 0
})

const description = computed(() =>
  mode.value === 'annual'
    ? 'Komposisi tipe iklim Schmidt–Ferguson per tahun pada rentang analisis aktif.'
    : 'Distribusi intensitas curah hujan harian menurut kategori BMKG.',
)

const footerText = computed(() => {
  if (mode.value === 'annual') {
    const singleEstateYear = props.selectedYear !== 'ALL' && props.selectedEstate !== 'ALL'
    if (singleEstateYear && props.climateMonthly.schmidtQ !== null) {
      return `Schmidt–Ferguson: Q ${formatRainfallNumber(props.climateMonthly.schmidtQ, 1)}%, Tipe ${props.climateMonthly.climateType}.`
    }
    return 'Setiap kebun dihitung sekali per tahun. Tipe iklim menggunakan rasio bulan kering terhadap bulan basah dalam rentang aktif.'
  }
  return `Total ${formatRainfallInt(props.climateDailyBmkg.totalValidDays)} hari pengamatan valid (sel kosong tidak dihitung sebagai hari kering).`
})

const tooltipStyle = {
  confine: true,
  backgroundColor: '#ffffff',
  borderColor: '#cbd5e1',
  borderWidth: 1,
  borderRadius: 12,
  padding: 0,
  extraCssText: 'max-width:min(270px,calc(100vw - 32px));white-space:normal;overflow:hidden;box-shadow:0 12px 30px rgba(15,23,42,.18);',
  textStyle: { color: '#0f172a', fontSize: 11 },
}

const chartOption = computed<EChartsOption>(() => {
  const data = dailyRows.value.map((r) => ({
    name: r.label,
    value: r.days,
    itemStyle: { color: r.color },
  }))

  return {
    animationDuration: 500,
    tooltip: {
      ...tooltipStyle,
      trigger: 'item',
      formatter: (params) => {
        const item = Array.isArray(params) ? params[0] : params
        const row = dailyRows.value[item?.dataIndex ?? -1]
        if (!row) return ''
        return `
          <div style="width:210px;max-width:100%;line-height:1.35">
            <div style="padding:9px 12px;background:#f8fafc;border-bottom:1px solid #e2e8f0;border-left:3px solid ${row.color}">
              <strong style="font-size:13px">${row.label}</strong>
              <div style="color:#475569">${format.encodeHTML(row.range)}</div>
            </div>
            <div style="padding:9px 12px;font-variant-numeric:tabular-nums">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
                <strong style="font-size:18px">${formatRainfallInt(row.days)} <span style="font-size:11px">hari</span></strong>
                <strong style="padding:3px 7px;border-radius:6px;background:#e0f2fe;color:#075985">${formatRainfallNumber(row.percentage, 1)}%</strong>
              </div>
              <div style="margin-top:3px;color:#475569">Dari ${formatRainfallInt(props.climateDailyBmkg.totalValidDays)} hari pengamatan valid</div>
            </div>
          </div>
        `
      },
    },
    series: [
      {
        type: 'pie',
        radius: ['59%', '94%'],
        center: ['50%', '50%'],
        avoidLabelOverlap: true,
        padAngle: 0.4,
        itemStyle: {
          borderRadius: 3,
          borderColor: '#ffffff',
          borderWidth: 1,
        },
        label: { show: false },
        emphasis: {
          scale: true,
          scaleSize: 5,
        },
        data,
      },
    ],
  }
})

const annualChartOption = computed<EChartsOption>(() => ({
  animationDuration: 450,
  grid: { top: 10, right: 8, bottom: 25, left: 42 },
  tooltip: {
    ...tooltipStyle,
    trigger: 'item',
    formatter: (params) => {
      const item = Array.isArray(params) ? params[0] : params
      const bucket = compositionBuckets.value[item?.dataIndex ?? -1]
      const selected = visibleClimateCategories.value[item?.seriesIndex ?? -1]
      if (!bucket || !selected) return ''
      const leaders = bucket.leadingTypes.length
        ? `Tipe terbanyak: ${bucket.leadingTypes.join(', ')}`
        : 'Belum ada tipe terklasifikasi'
      const climate = selected.type === 'N/A' ? null : RAINFALL_CLIMATE_TYPES[selected.type]
      const context = climate
        ? `<div style="color:#475569">Rentang Q (%) · ${format.encodeHTML(climate.range)}</div><div style="color:#475569">Vegetasi umum · ${climate.vegetation}</div>`
        : ''
      const details = visibleClimateCategories.value.filter(({ type }) => bucket.counts[type] > 0).map(({ type, color }) => {
        const count = bucket.counts[type]
        const label = type === 'N/A' ? 'N/A' : `Tipe ${type}`
        const background = type === selected.type ? '#f1f5f9' : '#fff'
        return `<div style="display:flex;justify-content:space-between;gap:8px;padding:3px 6px;border-radius:4px;background:${background}"><span><span style="color:${color}">●</span> ${label}</span><strong>${formatRainfallInt(count)} kebun · ${formatRainfallNumber(count / bucket.totalEstates * 100, 1)}%</strong></div>`
      }).join('')
      const title = climate ? `Tipe ${climate.type} · ${climate.label}` : 'N/A · Belum terklasifikasi'
      return `<div style="width:244px;max-width:100%;line-height:1.35;font-variant-numeric:tabular-nums">
        <div style="padding:8px 11px;background:#f8fafc;border-bottom:1px solid #e2e8f0;border-left:3px solid ${selected.color}">
          <div style="color:#475569">${bucket.year} · ${formatRainfallInt(bucket.totalEstates)} kebun dengan catatan</div>
          <strong style="font-size:13px">${title}</strong>${context}
        </div>
        <div style="padding:7px 9px"><strong style="display:block;padding:0 6px 3px">${leaders}</strong>${details}</div>
      </div>`
    },
  },
  xAxis: {
    type: 'category',
    data: compositionBuckets.value.map(({ year }) => String(year)),
    axisTick: { show: false },
    axisLine: { lineStyle: { color: '#cbd5e1' } },
    axisLabel: { color: '#475569', fontSize: 10, interval: 0, hideOverlap: true },
  },
  yAxis: {
    type: 'value', min: 0, max: 100, interval: 25,
    axisLabel: { formatter: '{value}%', color: '#64748b', fontSize: 10 },
    axisLine: { show: false },
    axisTick: { show: false },
    splitLine: { lineStyle: { color: '#e8edf3', type: 'dashed' } },
  },
  series: visibleClimateCategories.value.map(({ type, color }) => ({
    name: type === 'N/A' ? type : `Tipe ${type}`,
    type: 'bar',
    stack: 'climate',
    barMaxWidth: 54,
    itemStyle: { color },
    label: {
      show: true,
      position: 'inside',
      color: '#ffffff',
      fontSize: 10,
      fontWeight: 700,
      textShadowColor: 'rgba(15, 23, 42, 0.6)',
      textShadowBlur: 2,
      formatter: ({ value }) => typeof value === 'number' && value >= 6
        ? `${formatRainfallNumber(value, Number.isInteger(value) ? 0 : 1)}%`
        : '',
    },
    labelLayout: { hideOverlap: true },
    emphasis: { focus: 'series', itemStyle: { borderColor: '#334155', borderWidth: 1 } },
    data: compositionBuckets.value.map((bucket) => bucket.counts[type] / bucket.totalEstates * 100),
  })),
}))
</script>

<template>
  <DashboardReusableChartCard
    title="Klasifikasi Iklim & Intensitas"
    :description="description"
    :icon="MoonCloudFastWindIcon"
    icon-tone="emerald"
    :icon-size="30"
    header-variant="prominent"
    :state="hasData ? 'populated' : 'empty'"
    empty-title="Belum ada data klasifikasi iklim"
    empty-description="Tidak terdapat bulan atau hari teramati pada filter aktif."
    :footer="footerText"
  >
    <template #actions>
      <div ref="infoContainerRef" class="relative flex flex-wrap items-center gap-2">
        <div
          class="inline-flex rounded-xl border border-slate-200 bg-slate-100/90 p-0.5 text-xs font-bold"
          role="group"
          aria-label="Mode klasifikasi iklim"
        >
          <button
            type="button"
            class="rounded-lg px-2.5 py-1 transition-all cursor-pointer"
            :class="mode === 'annual' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-500 hover:text-slate-800'"
            :aria-pressed="mode === 'annual'"
            @click="selectMode('annual')"
          >
            Iklim (Per Tahun)
          </button>
          <button
            type="button"
            :disabled="!dailyAvailable"
            class="rounded-lg px-2.5 py-1 transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
            :class="mode === 'daily' ? 'bg-white text-sky-700 shadow-xs' : 'text-slate-500 hover:text-slate-800'"
            :aria-pressed="mode === 'daily'"
            :title="dailyAvailable ? 'Lihat kategori BMKG harian' : 'Data harian tidak tersedia pada filter aktif'"
            @click="selectMode('daily')"
          >
            Harian (BMKG)
          </button>
        </div>

        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-600"
          :class="
            showInfo
              ? 'border-emerald-500 bg-emerald-50 text-emerald-800 shadow-2xs'
              : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:bg-emerald-50/60 hover:text-emerald-700'
          "
          :aria-expanded="showInfo"
          aria-label="Informasi klasifikasi iklim Schmidt-Ferguson dan intensitas BMKG"
          @click="showInfo = !showInfo"
        >
          <HugeiconsIcon :icon="InformationCircleIcon" :size="14" class="shrink-0" aria-hidden="true" />
          <span>Info</span>
        </button>

        <!-- Floating Info Popover Card -->
        <div
          v-if="showInfo"
          role="dialog"
          aria-label="Panduan Klasifikasi Iklim & Intensitas BMKG"
          class="z-40 mt-2 w-full sm:absolute sm:right-0 sm:top-full sm:max-w-[90vw] rounded-2xl border border-emerald-200/90 bg-white p-4 text-left shadow-xl ring-1 ring-slate-900/5 sm:w-[370px]"
        >
          <div class="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div>
              <p class="text-xs font-extrabold text-slate-900">
                Panduan Klasifikasi Iklim &amp; BMKG
              </p>
              <p class="mt-0.5 text-[11px] text-slate-500">
                Acuan klasifikasi iklim dan intensitas harian.
              </p>
            </div>
            <button
              type="button"
              aria-label="Tutup panduan"
              class="inline-flex size-6 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              @click="showInfo = false"
            >
              <HugeiconsIcon :icon="Cancel01Icon" :size="14" aria-hidden="true" />
            </button>
          </div>

          <div class="mt-3 space-y-3.5 text-[11px] leading-relaxed text-slate-600">
            <div class="space-y-2">
              <p class="text-[11.5px] font-extrabold text-emerald-800">
                Schmidt–Ferguson (Q%)
              </p>
              <p>
                Tipe A–H dihitung dari pola bulan basah dan kering tiap kebun dalam rentang analisis pada tahun masing-masing.
              </p>
              <div class="rounded-xl border border-emerald-200/70 bg-emerald-50/70 px-2.5 py-2 text-[10.5px] font-bold text-emerald-950">
                Q = (Jumlah Bulan Kering ÷ Jumlah Bulan Basah) × 100%
              </div>
              <div class="flex flex-wrap gap-1.5 text-[10px] font-bold">
                <span class="rounded-md bg-sky-50 px-2 py-0.5 text-sky-800">Basah &gt;100 mm</span>
                <span class="rounded-md bg-teal-50 px-2 py-0.5 text-teal-800">Lembap 60–100 mm</span>
                <span class="rounded-md bg-amber-50 px-2 py-0.5 text-amber-800">Kering &lt;60 mm</span>
              </div>
              <div class="grid grid-cols-2 gap-1.5 pt-0.5">
                <RainfallClimateTypeTooltip v-for="item in schmidtTypesInfo" :key="item.type" :type="item.type">
                  <span class="w-full rounded-lg border border-slate-100 bg-slate-50/80 px-2 py-1 text-[10px] text-slate-600">
                    <strong class="text-slate-800">{{ item.type }}</strong> · {{ item.label }}
                  </span>
                </RainfallClimateTypeTooltip>
              </div>
            </div>

            <!-- Section 2: Mode Harian -->
            <div class="space-y-1.5 border-t border-slate-100 pt-3">
              <p class="text-[11.5px] font-extrabold text-sky-800">
                Intensitas BMKG (mm/hari)
              </p>
              <div class="grid grid-cols-2 gap-1.5">
                <div
                  v-for="cls in bmkgClassesInfo"
                  :key="cls.key"
                  class="flex items-center justify-between gap-1.5 rounded-lg border border-slate-100 bg-slate-50/80 px-2 py-1"
                >
                  <span class="inline-flex items-center gap-1.5 font-bold text-slate-800">
                    <span
                      class="size-2 shrink-0 rounded-full"
                      :style="{ backgroundColor: BMKG_VISUAL_MAP[cls.key].color }"
                      aria-hidden="true"
                    />
                    {{ cls.label }}
                  </span>
                  <span class="text-[10px] font-medium tabular-nums text-slate-500">{{ cls.range }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <div v-if="mode === 'annual'" class="flex h-full min-w-0 flex-col justify-center gap-3">
      <p v-if="!dailyAvailable" class="text-[11px] text-slate-500">Data harian BMKG tidak tersedia pada filter aktif.</p>
      <p class="text-xs font-semibold text-slate-700">Persentase kebun dengan catatan</p>
      <div class="h-[clamp(19rem,42vh,24rem)] max-h-[28rem] min-w-0 grow" role="img" aria-label="Komposisi tipe iklim per tahun">
        <ClientOnly>
          <VChart :option="annualChartOption" autoresize class="h-full w-full" />
          <template #fallback><div class="flex h-full items-center justify-center text-xs text-slate-400">Memuat grafik...</div></template>
        </ClientOnly>
      </div>
      <ul aria-label="Legenda tipe iklim" class="flex flex-wrap justify-center gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-[11px] text-slate-600">
        <li v-for="category in visibleClimateCategories" :key="category.type">
          <RainfallClimateTypeTooltip :type="category.type">
            <span class="inline-flex items-center gap-1.5">
              <span class="size-2.5 shrink-0 rounded-sm" :style="{ backgroundColor: category.color }" aria-hidden="true" />
              <span><strong class="text-slate-800">{{ category.type === 'N/A' ? category.type : `Tipe ${category.type}` }}</strong> · {{ category.label }}</span>
            </span>
          </RainfallClimateTypeTooltip>
        </li>
      </ul>
    </div>

    <div v-else class="min-w-0 space-y-3">
      <div class="relative mx-auto aspect-square w-full max-w-[23rem]" role="img" aria-label="Distribusi hari menurut intensitas BMKG">
        <ClientOnly>
          <VChart :option="chartOption" autoresize class="h-full w-full" />
          <template #fallback><div class="flex h-full w-full items-center justify-center text-xs text-slate-400">Memuat grafik...</div></template>
        </ClientOnly>
        <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          <span class="text-2xl font-extrabold tabular-nums text-slate-900 sm:text-3xl">{{ formatRainfallInt(climateDailyBmkg.totalValidDays) }}</span>
          <span class="mt-0.5 text-xs font-semibold text-slate-600">Hari teramati</span>
        </div>
      </div>
      <ul aria-label="Legenda intensitas BMKG" class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-x-4 gap-y-3 border-t border-slate-100 pt-3">
        <li v-for="row in dailyRows" :key="row.key" class="flex min-w-0 items-start gap-2">
          <span class="mt-0.5 size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: row.color }" aria-hidden="true" />
          <div class="min-w-0 text-[11px] leading-snug">
            <p class="font-bold text-slate-800">{{ row.label }}</p>
            <p class="text-slate-600">{{ row.range }}</p>
            <p class="mt-0.5 tabular-nums text-slate-600"><strong class="text-slate-800">{{ formatRainfallInt(row.days) }} hari</strong> · {{ formatRainfallNumber(row.percentage, 1) }}%</p>
          </div>
        </li>
      </ul>
    </div>
  </DashboardReusableChartCard>
</template>
