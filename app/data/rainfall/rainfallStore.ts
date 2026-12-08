import { createAppScopedStore } from '../../utils/appScopedStore.ts'
import { computed, ref } from 'vue'
import { classifyDailyBmkg } from '../../../shared/rainfall/mapper.ts'
import type {
  RainfallDailyObservation,
  RainfallDashboardQuery,
  RainfallImportMode,
  RainfallLocalDataset,
  RainfallQualityDiagnostics,
  RainfallRawCellStatus,
  RainfallWorkbookParseResult,
} from './types.ts'
import type { RainfallDashboardV2Success } from '../../../shared/api/rainfallV2.ts'
import { createMockRainfallDataset } from './mockRainfallData.ts'

export const RAINFALL_STORAGE_KEY = 'dfarm_rainfall_custom_v1'

type CompactObsTuple = [number, number, number, number, number, 0 | 1]

interface CompactRainfallStoragePayload {
  v: '1.0'
  metadata: RainfallLocalDataset['metadata']
  yearsLoaded: number[]
  sheetNames: string[]
  estates: Array<{ estateCode: string; estateName: string }>
  qualityDiagnostics: RainfallQualityDiagnostics
  cObs: CompactObsTuple[]
}

export function serializeRainfallDataset(dataset: RainfallLocalDataset): string {
  const estateIndexMap = new Map<string, number>()
  dataset.estates.forEach((estate, idx) => {
    estateIndexMap.set(estate.estateCode, idx)
  })

  const cObs: CompactObsTuple[] = []
  for (const obs of dataset.observations) {
    if (obs.rainfallMm === null) continue
    let idx = estateIndexMap.get(obs.estateCode)
    if (idx === undefined) {
      idx = dataset.estates.length
      estateIndexMap.set(obs.estateCode, idx)
    }
    const rawCode: 0 | 1 = obs.rawStatus === 'dash' ? 1 : 0
    cObs.push([
      idx,
      obs.year,
      obs.month,
      obs.day,
      Math.round(obs.rainfallMm * 100) / 100,
      rawCode,
    ])
  }

  const payload: CompactRainfallStoragePayload = {
    v: '1.0',
    metadata: dataset.metadata,
    yearsLoaded: dataset.yearsLoaded,
    sheetNames: dataset.sheetNames,
    estates: dataset.estates,
    qualityDiagnostics: dataset.qualityDiagnostics,
    cObs,
  }

  return JSON.stringify(payload)
}

export function deserializeRainfallDataset(raw: string): RainfallLocalDataset | null {
  try {
    const parsed = JSON.parse(raw) as Partial<CompactRainfallStoragePayload>
    if (
      !parsed
      || parsed.v !== '1.0'
      || !Array.isArray(parsed.estates)
      || !Array.isArray(parsed.yearsLoaded)
      || !Array.isArray(parsed.cObs)
    ) {
      return null
    }

    const estates = parsed.estates
    const observations: RainfallDailyObservation[] = []

    for (const tuple of parsed.cObs) {
      if (!Array.isArray(tuple) || tuple.length < 5) continue
      const estate = estates[tuple[0]]
      if (!estate) continue
      const year = Number(tuple[1])
      const month = Number(tuple[2])
      const day = Number(tuple[3])
      const rainfallMm = Number(tuple[4])
      if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day) || !Number.isFinite(rainfallMm)) {
        continue
      }
      const rawStatus: RainfallRawCellStatus = tuple[5] === 1 ? 'dash' : 'valid'
      const mm = String(month).padStart(2, '0')
      const dd = String(day).padStart(2, '0')
      observations.push({
        year,
        month,
        day,
        dateIso: `${year}-${mm}-${dd}`,
        estateCode: estate.estateCode,
        estateName: estate.estateName,
        rainfallMm,
        isRainyDay: rainfallMm > 0,
        bmkgCategory: classifyDailyBmkg(rainfallMm),
        rawStatus,
      })
    }

    return {
      schemaVersion: '1.0',
      metadata: parsed.metadata ?? {
        source: 'excel-upload',
        label: 'Data Kustom Excel (Development)',
        fileNames: [],
        updatedAt: new Date().toISOString(),
      },
      yearsLoaded: parsed.yearsLoaded,
      sheetNames: Array.isArray(parsed.sheetNames) ? parsed.sheetNames : [],
      estates,
      observations,
      qualityDiagnostics: parsed.qualityDiagnostics ?? {
        dashNormalizedCount: 0,
        invalidDateSkippedCount: 0,
        invalidValueCount: 0,
        warnings: [],
      },
    }
  } catch (error) {
    console.warn('[RainfallStore] Gagal mendeserialisasi snapshot localStorage:', error)
    return null
  }
}

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage || null
  } catch {
    return null
  }
}

function readSourceErrorMessage(err: unknown): string {
  if (err && typeof err === 'object') {
    const data = (err as { data?: { error?: { message?: unknown } } }).data
    if (typeof data?.error?.message === 'string' && data.error.message.trim()) {
      return data.error.message
    }
    const msg = (err as { message?: unknown }).message
    if (typeof msg === 'string' && msg.trim()) {
      return msg
    }
  }
  return 'Google Sheets Curah Hujan tidak dapat diakses saat ini.'
}

