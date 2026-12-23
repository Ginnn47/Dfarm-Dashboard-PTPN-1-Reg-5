<script setup lang="ts">
import { ArrowLeft01Icon, Tree04Icon, BoxesIcon, AirdropIcon, GitCompareIcon, DashboardSpeed01Icon, ChartHighLowIcon, ChartRingIcon, ActivityCircleIcon, SegmentIcon, ShrinkIcon, AddToListIcon, RefreshIcon, AlertCircleIcon } from '@hugeicons/core-free-icons'
import HeaderGlobal from '~/components/dashboard/reusable/HeaderGlobal.vue'
import DataLoadingState from '~/components/dashboard/reusable/DataLoadingState.vue'
import MetricCardGrid from '~/components/dashboard/reusable/MetricCardGrid.vue'
import ChartCard from '~/components/dashboard/reusable/ChartCard.vue'
import type { MetricCardItem } from '~/components/dashboard/reusable/MetricCard.vue'
import KayuFilterbar from '~/components/dashboard/newcomodity/KayuFilterbar.vue'
import KayuTrendChart from '~/components/dashboard/newcomodity/KayuTrendChart.vue'
import KayuRendemenChart from '~/components/dashboard/newcomodity/KayuRendemenChart.vue'
import KayuContributionChart from '~/components/dashboard/newcomodity/KayuContributionChart.vue'
import KayuHarvestQuality from '~/components/dashboard/newcomodity/KayuHarvestQuality.vue'
import KayuMatrixChart from '~/components/dashboard/newcomodity/KayuMatrixChart.vue'
import KayuDetailTable from '~/components/dashboard/newcomodity/KayuDetailTable.vue'
import { KAYU_FULL_MONTHS, kayuCompactVolume, kayuDateLabel, kayuFormat, kayuLargeGradeShare, kayuPercent, kayuSigned, kayuVolume, type KayuMatrixMetric } from '~/data/kayu/analytics'
import { useKayuDashboard } from '~/composables/useKayuDashboard'
import { usePresentationMode } from '~/composables/usePresentationMode'

useHead({ title: 'Produksi Kayu | DFARM' })
const { dataset,status,error,refresh,filters,focus,level,share,estates,species,periods,summary,groups,rows,selectedFocusName,focusedSummary,qualityEstates,cells,detailRows,scopeLabel,changeFilters,reset,selectPeriod,selectGroup,selectCell,applyFocus } = useKayuDashboard()
const target = computed(() => filters.value.target.toUpperCase())
const loading = computed(() => status.value === 'pending' || status.value === 'idle')
const targetTone = computed(() => error.value ? 'error' : loading.value ? 'warning' : 'success')
const errorMessage = computed(() => (error.value?.data as { error?: { message?: string } } | undefined)?.error?.message ?? 'Pembacaan Google Sheets belum selesai atau koneksi terputus. Coba muat ulang data.')
const periodText = computed(() => filters.value.month == null ? `YTD ${dataset.value?.reportingYear ?? ''}` : `${filters.value.day ? 'Tanggal '+filters.value.day+' ' : ''}${KAYU_FULL_MONTHS[filters.value.month-1]}`)
const shortfalls = computed(() => periods.value.filter(p => p.gap != null && p.gap < 0).sort((a, b) => (a.gap ?? 0) - (b.gap ?? 0)))
const worst = computed(() => shortfalls.value[0])
const peakPeriod = computed(() => periods.value.filter(p => p.actual != null).sort((a, b) => (b.actual ?? 0) - (a.actual ?? 0))[0])
const achievedPeriods = computed(() => periods.value.filter(p => p.gap != null && p.gap >= 0).length)
const largeGrade = computed(() => kayuLargeGradeShare(summary.value))
const average = computed(() => summary.value.yield)
const hasFocus = computed(() => Boolean(focus.value.estate || focus.value.species))
const presentationMatrixMetric = ref<KayuMatrixMetric>('achievement')
const presentationDetailMode = ref<'production' | 'quality' | 'grades'>('production')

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
  unregisterPresentationBridge = registerPageBridge('kayu', {
    getStatus: () => {
      if (loading.value && !dataset.value) return 'loading'
      if (error.value && !dataset.value) return 'error'
      if (!dataset.value || !dataset.value.records.length) return 'empty'
      return 'ready'
    },
    getErrorMessage: () => error.value ? errorMessage.value : null,
    setViewMode: (sceneId, modeIndex) => {
      if (sceneId === 'K3') level.value = modeIndex === 0 ? 'species' : 'estate'
      if (sceneId === 'K5') presentationMatrixMetric.value = modeIndex === 0 ? 'achievement' : 'yield'
      if (sceneId === 'K6') presentationDetailMode.value = modeIndex === 0 ? 'production' : 'quality'
    },
    applyFilterPreset: (preset) => {
      const next = { ...filters.value }
      if (preset.target === 'rkap' || preset.target === 'rko') next.target = preset.target
      if (preset.month === 'ALL') {
        next.month = null
        next.day = null
      } else if (preset.month && /^\d+$/.test(preset.month)) {
        const parsed = Number(preset.month)
        if (parsed >= 1 && parsed <= 12) {
          next.month = parsed
          next.day = null
        }
      }
      changeFilters(next)
      if (preset.level === 'species' || preset.level === 'estate') level.value = preset.level
    },
    resetFilterState: () => {
      reset()
      presentationMatrixMetric.value = 'achievement'
      presentationDetailMode.value = 'production'
    },
    retryLoad: () => refresh(),
    getActiveFilterSummary: () => {
      const parts: string[] = []
      if (filters.value.target !== 'rkap') parts.push(target.value)
      if (filters.value.month != null) parts.push(periodText.value)
      if (filters.value.estate) parts.push(filters.value.estate)
      if (filters.value.species.length) parts.push(filters.value.species.length === 1 ? filters.value.species[0]! : `${filters.value.species.length} jenis`)
      return parts.length ? parts.join(' · ') : null
    },
  })
})

