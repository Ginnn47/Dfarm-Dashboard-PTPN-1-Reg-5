export type PresentationDashboardId =
  | 'production'
  | 'rainfall'
  | 'finance'
  | 'on-farm'
  | 'kayu'
  | 'gulpa'
  | 'lead-measure'

export interface PresentationScene {
  id: string
  dashboardId: PresentationDashboardId
  label: string
  anchorId: string
  defaultSeconds: number
  sectionId?: string
  sectionLabel?: string
  showcaseRows?: number
  showcaseLabel?: string
  dualMode?: boolean
  dualModeLabels?: [string, string]
}

export interface PresentationFilterOption {
  value: string
  label: string
}

export interface PresentationFilterFieldSpec {
  key: string
  label: string
  options: PresentationFilterOption[]
  defaultValue: string
}

export interface PresentationDashboardDefinition {
  id: PresentationDashboardId
  label: string
  shortLabel: string
  route: string
  defaultEnabled: boolean
  pilotReady: boolean
  defaultDurationMinutes: number
  accentColor: string
  sectionSummary: string
  filterFields: PresentationFilterFieldSpec[]
  scenes: PresentationScene[]
}

export interface PresentationPlaylistItem {
  id: PresentationDashboardId
  enabled: boolean
  durationMinutes: number
  filters: Record<string, string>
}

export interface PresentationSettings {
  playlist: PresentationPlaylistItem[]
  autoNavigate: boolean
  loop: boolean
  autoShowcaseDetails: boolean
  autoExploreCharts: boolean
}

export const PRESENTATION_STORAGE_KEY = 'dfarm_presentation_prefs_v4'
export const MIN_SCENE_SECONDS = 15
export const PREPARING_TIMEOUT_SECONDS = 25
export const ERROR_SKIP_SECONDS = 15
export const EMPTY_DWELL_SECONDS = 20
export const ALL_FAILED_BACKOFF_SECONDS = 180

const MONTH_OPTIONS: PresentationFilterOption[] = [
  { value: 'AUTO', label: 'Otomatis (Default)' },
  { value: '1', label: 'Bulan 1 (Januari)' },
  { value: '2', label: 'Bulan 2 (Februari)' },
  { value: '3', label: 'Bulan 3 (Maret)' },
  { value: '4', label: 'Bulan 4 (April)' },
  { value: '5', label: 'Bulan 5 (Mei)' },
  { value: '6', label: 'Bulan 6 (Juni)' },
  { value: '7', label: 'Bulan 7 (Juli)' },
  { value: '8', label: 'Bulan 8 (Agustus)' },
  { value: '9', label: 'Bulan 9 (September)' },
  { value: '10', label: 'Bulan 10 (Oktober)' },
  { value: '11', label: 'Bulan 11 (November)' },
  { value: '12', label: 'Bulan 12 (Desember)' },
]

const RANGE_PRESET_OPTIONS: PresentationFilterOption[] = [
  { value: 'ytd', label: 'YTD (Default)' },
  { value: 'q1', label: 'Kuartal 1 (Jan–Mar)' },
  { value: 'q2', label: 'Kuartal 2 (Apr–Jun)' },
  { value: 'q3', label: 'Kuartal 3 (Jul–Sep)' },
  { value: 'q4', label: 'Kuartal 4 (Okt–Des)' },
  { value: 'sem1', label: 'Semester 1 (Jan–Jun)' },
  { value: 'sem2', label: 'Semester 2 (Jul–Des)' },
]