function buildRemoteQueryParams(query: RainfallDashboardQuery): Record<string, string | number> {
  const params: Record<string, string | number> = {
    source: 'google-sheets',
  }
  if (query.tahun !== undefined) params.tahun = query.tahun
  if (query.bulanAwal !== undefined) params.bulanAwal = query.bulanAwal
  if (query.bulanAkhir !== undefined) params.bulanAkhir = query.bulanAkhir
  if (query.kebun !== undefined && query.kebun.trim()) params.kebun = query.kebun.trim()
  if (query.agregasi !== undefined) params.agregasi = query.agregasi
  return params
}

function createRainfallStore() {
  const localDataset = ref<RainfallLocalDataset | null>(null)
  const isCustomDataActive = ref(false)
  const isHydrated = ref(false)

  const isLoading = ref(false)
  const isError = ref(false)
  const sourceError = ref<string | null>(null)
  const remoteResponse = ref<RainfallDashboardV2Success | null>(null)
  const lastCheckedAt = ref<string | null>(null)

  const isVerifyingConnection = ref(false)
  const connectionVerified = ref(false)
  const connectionError = ref<string | null>(null)

  const inFlightV2Requests = new Map<string, Promise<RainfallDashboardV2Success>>()

  const activeLocalDataset = computed<RainfallLocalDataset>(() => {
    if (!localDataset.value) {
      localDataset.value = createMockRainfallDataset()
    }
    return localDataset.value
  })

  const availableYears = computed(() => activeLocalDataset.value.yearsLoaded)
  const estates = computed(() => activeLocalDataset.value.estates)
  const observations = computed(() => activeLocalDataset.value.observations)
  const isMock = computed(() => !isCustomDataActive.value)
  const isCustom = computed(() => isCustomDataActive.value)

  function initRainfallStore(force = false): boolean {
    if (isHydrated.value && !force && localDataset.value) {
      return true
    }

    const storage = getStorage()
    if (!storage) {
      if (!localDataset.value) {
        localDataset.value = createMockRainfallDataset()
      }
      isHydrated.value = true
      return false
    }

    try {
      const raw = storage.getItem(RAINFALL_STORAGE_KEY)
      if (raw) {
        const restored = deserializeRainfallDataset(raw)
        if (restored && restored.estates.length > 0) {
          localDataset.value = restored
          isCustomDataActive.value = true
          isHydrated.value = true
          return true
        }
      }
    } catch (error) {
      console.warn('[RainfallStore] Data tersimpan di localStorage rusak, kembali ke baseline:', error)
    }

    localDataset.value = createMockRainfallDataset()
    isCustomDataActive.value = false
    isHydrated.value = true
    return true
  }

  function applyParsedWorkbook(
    parsed: RainfallWorkbookParseResult,
    mode: RainfallImportMode = 'merge',
  ) {
    if (!parsed || !parsed.isValid || parsed.estates.length === 0) {
      throw new Error(
        parsed?.validationErrors?.[0] || 'Hasil parsing workbook Curah Hujan tidak valid.',
      )
    }

    const current = activeLocalDataset.value
    const nowIso = new Date().toISOString()
    let nextDataset: RainfallLocalDataset

    if (mode === 'merge') {
      const preservedObs = current.observations.filter((o) => o.year !== parsed.reportingYear)
      const mergedObs = [...preservedObs, ...parsed.observations]

      const estateMap = new Map<string, { estateCode: string; estateName: string }>()
      for (const e of current.estates) estateMap.set(e.estateCode, e)
      for (const e of parsed.estates) estateMap.set(e.estateCode, e)

      const mergedYears = Array.from(
        new Set([...current.yearsLoaded, parsed.reportingYear]),
      ).sort((a, b) => a - b)

      const preservedSheets = current.sheetNames.filter(
        (s) => !s.includes(String(parsed.reportingYear)),
      )
      const mergedSheets = Array.from(new Set([...preservedSheets, parsed.sheetName]))

      const preservedFiles = isCustomDataActive.value
        ? current.metadata.fileNames.filter(
            (f) => f !== parsed.fileName && !f.includes(String(parsed.reportingYear)),
          )
        : []
      const mergedFiles = Array.from(new Set([...preservedFiles, parsed.fileName]))

      nextDataset = {
        schemaVersion: '1.0',
        metadata: {
          source: 'excel-upload',
          label: 'Data Kustom Excel (Development)',
          fileNames: mergedFiles,
          updatedAt: nowIso,
        },
        yearsLoaded: mergedYears,
        sheetNames: mergedSheets,
        estates: Array.from(estateMap.values()).sort((a, b) =>
          a.estateCode.localeCompare(b.estateCode),
        ),
        observations: mergedObs,
        qualityDiagnostics: isCustomDataActive.value
          ? {
              dashNormalizedCount:
                current.qualityDiagnostics.dashNormalizedCount
                + parsed.qualityDiagnostics.dashNormalizedCount,
              invalidDateSkippedCount:
                current.qualityDiagnostics.invalidDateSkippedCount
                + parsed.qualityDiagnostics.invalidDateSkippedCount,
              invalidValueCount:
                current.qualityDiagnostics.invalidValueCount
                + parsed.qualityDiagnostics.invalidValueCount,
              warnings: [
                ...current.qualityDiagnostics.warnings,
                ...parsed.qualityDiagnostics.warnings,
              ].slice(0, 100),
            }
          : parsed.qualityDiagnostics,
      }
    } else {
      nextDataset = {
        schemaVersion: '1.0',
        metadata: {
          source: 'excel-upload',
          label: 'Data Kustom Excel (Development)',
          fileNames: [parsed.fileName],
          updatedAt: nowIso,
        },
        yearsLoaded: [parsed.reportingYear],
        sheetNames: [parsed.sheetName],
        estates: [...parsed.estates].sort((a, b) => a.estateCode.localeCompare(b.estateCode)),
        observations: [...parsed.observations],
        qualityDiagnostics: parsed.qualityDiagnostics,
      }
    }

    localDataset.value = nextDataset
    isCustomDataActive.value = true
    isHydrated.value = true

    const storage = getStorage()
    if (storage) {
      try {
        storage.setItem(RAINFALL_STORAGE_KEY, serializeRainfallDataset(nextDataset))
      } catch (error) {
        console.warn('[RainfallStore] Gagal menyimpan snapshot ke localStorage:', error)
      }
    }

    return {
      yearsLoaded: nextDataset.yearsLoaded,
      estatesCount: nextDataset.estates.length,
      observationsCount: nextDataset.observations.filter((o) => o.rainfallMm !== null).length,
    }
  }

  function resetRainfallData(clearStorage = true) {
    localDataset.value = createMockRainfallDataset()
    isCustomDataActive.value = false
    isHydrated.value = true

    if (clearStorage) {
      const storage = getStorage()
      if (storage) {
        try {
          storage.removeItem(RAINFALL_STORAGE_KEY)
        } catch {
          // Ignore inaccessible storage
        }
      }
    }
  }

  async function loadRemoteRainfallDashboard(
    query: RainfallDashboardQuery = {},
    refreshSource = false,
  ): Promise<RainfallDashboardV2Success> {
    const queryParams = buildRemoteQueryParams(query)
    if (refreshSource) queryParams.refresh = '1'
    const dedupeKey = JSON.stringify(queryParams)
    const existing = inFlightV2Requests.get(dedupeKey)
    if (existing) return existing

    isLoading.value = true
    isError.value = false
    sourceError.value = null
    const fetcher = typeof (globalThis as any).$fetch === 'function'
      ? (globalThis as any).$fetch
      : async () => { throw new Error('Endpoint fetcher tidak tersedia di lingkungan saat ini.') }
    const promise = (fetcher('/api/v2/dashboard/rainfall', { query: queryParams }) as Promise<RainfallDashboardV2Success>)
      .then((response) => {
        remoteResponse.value = response
        isError.value = false
        sourceError.value = null
        connectionVerified.value = true
        connectionError.value = null
        lastCheckedAt.value = new Date().toISOString()
        return response
      })
      .catch((error: unknown) => {
        remoteResponse.value = null
        isError.value = true
        const message = readSourceErrorMessage(error)
        sourceError.value = message
        connectionVerified.value = false
        connectionError.value = message
        lastCheckedAt.value = new Date().toISOString()
        throw error
      })
      .finally(() => {
        inFlightV2Requests.delete(dedupeKey)
        if (inFlightV2Requests.size === 0) isLoading.value = false
      })
    inFlightV2Requests.set(dedupeKey, promise)
    return promise
  }

  async function verifyRemoteConnection(): Promise<{
    ok: boolean
    message: string
    yearsLoaded: number[]
  }> {
    isVerifyingConnection.value = true
    connectionError.value = null

    try {
      const response = await loadRemoteRainfallDashboard({}, true)
      const years = response.meta.availableYears || []
      return {
        ok: true,
        message: `Terhubung ke Google Sheets Curah Hujan (tahun termuat: ${years.join(', ') || '-'}).`,
        yearsLoaded: years,
      }
    } catch (error) {
      const message = readSourceErrorMessage(error)
      connectionVerified.value = false
      connectionError.value = message
      return {
        ok: false,
        message,
        yearsLoaded: [],
      }
    } finally {
      isVerifyingConnection.value = false
    }
  }

  return {
    localDataset: activeLocalDataset,
    estates,
    observations,
    availableYears,
    isMock,
    isCustom,
    isHydrated,
    isLoading,
    isError,
    sourceError,
    remoteResponse,
    lastCheckedAt,
    isVerifyingConnection,
    connectionVerified,
    connectionError,
    initRainfallStore,
    applyParsedWorkbook,
    resetRainfallData,
    loadRemoteRainfallDashboard,
    verifyRemoteConnection,
  }
}

export const useRainfallStore = createAppScopedStore(createRainfallStore)

export function initRainfallStore(force = false): boolean {
  return useRainfallStore().initRainfallStore(force)
}
