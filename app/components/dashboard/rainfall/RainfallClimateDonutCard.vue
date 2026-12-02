<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import VChart from 'vue-echarts'
import { HugeiconsIcon } from '@hugeicons/vue'
import { Cancel01Icon, InformationCircleIcon, MoonCloudFastWindIcon } from '@hugeicons/core-free-icons'
import type { RainfallDashboardPayload } from '../../../../shared/api/rainfall'
import {
  BMKG_VISUAL_MAP,
  formatRainfallInt,
  formatRainfallNumber,
} from '~/utils/rainfallPresentation'

type ClimateViewMode = 'monthly' | 'daily'

const props = defineProps<{
  climateMonthly: RainfallDashboardPayload['climateMonthly']
  climateDailyBmkg: RainfallDashboardPayload['climateDailyBmkg']
}>()

const mode = ref<ClimateViewMode>('monthly')
const showInfo = ref(false)
const infoContainerRef = ref<HTMLElement | null>(null)

const schmidtTypesInfo = [
  { type: 'A', range: '< 14,3%', label: 'Sangat Basah' },
  { type: 'B', range: '14,3–33,3%', label: 'Basah' },
  { type: 'C', range: '33,3–60%', label: 'Agak Basah' },
  { type: 'D', range: '60–100%', label: 'Sedang' },
  { type: 'E', range: '100–167%', label: 'Agak Kering' },
  { type: 'F', range: '167–300%', label: 'Kering' },
  { type: 'G', range: '300–700%', label: 'Sangat Kering' },
  { type: 'H', range: '≥ 700%', label: 'Luar Biasa Kering' },
] as const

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

const monthlyRows = computed(() => {
  const total = Math.max(
    props.climateMonthly.bulanBasah +
      props.climateMonthly.bulanLembap +
      props.climateMonthly.bulanKering,
    1,
  )
  return [
    {
      key: 'basah',
      label: 'Bulan Basah (>100 mm)',
      count: props.climateMonthly.bulanBasah,
      pct: (props.climateMonthly.bulanBasah / total) * 100,
      color: '#0284c7',
    },
    {
      key: 'lembap',
      label: 'Bulan Lembap (60–100 mm)',
      count: props.climateMonthly.bulanLembap,
      pct: (props.climateMonthly.bulanLembap / total) * 100,
      color: '#14b8a6',
    },
    {
      key: 'kering',
      label: 'Bulan Kering (<60 mm)',
      count: props.climateMonthly.bulanKering,
      pct: (props.climateMonthly.bulanKering / total) * 100,
      color: '#f59e0b',
    },
  ]
})

const dailyRows = computed(() =>
  props.climateDailyBmkg.categories.map((cat) => ({
    ...cat,
    color: BMKG_VISUAL_MAP[cat.category]?.color ?? '#94a3b8',
  })),
)

const hasData = computed(() => {
  if (mode.value === 'monthly') return props.climateMonthly.totalObservedMonths > 0
  return props.climateDailyBmkg.totalValidDays > 0
})

const description = computed(() =>
  mode.value === 'monthly'
    ? 'Distribusi bulan Basah, Lembap, & Kering menurut klasifikasi Schmidt-Ferguson.'
    : 'Distribusi intensitas curah hujan harian berdasarkan 6 ambang standar BMKG.',
)

const footerText = computed(() => {
  if (mode.value === 'monthly') {
    const qText = props.climateMonthly.schmidtQ !== null
      ? `${formatRainfallNumber(props.climateMonthly.schmidtQ, 1)}%`
      : '—'
    return `Schmidt-Ferguson: Q = (Bulan Kering / Bulan Basah) × 100% = ${qText} → Tipe ${props.climateMonthly.climateType} (${props.climateMonthly.climateLabel}).`
  }
  return `Total ${formatRainfallInt(props.climateDailyBmkg.totalValidDays)} hari pengamatan valid (sel kosong tidak dihitung sebagai hari kering).`
})