export const PRESENTATION_DASHBOARDS: PresentationDashboardDefinition[] = [
  {
    id: 'production',
    label: 'Production Monitoring',
    shortLabel: 'Production',
    route: '/production',
    defaultEnabled: true,
    pilotReady: true,
    defaultDurationMinutes: 4,
    accentColor: '#16a34a',
    sectionSummary: '6 scene (40 dtk/visual) · KPI + Stream, Tren, Kebun/Afd, RKAP, TT/Protas, Tabel',
    filterFields: [
      { key: 'tahun', label: 'Tahun', defaultValue: '', options: [{ value: '', label: 'Semua Tahun' }, { value: '2026', label: '2026' }, { value: '2025', label: '2025' }] },
      { key: 'rentangPreset', label: 'Rentang', defaultValue: 'ytd', options: RANGE_PRESET_OPTIONS },
    ],
    scenes: [
      { id: 'P1', dashboardId: 'production', label: 'KPI Produksi & Data Stream', anchorId: 'prod-kpi', defaultSeconds: 40 },
      { id: 'P2', dashboardId: 'production', label: 'Tren Produksi & Sorotan Analisis', anchorId: 'prod-trend', defaultSeconds: 40 },
      { id: 'P3', dashboardId: 'production', label: 'Kontribusi Produksi (Kebun ↔ Afdeling)', anchorId: 'prod-estate', defaultSeconds: 40, dualMode: true, dualModeLabels: ['Per Kebun', 'Per Afdeling'] },
      { id: 'P4', dashboardId: 'production', label: 'Realisasi vs RKAP (Kebun ↔ Afdeling)', anchorId: 'prod-rkap', defaultSeconds: 40, dualMode: true, dualModeLabels: ['Per Kebun', 'Per Afdeling'] },
      { id: 'P5', dashboardId: 'production', label: 'Tahun Tanam (Produksi ↔ Produktivitas)', anchorId: 'prod-planting-year', defaultSeconds: 40, dualMode: true, dualModeLabels: ['Produksi vs RKAP', 'Produktivitas'] },
      { id: 'P6', dashboardId: 'production', label: 'Tabel Detail Produksi', anchorId: 'prod-table', defaultSeconds: 40 },
    ],
  },
  {
    id: 'rainfall',
    label: 'Rainfall / Curah Hujan',
    shortLabel: 'Rainfall',
    route: '/production/curah-hujan',
    defaultEnabled: true,
    pilotReady: true,
    defaultDurationMinutes: 4,
    accentColor: '#0284c7',
    sectionSummary: '6 scene (40 dtk/visual) · KPI + Alert, Tren, Iklim, Kuadran, Ranking, Matriks Top-3',
    filterFields: [
      { key: 'tahun', label: 'Tahun', defaultValue: 'ALL', options: [{ value: 'ALL', label: 'Semua Tahun' }, { value: '2026', label: '2026' }, { value: '2025', label: '2025' }] },
      { key: 'agregasi', label: 'Agregasi', defaultValue: 'avg', options: [{ value: 'avg', label: 'Rata-rata Kebun' }, { value: 'max', label: 'Puncak Tertinggi' }] },
    ],
    scenes: [
      { id: 'R1', dashboardId: 'rainfall', label: 'KPI Curah Hujan & Alert Stream', anchorId: 'rain-kpi', defaultSeconds: 40 },
      { id: 'R2', dashboardId: 'rainfall', label: 'Tren Curah Hujan & Sorotan', anchorId: 'rain-trend', defaultSeconds: 40 },
      { id: 'R3', dashboardId: 'rainfall', label: 'Distribusi Iklim (BMKG ↔ Schmidt-Ferguson)', anchorId: 'rain-climate', defaultSeconds: 40, dualMode: true, dualModeLabels: ['Harian BMKG', 'Bulanan Schmidt-Ferguson'] },
      { id: 'R4', dashboardId: 'rainfall', label: 'Kuadran Intensitas Curah Hujan', anchorId: 'rain-quadrant', defaultSeconds: 40 },
      { id: 'R5', dashboardId: 'rainfall', label: 'Peringkat Kebun (Terbasah ↔ Terkering)', anchorId: 'rain-ranking', defaultSeconds: 40, dualMode: true, dualModeLabels: ['Terbasah', 'Terkering'] },
      { id: 'R6', dashboardId: 'rainfall', label: 'Matriks Bulanan & Top-3 Drawer Harian', anchorId: 'rain-matrix', defaultSeconds: 40, showcaseRows: 3, showcaseLabel: 'Detail Harian Kebun' },
    ],
  },
  {
    id: 'finance',
    label: 'Finance Dashboard',
    shortLabel: 'Finance',
    route: '/finance',
    defaultEnabled: true,
    pilotReady: true,
    defaultDurationMinutes: 11,
    accentColor: '#FF6900',
    sectionSummary: '3 section · 16 scene (~40 dtk/visual) · Summary, Cash Cost, Profit & Loss',
    filterFields: [
      { key: 'period', label: 'Cut-off', defaultValue: 'AUTO', options: MONTH_OPTIONS },
      { key: 'rangePreset', label: 'Rentang', defaultValue: 'ytd', options: RANGE_PRESET_OPTIONS },
      {
        key: 'commodity',
        label: 'Komoditas',
        defaultValue: 'all',
        options: [
          { value: 'all', label: 'Semua Komoditas' },
          { value: 'karet', label: 'Karet' },
          { value: 'teh', label: 'Teh' },
          { value: 'arabika', label: 'Kopi Arabika' },
          { value: 'robusta', label: 'Kopi Robusta' },
          { value: 'edelweis', label: 'Kakao Edelweis' },
          { value: 'bulk', label: 'Kakao Bulk' },
        ],
      },
    ],
    scenes: [
      // Section 1: Summary
      { id: 'FS1', dashboardId: 'finance', sectionId: 'summary', sectionLabel: 'Summary', label: 'KPI Finance Summary', anchorId: 'fin-sum-kpi', defaultSeconds: 40 },
      { id: 'FS2', dashboardId: 'finance', sectionId: 'summary', sectionLabel: 'Summary', label: 'Performa Bulanan (Cost ↔ Profit)', anchorId: 'fin-sum-monthly', defaultSeconds: 40, dualMode: true, dualModeLabels: ['Cash Cost', 'Laba Operasional'] },
      { id: 'FS3', dashboardId: 'finance', sectionId: 'summary', sectionLabel: 'Summary', label: 'Kontribusi Komoditas & Kebun', anchorId: 'fin-sum-pie', defaultSeconds: 40, dualMode: true, dualModeLabels: ['Revenue', 'Cost Performance'], showcaseRows: 3, showcaseLabel: 'Regional, Komoditas & Kebun' },
      { id: 'FS4', dashboardId: 'finance', sectionId: 'summary', sectionLabel: 'Summary', label: 'Rasio Finansial', anchorId: 'fin-sum-ratio', defaultSeconds: 40 },
      { id: 'FS5', dashboardId: 'finance', sectionId: 'summary', sectionLabel: 'Summary', label: 'Dominasi Struktur Biaya', anchorId: 'fin-sum-dominance', defaultSeconds: 40, showcaseRows: 3, showcaseLabel: 'Kelompok & Komponen Biaya' },
      // Section 2: Cash Cost
      { id: 'FC1', dashboardId: 'finance', sectionId: 'cash-cost', sectionLabel: 'Cash Cost', label: 'KPI Cash Cost', anchorId: 'fin-cc-kpi', defaultSeconds: 40 },
      { id: 'FC2', dashboardId: 'finance', sectionId: 'cash-cost', sectionLabel: 'Cash Cost', label: 'Komposisi Cash Cost, Tanaman & Pengolahan', anchorId: 'fin-cc-comp', defaultSeconds: 40, showcaseRows: 3, showcaseLabel: 'Komposisi Biaya' },
      { id: 'FC3', dashboardId: 'finance', sectionId: 'cash-cost', sectionLabel: 'Cash Cost', label: 'Variance Cash Cost', anchorId: 'fin-cc-variance', defaultSeconds: 40 },
      { id: 'FC4', dashboardId: 'finance', sectionId: 'cash-cost', sectionLabel: 'Cash Cost', label: 'Estimasi Biaya Kebun (Top-3)', anchorId: 'fin-cc-estate', defaultSeconds: 40, showcaseRows: 3, showcaseLabel: 'Detail Biaya Kebun' },
      { id: 'FC5', dashboardId: 'finance', sectionId: 'cash-cost', sectionLabel: 'Cash Cost', label: 'Detail Cash Cost LM 13 (3 Tab)', anchorId: 'fin-cc-detail', defaultSeconds: 40, showcaseRows: 3, showcaseLabel: 'Kelompok Biaya' },
      // Section 3: Profit & Loss
      { id: 'FP1', dashboardId: 'finance', sectionId: 'profit-loss', sectionLabel: 'Profit & Loss', label: 'KPI Profit & Loss (YTD Juli)', anchorId: 'fin-pl-kpi', defaultSeconds: 40 },
      { id: 'FP2', dashboardId: 'finance', sectionId: 'profit-loss', sectionLabel: 'Profit & Loss', label: 'Perbandingan Bulanan Laba Rugi', anchorId: 'fin-pl-comp', defaultSeconds: 40, showcaseRows: 4, showcaseLabel: 'Ringkasan Metrik' },
      { id: 'FP3', dashboardId: 'finance', sectionId: 'profit-loss', sectionLabel: 'Profit & Loss', label: 'Waterfall Laba Rugi (REAL ↔ RKAP)', anchorId: 'fin-pl-waterfall', defaultSeconds: 40, dualMode: true, dualModeLabels: ['REAL', 'RKAP'] },
      { id: 'FP4', dashboardId: 'finance', sectionId: 'profit-loss', sectionLabel: 'Profit & Loss', label: 'Struktur Beban (REAL ↔ RKAP)', anchorId: 'fin-pl-expense', defaultSeconds: 40, dualMode: true, dualModeLabels: ['REAL', 'RKAP'] },
      { id: 'FP5', dashboardId: 'finance', sectionId: 'profit-loss', sectionLabel: 'Profit & Loss', label: 'Matriks Profitabilitas (Top-3)', anchorId: 'fin-pl-matrix', defaultSeconds: 40, showcaseRows: 3, showcaseLabel: 'Tren Laba Kotor Kebun' },
      { id: 'FP6', dashboardId: 'finance', sectionId: 'profit-loss', sectionLabel: 'Profit & Loss', label: 'Laporan Laba Rugi Hierarkis (Top-3)', anchorId: 'fin-pl-statement', defaultSeconds: 40, showcaseRows: 3, showcaseLabel: 'Rincian Akun Laba Rugi' },
    ],
  },
  {
    id: 'on-farm',
    label: 'Investment On-Farm',
    shortLabel: 'On-Farm',
    route: '/investment/on-farm',
    defaultEnabled: true,
    pilotReady: true,
    defaultDurationMinutes: 5,
    accentColor: '#0284c7',
    sectionSummary: '2 section · 8 scene (~40 dtk/visual + Auto-Switch & Top-3 Drawer)',
    filterFields: [
      { key: 'period', label: 'Periode Cut-off', defaultValue: 'AUTO', options: MONTH_OPTIONS },
      { key: 'rangePreset', label: 'Rentang Analisis', defaultValue: 'ytd', options: RANGE_PRESET_OPTIONS },
      {
        key: 'commodity',
        label: 'Komoditas',
        defaultValue: 'ALL',
        options: [
          { value: 'ALL', label: 'Semua Komoditas' },
          { value: 'Karet', label: 'Karet' },
          { value: 'Kopi Arabika', label: 'Kopi Arabika' },
          { value: 'Kopi Robusta', label: 'Kopi Robusta' },
          { value: 'Kakao Edel', label: 'Kakao Edel' },
          { value: 'Teh', label: 'Teh' },
        ],
      },
    ],
    scenes: [
      { id: 'O1', dashboardId: 'on-farm', sectionId: '1', sectionLabel: 'Ringkasan Eksekutif', label: 'KPI Belanja Investasi On-Farm', anchorId: 'onfarm-s1-kpi', defaultSeconds: 40 },
      { id: 'O2', dashboardId: 'on-farm', sectionId: '1', sectionLabel: 'Ringkasan Eksekutif', label: 'Realisasi SAP vs Rencana Anggaran', anchorId: 'onfarm-s1-lead-bar', defaultSeconds: 40 },
      { id: 'O3', dashboardId: 'on-farm', sectionId: '1', sectionLabel: 'Ringkasan Eksekutif', label: 'Kurva S Kumulatif', anchorId: 'onfarm-s1-scurve', defaultSeconds: 40 },
      { id: 'O4', dashboardId: 'on-farm', sectionId: '1', sectionLabel: 'Ringkasan Eksekutif', label: 'Serapan Anggaran per Bulan', anchorId: 'onfarm-s1-absorption', defaultSeconds: 40 },
      { id: 'O5', dashboardId: 'on-farm', sectionId: '1', sectionLabel: 'Ringkasan Eksekutif', label: 'Realisasi SAP vs RKAP per Kebun', anchorId: 'onfarm-s1-estate', defaultSeconds: 40 },
      { id: 'O6', dashboardId: 'on-farm', sectionId: '1', sectionLabel: 'Ringkasan Eksekutif', label: 'Anggaran (Komoditas ↔ Fase · Top-3)', anchorId: 'onfarm-s1-commodity', defaultSeconds: 40, showcaseRows: 3, showcaseLabel: 'Rincian', dualMode: true, dualModeLabels: ['Komoditas', 'Fase Tanam'] },
      { id: 'O7', dashboardId: 'on-farm', sectionId: '2', sectionLabel: 'Eksplorasi Proyek & Aktivitas', label: 'Proyek WBS ↔ Cost Elements (Top-3)', anchorId: 'onfarm-s2-projects', defaultSeconds: 40, showcaseRows: 3, showcaseLabel: 'Detail Proyek WBS', dualMode: true, dualModeLabels: ['Proyek WBS', 'Cost Elements'] },
      { id: 'O8', dashboardId: 'on-farm', sectionId: '2', sectionLabel: 'Eksplorasi Proyek & Aktivitas', label: 'Jurnal Mutasi SAP Global (Top-3)', anchorId: 'onfarm-s2-ledger', defaultSeconds: 40, showcaseRows: 3, showcaseLabel: 'Baris Jurnal Mutasi' },
    ],
  },
  {
    id: 'kayu',
    label: 'Produksi Kayu',
    shortLabel: 'Kayu',
    route: '/production/kayu',
    defaultEnabled: true,
    pilotReady: true,
    defaultDurationMinutes: 4,
    accentColor: '#059669',
    sectionSummary: '6 scene (40 dtk/visual) · KPI, Tren + Rendemen, Kontribusi, Mutu, Peta Capaian, Rincian',
    filterFields: [
      { key: 'target', label: 'Pembanding', defaultValue: 'rkap', options: [{ value: 'rkap', label: 'RKAP' }, { value: 'rko', label: 'RKO' }] },
      { key: 'month', label: 'Periode', defaultValue: 'ALL', options: [{ value: 'ALL', label: 'YTD (Semua Bulan)' }, ...MONTH_OPTIONS.slice(1)] },
      { key: 'level', label: 'Fokus Kontribusi', defaultValue: 'species', options: [{ value: 'species', label: 'Jenis Kayu' }, { value: 'estate', label: 'Kebun' }] },
    ],
    scenes: [
      { id: 'K1', dashboardId: 'kayu', label: 'KPI Kondisi Produksi Kayu', anchorId: 'kayu-kpi', defaultSeconds: 40 },
      { id: 'K2', dashboardId: 'kayu', label: 'Tren Produksi & Sorotan Rendemen', anchorId: 'kayu-trend', defaultSeconds: 40 },
      { id: 'K3', dashboardId: 'kayu', label: 'Kontribusi Produksi (Jenis Kayu ↔ Kebun)', anchorId: 'kayu-contribution', defaultSeconds: 40, dualMode: true, dualModeLabels: ['Jenis Kayu', 'Kebun'] },
      { id: 'K4', dashboardId: 'kayu', label: 'Distribusi Mutu & Kelas Hasil Tebangan', anchorId: 'kayu-quality', defaultSeconds: 40 },
      { id: 'K5', dashboardId: 'kayu', label: 'Peta Capaian (Capaian % ↔ Rendemen)', anchorId: 'kayu-matrix', defaultSeconds: 40, dualMode: true, dualModeLabels: ['Capaian (%)', 'Rendemen (m³/phn)'] },
      { id: 'K6', dashboardId: 'kayu', label: 'Rincian Produksi (Produksi ↔ Mutu)', anchorId: 'kayu-detail', defaultSeconds: 40, dualMode: true, dualModeLabels: ['Produksi', 'Mutu'] },
    ],
  },
  {
    id: 'gulpa',
    label: 'Produksi Gula Kelapa',
    shortLabel: 'Gulpa',
    route: '/production/gulpa',
    defaultEnabled: true,
    pilotReady: true,
    defaultDurationMinutes: 3,
    accentColor: '#279947',
    sectionSummary: '4 scene (40 dtk/visual) · Bagi Hasil, Split-Stage Tren & Bento, Detak LHP 2-Lapis, Tabel',
    filterFields: [
      {
        key: 'estate',
        label: 'Fokus Kebun',
        defaultValue: 'ALL',
        options: [
          { value: 'ALL', label: 'Semua Kebun (Regional 5)' },
          { value: 'Kalikempit Kalisepanjang Jatirono', label: 'Kalikempit' },
          { value: 'Kalirejo Kendenglembu', label: 'Kalirejo' },
          { value: 'Kertowono', label: 'Kertowono' },
          { value: 'Pasewaran', label: 'Pasewaran' },
          { value: 'Kalisanen Kotta Blater', label: 'Kalisanen' },
          { value: 'Sungai Lembu', label: 'Sungai Lembu' },
          { value: 'Sumber Jambe', label: 'Sumber Jambe' },
        ],
      },
    ],
    scenes: [
      { id: 'G1', dashboardId: 'gulpa', label: 'Bagi Hasil Cukai vs Petani & KPI Penderes', anchorId: 'gulpa-hero', defaultSeconds: 40 },
      { id: 'G2', dashboardId: 'gulpa', label: 'Split-Stage Tren HOK/Cukai & 7 Bento Kebun', anchorId: 'gulpa-cockpit', defaultSeconds: 40 },
      { id: 'G3', dashboardId: 'gulpa', label: 'Peta Detak LHP (12 Bulan ↔ Detak Harian)', anchorId: 'gulpa-matrix', defaultSeconds: 40, dualMode: true, dualModeLabels: ['Lapisan 1 · 12 Bulan', 'Lapisan 2 · Detak Harian'] },
      { id: 'G4', dashboardId: 'gulpa', label: 'Tabel Operasional & Bagi Hasil 7 Kebun', anchorId: 'gulpa-detail', defaultSeconds: 40 },
    ],
  },
  {
    id: 'lead-measure',
    label: 'Lead Measure Karet',
    shortLabel: 'Lead Measure',
    route: '/production/lead-measure-karet',
    defaultEnabled: false,
    pilotReady: true,
    defaultDurationMinutes: 2,
    accentColor: '#0ea5e9',
    sectionSummary: '3 scene (40 dtk/visual) · Tren 4-Series + Catatan, Bar Kebun, Tabel',
    filterFields: [
      { key: 'viewMode', label: 'Mode', defaultValue: 'monthly', options: [{ value: 'monthly', label: 'Bulanan' }, { value: 'daily', label: 'Harian' }] },
    ],
    scenes: [
      { id: 'L1', dashboardId: 'lead-measure', label: 'Tren 4-Series & Catatan Observasi', anchorId: 'lm-trend', defaultSeconds: 40, dualMode: true, dualModeLabels: ['Bulanan', 'Harian'] },
      { id: 'L2', dashboardId: 'lead-measure', label: 'Komparasi Antar Kebun', anchorId: 'lm-estate-bar', defaultSeconds: 40 },
      { id: 'L3', dashboardId: 'lead-measure', label: 'Tabel Rincian Kebun', anchorId: 'lm-estate-table', defaultSeconds: 40 },
    ],
  },
]

