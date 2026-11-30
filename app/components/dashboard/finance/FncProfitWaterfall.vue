<script setup lang="ts">
import { computed, ref } from 'vue'
import VChart from 'vue-echarts'
import { HugeiconsIcon } from '@hugeicons/vue'
import { Analytics03Icon } from '@hugeicons/core-free-icons'
import type { FinancePeriodMeta, FinanceProfitLossData } from '../../../../shared/api/finance.ts'
import { formatRupiahCompact } from '~/utils/formatters'
import { financeRangeLabel } from '~/utils/financeRangeLabel'
import { describeProfitWaterfallStage, prepareProfitWaterfall } from '~/utils/financeProfitWaterfall'

const props = defineProps<{ data: FinanceProfitLossData; meta?: FinancePeriodMeta }>()
const basis = ref<'real' | 'rkap'>('real')
const selectedStageId = ref('ebitda')
function setBasis(value: string) {
  if (value === 'real' || value === 'rkap') basis.value = value
}
const steps = computed(() => props.data.waterfall)
const chartData = computed(() => prepareProfitWaterfall(steps.value, basis.value))
const hasBridge = computed(() => chartData.value.some((item) => item.before !== null && item.cumulative !== null
  && ['deduction', 'adjustment'].includes(item.step.type)))
const hasData = computed(() => chartData.value.some((item) => item.value !== null))
const selectedIndex = computed(() => {
  const selected = chartData.value.findIndex((item) => item.step.id === selectedStageId.value)
  return selected >= 0 ? selected : chartData.value.findLastIndex((item) => item.value !== null)
})
const selected = computed(() => chartData.value[selectedIndex.value] ?? null)
const selectedType = computed(() => selected.value?.step.type === 'start' ? 'Awal'
  : selected.value?.step.type === 'subtotal' ? 'Subtotal'
    : selected.value?.step.type === 'total' ? 'Hasil akhir'
      : selected.value?.step.type === 'deduction' ? 'Pengurang laba' : 'Penambah laba')