onBeforeUnmount(() => {
  unregisterPresentationBridge?.()
  unregisterPresentationBridge = null
})
const metrics = computed<MetricCardItem[]>(() => {
  const unitPeriod = filters.value.month == null ? 'bulan' : 'hari'
  const variancePct = summary.value.achievement == null ? null : summary.value.achievement - 100
  return [
    {
      id: 'actual',
      label: 'Total Produksi',
      value: summary.value.actual,
      unit: 'm³',
      icon: BoxesIcon,
      accent: 'border-t-teal-500',
      iconColor: 'text-teal-600',
      customFormatter: v => kayuFormat(v, 0),
      valueTitle: kayuVolume(summary.value.actual),
      trend: variancePct,
      trendLabel: `vs ${target.value}`,
      context: 'Realisasi pada periode terpilih',
    },
    {
      id: 'target',
      label: `${target.value} Produksi`,
      value: summary.value.target,
      unit: 'm³',
      icon: AirdropIcon,
      tone: 'sky',
      customFormatter: v => kayuFormat(v, 0),
      valueTitle: kayuVolume(summary.value.target),
      context: 'Rencana pada konteks yang sama',
    },
    {
      id: 'achievement',
      label: 'Pencapaian',
      value: kayuPercent(summary.value.achievement),
      icon: DashboardSpeed01Icon,
      accent: summary.value.achievement == null ? 'border-t-slate-400' : summary.value.achievement >= 100 ? 'border-t-violet-500' : 'border-t-amber-500',
      iconColor: summary.value.achievement == null ? 'text-slate-400' : summary.value.achievement >= 100 ? 'text-violet-600' : 'text-amber-600',
      context: `${achievedPeriods.value} dari ${periods.value.length} ${unitPeriod} tercapai`,
    },
    {
      id: 'gap',
      label: 'Selisih',
      value: kayuSigned(summary.value.gap, 0),
      unit: 'm³',
      icon: GitCompareIcon,
      tone: 'emerald',
      status: summary.value.gap == null ? 'neutral' : summary.value.gap >= 0 ? 'positive' : 'negative',
      valueTitle: summary.value.gap == null ? undefined : `${kayuSigned(summary.value.gap)} m³`,
      context: summary.value.gap == null ? `Realisasi − ${target.value}` : `Realisasi − ${target.value} (${summary.value.gap >= 0 ? 'Surplus' : 'Defisit'})`,
    },
    {
      id: 'large-grade',
      label: 'Kayu Kelas Besar',
      value: kayuPercent(largeGrade.value.ratio),
      icon: Tree04Icon,
      accent: 'border-t-violet-500',
      iconColor: 'text-violet-600',
      valueTitle: largeGrade.value.volume == null ? undefined : `${kayuVolume(largeGrade.value.volume)} (${kayuPercent(largeGrade.value.ratio)})`,
      context: summary.value.yield != null ? `Kelas ≥ A2.2 · ${kayuFormat(summary.value.yield, 3)} m³/phn` : 'Kelas ≥ A2.2 (A2.2, A3, > A3)',
      tooltip: 'Porsi volume kelompok kayu besar (kelas A2.2, A3, dan > A3) terhadap total realisasi, beserta rendemen batang (m³/pohon).',
    },
  ]
})
</script>