const DASHBOARD_MAP = new Map(PRESENTATION_DASHBOARDS.map((item) => [item.id, item]))

export function getDashboardDefinition(id: PresentationDashboardId): PresentationDashboardDefinition {
  const found = DASHBOARD_MAP.get(id)
  if (!found) {
    throw new Error(`Unknown presentation dashboard: ${id}`)
  }
  return found
}

export function buildDefaultFilters(def: PresentationDashboardDefinition): Record<string, string> {
  return Object.fromEntries(def.filterFields.map((field) => [field.key, field.defaultValue]))
}

export function buildDefaultSettings(): PresentationSettings {
  return {
    playlist: PRESENTATION_DASHBOARDS.map((def) => ({
      id: def.id,
      enabled: def.defaultEnabled,
      durationMinutes: def.defaultDurationMinutes,
      filters: buildDefaultFilters(def),
    })),
    autoNavigate: true,
    loop: true,
    autoShowcaseDetails: true,
    autoExploreCharts: true,
  }
}

export function hasCustomFilters(item: PresentationPlaylistItem): boolean {
  const def = DASHBOARD_MAP.get(item.id)
  if (!def) return false
  return def.filterFields.some((field) => {
    const val = item.filters[field.key]
    return val !== undefined && val !== field.defaultValue
  })
}

