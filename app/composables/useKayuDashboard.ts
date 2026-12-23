import type { KayuDashboardResponse, KayuDataset, KayuSpecies } from '../../shared/api/kayu'
import { buildKayuPeriods, defaultKayuFilters, filterKayuScope, focusKayuRows, groupKayu, kayuMatrix, summarizeKayu, KAYU_COLORS, type KayuFilters, type KayuFocus, type KayuLevel } from '~/data/kayu/analytics'

export function useKayuDashboard() {
  const { data, status, error, refresh } = useFetch<KayuDashboardResponse>('/api/v1/dashboard/kayu', {
    query: { source: 'google-sheets' }, server: false, lazy: true,
    deep: false, dedupe: 'defer', timeout: 90_000, retry: 0,
  })
  const lastSuccessful = shallowRef<KayuDataset | null>(null)
  watch(data, response => {
    if (response?.data) lastSuccessful.value = response.data
  }, { immediate: true, flush: 'sync' })
  const dataset = computed(() => data.value?.data ?? lastSuccessful.value)
  const filters = ref<KayuFilters>(defaultKayuFilters()), focus = ref<KayuFocus>({})
  const level = ref<KayuLevel>('species'), share = ref(false)
  const estates = computed(() => dataset.value?.estates.filter(e => !filters.value.estate || filters.value.estate === e) ?? [])
  const species = computed(() => dataset.value?.species.filter(k => !filters.value.species.length || filters.value.species.includes(k)) ?? [])
  const scope = computed(() => filterKayuScope(dataset.value?.records ?? [], filters.value))
  const rows = computed(() => filters.value.day == null ? scope.value : scope.value.filter(row => Number(row.date.slice(8)) === filters.value.day))
  const periods = computed(() => dataset.value ? buildKayuPeriods(scope.value, dataset.value, filters.value.month, filters.value.target) : [])
  const summary = computed(() => summarizeKayu(rows.value, filters.value.target))
  const selectedFocusName = computed(() => level.value === 'estate' ? focus.value.estate ?? '' : focus.value.species ?? '')
  const groups = computed(() => {
    const names = level.value === 'estate' ? estates.value : species.value
    const all: readonly string[] = level.value === 'estate' ? dataset.value?.estates ?? [] : dataset.value?.species ?? []
    const palette = names.map(name => KAYU_COLORS[Math.max(0, all.indexOf(name)) % KAYU_COLORS.length]!)
    return groupKayu(rows.value, level.value, names, filters.value.target, palette)
  })
  const focusedRows = computed(() => focusKayuRows(rows.value, focus.value))
  const focusedSummary = computed(() => summarizeKayu(focusedRows.value, filters.value.target))
  const qualityEstates = computed(() => groupKayu(focusedRows.value, 'estate', estates.value.filter(e => !focus.value.estate || focus.value.estate === e), filters.value.target))
  const cells = computed(() => kayuMatrix(rows.value, estates.value, species.value, filters.value.target))
  const detailRows = computed(() => kayuMatrix(focusedRows.value, estates.value.filter(e => !focus.value.estate || focus.value.estate === e), species.value.filter(k => !focus.value.species || focus.value.species === k), filters.value.target).filter(r => r.actual != null || r.target != null || r.trees != null))
  const scopeLabel = computed(() => `${focus.value.estate || filters.value.estate || 'Semua kebun'} · ${focus.value.species || (filters.value.species.length === 1 ? filters.value.species[0] : filters.value.species.length ? filters.value.species.length + ' jenis' : 'Semua jenis')}`)
  function changeFilters(next: KayuFilters) {
    if (next.estate !== filters.value.estate || next.species.join() !== filters.value.species.join()) focus.value = {}
    filters.value = next
  }
  function reset() { filters.value = defaultKayuFilters(); focus.value = {}; level.value = 'species'; share.value = false }
  function selectPeriod(key: number) {
    filters.value = filters.value.month == null ? { ...filters.value, month: key, day: null } : { ...filters.value, day: filters.value.day === key ? null : key }
  }
  function selectGroup(name: string) {
    if (name === selectedFocusName.value) focus.value = {}
    else focus.value = level.value === 'estate' ? { estate: name } : { species: name as KayuSpecies }
  }
  function selectCell(estate: string, kind: KayuSpecies) {
    focus.value = focus.value.estate === estate && focus.value.species === kind ? {} : { estate, species: kind }
  }
  function applyFocus() {
    filters.value = { ...filters.value, estate: focus.value.estate ?? filters.value.estate, species: focus.value.species ? [focus.value.species] : filters.value.species }
    focus.value = {}
  }
  return { dataset, status, error, refresh, filters, focus, level, share, estates, species, periods, summary, groups, rows, selectedFocusName, focusedSummary, qualityEstates, cells, detailRows, scopeLabel, changeFilters, reset, selectPeriod, selectGroup, selectCell, applyFocus }
}