<template>
  <div class="space-y-7 pb-10">
    <HeaderGlobal :breadcrumbs="[{label:'Production',to:'/production',icon:Tree04Icon},{label:'Produksi Kayu'}]" title="Produksi Kayu" source-link="/data-source" source-link-label="Pusat Data Source" source-name="sheets" source-detail="LHP Kayu · Regional 5" :source-tone="targetTone" tone="emerald" :source-loading="loading" :updated-at="dataset?.retrievedAt" />
    <div v-if="!isPresentationActive" data-presentation-hide class="flex flex-wrap items-center justify-between gap-3"><NuxtLink to="/production" class="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"><HugeiconsIcon :icon="ArrowLeft01Icon" :size="18" /> Kembali ke Production Monitoring</NuxtLink><button type="button" class="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-white px-4 py-2 text-xs font-semibold text-emerald-700 disabled:opacity-50" :disabled="loading" @click="refresh()"><HugeiconsIcon :icon="RefreshIcon" :size="16" /> Muat ulang data</button></div>
    <DataLoadingState v-if="loading && !dataset" status="loading" title="Memuat Data Kayu" description="Mengambil data Kayu tervalidasi melalui Google Sheets." badge-text="Google Sheets" />
    <DataLoadingState v-else-if="!dataset" status="error" title="Data Kayu belum tersedia" :description="errorMessage" badge-text="Google Sheets" :show-retry="true" @retry="refresh()" />
    <template v-else>
      <div
        v-show="!isPresentationActive || isFilterPanelOpen"
        data-presentation-ui
        data-presentation-filter-host
      >
        <KayuFilterbar :model-value="filters" :dataset="dataset" @update:model-value="changeFilters" @reset="reset" />
      </div>
      <section data-presentation-scene="kayu-kpi" data-presentation-stage="kpi">
        <div class="mb-4 flex items-end justify-between gap-2"><div><p class="text-xs font-bold uppercase tracking-[0.14em] text-sky-700">Ringkasan</p><h2 class="mt-1 text-xl font-bold text-slate-900">Kondisi produksi</h2></div><p class="text-xs font-medium text-slate-500">{{ periodText }}</p></div>
        <MetricCardGrid :items="metrics" aria-label="KPI Produksi Kayu" />
      </section>
      <section data-presentation-scene="kayu-trend" data-presentation-stage="chart" class="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_272px]">
        <ChartCard :title="filters.month == null ? 'Tren Produksi Bulanan' : 'Tren Produksi Harian'" :icon="ChartHighLowIcon" :icon-size="30" icon-tone="emerald" description="Perbandingan realisasi dan target volume produksi kayu pada periode terpilih." footer="Realisasi = Hijau · Di bawah target = Merah · Target = Amber · Satuan m³">
          <KayuTrendChart :data="periods" :target="target" :daily="filters.month != null" :selected-day="filters.day" @select="selectPeriod" @back="changeFilters({...filters,month:null,day:null})" @clear-day="changeFilters({...filters,day:null})" />
        </ChartCard>
        <aside class="flex flex-col justify-between gap-4 rounded-xl bg-emerald-950 p-5 text-white shadow-sm">
          <div class="space-y-3">
            <h3 class="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-amber-200"><HugeiconsIcon :icon="ActivityCircleIcon" :size="18" /> Sorotan Analisis</h3>
            <div class="grid grid-cols-2 gap-2.5">
              <div class="rounded-lg bg-white/5 p-2.5" :title="peakPeriod ? `Puncak: ${peakPeriod.label} (${kayuVolume(peakPeriod.actual)})` : undefined">
                <p class="text-[11px] text-emerald-100/75">Puncak</p>
                <p class="mt-0.5 truncate text-sm font-extrabold text-white">{{ peakPeriod ? (filters.month == null ? peakPeriod.label : `Tgl ${peakPeriod.label}`) : '—' }}</p>
                <p class="text-xs font-semibold tabular-nums text-emerald-300">{{ peakPeriod ? kayuCompactVolume(peakPeriod.actual) : '—' }}</p>
              </div>
              <div class="rounded-lg bg-white/5 p-2.5" :title="worst ? `Defisit terendah: ${worst.label} (${kayuSigned(worst.gap)} m³)` : 'Tidak ada periode di bawah target'">
                <p class="text-[11px] text-emerald-100/75">Terendah</p>
                <p class="mt-0.5 truncate text-sm font-extrabold text-white">{{ worst ? (filters.month == null ? worst.label : `Tgl ${worst.label}`) : '—' }}</p>
                <p class="text-xs font-semibold tabular-nums text-amber-300">{{ worst ? kayuCompactVolume(worst.gap) : 'Tercapai' }}</p>
              </div>
            </div>
            <div class="flex items-center justify-between gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs">
              <span class="text-emerald-100/80">{{ filters.month == null ? 'Bulan' : 'Hari' }} di bawah target</span>
              <strong class="font-bold tabular-nums text-amber-200">{{ shortfalls.length }} / {{ periods.length }} {{ filters.month == null ? 'bln' : 'hr' }}</strong>
            </div>
          </div>
          <KayuRendemenChart :data="periods" :average="average" :selected-day="filters.day" :daily="filters.month != null" @select="selectPeriod" />
        </aside>
      </section>
      <section data-presentation-scene="kayu-contribution" data-presentation-stage="detail">
        <ChartCard title="Kontribusi Produksi per Jenis & Kebun" description="Porsi dan komposisi volume produksi berdasarkan jenis kayu atau kebun menurut waktu." :icon="ChartRingIcon" :icon-size="30">
          <KayuContributionChart :groups="groups" :periods="periods" :summary="summary" :level="level" :share="share" :focus="selectedFocusName" :target="filters.target" :daily="filters.month != null" :selected-day="filters.day" @level="level=$event" @share="share=$event" @select="selectGroup" @period="selectPeriod" />
          <div class="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-900"><span>{{ hasFocus ? 'Fokus rincian: ' : 'Cakupan rincian: ' }}{{ scopeLabel }}</span><div v-if="hasFocus" class="flex flex-wrap gap-2"><button type="button" class="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 font-semibold" @click="applyFocus">Terapkan ke tren</button><button type="button" class="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 font-semibold" @click="focus={}">Hapus fokus</button></div></div>
        </ChartCard>
      </section>
      <section data-presentation-scene="kayu-quality" data-presentation-stage="detail"><ChartCard title="Distribusi Mutu & Kelas Hasil Tebangan" :icon="SegmentIcon" :icon-size="30" description="Ringkasan pohon ditebang, porsi fresh vs afkir, serta sebaran kelas kayu per kebun."><KayuHarvestQuality :summary="focusedSummary" :estates="qualityEstates" :scope="scopeLabel" /></ChartCard></section>
      <section data-presentation-scene="kayu-matrix" data-presentation-stage="detail"><ChartCard :title="'Peta Capaian ' + target + ' per Kebun & Jenis Kayu'" :icon="ShrinkIcon" :icon-size="30" description="Perbandingan capaian, realisasi, selisih, dan rendemen pada setiap kombinasi kebun dan jenis kayu."><KayuMatrixChart :cells="cells" :estates="estates" :species="species" :target="target" :focus="focus" :external-metric="presentationMatrixMetric" @select="selectCell" @clear="focus={}" /></ChartCard></section>
      <section data-presentation-scene="kayu-detail" data-presentation-stage="detail">
        <ChartCard title="Rincian Produksi per Kebun & Jenis Kayu" :description="scopeLabel" :icon="AddToListIcon" :icon-size="30" footer="Google Sheets · Read-only">
          <KayuDetailTable :rows="detailRows" :target="target" :external-mode="presentationDetailMode" />
          <div class="mt-4 rounded-xl border px-4 py-3 text-xs" :class="error || dataset.warnings.length ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'">
            <div class="flex items-center gap-2 font-semibold"><HugeiconsIcon :icon="AlertCircleIcon" :size="18" /> Informasi dan validasi data</div>
            <p v-if="error" class="mt-2 font-semibold">Pembaruan gagal. Menampilkan hasil pembacaan terakhir yang berhasil. {{ errorMessage }}</p>
            <p class="mt-2"><strong>Laporan s.d. {{ kayuDateLabel(dataset.reportDate) }}</strong><span v-if="dataset.latestInputDate"> · Input terbaru {{ kayuDateLabel(dataset.latestInputDate) }}</span> · Regional 5</p>
            <details v-if="dataset.warnings.length" class="mt-2">
              <summary class="cursor-pointer font-semibold">{{ dataset.warnings.length }} jenis peringatan validasi sumber</summary>
              <ul class="mt-2 list-disc space-y-1 pl-5"><li v-for="warning in dataset.warnings" :key="warning.code">{{ warning.message }} ({{ warning.count }})</li></ul>
            </details>
          </div>
        </ChartCard>
      </section>
    </template>
  </div>
</template>