export function sanitizeSettings(raw: unknown): PresentationSettings {
  const defaults = buildDefaultSettings()
  if (!raw || typeof raw !== 'object') return defaults

  const input = raw as Partial<PresentationSettings>
  const seen = new Set<PresentationDashboardId>()
  const playlist: PresentationPlaylistItem[] = []

  if (Array.isArray(input.playlist)) {
    for (const entry of input.playlist) {
      if (!entry || typeof entry !== 'object') continue
      const id = (entry as Partial<PresentationPlaylistItem>).id
      if (!id || !DASHBOARD_MAP.has(id) || seen.has(id)) continue
      seen.add(id)
      const def = DASHBOARD_MAP.get(id)!
      const rawMinutes = Number((entry as Partial<PresentationPlaylistItem>).durationMinutes)
      const durationMinutes = Number.isFinite(rawMinutes)
        ? Math.max(1, Math.min(60, Math.round(rawMinutes)))
        : def.defaultDurationMinutes

      const baseFilters = buildDefaultFilters(def)
      const incomingFilters = (entry as Partial<PresentationPlaylistItem>).filters
      if (incomingFilters && typeof incomingFilters === 'object') {
        for (const field of def.filterFields) {
          const candidate = incomingFilters[field.key]
          if (typeof candidate === 'string' && field.options.some((opt) => opt.value === candidate)) {
            baseFilters[field.key] = candidate
          }
        }
      }

      playlist.push({
        id,
        enabled: Boolean((entry as Partial<PresentationPlaylistItem>).enabled),
        durationMinutes,
        filters: baseFilters,
      })
    }
  }

  for (const def of PRESENTATION_DASHBOARDS) {
    if (!seen.has(def.id)) {
      playlist.push({
        id: def.id,
        enabled: def.defaultEnabled,
        durationMinutes: def.defaultDurationMinutes,
        filters: buildDefaultFilters(def),
      })
    }
  }

  if (!playlist.some((item) => item.enabled)) {
    const first = playlist[0]
    if (first) first.enabled = true
  }

  return {
    playlist,
    autoNavigate: typeof input.autoNavigate === 'boolean' ? input.autoNavigate : defaults.autoNavigate,
    loop: typeof input.loop === 'boolean' ? input.loop : defaults.loop,
    autoShowcaseDetails: typeof input.autoShowcaseDetails === 'boolean'
      ? input.autoShowcaseDetails
      : defaults.autoShowcaseDetails,
    autoExploreCharts: typeof input.autoExploreCharts === 'boolean'
      ? input.autoExploreCharts
      : defaults.autoExploreCharts,
  }
}

