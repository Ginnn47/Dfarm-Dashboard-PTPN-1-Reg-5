import { createError } from 'h3'
import type {
  DataSourceDirectoryEntry,
  DataSourceDirectoryModule,
  DataSourceDirectorySheetTab,
  DataSourceDirectoryStatus,
  DataSourceDirectoryUpsertPayload,
} from '../../shared/api/dataSourceDirectory.ts'
import {
  DEFAULT_LEAD_MEASURE_MASTER_SHEET_RANGES,
  DEFAULT_LEAD_MEASURE_SHEET_RANGES,
} from './leadMeasureSourceConfig.ts'
import { DEFAULT_KAYU_SHEETS } from './kayuSourceConfig.ts'
import { DEFAULT_GULPA_SHEETS } from './gulpaSourceConfig.ts'

const STORAGE_KEY = 'directory_v1'
const VALID_MODULES: readonly DataSourceDirectoryModule[] = [
  'production',
  'finance',
  'investment-on-farm',
  'investment-off-farm',
  'other',
]
const VALID_STATUSES: readonly DataSourceDirectoryStatus[] = ['configured', 'pending']
const SPREADSHEET_ID_PATTERN = /^[A-Za-z0-9_-]{10,120}$/

export interface DirectoryStorage {
  getItem(key: string): Promise<unknown> | unknown
  setItem(key: string, value: unknown): Promise<void> | void
}

interface StoredDirectoryState {
  overrides: Record<string, Partial<DataSourceDirectoryEntry>>
  deletedSeedIds: string[]
  customEntries: DataSourceDirectoryEntry[]
}

export interface DirectoryRuntimeGoogleSheetsConfig {
  production2025SpreadsheetId?: string
  production2025SheetsJson?: string | unknown[]
  production2026SpreadsheetId?: string
  production2026SheetsJson?: string | unknown[]
  kayu2026SpreadsheetId?: string
  kayu2026SheetsJson?: string | unknown[]
  gulpa2026SpreadsheetId?: string
  gulpa2026SheetsJson?: string | unknown[]
  leadMeasure2026SpreadsheetId?: string
  leadMeasure2026SheetsJson?: string | unknown[]
  leadMeasure2026MasterSheetsJson?: string | unknown[]
  investmentOnFarmSpreadsheetId?: string
  investmentOnFarmSheetsJson?: string | unknown[]
  financeEvaSpreadsheetId?: string
  financeEvaSheetsJson?: string | unknown[]
  financeLm13SpreadsheetId?: string
  financeLm13SheetsJson?: string | unknown[]
  rainfall2024SpreadsheetId?: string
  rainfall2024SheetsJson?: string | unknown[]
  rainfall2025SpreadsheetId?: string
  rainfall2025SheetsJson?: string | unknown[]
  rainfall2026SpreadsheetId?: string
  rainfall2026SheetsJson?: string | unknown[]
  rainfallHistSpreadsheetId?: string
  rainfallHistSheetsJson?: string | unknown[]
}

async function defaultStorage(): Promise<DirectoryStorage> {
  const { useStorage } = await import('nitropack/runtime')
  return useStorage('dataSourceDirectory') as unknown as DirectoryStorage
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function safeSheetsList(value: unknown, fallback: DataSourceDirectorySheetTab[] = []): DataSourceDirectorySheetTab[] {
  let parsed: unknown = value
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return fallback
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      return fallback
    }
  }
  if (!Array.isArray(parsed)) return fallback
  const list = parsed
    .map((item) => {
      const candidate = item && typeof item === 'object' ? item as Record<string, unknown> : {}
      const sheetName = typeof candidate.sheetName === 'string' ? candidate.sheetName : ''
      const range = text(candidate.range)
      return sheetName && range ? { sheetName, range } : null
    })
    .filter((item): item is DataSourceDirectorySheetTab => item !== null)
  return list.length > 0 ? list : fallback
}

