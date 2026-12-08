import { computed, onScopeDispose, ref, type Ref } from 'vue'
import { FINANCE_MAX_CUTOFF_MONTH } from '../../shared/api/finance.ts'
import type {
  FinanceCashCostResponse,
  FinanceDashboardErrorResponse,
  FinanceSummaryResponse,
  FinanceEstateFinancialStripItem,
  FinanceCommodity,
} from '../../shared/api/finance.ts'
import type { AnalysisRangePreset } from '~/components/dashboard/reusable/AnalysisRangePicker.vue'
import { combineFinanceMarqueePeriods } from '../utils/financeMarqueePeriods.ts'

export interface FinanceFilters {
  period: number
  rangePreset: AnalysisRangePreset
  rangeStart: number
  rangeEnd: number
  commodity: FinanceCommodity | 'all'
  estate: string
  comparison: 'rkap' | 'none'
}

export const DEFAULT_FINANCE_FILTERS: FinanceFilters = {
  period: FINANCE_MAX_CUTOFF_MONTH,
  rangePreset: 'ytd',
  rangeStart: 1,
  rangeEnd: FINANCE_MAX_CUTOFF_MONTH,
  commodity: 'all',
  estate: 'all',
  comparison: 'rkap',
}

export type FinanceSection = 'summary' | 'cash-cost' | 'profit-loss'

export const FINANCE_MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

export const FINANCE_COMMODITIES: Array<{ value: FinanceFilters['commodity']; label: string }> = [
  { value: 'all', label: 'Semua Komoditas' },
  { value: 'karet', label: 'Karet' },
  { value: 'teh', label: 'Teh' },
  { value: 'arabika', label: 'Kopi Arabika' },
  { value: 'robusta', label: 'Kopi Robusta' },
  { value: 'edelweis', label: 'Kakao Edelweis' },
  { value: 'bulk', label: 'Kakao Bulk' },
]