const descriptions: Record<string, string> = {
  sales: 'Pendapatan bersih yang menjadi titik awal pembentukan laba.',
  cogs: 'Beban pokok yang berdampak pada selisih antara Penjualan Bersih dan Laba Kotor.',
  'gross-profit': 'Hasil setelah Beban Pokok Penjualan diperhitungkan.',
  'selling-expense': 'Beban kegiatan pemasaran dan penjualan dalam laporan EVA.',
  'admin-expense': 'Beban umum dan administrasi dalam laporan EVA.',
  'other-operating-expense': 'Beban operasi lain yang dicatat terpisah dalam laporan EVA.',
  'operating-profit': 'Hasil kegiatan usaha setelah beban operasi diperhitungkan.',
  'other-income': 'Pendapatan di luar kegiatan usaha utama.',
  'finance-expense': 'Beban keuangan yang memengaruhi laba sebelum pajak.',
  'profit-before-tax': 'Hasil usaha dan pos di luar usaha sebelum PPh.',
  depreciation: 'Beban penyusutan dan amortisasi. Ditampilkan terpisah karena dapat sudah tercakup dalam HPP; EBITDA tetap mengikuti subtotal resmi.',
  ebitda: 'Laba sebelum bunga, pajak, penyusutan, dan amortisasi.',
}
function amount(value: number | null) { return formatRupiahCompact(value) }
function finalAmount(value: number | null) {
  return value === null ? 'Tidak tersedia' : amount(value).replace(' Miliar', ' M')
}
const selectedDetail = computed(() => describeProfitWaterfallStage(chartData.value, selected.value, basis.value, amount))
const selectedSource = computed(() => {
  const source = selected.value?.step.sourceRef?.split(' · ').slice(0, 2).join(' · ') ?? 'EVA'
  return `${source} (${basis.value.toUpperCase()})`
})
function selectStage(params: any) {
  const index = params.data?.stepIndex
  if (index !== undefined && chartData.value[index]) selectedStageId.value = chartData.value[index]!.step.id
}
const option = computed(() => {
  const values = chartData.value.flatMap((item) => item.base === null || item.cumulative === null
    ? item.value !== null ? [item.value] : []
    : [item.before ?? 0, item.cumulative])
  const low = Math.min(0, ...values)
  const high = Math.max(0, ...values)
  const padding = Math.max((high - low) * 0.1, 1_000_000)
  const labels = steps.value.map((step) => step.label.replace(' dan ', ' & '))
  const ebitdaIndex = chartData.value.findIndex((item) => item.step.id === 'ebitda')
  return {
    animationDuration: 320,
    grid: { left: 68, right: 24, top: 68, bottom: 105, containLabel: false },
    tooltip: {
      trigger: 'item', confine: true, backgroundColor: '#fff', borderColor: '#e2e8f0', borderWidth: 1,
      extraCssText: 'border-radius:12px;box-shadow:0 12px 28px rgba(15,23,42,.16);max-width:220px;',
      formatter: (params: { data?: { stepIndex?: number } }) => {
        const item = chartData.value[params.data?.stepIndex ?? -1]
        if (!item) return ''
        const status = item.step[`${basis.value}Status`] ?? (item.value === null ? 'unavailable' : 'complete')
        const origin = item.step[`${basis.value}Origin`]
        const reconciliation = item.step[`${basis.value}Reconciliation`] ?? 'unavailable'
        const kind = item.step.type === 'start' ? 'Titik awal'
          : item.step.type === 'subtotal' ? 'Subtotal'
            : item.step.type === 'total' ? 'Hasil akhir'
              : item.step.type === 'deduction' ? 'Pengurang laba' : 'Penambah laba'
        const dataStatus = item.value === null ? 'Belum tersedia' : origin === 'fallback' ? 'Fallback dari akun EVA'
          : status === 'partial' ? 'Parsial' : reconciliation === 'unreconciled' ? 'Belum cocok'
            : item.step.id === 'depreciation' ? 'Rincian akun EVA'
              : reconciliation === 'unavailable' ? 'Belum terverifikasi' : 'Tersedia'
        const saldo = item.cumulative === null ? 'Belum dapat dihitung' : amount(item.cumulative)
        const before = item.before === null ? 'Belum tersedia' : amount(item.before)
        const original = item.step[`${basis.value}SourceValue`]
        const sourceLine = original !== undefined && original !== null && original !== item.value
          ? `<div>Nilai sumber: <b>${amount(original)}</b></div>` : ''
        const context = item.step.id === 'depreciation' ? 'Rincian beban; tidak dijumlah ulang ke EBITDA'
          : item.step.type === 'total' ? 'Subtotal EBITDA resmi'
            : item.connected ? 'Saldo + dampak' : 'Nilai akun EVA'
        return `<div style="min-width:185px;font-size:11px;line-height:1.5;color:#0f172a"><strong style="font-size:12px">${item.step.label}</strong><br/><span style="color:#64748b">${kind} · ${basis.value.toUpperCase()}</span><div style="margin:6px 0;border-top:1px solid #e2e8f0"></div>${sourceLine}<div>Dampak / nilai: <b style="color:${item.step.type === 'deduction' ? '#AC1F2B' : '#e96b00'}">${item.value === null ? '—' : amount(item.value)}</b></div><div>Saldo sebelum: <b>${before}</b></div><div>Saldo sesudah: <b>${saldo}</b></div><div style="margin-top:4px;color:#64748b">${dataStatus} · ${context}</div></div>`
      },
    },
    xAxis: { type: 'category', data: labels, axisLabel: { color: '#334155', fontSize: 10, interval: 0,
      formatter: (value: string) => value.split(' ').reduce((lines: string[], word: string) => {
        if (!lines.length || lines.at(-1)!.length + word.length > 14) lines.push(word)
        else lines[lines.length - 1] += ` ${word}`
        return lines
      }, []).join('\n') }, axisLine: { lineStyle: { color: '#cbd5e1' } }, axisTick: { show: false } },
    yAxis: { type: 'value', min: low - padding, max: high + padding, name: 'Rp Miliar',
      nameTextStyle: { color: '#64748b', fontSize: 10 },
      axisLabel: { color: '#64748b', fontSize: 10, formatter: (value: number) => (value / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 }) },
      splitLine: { lineStyle: { color: '#edf0f4' } } },
    series: [{
      id: 'pnl-waterfall-ebitda-zone', type: 'custom', coordinateSystem: 'cartesian2d',
      silent: true, tooltip: { show: false }, z: -1,
      data: ebitdaIndex < 0 ? [] : [[ebitdaIndex, 0]],
      renderItem: (params: { coordSys: { y: number; height: number } }, api: any) => {
        const center = api.coord([Number(api.value(0)), 0])[0]
        const categoryWidth = Math.abs(api.size([1, 0])[0])
        const width = categoryWidth * 0.9
        return { type: 'rect', silent: true,
          shape: { x: center - width / 2, y: params.coordSys.y, width,
            height: params.coordSys.height, r: 10 },
          style: { fill: 'rgba(255,246,229,.78)' } }
      },
    }, {
      id: 'pnl-waterfall-value', type: 'custom',
      data: chartData.value.map((item, stepIndex) => ({ value: [stepIndex,
        ['deduction', 'adjustment'].includes(item.step.type) ? item.before ?? 0 : 0,
        item.cumulative ?? item.value ?? 0], stepIndex })),
      renderItem: (_params: { coordSys: { y: number } }, api: any) => {
        const stepIndex = Number(api.value(0))
        const item = chartData.value[stepIndex]
        if (!item) return null
        const independent = item.cumulative === null
        const start = api.coord([stepIndex, independent ? 0 : api.value(1)])
        const end = api.coord([stepIndex, independent ? item.value ?? 0 : api.value(2)])
        const width = Math.min(64, api.size([1, 0])[0] * 0.7)
        const color = item.step.type === 'total' ? '#386641'
          : item.step.type === 'subtotal' || item.step.type === 'start' ? '#ff8a00'
            : item.value !== null && item.value < 0 ? '#AC1F2B' : '#159653'
        const bar = { type: 'rect', shape: { x: start[0] - width / 2,
          y: Math.min(start[1], end[1]) - (item.value === null ? 3 : 0), width,
          height: item.value === null ? 6 : Math.max(3, Math.abs(start[1] - end[1])) },
          style: { fill: item.value === null ? '#cbd5e1' : color,
            opacity: item.value === null ? 0.65 : item.step[`${basis.value}Status`] === 'partial' || independent ? 0.72 : 1,
            stroke: item.step.id === selected.value?.step.id
              ? item.step.id === 'ebitda' ? '#24482b' : '#7c2d12' : color,
            lineWidth: item.step.id === selected.value?.step.id ? 2 : 0 } }
        const next = chartData.value[stepIndex + 1]
        const joined = item.value !== null && item.cumulative !== null && next?.connected === true
        const connector = joined ? { type: 'line', silent: true,
          shape: { x1: start[0] + width / 2, y1: api.coord([stepIndex, item.cumulative])[1],
            x2: api.coord([stepIndex + 1, item.cumulative])[0] - width / 2, y2: api.coord([stepIndex, item.cumulative])[1] },
          style: { stroke: '#94a3b8', lineWidth: 1.5 } } : null
        const finalTitle = item.step.id === 'ebitda' ? { type: 'text', silent: true,
          style: { x: start[0], y: _params.coordSys.y + 53, text: 'EBITDA',
            fill: '#386641', font: '600 12px sans-serif', align: 'center', verticalAlign: 'middle' } } : null
        const finalValue = item.step.id === 'ebitda' ? { type: 'text', silent: true,
          style: { x: start[0], y: _params.coordSys.y + 78, text: finalAmount(item.value),
            fill: item.value === null ? '#64748b' : item.value < 0 ? '#AC1F2B' : '#14532d',
            font: item.value === null ? '600 10px sans-serif' : '700 13px sans-serif',
            align: 'center', verticalAlign: 'middle' } } : null
        const finalDivider = item.step.id === 'ebitda' ? { type: 'line', silent: true,
          shape: { x1: start[0] - 24, y1: _params.coordSys.y + 97,
            x2: start[0] + 24, y2: _params.coordSys.y + 97 },
          style: { stroke: '#e9a23b', lineWidth: 2 } } : null
        return { type: 'group', children: [bar, ...(connector ? [connector] : []),
          ...(finalTitle ? [finalTitle, finalValue, finalDivider] : [])] }
      },
      z: 2,
    }],
  }
})
</script>