function isConfiguredSpreadsheetId(id: string): boolean {
  if (!SPREADSHEET_ID_PATTERN.test(id)) return false
  const upper = id.toUpperCase()
  return !upper.includes('PLACEHOLDER') && !upper.includes('MASUKKAN')
}

export function extractSpreadsheetIdFromUrl(url: string): string | null {
  const trimmed = text(url)
  if (!trimmed) return null
  const match = /\/spreadsheets\/d\/([A-Za-z0-9_-]{10,120})/.exec(trimmed)
  if (match?.[1]) return match[1]
  return null
}

function buildGoogleSheetsUrl(spreadsheetId: string | null): string {
  return spreadsheetId ? `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit` : ''
}

function firstSampleRange(sheets: DataSourceDirectorySheetTab[], fallback = '—'): string {
  const first = sheets[0]
  if (!first) return fallback
  return `${first.sheetName.trim()}!${first.range}`
}

export function buildSeededDirectoryEntries(
  runtimeConfig?: DirectoryRuntimeGoogleSheetsConfig,
  env?: Record<string, string | undefined>,
): DataSourceDirectoryEntry[] {
  const cfg = runtimeConfig || {}
  const e = env ?? ((globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {})
  const now = new Date().toISOString()

  const specs: Array<{
    id: string
    name: string
    spreadsheetIdRaw: unknown
    sheetsRaw: unknown
    extraSheetsRaw?: unknown
    defaultSheets?: DataSourceDirectorySheetTab[]
    module: DataSourceDirectoryModule
    dashboardLabel: string
    dashboardRoute: string
    notes?: string
  }> = [
    {
      id: 'seed-production-2026',
      name: 'Produksi Per Tahun Tanam 2026',
      spreadsheetIdRaw: cfg.production2026SpreadsheetId || e.NUXT_GOOGLE_SHEETS_PRODUCTION2026_SPREADSHEET_ID,
      sheetsRaw: cfg.production2026SheetsJson || e.NUXT_GOOGLE_SHEETS_PRODUCTION2026_SHEETS_JSON,
      module: 'production',
      dashboardLabel: 'Produksi Panen',
      dashboardRoute: '/production',
      notes: 'Realisasi & RKAP produksi per tahun tanam seluruh komoditas 2026.',
    },
    {
      id: 'seed-production-2025',
      name: 'Produksi Per Tahun Tanam 2025',
      spreadsheetIdRaw: cfg.production2025SpreadsheetId || e.NUXT_GOOGLE_SHEETS_PRODUCTION2025_SPREADSHEET_ID,
      sheetsRaw: cfg.production2025SheetsJson || e.NUXT_GOOGLE_SHEETS_PRODUCTION2025_SHEETS_JSON,
      module: 'production',
      dashboardLabel: 'Produksi Panen',
      dashboardRoute: '/production',
      notes: 'Baseline & histori produksi tahun tanam 2025.',
    },
    {
      id: 'seed-kayu-2026',
      name: '2026 - LHP Produksi Kayu',
      spreadsheetIdRaw: cfg.kayu2026SpreadsheetId || e.NUXT_GOOGLE_SHEETS_KAYU2026_SPREADSHEET_ID,
      sheetsRaw: cfg.kayu2026SheetsJson || e.NUXT_GOOGLE_SHEETS_KAYU2026_SHEETS_JSON,
      defaultSheets: DEFAULT_KAYU_SHEETS,
      module: 'production',
      dashboardLabel: 'Produksi Kayu',
      dashboardRoute: '/production/kayu',
      notes: 'LHP Kayu Regional 5: 9 jenis kayu, RKAP, RKO, Rekapitulasi, LHP, Rekap Bulanan, dan Mutu (15 tab).',
    },
    {
      id: 'seed-gulpa-2026',
      name: '2026 - LHP Produksi Gula Kelapa',
      spreadsheetIdRaw: cfg.gulpa2026SpreadsheetId || e.NUXT_GOOGLE_SHEETS_GULPA2026_SPREADSHEET_ID,
      sheetsRaw: cfg.gulpa2026SheetsJson || e.NUXT_GOOGLE_SHEETS_GULPA2026_SHEETS_JSON,
      defaultSheets: DEFAULT_GULPA_SHEETS,
      module: 'production',
      dashboardLabel: 'Produksi Gula Kelapa',
      dashboardRoute: '/production/gulpa',
      notes: 'LHP Gula Kelapa Regional 5: RKAP 2026, 12 tab Prod Harian Jan–Des (termasuk hidden), dan DES Isi Luas & Populasi (14 tab).',
    },
    {
      id: 'seed-lead-measure-2026',
      name: '2026 - Lead Measure Karet',
      spreadsheetIdRaw: cfg.leadMeasure2026SpreadsheetId || e.NUXT_GOOGLE_SHEETS_LEAD_MEASURE2026_SPREADSHEET_ID,
      sheetsRaw: cfg.leadMeasure2026SheetsJson || e.NUXT_GOOGLE_SHEETS_LEAD_MEASURE2026_SHEETS_JSON,
      extraSheetsRaw: cfg.leadMeasure2026MasterSheetsJson || e.NUXT_GOOGLE_SHEETS_LEAD_MEASURE2026_MASTER_SHEETS_JSON,
      defaultSheets: [...DEFAULT_LEAD_MEASURE_SHEET_RANGES, ...DEFAULT_LEAD_MEASURE_MASTER_SHEET_RANGES],
      module: 'production',
      dashboardLabel: 'Lead Measure Karet',
      dashboardRoute: '/production/lead-measure-karet',
      notes: 'Sheet6, EvaProKebun (bulanan), dan Master Prod (harian Jan–Des 2026).',
    },
    {
      id: 'seed-rainfall-2025',
      name: 'Curah Hujan 2025',
      spreadsheetIdRaw: cfg.rainfall2025SpreadsheetId || e.NUXT_GOOGLE_SHEETS_RAINFALL2025_SPREADSHEET_ID,
      sheetsRaw: cfg.rainfall2025SheetsJson || e.NUXT_GOOGLE_SHEETS_RAINFALL2025_SHEETS_JSON,
      defaultSheets: [{ sheetName: 'Curah Hujan 2025', range: 'A1:CG403' }],
      module: 'production',
      dashboardLabel: 'Curah Hujan',
      dashboardRoute: '/production/curah-hujan',
    },
    {
      id: 'seed-rainfall-2024',
      name: 'Curah Hujan 2024',
      spreadsheetIdRaw: cfg.rainfall2024SpreadsheetId || e.NUXT_GOOGLE_SHEETS_RAINFALL2024_SPREADSHEET_ID,
      sheetsRaw: cfg.rainfall2024SheetsJson || e.NUXT_GOOGLE_SHEETS_RAINFALL2024_SHEETS_JSON,
      defaultSheets: [{ sheetName: 'Curah Hujan 2024', range: 'A1:CG403' }],
      module: 'production',
      dashboardLabel: 'Curah Hujan',
      dashboardRoute: '/production/curah-hujan',
    },
    {
      id: 'seed-rainfall-hist',
      name: 'Curah Hujan Historis (2020–2023)',
      spreadsheetIdRaw: cfg.rainfallHistSpreadsheetId || e.NUXT_GOOGLE_SHEETS_RAINFALLHIST_SPREADSHEET_ID,
      sheetsRaw: cfg.rainfallHistSheetsJson || e.NUXT_GOOGLE_SHEETS_RAINFALLHIST_SHEETS_JSON,
      module: 'production',
      dashboardLabel: 'Curah Hujan',
      dashboardRoute: '/production/curah-hujan',
    },
    {
      id: 'seed-finance-eva',
      name: 'Keuangan — EVA Laba Rugi',
      spreadsheetIdRaw: cfg.financeEvaSpreadsheetId || e.NUXT_GOOGLE_SHEETS_FINANCE_EVA_SPREADSHEET_ID,
      sheetsRaw: cfg.financeEvaSheetsJson || e.NUXT_GOOGLE_SHEETS_FINANCE_EVA_SHEETS_JSON,
      module: 'finance',
      dashboardLabel: 'Keuangan & Laba Rugi',
      dashboardRoute: '/finance',
    },
    {
      id: 'seed-finance-lm13',
      name: 'Keuangan — LM13 Biaya Produksi',
      spreadsheetIdRaw: cfg.financeLm13SpreadsheetId || e.NUXT_GOOGLE_SHEETS_FINANCE_LM13_SPREADSHEET_ID,
      sheetsRaw: cfg.financeLm13SheetsJson || e.NUXT_GOOGLE_SHEETS_FINANCE_LM13_SHEETS_JSON,
      module: 'finance',
      dashboardLabel: 'Keuangan & Laba Rugi',
      dashboardRoute: '/finance',
    },
    {
      id: 'seed-investment-on-farm',
      name: 'Investasi On-Farm (LM 19 / ZESTHLE152)',
      spreadsheetIdRaw: cfg.investmentOnFarmSpreadsheetId || e.NUXT_GOOGLE_SHEETS_INVESTMENT_ON_FARM_SPREADSHEET_ID,
      sheetsRaw: cfg.investmentOnFarmSheetsJson || e.NUXT_GOOGLE_SHEETS_INVESTMENT_ON_FARM_SHEETS_JSON,
      module: 'investment-on-farm',
      dashboardLabel: 'Investasi On-Farm',
      dashboardRoute: '/investment/on-farm',
    },
  ]

  return specs.map((spec) => {
    const rawId = text(spec.spreadsheetIdRaw)
    const validId = isConfiguredSpreadsheetId(rawId) ? rawId : null
    const primarySheets = safeSheetsList(spec.sheetsRaw, spec.defaultSheets || [])
    const extraSheets = spec.extraSheetsRaw ? safeSheetsList(spec.extraSheetsRaw, []) : []
    const sheets = spec.extraSheetsRaw && extraSheets.length > 0
      ? [...primarySheets, ...extraSheets]
      : primarySheets

    return {
      id: spec.id,
      name: spec.name,
      spreadsheetId: validId,
      url: buildGoogleSheetsUrl(validId),
      module: spec.module,
      dashboardLabel: spec.dashboardLabel,
      dashboardRoute: spec.dashboardRoute,
      sheetCount: sheets.length > 0 ? sheets.length : null,
      sampleRange: firstSampleRange(sheets),
      sheets,
      status: validId ? 'configured' : 'pending',
      origin: 'env-seed',
      updatedAt: now,
      notes: spec.notes,
    }
  })
}

async function readState(storage: DirectoryStorage): Promise<StoredDirectoryState> {
  const raw = await storage.getItem(STORAGE_KEY)
  if (raw == null) {
    return { overrides: {}, deletedSeedIds: [], customEntries: [] }
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid workbook directory storage data')
  const candidate = raw as Partial<StoredDirectoryState>
  return {
    overrides: candidate.overrides && typeof candidate.overrides === 'object' ? candidate.overrides : {},
    deletedSeedIds: Array.isArray(candidate.deletedSeedIds)
      ? candidate.deletedSeedIds.filter((id): id is string => typeof id === 'string')
      : [],
    customEntries: Array.isArray(candidate.customEntries)
      ? candidate.customEntries.filter((entry): entry is DataSourceDirectoryEntry => Boolean(entry && typeof entry === 'object' && typeof entry.id === 'string'))
      : [],
  }
}

export function validateDirectoryPayload(payload: unknown): DataSourceDirectoryUpsertPayload {
  const body = payload && typeof payload === 'object' ? payload as Record<string, unknown> : {}
  const name = text(body.name)
  if (!name || name.length > 140) {
    throw createError({ statusCode: 400, statusMessage: 'Nama workbook wajib diisi (maksimal 140 karakter).' })
  }

  const rawUrl = text(body.url)
  if (rawUrl) {
    let parsedUrl: URL
    try {
      parsedUrl = new URL(rawUrl)
    } catch {
      throw createError({ statusCode: 400, statusMessage: 'Format tautan URL tidak valid.' })
    }
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      throw createError({ statusCode: 400, statusMessage: 'Tautan URL wajib menggunakan protokol http atau https.' })
    }
  }

  const rawId = text(body.spreadsheetId)
  const extractedId = extractSpreadsheetIdFromUrl(rawUrl)
  const spreadsheetId = rawId
    ? (SPREADSHEET_ID_PATTERN.test(rawId) ? rawId : (() => { throw createError({ statusCode: 400, statusMessage: 'Format Spreadsheet ID tidak valid.' }) })())
    : extractedId

  const finalUrl = rawUrl || buildGoogleSheetsUrl(spreadsheetId)
  if (!finalUrl && !spreadsheetId) {
    throw createError({ statusCode: 400, statusMessage: 'Isi minimal tautan Google Sheets atau Spreadsheet ID.' })
  }

  const mod = text(body.module) as DataSourceDirectoryModule
  const module: DataSourceDirectoryModule = VALID_MODULES.includes(mod) ? mod : 'other'

  const statusInput = text(body.status) as DataSourceDirectoryStatus
  const status: DataSourceDirectoryStatus = VALID_STATUSES.includes(statusInput)
    ? statusInput
    : (finalUrl ? 'configured' : 'pending')

  const dashboardRoute = text(body.dashboardRoute).slice(0, 120)
  const dashboardLabel = text(body.dashboardLabel).slice(0, 80)
  const sampleRange = text(body.sampleRange).slice(0, 120)
  const notes = text(body.notes).slice(0, 300)

  let sheetCount: number | null = null
  if (body.sheetCount !== null && body.sheetCount !== undefined && String(body.sheetCount).trim() !== '') {
    const parsedCount = Number(body.sheetCount)
    if (!Number.isInteger(parsedCount) || parsedCount < 0 || parsedCount > 500) {
      throw createError({ statusCode: 400, statusMessage: 'Jumlah sheet harus berupa bilangan bulat 0–500.' })
    }
    sheetCount = parsedCount
  }

  return {
    name,
    url: finalUrl,
    spreadsheetId: spreadsheetId || null,
    module,
    dashboardLabel,
    dashboardRoute,
    sheetCount,
    sampleRange,
    status,
    notes: notes || undefined,
  }
}

export async function listDirectoryEntries(
  runtimeConfig?: DirectoryRuntimeGoogleSheetsConfig,
  storage?: DirectoryStorage,
): Promise<DataSourceDirectoryEntry[]> {
  const activeStorage = storage ?? await defaultStorage()
  const state = await readState(activeStorage)
  const seeds = buildSeededDirectoryEntries(runtimeConfig)
    .filter((entry) => !state.deletedSeedIds.includes(entry.id))
    .map((entry) => {
      const override = state.overrides[entry.id]
      return override ? { ...entry, ...override, id: entry.id, origin: 'env-seed' as const } : entry
    })

  return [...seeds, ...state.customEntries]
}

export async function createDirectoryEntry(
  payload: unknown,
  storage?: DirectoryStorage,
): Promise<DataSourceDirectoryEntry> {
  const validated = validateDirectoryPayload(payload)
  const activeStorage = storage ?? await defaultStorage()
  const state = await readState(activeStorage)

  const idSuffix = globalThis.crypto?.randomUUID?.().slice(0, 8) || Math.random().toString(36).slice(2, 10)
  const entry: DataSourceDirectoryEntry = {
    id: `custom-${Date.now().toString(36)}-${idSuffix}`,
    name: validated.name,
    spreadsheetId: validated.spreadsheetId ?? null,
    url: validated.url,
    module: validated.module,
    dashboardLabel: validated.dashboardLabel || '',
    dashboardRoute: validated.dashboardRoute || '',
    sheetCount: validated.sheetCount ?? null,
    sampleRange: validated.sampleRange || '—',
    status: validated.status || 'configured',
    origin: 'custom',
    updatedAt: new Date().toISOString(),
    notes: validated.notes,
  }

  state.customEntries.push(entry)
  await activeStorage.setItem(STORAGE_KEY, state)
  return entry
}

export async function updateDirectoryEntry(
  id: string,
  payload: unknown,
  runtimeConfig?: DirectoryRuntimeGoogleSheetsConfig,
  storage?: DirectoryStorage,
): Promise<DataSourceDirectoryEntry> {
  const cleanId = text(id)
  if (!cleanId) throw createError({ statusCode: 400, statusMessage: 'ID entri wajib diisi.' })

  const validated = validateDirectoryPayload(payload)
  const activeStorage = storage ?? await defaultStorage()
  const state = await readState(activeStorage)
  const now = new Date().toISOString()

  const customIndex = state.customEntries.findIndex((entry) => entry.id === cleanId)
  if (customIndex >= 0) {
    const updated: DataSourceDirectoryEntry = {
      ...state.customEntries[customIndex]!,
      ...validated,
      id: cleanId,
      origin: 'custom',
      updatedAt: now,
    }
    state.customEntries[customIndex] = updated
    await activeStorage.setItem(STORAGE_KEY, state)
    return updated
  }

  const seed = buildSeededDirectoryEntries(runtimeConfig).find((entry) => entry.id === cleanId)
  if (!seed || state.deletedSeedIds.includes(cleanId)) {
    throw createError({ statusCode: 404, statusMessage: 'Entri workbook tidak ditemukan.' })
  }

  const override: Partial<DataSourceDirectoryEntry> = {
    name: validated.name,
    spreadsheetId: validated.spreadsheetId ?? null,
    url: validated.url,
    module: validated.module,
    dashboardLabel: validated.dashboardLabel ?? seed.dashboardLabel,
    dashboardRoute: validated.dashboardRoute ?? seed.dashboardRoute,
    sheetCount: validated.sheetCount ?? seed.sheetCount,
    sampleRange: validated.sampleRange || seed.sampleRange,
    status: validated.status ?? seed.status,
    notes: validated.notes,
    updatedAt: now,
  }
  state.overrides[cleanId] = override
  await activeStorage.setItem(STORAGE_KEY, state)
  return { ...seed, ...override, id: cleanId, origin: 'env-seed' }
}

export async function deleteDirectoryEntry(
  id: string,
  runtimeConfig?: DirectoryRuntimeGoogleSheetsConfig,
  storage?: DirectoryStorage,
): Promise<{ deletedId: string }> {
  const cleanId = text(id)
  if (!cleanId) throw createError({ statusCode: 400, statusMessage: 'ID entri wajib diisi.' })

  const activeStorage = storage ?? await defaultStorage()
  const state = await readState(activeStorage)

  const customIndex = state.customEntries.findIndex((entry) => entry.id === cleanId)
  if (customIndex >= 0) {
    state.customEntries.splice(customIndex, 1)
    await activeStorage.setItem(STORAGE_KEY, state)
    return { deletedId: cleanId }
  }

  const seedExists = buildSeededDirectoryEntries(runtimeConfig).some((entry) => entry.id === cleanId)
  if (!seedExists || state.deletedSeedIds.includes(cleanId)) {
    throw createError({ statusCode: 404, statusMessage: 'Entri workbook tidak ditemukan.' })
  }

  state.deletedSeedIds.push(cleanId)
  delete state.overrides[cleanId]
  await activeStorage.setItem(STORAGE_KEY, state)
  return { deletedId: cleanId }
}

export async function resetDirectoryState(storage?: DirectoryStorage): Promise<void> {
  const activeStorage = storage ?? await defaultStorage()
  await activeStorage.setItem(STORAGE_KEY, { overrides: {}, deletedSeedIds: [], customEntries: [] })
}