export function scaleSceneDurations(
  scenes: PresentationScene[],
  targetTotalSeconds: number,
  minSceneSeconds = MIN_SCENE_SECONDS,
): number[] {
  if (scenes.length === 0) return []
  const safeTarget = Math.max(Math.round(targetTotalSeconds), scenes.length * minSceneSeconds)
  const baseTotal = scenes.reduce((sum, scene) => sum + Math.max(1, scene.defaultSeconds), 0)

  const scaled = scenes.map((scene) => {
    const raw = (Math.max(1, scene.defaultSeconds) / baseTotal) * safeTarget
    return Math.max(minSceneSeconds, Math.round(raw))
  })

  let diff = safeTarget - scaled.reduce((sum, sec) => sum + sec, 0)
  let guard = 0
  while (diff !== 0 && guard < 200) {
    guard++
    if (diff > 0) {
      let maxIdx = 0
      for (let i = 1; i < scaled.length; i++) {
        if (scaled[i]! > scaled[maxIdx]!) maxIdx = i
      }
      scaled[maxIdx]! += 1
      diff -= 1
    } else {
      let reducibleIdx = -1
      for (let i = 0; i < scaled.length; i++) {
        if (scaled[i]! > minSceneSeconds && (reducibleIdx === -1 || scaled[i]! > scaled[reducibleIdx]!)) {
          reducibleIdx = i
        }
      }
      if (reducibleIdx === -1) break
      scaled[reducibleIdx]! -= 1
      diff += 1
    }
  }

  return scaled
}

export function computeShowcaseStep(
  elapsedSeconds: number,
  totalSceneSeconds: number,
  showcaseRows: number | undefined,
  enabled: boolean,
): number | null {
  if (!enabled || !showcaseRows || showcaseRows <= 0 || totalSceneSeconds <= 0) return null
  const ratio = elapsedSeconds / totalSceneSeconds
  if (ratio < 0.15 || ratio >= 0.95) return null
  const progressInShowcase = (ratio - 0.15) / 0.80
  const idx = Math.floor(progressInShowcase * showcaseRows)
  return Math.max(0, Math.min(showcaseRows - 1, idx))
}

export function computeDualModePhase(
  elapsedSeconds: number,
  totalSceneSeconds: number,
  hasDualMode: boolean | undefined,
  enabled: boolean,
): 0 | 1 {
  if (!enabled || !hasDualMode || totalSceneSeconds <= 0) return 0
  return elapsedSeconds >= totalSceneSeconds * 0.5 ? 1 : 0
}

export function formatDurationClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.ceil(totalSeconds))
  const minutes = Math.floor(clamped / 60)
  const seconds = clamped % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}