export function useFinanceDashboard(filters: Ref<FinanceFilters>) {
  const summary = ref<FinanceSummaryResponse | null>(null)
  const julyMarqueeEstates = ref<FinanceEstateFinancialStripItem[] | null>(null)
  const marqueeEstates = computed(() => combineFinanceMarqueePeriods(
    summary.value?.data.payload.estateFinancialStrip ?? null, julyMarqueeEstates.value,
  ))
  const marqueeError = ref<string | null>(null)
  const cashCost = ref<FinanceCashCostResponse | null>(null)
  const sunburstCashCost = ref<FinanceCashCostResponse | null>(null)
  const sunburstCostError = ref<string | null>(null)
  const loadingSection = ref<Exclude<FinanceSection, 'profit-loss'> | null>('summary')
  const summaryError = ref<FinanceDashboardErrorResponse['error'] | null>(null)
  const cashCostError = ref<FinanceDashboardErrorResponse['error'] | null>(null)
  let summaryRequestId = 0
  let cashCostRequestId = 0
  let sunburstRequestId = 0
  let marqueeRequestId = 0
  let summaryController: AbortController | null = null
  let cashCostController: AbortController | null = null
  let sunburstController: AbortController | null = null
  let marqueeController: AbortController | null = null
  let dashboardRequestId = 0
  let dashboardController: AbortController | null = null

  onScopeDispose(() => {
    dashboardRequestId++
    dashboardController?.abort()
    summaryRequestId++
    cashCostRequestId++
    sunburstRequestId++
    marqueeRequestId++
    summaryController?.abort()
    cashCostController?.abort()
    sunburstController?.abort()
    marqueeController?.abort()
  })

  function invalidateFilterResults() {
    dashboardRequestId++
    dashboardController?.abort()
    summaryRequestId++
    cashCostRequestId++
    sunburstRequestId++
    marqueeRequestId++
    summaryController?.abort()
    cashCostController?.abort()
    sunburstController?.abort()
    marqueeController?.abort()
    summaryController = cashCostController = sunburstController = marqueeController = null
    summary.value = null
    cashCost.value = null
    sunburstCashCost.value = null
    julyMarqueeEstates.value = null
    marqueeError.value = null
    sunburstCostError.value = null
    summaryError.value = null
    cashCostError.value = null
  }

  const query = computed(() => ({
    period: String(filters.value.period),
    rangeStart: String(filters.value.rangeStart),
    rangeEnd: String(filters.value.rangeEnd),
    commodity: filters.value.commodity,
    estate: filters.value.estate,
    basis: 'cumulative',
    comparison: filters.value.comparison,
    source: 'google-sheets',
  }))

  const lastUpdated = computed(() => {
    const generatedAt = summary.value?.meta.generatedAt || cashCost.value?.meta.generatedAt
    if (!generatedAt) return null
    const date = new Date(generatedAt)
    return Number.isNaN(date.getTime()) ? generatedAt : date.toLocaleString('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
  })

  // Commit the two primary responses together so a filter change never pairs
  // Summary from one selection with Cash Cost from another selection.
  async function refreshDashboard() {
    const requestId = ++dashboardRequestId
    dashboardController?.abort()
    const controller = new AbortController()
    dashboardController = controller
    const requestQuery = { ...query.value }
    loadingSection.value = 'summary'
    summaryError.value = null
    cashCostError.value = null
    try {
      const [nextSummary, nextCashCost] = await Promise.all([
        $fetch<FinanceSummaryResponse>('/api/v1/dashboard/finance/summary', { query: requestQuery, signal: controller.signal }),
        $fetch<FinanceCashCostResponse>('/api/v1/dashboard/finance/cash-cost', { query: requestQuery, signal: controller.signal }),
      ])
      if (requestId !== dashboardRequestId) return false
      // Invalidate optional requests before publishing the new primary data.
      marqueeRequestId++
      sunburstRequestId++
      marqueeController?.abort()
      sunburstController?.abort()
      julyMarqueeEstates.value = null
      sunburstCashCost.value = null
      summary.value = nextSummary
      cashCost.value = nextCashCost
      return true
    } catch (cause: any) {
      if (requestId === dashboardRequestId) {
        const error = readApiError(cause)
        summaryError.value = error
        cashCostError.value = error
      }
      return false
    } finally {
      if (requestId === dashboardRequestId) {
        dashboardController = null
        loadingSection.value = null
      }
    }
  }

  async function fetchSummary() {
    const requestId = ++summaryRequestId
    summaryController?.abort()
    const controller = new AbortController()
    summaryController = controller
    const requestQuery = { ...query.value }
    loadingSection.value = 'summary'
    summaryError.value = null
    try {
      const response = await $fetch<FinanceSummaryResponse>('/api/v1/dashboard/finance/summary', { query: requestQuery, signal: controller.signal })
      if (requestId === summaryRequestId) summary.value = response
      return requestId === summaryRequestId
    } catch (cause: any) {
      if (requestId === summaryRequestId) { summary.value = null; summaryError.value = readApiError(cause) }
      return false
    } finally {
      if (requestId === summaryRequestId) { loadingSection.value = null; summaryController = null }
    }
  }

  // Only operating profit is fixed to July's cumulative observations because
  // that is the last verified estate-level RKAP comparison. Cash Cost follows
  // the active Finance period and basis through the current Summary response.
  async function fetchMarquee() {
    const requestId = ++marqueeRequestId
    marqueeController?.abort()
    const controller = new AbortController()
    marqueeController = controller
    const marqueeQuery = { period: '7', commodity: filters.value.commodity, estate: filters.value.estate, basis: 'cumulative', comparison: 'rkap', source: 'google-sheets' }
    marqueeError.value = null
    julyMarqueeEstates.value = null
    if (filters.value.period === 7 && filters.value.rangeStart === 1 && filters.value.rangeEnd === 7) {
      julyMarqueeEstates.value = summary.value?.data.payload.estateFinancialStrip ?? null
      marqueeController = null
      return
    }
    try {
      const response = await $fetch<FinanceSummaryResponse>('/api/v1/dashboard/finance/summary', {
        query: marqueeQuery, signal: controller.signal,
      })
      if (requestId === marqueeRequestId) julyMarqueeEstates.value = response.data.payload.estateFinancialStrip
    } catch (cause: any) {
      if (requestId === marqueeRequestId) {
        julyMarqueeEstates.value = null
        marqueeError.value = readApiError(cause).message
      }
    } finally {
      if (requestId === marqueeRequestId) marqueeController = null
    }
  }

  async function fetchCashCost() {
    const requestId = ++cashCostRequestId
    cashCostController?.abort()
    const controller = new AbortController()
    cashCostController = controller
    const requestQuery = { ...query.value }
    loadingSection.value = 'cash-cost'
    cashCostError.value = null
    try {
      const response = await $fetch<FinanceCashCostResponse>('/api/v1/dashboard/finance/cash-cost', { query: requestQuery, signal: controller.signal })
      if (requestId === cashCostRequestId) cashCost.value = response
      return requestId === cashCostRequestId
    } catch (cause: any) {
      if (requestId === cashCostRequestId) { cashCost.value = null; cashCostError.value = readApiError(cause) }
      return false
    } finally {
      if (requestId === cashCostRequestId) { loadingSection.value = null; cashCostController = null }
    }
  }

  async function fetchSunburstCashCost() {
    const requestId = ++sunburstRequestId
    sunburstController?.abort()
    const controller = new AbortController()
    sunburstController = controller
    sunburstCostError.value = null
    if (filters.value.rangeStart === 1) { sunburstController = null; return }
    const cumulativeQuery = { ...query.value, basis: 'cumulative' }
    try {
      const response = await $fetch<FinanceCashCostResponse>('/api/v1/dashboard/finance/cash-cost', { query: cumulativeQuery, signal: controller.signal })
      if (requestId === sunburstRequestId) {
        sunburstCashCost.value = response
      }
    } catch (cause: any) {
      if (requestId === sunburstRequestId) sunburstCostError.value = readApiError(cause).message
    } finally {
      if (requestId === sunburstRequestId) sunburstController = null
    }
  }

  function readApiError(cause: any): FinanceDashboardErrorResponse['error'] {
    const apiError = cause?.data?.error
    if (apiError && typeof apiError === 'object') {
      return {
        code: typeof apiError.code === 'string' ? apiError.code : 'REQUEST_FAILED',
        message: typeof apiError.message === 'string' ? apiError.message : 'Data Finance belum dapat dimuat.',
        retryable: Boolean(apiError.retryable),
        details: apiError.details ?? null,
      }
    }
    return {
      code: 'REQUEST_FAILED',
      message: 'Data Finance belum dapat dimuat dari backend.',
      retryable: true,
      details: null,
    }
  }

  return {
    summary,
    marqueeEstates,
    marqueeError,
    cashCost,
    sunburstCashCost,
    sunburstCostError,
    loadingSection,
    summaryError,
    cashCostError,
    lastUpdated,
    invalidateFilterResults,
    refreshDashboard,
    fetchSummary,
    fetchMarquee,
    fetchCashCost,
    fetchSunburstCashCost,
  }
}
