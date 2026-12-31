<script setup lang="ts">
import {
  AddToListIcon,
  AlertCircleIcon,
  ArrowLeft01Icon,
  ChartHighLowIcon,
  MilkCoconutIcon,
  RefreshIcon,
  SegmentIcon,
  ShrinkIcon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/vue'
import HeaderGlobal from '~/components/dashboard/reusable/HeaderGlobal.vue'
import DataLoadingState from '~/components/dashboard/reusable/DataLoadingState.vue'
import ChartCard from '~/components/dashboard/reusable/ChartCard.vue'
import GulpaHeroSplit from '~/components/dashboard/gulpa/GulpaHeroSplit.vue'
import GulpaTrendChart from '~/components/dashboard/gulpa/GulpaTrendChart.vue'
import GulpaBentoRail from '~/components/dashboard/gulpa/GulpaBentoRail.vue'
import GulpaPulseMatrix from '~/components/dashboard/gulpa/GulpaPulseMatrix.vue'
import GulpaDetailTable from '~/components/dashboard/gulpa/GulpaDetailTable.vue'
import { GULPA_ESTATE_SHORT, type GulpaEstate } from '../../../../shared/api/gulpa'
import { GULPA_FULL_MONTHS, gulpaDateLabel } from '~/data/gulpa/analytics'
import { useGulpaDashboard } from '~/composables/useGulpaDashboard'
import { usePresentationMode } from '~/composables/usePresentationMode'

useHead({ title: 'Produksi Gula Kelapa | DFARM' })

const {
  dataset,
  status,
  error,
  refresh,
  selectedEstate,
  matrixLayer,
  activeMonth,
  trendMonth,
  trendDay,
  estateCards,
  summary,
  trendPoints,
  monthlyMatrix,
  dailyMatrix,
  toggleEstate,
  diveIntoMonth,
  riseToMonthly,
  selectTrendPeriod,
  backToMonthlyTrend,
  clearTrendDay,
  resetAll,
} = useGulpaDashboard()

const trendMonthLabel = computed(() =>
  trendMonth.value != null ? `${GULPA_FULL_MONTHS[trendMonth.value - 1]} ${dataset.value?.reportingYear ?? ''}`.trim() : null,
)

const loading = computed(() => status.value === 'pending' || status.value === 'idle')
const sourceTone = computed(() => error.value ? 'error' : loading.value ? 'warning' : 'success')
const errorMessage = computed(() =>
  (error.value?.data as { error?: { message?: string } } | undefined)?.error?.message
  ?? 'Pembacaan Google Sheets Gula Kelapa belum tersedia atau belum dikonfigurasi.',
)
const latestLabel = computed(() => gulpaDateLabel(dataset.value?.latestInputDate))
const latestMonth = computed(() => {
  const latest = dataset.value?.latestInputDate
  if (latest && /^\d{4}-\d{2}-\d{2}$/.test(latest)) return Number(latest.slice(5, 7))
  return 12
})
const regionalSummary = computed(() => {
  if (!dataset.value || !summary.value) return null
  if (!selectedEstate.value) return summary.value
  // Keep table footer showing full regional total while rows highlight focused estate
  const cukai = estateCards.value.reduce((s, e) => s + e.cukai, 0)
  const petani = estateCards.value.reduce((s, e) => s + e.petani, 0)
  const bruto = cukai + petani
  const rkap = estateCards.value.reduce((s, e) => s + e.rkap, 0)
  const y24 = estateCards.value.reduce((s, e) => s + e.y24, 0)
  const hokPenderes = estateCards.value.reduce((s, e) => s + e.hokPenderes, 0)
  const pohonSum = estateCards.value.reduce((s, e) => s + e.pohonSum, 0)
  const avgPenderes = estateCards.value.reduce((s, e) => s + e.avgPenderes, 0)
  const avgPohon = estateCards.value.reduce((s, e) => s + e.avgPohon, 0)
  return {
    ...summary.value,
    cukai,
    petani,
    bruto,
    cukaiShare: bruto > 0 ? (cukai / bruto) * 100 : 0,
    petaniShare: bruto > 0 ? (petani / bruto) * 100 : 0,
    rkap,
    gap: cukai - rkap,
    achievement: rkap > 0 ? (cukai / rkap) * 100 : null,
    y24,
    yoy: y24 > 0 ? ((cukai - y24) / y24) * 100 : null,
    hokPenderes,
    pohonSum,
    avgPenderes,
    avgPohon,
    hanca: hokPenderes > 0 ? pohonSum / hokPenderes : null,
    yieldPerTree: pohonSum > 0 ? cukai / pohonSum : null,
    outputPerPenderes: hokPenderes > 0 ? bruto / hokPenderes : null,
  }
})

const {
  isActive: isPresentationActive,
  isFilterPanelOpen,
  registerPageBridge,
} = usePresentationMode()

let unregisterPresentationBridge: (() => void) | null = null

watch(isFilterPanelOpen, async (open) => {
  if (!open || !isPresentationActive.value) return
  await nextTick()
  document.querySelector<HTMLElement>('[data-presentation-filter-host]')?.scrollIntoView({
    behavior: 'smooth',
    block: 'start',
  })
})

onMounted(() => {
  unregisterPresentationBridge = registerPageBridge('gulpa', {
    getStatus: () => {
      if (loading.value && !dataset.value) return 'loading'
      if (error.value && !dataset.value) return 'error'
      if (!dataset.value || !dataset.value.records.length) return 'empty'
      return 'ready'
    },
    getErrorMessage: () => error.value ? errorMessage.value : null,
    setViewMode: (sceneId, modeIndex) => {
      // Scene G3 automatically glides from Layer 1 (12 Bulan) -> Layer 2 (Detak Harian bulan terakhir) in TV Mode
      if (sceneId === 'G3') {
        if (modeIndex === 0) riseToMonthly()
        else diveIntoMonth(latestMonth.value)
      }
    },
    applyFilterPreset: (preset) => {
      if (preset.estate && preset.estate !== 'ALL') {
        const match = dataset.value?.estates.find(e => e === preset.estate)
        selectedEstate.value = (match ?? null) as GulpaEstate | null
      } else {
        selectedEstate.value = null
      }
    },
    resetFilterState: () => resetAll(),
    retryLoad: () => refresh(),
    getActiveFilterSummary: () => {
      const parts: string[] = []
      if (selectedEstate.value) parts.push(GULPA_ESTATE_SHORT[selectedEstate.value])
      if (matrixLayer.value === 'daily') parts.push(`Detak Harian Bln ${activeMonth.value}`)
      return parts.length ? parts.join(' · ') : null
    },
  })
})

onBeforeUnmount(() => {
  unregisterPresentationBridge?.()
  unregisterPresentationBridge = null
})
</script>

<template>
  <div class="space-y-6 pb-10">
    <HeaderGlobal
      :breadcrumbs="[{ label: 'Production', to: '/production', icon: MilkCoconutIcon }, { label: 'Produksi Gula Kelapa' }]"
      title="Produksi Gula Kelapa"
      source-link="/data-source"
      source-link-label="Pusat Data Source"
      source-name="sheets"
      source-detail="LHP Gula Kelapa · Regional 5"
      :source-tone="sourceTone"
      tone="emerald"
      :source-loading="loading"
      :updated-at="dataset?.retrievedAt"
    />

    <div v-if="!isPresentationActive" data-presentation-hide class="flex flex-wrap items-center justify-between gap-3">
      <NuxtLink
        to="/production"
        class="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
      >
        <HugeiconsIcon :icon="ArrowLeft01Icon" :size="18" />
        Kembali ke Production Monitoring
      </NuxtLink>
      <button
        type="button"
        class="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-white px-4 py-2 text-xs font-semibold text-emerald-700 disabled:opacity-50 cursor-pointer"
        :disabled="loading"
        @click="refresh()"
      >
        <HugeiconsIcon :icon="RefreshIcon" :size="16" />
        Muat ulang data
      </button>
    </div>

    <DataLoadingState
      v-if="loading && !dataset"
      status="loading"
      title="Memuat Data Gula Kelapa"
      description="Mengambil 14 tab LHP Harian, RKAP, dan Populasi Gula Kelapa melalui Google Sheets."
      badge-text="Google Sheets"
    />
    <DataLoadingState
      v-else-if="!dataset || !summary"
      status="error"
      title="Data Gula Kelapa belum tersedia"
      :description="errorMessage"
      badge-text="Google Sheets"
      :show-retry="true"
      @retry="refresh()"
    />

    <template v-else>
      <!-- Compact Filter Strip -->
      <div
        v-show="!isPresentationActive || isFilterPanelOpen"
        data-presentation-ui
        data-presentation-filter-host
        class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 shadow-sm"
      >
        <div class="flex flex-wrap items-center gap-3">
          <div class="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <span>Tahun</span>
            <span class="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-800">{{ dataset.reportingYear }} (YTD)</span>
          </div>
          <div class="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <label for="gulpa-estate-filter">Kebun</label>
            <select
              id="gulpa-estate-filter"
              :value="selectedEstate ?? ''"
              class="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-800"
              @change="toggleEstate((($event.target as HTMLSelectElement).value || null) as GulpaEstate | null)"
            >
              <option value="">Semua Kebun (7 Kebun Regional 5)</option>
              <option v-for="est in estateCards" :key="est.estate" :value="est.estate">{{ est.shortName }}</option>
            </select>
          </div>
          <button
            v-if="selectedEstate || matrixLayer === 'daily' || trendMonth != null"
            type="button"
            class="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
            @click="resetAll"
          >
            Reset Fokus
          </button>
        </div>
        <p class="text-xs font-medium text-slate-500">
          Input LHP terbaru: <strong class="text-slate-800">{{ latestLabel }}</strong>
        </p>
      </div>

      <!-- Scene G1: Hero Split Bagi Hasil + 4 Operational Tiles + Micro-Strip 7 Kebun -->
      <section data-presentation-scene="gulpa-hero" data-presentation-stage="kpi">
        <GulpaHeroSplit
          :summary="summary"
          :estates="estateCards"
          :selected-estate="selectedEstate"
          :latest-label="latestLabel"
          @select-estate="toggleEstate"
        />
      </section>

      <!-- Scene G2: Split-Stage Cockpit (7/12 Unified Tren HOK + Cukai/RKAP | 5/12 7 Bento Rail) -->
      <section data-presentation-scene="gulpa-cockpit" data-presentation-stage="chart" class="grid min-w-0 gap-5 xl:grid-cols-12">
        <div class="min-w-0 xl:col-span-7">
          <ChartCard
            :title="trendMonth == null ? 'Tren Bulanan Realisasi vs RKAP & HOK Penderes' : `Tren Harian Realisasi vs RKAP · ${trendMonthLabel}`"
            :icon="ChartHighLowIcon"
            :icon-size="30"
            icon-tone="emerald"
            :description="trendMonth == null ? (selectedEstate ? `Perbandingan realisasi vs RKAP cukai (batang) dan HOK penderes (area) kebun ${GULPA_ESTATE_SHORT[selectedEstate]}.` : 'Perbandingan realisasi vs RKAP cukai (batang) dipadukan area tenaga penderes (HOK).') : (selectedEstate ? `Tren harian realisasi vs RKAP dan penderes (area line) kebun ${GULPA_ESTATE_SHORT[selectedEstate]}.` : 'Tren harian realisasi vs RKAP cukai dan tenaga penderes dalam bentuk area line.')"
            :footer="trendMonth == null ? 'Batang Oren = RKAP · Batang Hijau = Realisasi Cukai · Area Biru = HOK Penderes' : 'Area Hijau = Realisasi Cukai · Area Putus Oren = RKAP Harian · Area Biru = Penderes (Org)'"
          >
            <GulpaTrendChart
              :data="trendPoints"
              :daily="trendMonth != null"
              :month-label="trendMonthLabel"
              :selected-day="trendDay"
              @select="selectTrendPeriod"
              @back="backToMonthlyTrend"
              @clear-day="clearTrendDay"
            />
          </ChartCard>
        </div>

        <div class="min-w-0 xl:col-span-5">
          <ChartCard
            title="Profil 7 Kebun Gula Kelapa"
            :icon="SegmentIcon"
            :icon-size="30"
            icon-tone="emerald"
            description="Klik kebun untuk menyinkronkan Hero, Tren Bulanan, dan Peta Detak LHP."
          >
            <GulpaBentoRail
              :estates="estateCards"
              :selected-estate="selectedEstate"
              @select="toggleEstate"
            />
          </ChartCard>
        </div>
      </section>

      <!-- Scene G3: Layered Peta Detak LHP (Layer 1: 12 Bulan -> Layer 2: Detak Harian) -->
      <section data-presentation-scene="gulpa-matrix" data-presentation-stage="detail">
        <ChartCard
          title="Peta Detak LHP & Capaian Kebun"
          :icon="ShrinkIcon"
          :icon-size="30"
          icon-tone="emerald"
          description="Alur 2 lapisan: mulai dari ikhtisar 12 bulan lalu klik bulan mana pun untuk menyelami detak LHP harian."
        >
          <GulpaPulseMatrix
            v-if="monthlyMatrix && dailyMatrix"
            :layer="matrixLayer"
            :active-month="activeMonth"
            :latest-month="latestMonth"
            :estates="estateCards"
            :selected-estate="selectedEstate"
            :monthly-cells="monthlyMatrix.cells"
            :month-totals="monthlyMatrix.monthTotals"
            :daily-days="dailyMatrix.days"
            :daily-days-in-month="dailyMatrix.daysInMonth"
            :daily-cells="dailyMatrix.cells"
            :daily-row-totals="dailyMatrix.rowTotals"
            :daily-col-totals="dailyMatrix.dayTotals"
            :reporting-year="dataset.reportingYear"
            @dive-month="diveIntoMonth"
            @rise-monthly="riseToMonthly"
            @select-estate="toggleEstate"
          />
        </ChartCard>
      </section>

      <!-- Scene G4: Operational Detail Table + Validation Summary -->
      <section data-presentation-scene="gulpa-detail" data-presentation-stage="detail">
        <ChartCard
          title="Rincian Operasional & Bagi Hasil per Kebun"
          :icon="AddToListIcon"
          :icon-size="30"
          icon-tone="emerald"
          description="Perbandingan penderes, hanca, cukai PTPN, porsi petani, kepatuhan 0,15 Kg/ph, dan tren YoY 2024."
          footer="Google Sheets · Re-agregasi langsung dari sel harian mentah (Read-only)"
        >
          <GulpaDetailTable
            v-if="regionalSummary"
            :rows="estateCards"
            :total="regionalSummary"
            :selected-estate="selectedEstate"
            @select="toggleEstate"
          />

          <div
            class="mt-4 rounded-xl border px-4 py-3 text-xs"
            :class="error || dataset.warnings.length ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'"
          >
            <div class="flex items-center gap-2 font-semibold">
              <HugeiconsIcon :icon="AlertCircleIcon" :size="18" />
              Informasi dan validasi data
            </div>
            <p v-if="error" class="mt-1.5 font-semibold">Pembaruan gagal. Menampilkan hasil pembacaan terakhir yang berhasil. {{ errorMessage }}</p>
            <p class="mt-1.5">
              <strong>Input LHP terbaru: {{ latestLabel }}</strong> · Re-agregasi langsung dari baris harian (baris 8–38) untuk menjaga akurasi dari anomali rumus sheet.
            </p>
            <details v-if="dataset.warnings.length" class="mt-2">
              <summary class="cursor-pointer font-semibold">{{ dataset.warnings.length }} catatan validasi sumber</summary>
              <ul class="mt-1.5 list-disc space-y-1 pl-5">
                <li v-for="warning in dataset.warnings" :key="warning.code">{{ warning.message }} ({{ warning.count }})</li>
              </ul>
            </details>
          </div>
        </ChartCard>
      </section>
    </template>
  </div>
</template>