const chartOption = computed(() => {
  const data =
    mode.value === 'monthly'
      ? monthlyRows.value.map((r) => ({
          name: r.label,
          value: r.count,
          itemStyle: { color: r.color },
        }))
      : dailyRows.value.map((r) => ({
          name: r.label,
          value: r.days,
          itemStyle: { color: r.color },
        }))

  return {
    animationDuration: 500,
    tooltip: {
      trigger: 'item',
      backgroundColor: '#ffffff',
      borderColor: '#e2e8f0',
      borderWidth: 1,
      borderRadius: 12,
      padding: [10, 14],
      extraCssText: 'box-shadow: 0 10px 28px rgba(15, 23, 42, 0.14);',
      textStyle: { color: '#0f172a', fontSize: 12 },
      formatter: (params: any) => {
        const unit = mode.value === 'monthly' ? 'bulan' : 'hari'
        const dotColor = params.color || '#0284c7'
        return `
          <div style="min-width:170px">
            <div style="display:flex;align-items:center;gap:7px;margin-bottom:6px;padding-bottom:5px;border-bottom:1px solid #f1f5f9">
              <span style="width:8px;height:8px;border-radius:99px;background:${dotColor};display:inline-block;flex-shrink:0"></span>
              <strong style="font-size:12.5px;font-weight:800;color:#0f172a">${params.name}</strong>
            </div>
            <div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px;font-size:12px">
              <span style="color:#64748b">Jumlah</span>
              <strong style="color:#0f172a;font-variant-numeric:tabular-nums">${formatRainfallInt(params.value)} ${unit} <span style="color:#94a3b8;font-weight:600">(${formatRainfallNumber(params.percent, 1)}%)</span></strong>
            </div>
          </div>
        `
      },
    },
    series: [
      {
        type: 'pie',
        radius: ['58%', '84%'],
        center: ['50%', '50%'],
        avoidLabelOverlap: true,
        padAngle: 1.5,
        itemStyle: {
          borderRadius: 5,
          borderColor: '#ffffff',
          borderWidth: 2,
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
            :class="mode === 'monthly' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-500 hover:text-slate-800'"
            :aria-pressed="mode === 'monthly'"
            @click="mode = 'monthly'"
          >
            Bulanan (Iklim)
          </button>
          <button
            type="button"
            class="rounded-lg px-2.5 py-1 transition-all cursor-pointer"
            :class="mode === 'daily' ? 'bg-white text-sky-700 shadow-xs' : 'text-slate-500 hover:text-slate-800'"
            :aria-pressed="mode === 'daily'"
            @click="mode = 'daily'"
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
          class="absolute right-0 top-full z-40 mt-2 w-[340px] max-w-[90vw] rounded-2xl border border-emerald-200/90 bg-white p-4 text-left shadow-xl ring-1 ring-slate-900/5 sm:w-[370px]"
        >
          <div class="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div>
              <p class="text-xs font-extrabold text-slate-900">
                Panduan Klasifikasi Iklim &amp; BMKG
              </p>
              <p class="mt-0.5 text-[11px] text-slate-500">
                Acuan standar perhitungan mode bulanan dan harian.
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
            <!-- Section 1: Mode Bulanan -->
            <div class="space-y-2">
              <p class="text-[11.5px] font-extrabold text-emerald-800">
                1. Mode Bulanan — Schmidt-Ferguson (Q%)
              </p>
              <p>
                Mengukur tingkat kebasahan iklim wilayah berdasarkan perbandingan rata-rata bulan kering terhadap bulan basah.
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
                <div
                  v-for="item in schmidtTypesInfo"
                  :key="item.type"
                  class="flex items-center justify-between gap-1 rounded-lg border border-slate-100 bg-slate-50/80 px-2 py-1"
                >
                  <span class="font-extrabold text-slate-800">Tipe {{ item.type }}</span>
                  <span class="truncate text-[10px] text-slate-500">{{ item.range }} · {{ item.label }}</span>
                </div>
              </div>
            </div>

            <!-- Section 2: Mode Harian -->
            <div class="space-y-1.5 border-t border-slate-100 pt-3">
              <p class="text-[11.5px] font-extrabold text-sky-800">
                2. Mode Harian — Intensitas BMKG (mm/hari)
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

    <div class="grid h-full grid-cols-1 items-center gap-5 sm:grid-cols-12">
      <!-- Donut Container with Center Label -->
      <div class="relative mx-auto flex h-[220px] w-[220px] items-center justify-center sm:col-span-5">
        <ClientOnly>
          <VChart :option="chartOption" autoresize class="h-full w-full" />
          <template #fallback>
            <div class="flex h-full w-full items-center justify-center text-xs text-slate-400">
              Memuat grafik...
            </div>
          </template>
        </ClientOnly>
        <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          <template v-if="mode === 'monthly'">
            <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Tipe {{ climateMonthly.climateType }}
            </span>
            <span class="mt-0.5 text-xl font-extrabold tabular-nums text-slate-900">
              {{ climateMonthly.schmidtQ !== null ? `${formatRainfallNumber(climateMonthly.schmidtQ, 1)}%` : '—' }}
            </span>
            <span class="mt-0.5 text-[10.5px] font-semibold leading-tight text-slate-500">
              {{ climateMonthly.climateLabel }}
            </span>
          </template>
          <template v-else>
            <span class="text-xl font-extrabold tabular-nums text-slate-900">
              {{ formatRainfallInt(climateDailyBmkg.totalValidDays) }}
            </span>
            <span class="mt-0.5 text-[11px] font-semibold text-slate-500">
              Hari Teramati
            </span>
          </template>
        </div>
      </div>

      <!-- Breakdown Legend -->
      <div class="min-w-0 sm:col-span-7">
        <!-- Monthly SF Breakdown -->
        <div v-if="mode === 'monthly'" class="space-y-3.5">
          <div v-for="row in monthlyRows" :key="row.key" class="space-y-1.5">
            <div class="flex items-center justify-between gap-2 text-xs">
              <span class="flex items-center gap-2 font-semibold text-slate-700">
                <span class="size-2.5 rounded-full shrink-0" :style="{ backgroundColor: row.color }" aria-hidden="true" />
                {{ row.label }}
              </span>
              <span class="font-bold tabular-nums text-slate-900">
                {{ formatRainfallInt(row.count) }} bln
                <span class="font-medium text-slate-500">({{ formatRainfallNumber(row.pct, 1) }}%)</span>
              </span>
            </div>
            <div class="h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                class="h-full rounded-full transition-all duration-500"
                :style="{ width: `${Math.min(100, row.pct)}%`, backgroundColor: row.color }"
              />
            </div>
          </div>

          <div class="rounded-xl border border-emerald-200/70 bg-emerald-50/60 px-3 py-2 text-[11px] text-emerald-900">
            <span class="font-bold">Interpretasi:</span>
            Tipe <strong>{{ climateMonthly.climateType }}</strong> ({{ climateMonthly.climateLabel }}) dari
            <strong>{{ formatRainfallInt(climateMonthly.totalObservedMonths) }}</strong> bulan observasi aktif.
          </div>
        </div>

        <!-- Daily BMKG Compact 2-Column Legend -->
        <div v-else class="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div
            v-for="row in dailyRows"
            :key="row.category"
            class="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2"
          >
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <span class="size-2.5 rounded-full shrink-0" :style="{ backgroundColor: row.color }" aria-hidden="true" />
                <span class="truncate text-[11.5px] font-bold text-slate-800">{{ row.label }}</span>
              </div>
              <p class="mt-0.5 pl-4 text-[10.5px] tabular-nums text-slate-500">
                {{ formatRainfallNumber(row.percentage, 1) }}% dari hari valid
              </p>
            </div>
            <span class="shrink-0 text-xs font-extrabold tabular-nums text-slate-900">
              {{ formatRainfallInt(row.days) }} hr
            </span>
          </div>
        </div>
      </div>
    </div>
  </DashboardReusableChartCard>
</template>