<template>
  <section class="min-w-0 overflow-hidden rounded-2xl border border-orange-100 bg-white shadow-sm" aria-label="Pembentukan Laba hingga EBITDA">
    <header class="flex flex-wrap items-center justify-between gap-4 border-b border-orange-100 px-5 py-4 sm:px-6">
      <div class="flex items-center gap-3">
        <HugeiconsIcon :icon="Analytics03Icon" :size="28" :stroke-width="2" class="shrink-0 text-[#FF6900]" aria-hidden="true" />
        <div>
          <h2 class="text-lg font-extrabold leading-tight text-slate-950 sm:text-2xl">Pembentukan Laba hingga EBITDA</h2>
          <p class="mt-1 text-xs text-slate-600">Visual pembentukan laba dari Penjualan Bersih hingga EBITDA · {{ financeRangeLabel(meta) }}</p>
        </div>
      </div>
      <div class="inline-flex rounded-full bg-slate-100 p-1" role="group" aria-label="Basis waterfall">
        <button v-for="item in [{ id: 'real', label: 'REAL' }, { id: 'rkap', label: 'RKAP' }]" :key="item.id" type="button" class="rounded-full px-5 py-2 text-xs font-bold transition-colors" :class="basis === item.id ? 'bg-[#FF6900] text-white' : 'text-slate-700 hover:bg-white'" :aria-pressed="basis === item.id" @click="setBasis(item.id)">{{ item.label }}</button>
      </div>
    </header>

    <div class="min-w-0 px-4 pb-3 pt-4 sm:px-5">
      <div class="flex flex-wrap items-center gap-x-6 gap-y-2 px-1 text-[11px] font-semibold text-slate-700">
        <span class="flex items-center gap-2"><i class="size-2.5 rounded-full bg-[#ff8a00]" />Subtotal / hasil</span>
        <span class="flex items-center gap-2"><i class="size-2.5 rounded-full bg-[#AC1F2B]" />Pengurang laba</span>
        <span class="flex items-center gap-2"><i class="size-2.5 rounded-full bg-[#159653]" />Penambah laba</span>
      </div>
      <div v-if="hasData" class="mt-2 overflow-x-auto">
        <div class="h-[500px] min-w-[1120px] sm:h-[540px]"><VChart :option="option" :update-options="{ replaceMerge: ['series', 'xAxis'] }" autoresize class="h-full w-full" @mouseover="selectStage($event)" @click="selectStage($event)" /></div>
      </div>
      <div v-else class="mt-6 rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">Nilai EVA {{ basis.toUpperCase() }} untuk tahap waterfall belum tersedia pada cakupan ini.</div>
      <p v-if="hasData && !hasBridge" class="mt-2 text-[11px] text-slate-500">Nilai sumber tersedia, tetapi saldo bertahap belum dapat dihitung untuk cakupan ini.</p>
    </div>

    <div class="grid min-w-0 gap-3 border-t border-orange-100 p-3 lg:grid-cols-[minmax(0,1.63fr)_minmax(0,1fr)] lg:gap-4">
      <div class="flex min-w-0 flex-col gap-2">
        <div class="relative min-w-0 rounded-xl bg-[#FCF8EF] px-4 py-3 pl-6 sm:pl-7">
          <span class="absolute inset-y-3 left-2.5 w-1 rounded-full bg-amber-400 sm:left-3" aria-hidden="true" />
          <div v-if="selected" class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 class="min-w-0 text-base font-extrabold leading-tight text-slate-950 sm:text-lg">{{ selected.step.label }}</h3>
            <span class="rounded-full px-2 py-0.5 text-[10px] font-bold" :class="selected.step.type === 'total' ? 'bg-emerald-100 text-emerald-800' : selected.step.type === 'deduction' ? 'bg-rose-100 text-[#AC1F2B]' : 'bg-amber-100 text-amber-800'">{{ selectedType }}</span>
          </div>
          <h3 v-else class="text-base font-extrabold text-slate-950">Pilih komponen</h3>
          <p class="mt-1 text-xs leading-4 text-slate-600">{{ selected ? descriptions[selected.step.id] ?? 'Akun dari laporan EVA.' : 'Pilih salah satu batang waterfall untuk melihat rinciannya.' }}</p>
        </div>

        <div class="min-w-0 rounded-xl bg-[#FCF1F1] px-4 py-3">
          <h4 class="text-xs font-bold text-[#AC1F2B]">Perhitungan</h4>
          <div class="mt-1.5 flex min-w-0 flex-wrap items-end justify-between gap-x-3 gap-y-2">
            <div class="min-w-0 flex-1 basis-[18rem]">
              <p class="break-words text-xs font-bold leading-4 text-slate-900">{{ selectedDetail.formula }}</p>
              <p v-if="selectedDetail.substitution" class="mt-0.5 break-words text-[11px] leading-4 tabular-nums text-slate-600">{{ selectedDetail.substitution }}</p>
            </div>
            <strong v-if="selectedDetail.result !== null" class="max-w-full shrink-0 rounded-lg bg-[#F8E3E3] px-2.5 py-1.5 text-right text-sm font-extrabold leading-5 tabular-nums sm:text-base" :class="selectedDetail.result < 0 ? 'text-[#AC1F2B]' : 'text-slate-900'">= {{ amount(selectedDetail.result) }}</strong>
          </div>
        </div>
      </div>

      <div class="min-w-0 self-stretch rounded-xl border border-slate-200 bg-white px-3 py-1.5 sm:px-4">
        <table class="w-full table-fixed text-left text-xs leading-4">
          <tbody class="divide-y divide-slate-100">
            <tr class="bg-[#F1F8F2]">
              <th scope="row" class="w-[42%] px-2 py-2 font-medium text-slate-700">Nilai {{ basis.toUpperCase() }}</th>
              <td class="break-words px-2 py-2 text-right text-sm font-extrabold tabular-nums sm:text-base" :class="selected?.value == null ? 'text-slate-500' : selected.value < 0 ? 'text-[#AC1F2B]' : 'text-emerald-800'">{{ amount(selected?.value ?? null) }}</td>
            </tr>
            <tr>
              <th scope="row" class="px-2 py-2 font-medium text-slate-700">Saldo sebelum</th>
              <td class="break-words px-2 py-2 text-right font-bold tabular-nums text-slate-900">{{ amount(selectedDetail.before) }}</td>
            </tr>
            <tr>
              <th scope="row" class="px-2 py-2 font-medium text-slate-700">Saldo sesudah</th>
              <td class="break-words px-2 py-2 text-right font-bold tabular-nums text-slate-900">{{ amount(selectedDetail.after) }}</td>
            </tr>
            <tr>
              <th scope="row" class="px-2 py-2 font-medium text-slate-700">Sumber</th>
              <td class="break-words px-2 py-2 text-right font-medium text-slate-500">{{ selectedSource }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>
