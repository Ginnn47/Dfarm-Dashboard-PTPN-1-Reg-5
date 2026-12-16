import { computed, effectScope, nextTick, ref, watch } from 'vue'
import type { Router } from 'vue-router'
import { createAppScopedStore } from '../utils/appScopedStore.ts'
import {
  cancelFocusedAutoScroll,
  clearFocusedChartExplore,
  markChartUserHover,
  updateFocusedChartExplore,
  updateFocusedOverflowAutoScroll,
} from '../utils/presentationChartExplore.ts'
import {
  ALL_FAILED_BACKOFF_SECONDS,
  buildDefaultSettings,
  computeDualModePhase,
  computeShowcaseStep,
  EMPTY_DWELL_SECONDS,
  ERROR_SKIP_SECONDS,
  getDashboardDefinition,
  PREPARING_TIMEOUT_SECONDS,
  PRESENTATION_STORAGE_KEY,
  sanitizeSettings,
  scaleSceneDurations,
  type PresentationDashboardId,
  type PresentationPlaylistItem,
  type PresentationScene,
  type PresentationSettings,
} from '../utils/presentationScenes.ts'

export type PresentationStatus =
  | 'idle'
  | 'preparing'
  | 'playing'
  | 'paused'
  | 'transitioning'
  | 'error-skip'
  | 'all-failed'
  | 'completed'

export type PresentationPageAvailability = 'loading' | 'ready' | 'empty' | 'error'

export interface PresentationPageBridge {
  getStatus: () => PresentationPageAvailability
  getErrorMessage?: () => string | null
  setSection?: (sectionId: string) => void | Promise<void>
  setViewMode?: (sceneId: string, modeIndex: 0 | 1) => void | Promise<void>
  runShowcase?: (sceneId: string, rowIndex: number | null) => void | Promise<void>
  applyFilterPreset?: (filters: Record<string, string>) => void
  resetFilterState?: () => void
  retryLoad?: () => void | Promise<void>
  getActiveFilterSummary?: () => string | null
}

function loadStoredSettings(): PresentationSettings {
  if (typeof window === 'undefined') return buildDefaultSettings()
  try {
    const raw = window.localStorage.getItem(PRESENTATION_STORAGE_KEY)
    if (!raw) return buildDefaultSettings()
    return sanitizeSettings(JSON.parse(raw))
  } catch {
    return buildDefaultSettings()
  }
}

function saveStoredSettings(settings: PresentationSettings) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(PRESENTATION_STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Ignore storage quota or private-browsing failures.
  }
}

function waitFrames(count = 2): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  return new Promise((resolve) => {
    let remaining = count
    const step = () => {
      remaining--
      if (remaining <= 0) resolve()
      else window.requestAnimationFrame(step)
    }
    window.requestAnimationFrame(step)
  })
}

function triggerChartsResize() {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new Event('resize'))
  window.setTimeout(() => {
    window.dispatchEvent(new Event('resize'))
  }, 140)
}

function createPresentationStore() {
  // Detached scope guarantees watchers survive AppHeader / route unmounts.
  const scope = effectScope(true)
  return scope.run(() => {
    const settings = ref<PresentationSettings>(loadStoredSettings())
    const isSetupOpen = ref(false)
    const isFilterPanelOpen = ref(false)
    const status = ref<PresentationStatus>('idle')
    const pauseReason = ref<'manual' | 'filter' | 'fullscreen-exit' | 'button' | null>(null)

    const currentDashboardIndex = ref(0)
    const currentSceneIndex = ref(0)
    const activeSceneAnchorId = ref<string | null>(null)
    const sceneElapsedSec = ref(0)
    const sceneDurationSec = ref(60)
    const sceneDurations = ref<number[]>([])
    const activeShowcaseRow = ref<number | null>(null)
    const activeViewModeIndex = ref<0 | 1>(0)

    const preparingElapsedSec = ref(0)
    const skipCountdownSec = ref(ERROR_SKIP_SECONDS)
    const backoffCountdownSec = ref(ALL_FAILED_BACKOFF_SECONDS)
    const errorMessage = ref<string | null>(null)
    const fullscreenWarning = ref<string | null>(null)
    const consecutiveFailures = ref(0)

    const fullscreenHost = ref<HTMLElement | null>(null)
    const isFullscreen = ref(false)
    const isFullscreenSupported = computed(() =>
      typeof document !== 'undefined' && Boolean(document.fullscreenEnabled),
    )

    let boundRouter: Router | null = null
    const pageBridges = new Map<PresentationDashboardId, PresentationPageBridge>()
    let runToken = 0
    let tickTimer: ReturnType<typeof setInterval> | null = null
    let lastTickMs: number | null = null
    let listenersAttached = false
    let focusedSceneElement: HTMLElement | null = null
    let sceneMissingSince: number | null = null
    let pauseAfterPreparing = false
    let preparedBridge: PresentationPageBridge | undefined
    let ignoreFullscreenDrop = false
    let lastShowcaseApplied: { sceneId: string; row: number | null } | null = null
    let lastViewModeApplied: { sceneId: string; mode: 0 | 1 } | null = null

    const isActive = computed(() => status.value !== 'idle')
    const isStageSpotlightActive = computed(() =>
      isActive.value && Boolean(activeSceneAnchorId.value) && (
        status.value === 'playing'
        || status.value === 'paused'
        || status.value === 'transitioning'
      ),
    )

    const activePlaylist = computed<PresentationPlaylistItem[]>(() =>
      settings.value.playlist.filter((item) => item.enabled),
    )

    const totalCycleMinutes = computed(() =>
      activePlaylist.value.reduce((sum, item) => sum + item.durationMinutes, 0),
    )

    const currentPlaylistItem = computed<PresentationPlaylistItem | null>(() =>
      activePlaylist.value[currentDashboardIndex.value] ?? null,
    )

    const currentDashboard = computed(() =>
      currentPlaylistItem.value ? getDashboardDefinition(currentPlaylistItem.value.id) : null,
    )

    const currentScenes = computed<PresentationScene[]>(() =>
      currentDashboard.value?.scenes ?? [],
    )

    const currentScene = computed<PresentationScene | null>(() =>
      currentScenes.value[currentSceneIndex.value] ?? null,
    )

    const sceneRemainingSec = computed(() =>
      Math.max(0, sceneDurationSec.value - sceneElapsedSec.value),
    )

    const sceneProgressPct = computed(() =>
      sceneDurationSec.value > 0
        ? Math.min(100, Math.max(0, (sceneElapsedSec.value / sceneDurationSec.value) * 100))
        : 0,
    )

    const dashboardElapsedSec = computed(() => {
      let elapsed = sceneElapsedSec.value
      for (let i = 0; i < currentSceneIndex.value; i++) {
        elapsed += sceneDurations.value[i] ?? 0
      }
      return elapsed
    })

    const dashboardTotalSec = computed(() =>
      sceneDurations.value.reduce((sum, sec) => sum + sec, 0) || (currentPlaylistItem.value?.durationMinutes ?? 10) * 60,
    )

    const dashboardRemainingSec = computed(() =>
      Math.max(0, dashboardTotalSec.value - dashboardElapsedSec.value),
    )

    const dashboardProgressPct = computed(() =>
      dashboardTotalSec.value > 0
        ? Math.min(100, Math.max(0, (dashboardElapsedSec.value / dashboardTotalSec.value) * 100))
        : 0,
    )

    const activeViewModeLabel = computed(() => {
      const labels = currentScene.value?.dualModeLabels
      if (!labels) return null
      return labels[activeViewModeIndex.value] ?? null
    })

    const activeFilterSummary = computed(() => {
      const id = currentDashboard.value?.id
      if (!id) return null
      return pageBridges.get(id)?.getActiveFilterSummary?.() ?? null
    })

    watch(settings, (next) => {
      saveStoredSettings(next)
    }, { deep: true })

    function bindAppContext(ctx: { hostEl?: HTMLElement | null; router?: Router | null }) {
      if ('hostEl' in ctx) fullscreenHost.value = ctx.hostEl ?? null
      if ('router' in ctx && ctx.router) boundRouter = ctx.router
    }

    function setFullscreenHost(el: HTMLElement | null) {
      fullscreenHost.value = el
    }

    function focusScene(anchorId: string): boolean {
      if (typeof document === 'undefined') return false
      const root = fullscreenHost.value ?? document
      const element = root.querySelector<HTMLElement>(`[data-presentation-scene="${anchorId}"]`)
      if (!element) return false

      if (focusedSceneElement) delete focusedSceneElement.dataset.presentationFocused
      focusedSceneElement = element
      element.dataset.presentationFocused = 'true'
      activeSceneAnchorId.value = anchorId
      if (fullscreenHost.value) fullscreenHost.value.scrollTop = 0
      window.scrollTo({ top: 0, behavior: 'auto' })
      return true
    }

    function clearFocusedScenesFromDom() {
      activeSceneAnchorId.value = null
      if (focusedSceneElement) delete focusedSceneElement.dataset.presentationFocused
      focusedSceneElement = null
      sceneMissingSince = null
    }

    function registerPageBridge(id: PresentationDashboardId, bridge: PresentationPageBridge): () => void {
      pageBridges.set(id, bridge)

      return () => {
        if (pageBridges.get(id) === bridge) {
          pageBridges.delete(id)
        }
      }
    }

    function clearShowcaseOnActivePage() {
      clearFocusedChartExplore()
      cancelFocusedAutoScroll()
      const id = currentDashboard.value?.id
      if (lastShowcaseApplied && id) {
        void pageBridges.get(id)?.runShowcase?.(lastShowcaseApplied.sceneId, null)
      }
      if (lastViewModeApplied && id && lastViewModeApplied.mode !== 0) {
        void pageBridges.get(id)?.setViewMode?.(lastViewModeApplied.sceneId, 0)
      }
      lastShowcaseApplied = null
      lastViewModeApplied = null
      activeShowcaseRow.value = null
      activeViewModeIndex.value = 0
    }

    async function applyViewModePhase(scene: PresentationScene, mode: 0 | 1, token: number) {
      if (token !== runToken) return
      if (lastViewModeApplied && lastViewModeApplied.sceneId === scene.id && lastViewModeApplied.mode === mode) {
        return
      }
      clearFocusedChartExplore()
      cancelFocusedAutoScroll()
      const bridge = pageBridges.get(scene.dashboardId)
      lastViewModeApplied = { sceneId: scene.id, mode }
      activeViewModeIndex.value = mode
      if (bridge?.setViewMode) {
        await bridge.setViewMode(scene.id, mode)
        if (token !== runToken) return
        await nextTick()
        await waitFrames(2)
        if (token !== runToken) return
        triggerChartsResize()
      }
    }

    async function applyShowcaseStep(scene: PresentationScene, row: number | null, token: number) {
      if (token !== runToken) return
      if (lastShowcaseApplied && lastShowcaseApplied.sceneId === scene.id && lastShowcaseApplied.row === row) {
        return
      }
      const bridge = pageBridges.get(scene.dashboardId)
      lastShowcaseApplied = { sceneId: scene.id, row }
      activeShowcaseRow.value = row
      if (bridge?.runShowcase) {
        await bridge.runShowcase(scene.id, row)
        if (token !== runToken) return
        await nextTick()
        await waitFrames(1)
        triggerChartsResize()
      }
    }

    async function activateScene(sceneIdx: number, token: number, preservePaused = false) {
      if (token !== runToken) return
      const dashboard = currentDashboard.value
      const scene = currentScenes.value[sceneIdx]
      if (!dashboard || !scene) return

      clearShowcaseOnActivePage()
      clearFocusedScenesFromDom()
      status.value = 'transitioning'
      currentSceneIndex.value = sceneIdx
      sceneElapsedSec.value = 0
      sceneDurationSec.value = sceneDurations.value[sceneIdx] ?? scene.defaultSeconds

      const bridge = pageBridges.get(dashboard.id)
      if (scene.sectionId && bridge?.setSection) {
        await bridge.setSection(scene.sectionId)
        if (token !== runToken) return
      }

      await nextTick()
      const deadline = Date.now() + PREPARING_TIMEOUT_SECONDS * 1000
      while (token === runToken && status.value === 'transitioning') {
        if (focusScene(scene.anchorId)) {
          await nextTick()
          if (focusedSceneElement?.isConnected) break
          if (token !== runToken || status.value !== 'transitioning') return
        }
        if (Date.now() >= deadline) {
          enterErrorSkip(`Visual ${scene.label} belum tampil setelah ${PREPARING_TIMEOUT_SECONDS} detik.`)
          return
        }
        await new Promise<void>(resolve => setTimeout(resolve, 100))
      }
      if (token !== runToken || status.value !== 'transitioning') return
      triggerChartsResize()

      if (preservePaused) {
        status.value = 'paused'
        lastTickMs = null
      } else {
        status.value = 'playing'
        pauseReason.value = null
        lastTickMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
        ensureScheduler()
      }
    }

    async function activateDashboard(dashboardIdx: number, startSceneIdx = 0, preservePaused = false) {
      const token = ++runToken
      clearShowcaseOnActivePage()
      clearFocusedScenesFromDom()
      isFilterPanelOpen.value = false
      errorMessage.value = null

      const item = activePlaylist.value[dashboardIdx]
      if (!item) {
        status.value = 'completed'
        stopScheduler()
        return
      }

      const def = getDashboardDefinition(item.id)
      currentDashboardIndex.value = dashboardIdx
      currentSceneIndex.value = startSceneIdx
      sceneDurations.value = scaleSceneDurations(def.scenes, item.durationMinutes * 60)
      sceneDurationSec.value = sceneDurations.value[startSceneIdx] ?? 60
      sceneElapsedSec.value = 0
      preparingElapsedSec.value = 0
      pauseAfterPreparing = preservePaused
      preparedBridge = undefined
      status.value = 'preparing'

      if (boundRouter && boundRouter.currentRoute.value.path !== def.route) {
        try {
          await boundRouter.push(def.route)
        } catch {
          // Ignore redundant navigation errors
        }
      }

      if (token !== runToken) return
      await nextTick()
      if (token !== runToken) return

      lastTickMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
      ensureScheduler()
      await checkPreparingProgress(token, preservePaused)
    }

    async function checkPreparingProgress(token: number, preservePaused = false) {
      if (token !== runToken || status.value !== 'preparing') return
      const def = currentDashboard.value
      if (!def) return

      const bridge = pageBridges.get(def.id)
      if (!bridge) {
        if (preparingElapsedSec.value >= PREPARING_TIMEOUT_SECONDS) {
          enterErrorSkip(`Halaman ${def.label} belum siap untuk presentasi.`)
        }
        return
      }

      if (preparedBridge !== bridge) {
        preparedBridge = bridge
        bridge.applyFilterPreset?.(currentPlaylistItem.value?.filters ?? {})
        await nextTick()
        if (token !== runToken || status.value !== 'preparing') return
      }

      const availability = bridge.getStatus()
      if (availability === 'ready') {
        consecutiveFailures.value = 0
        await activateScene(currentSceneIndex.value, token, preservePaused)
        return
      }

      if (availability === 'empty') {
        consecutiveFailures.value = 0
        clearFocusedScenesFromDom()
        sceneDurations.value = [EMPTY_DWELL_SECONDS]
        sceneDurationSec.value = EMPTY_DWELL_SECONDS
        sceneElapsedSec.value = 0
        status.value = preservePaused ? 'paused' : 'playing'
        return
      }

      if (availability === 'error') {
        enterErrorSkip(bridge.getErrorMessage?.() || `Data ${def.label} gagal dimuat dari sumber aktif.`)
        return
      }

      if (preparingElapsedSec.value >= PREPARING_TIMEOUT_SECONDS) {
        enterErrorSkip(`Pemuatan ${def.label} melebihi batas waktu ${PREPARING_TIMEOUT_SECONDS} detik.`)
      }
    }

    function enterErrorSkip(message: string) {
      clearFocusedScenesFromDom()
      consecutiveFailures.value += 1
      errorMessage.value = message

      if (consecutiveFailures.value >= activePlaylist.value.length) {
        status.value = 'all-failed'
        backoffCountdownSec.value = ALL_FAILED_BACKOFF_SECONDS
        return
      }

      status.value = 'error-skip'
      skipCountdownSec.value = ERROR_SKIP_SECONDS
    }

    async function advanceToNextDashboard(preservePaused = false) {
      const total = activePlaylist.value.length
      if (total === 0) {
        await stopPresentation()
        return
      }

      const nextIdx = currentDashboardIndex.value + 1
      if (nextIdx < total) {
        await activateDashboard(nextIdx, 0, preservePaused)
        return
      }

      if (settings.value.loop) {
        await activateDashboard(0, 0, preservePaused)
      } else {
        clearShowcaseOnActivePage()
        clearFocusedScenesFromDom()
        status.value = 'completed'
        stopScheduler()
      }
    }

    async function jumpToScene(sceneIdx: number) {
      if (!isActive.value) return
      const scenes = currentScenes.value
      if (sceneIdx < 0 || sceneIdx >= scenes.length) return
      const wasPaused = status.value === 'paused'
      const token = ++runToken
      await activateScene(sceneIdx, token, wasPaused)
    }

    async function goNextScene() {
      if (!isActive.value) return
      const wasPaused = status.value === 'paused'
      const nextIdx = currentSceneIndex.value + 1
      if (nextIdx < currentScenes.value.length) {
        const token = ++runToken
        await activateScene(nextIdx, token, wasPaused)
      } else {
        await advanceToNextDashboard(wasPaused)
      }
    }

    async function goPrevScene() {
      if (!isActive.value) return
      const wasPaused = status.value === 'paused'
      if (currentSceneIndex.value > 0) {
        const token = ++runToken
        await activateScene(currentSceneIndex.value - 1, token, wasPaused)
        return
      }
      if (activePlaylist.value.length <= 1) {
        const lastIdx = Math.max(0, currentScenes.value.length - 1)
        const token = ++runToken
        await activateScene(lastIdx, token, wasPaused)
        return
      }
      const prevDash = currentDashboardIndex.value > 0
        ? currentDashboardIndex.value - 1
        : settings.value.loop ? activePlaylist.value.length - 1 : 0
      const def = getDashboardDefinition(activePlaylist.value[prevDash]!.id)
      await activateDashboard(prevDash, Math.max(0, def.scenes.length - 1), wasPaused)
    }

    async function goPrevDashboard() {
      if (!isActive.value || activePlaylist.value.length === 0) return
      const wasPaused = status.value === 'paused'
      const prevIdx = currentDashboardIndex.value > 0
        ? currentDashboardIndex.value - 1
        : settings.value.loop ? activePlaylist.value.length - 1 : 0
      await activateDashboard(prevIdx, 0, wasPaused)
    }

    async function goNextDashboard() {
      if (!isActive.value || activePlaylist.value.length === 0) return
      const wasPaused = status.value === 'paused'
      const nextIdx = (currentDashboardIndex.value + 1) % activePlaylist.value.length
      if (nextIdx === 0 && !settings.value.loop && currentDashboardIndex.value === activePlaylist.value.length - 1) {
        clearShowcaseOnActivePage()
        clearFocusedScenesFromDom()
        status.value = 'completed'
        stopScheduler()
        return
      }
      await activateDashboard(nextIdx, 0, wasPaused)
    }

    async function retryCurrentDashboard() {
      if (!isActive.value) return
      const def = currentDashboard.value
      if (!def) return
      consecutiveFailures.value = 0
      const bridge = pageBridges.get(def.id)
      if (bridge?.retryLoad) {
        void bridge.retryLoad()
      }
      await activateDashboard(currentDashboardIndex.value, 0, false)
    }

    function handleTick() {
      if (!isActive.value) return
      if (typeof document !== 'undefined' && document.hidden) {
        lastTickMs = null
        return
      }

      const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
      const deltaSec = lastTickMs === null ? 0 : Math.min(1, Math.max(0, (now - lastTickMs) / 1000))
      lastTickMs = now
      const token = runToken

      if (status.value === 'preparing') {
        preparingElapsedSec.value += deltaSec
        void checkPreparingProgress(token, pauseAfterPreparing)
        return
      }

      if (status.value === 'error-skip') {
        skipCountdownSec.value = Math.max(0, skipCountdownSec.value - deltaSec)
        if (skipCountdownSec.value <= 0) {
          void advanceToNextDashboard(false)
        }
        return
      }

      if (status.value === 'all-failed') {
        backoffCountdownSec.value = Math.max(0, backoffCountdownSec.value - deltaSec)
        if (backoffCountdownSec.value <= 0) {
          consecutiveFailures.value = 0
          void activateDashboard(0, 0, false)
        }
        return
      }

      const anchorId = activeSceneAnchorId.value
      if (anchorId && !focusedSceneElement?.isConnected) {
        if (focusScene(anchorId)) {
          sceneMissingSince = null
          triggerChartsResize()
        } else if (status.value === 'playing') {
          sceneMissingSince ??= now
          if (now - sceneMissingSince >= PREPARING_TIMEOUT_SECONDS * 1000) {
            enterErrorSkip(`Visual ${currentScene.value?.label ?? currentDashboard.value?.label} belum tampil kembali.`)
          }
        }
        return
      }
      if (status.value !== 'playing') return

      const def = currentDashboard.value
      if (def) {
        const bridge = pageBridges.get(def.id)
        if (bridge && bridge.getStatus() === 'error') {
          enterErrorSkip(bridge.getErrorMessage?.() || `Data ${def.label} gagal dimuat.`)
          return
        }
      }

      sceneElapsedSec.value = Math.min(sceneDurationSec.value, sceneElapsedSec.value + deltaSec)
      const scene = currentScene.value
      if (scene) {
        const hasDual = Boolean(scene.dualMode && settings.value.autoExploreCharts)
        const modePhase = computeDualModePhase(
          sceneElapsedSec.value,
          sceneDurationSec.value,
          scene.dualMode,
          settings.value.autoExploreCharts,
        )
        if (hasDual) {
          void applyViewModePhase(scene, modePhase, token)
        }

        const phaseDuration = hasDual ? sceneDurationSec.value * 0.5 : sceneDurationSec.value
        const phaseElapsed = hasDual && modePhase === 1
          ? Math.max(0, sceneElapsedSec.value - phaseDuration)
          : sceneElapsedSec.value

        const allowShowcaseInPhase = !(scene.id === 'O7' && modePhase === 1)
        const afterDetails = scene.showcaseRows && allowShowcaseInPhase && settings.value.autoShowcaseDetails
          && settings.value.autoExploreCharts && scene.id !== 'O6'
        const fullDetailTime = ['O7', 'FS3', 'FS5', 'FC2', 'FC5', 'FP2'].includes(scene.id)
        const detailDuration = afterDetails && !fullDetailTime ? phaseDuration * 0.6 : phaseDuration
        if (scene.showcaseRows) {
          // For dual-mode detail scenes (e.g. O6 Komoditas/Fase), run Top-3 within each phase;
          // for O7 (Projects -> Cost Elements), run Top-3 drawer during Phase 0 (Projects) only.
          const step = allowShowcaseInPhase
            ? computeShowcaseStep(
                phaseElapsed,
                detailDuration,
                scene.showcaseRows,
                settings.value.autoShowcaseDetails,
              )
            : null
          void applyShowcaseStep(scene, step, token)
        }

        // Universal Auto-Explore Hover & Tooltip Tour across active ECharts (per mode phase)
        updateFocusedChartExplore(
          activeSceneAnchorId.value,
          phaseElapsed,
          phaseDuration,
          settings.value.autoExploreCharts && activeShowcaseRow.value === null,
        )

        const showingProject = scene.id === 'O7' && activeShowcaseRow.value !== null
        const projectTabStep = showingProject
          ? computeShowcaseStep(phaseElapsed, detailDuration, 9, true)
          : null
        const scrollSceneKey = `${currentDashboardIndex.value}:${scene.id}:${modePhase}:${projectTabStep ?? activeShowcaseRow.value ?? 'rows'}`
        const scrollDuringDetail = showingProject || ['FS3', 'FC4', 'FC5', 'FP2', 'FP5', 'FP6'].includes(scene.id)
        const updateRows = () => {
          if (token !== runToken || status.value !== 'playing') return
          if (projectTabStep !== null) {
            const tab = document.querySelector<HTMLButtonElement>(
              `[data-presentation-focused="true"] [data-presentation-wbs-tab="${projectTabStep % 3}"]`,
            )
            if (tab && tab.getAttribute('aria-pressed') !== 'true') {
              tab.click()
              const viewport = tab.closest<HTMLElement>('[data-presentation-rows]')
              if (viewport) viewport.scrollTop += tab.getBoundingClientRect().top - viewport.getBoundingClientRect().top - 8
              return
            }
          }
          updateFocusedOverflowAutoScroll(
            scrollSceneKey,
            activeSceneAnchorId.value,
            phaseElapsed,
            settings.value.autoExploreCharts && (scrollDuringDetail || activeShowcaseRow.value === null),
            showingProject ? 0 : afterDetails && !scrollDuringDetail ? detailDuration : hasDual ? 4 : 5,
          )
        }
        void nextTick(updateRows)
      }

      if (settings.value.autoNavigate && sceneElapsedSec.value >= sceneDurationSec.value) {
        const nextIdx = currentSceneIndex.value + 1
        if (nextIdx < currentScenes.value.length) {
          const nextToken = ++runToken
          void activateScene(nextIdx, nextToken, false)
        } else {
          void advanceToNextDashboard(false)
        }
      }
    }

    function ensureScheduler() {
      if (tickTimer !== null) return
      lastTickMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
      tickTimer = setInterval(handleTick, 250)
    }

    function stopScheduler() {
      if (tickTimer !== null) {
        clearInterval(tickTimer)
        tickTimer = null
      }
      lastTickMs = null
    }

    function onFullscreenChange() {
      const activeEl = typeof document !== 'undefined' ? document.fullscreenElement : null
      const nowFull = Boolean(activeEl)
      const wasFull = isFullscreen.value
      isFullscreen.value = nowFull

      if (wasFull && !nowFull && isActive.value && !ignoreFullscreenDrop) {
        if (status.value === 'playing' || status.value === 'preparing' || status.value === 'transitioning') {
          pausePresentation('fullscreen-exit')
        }
      }
      triggerChartsResize()
    }

    function onManualInteraction(event: Event) {
      if (status.value !== 'playing') return
      const target = event.target as Element | null
      if (!event.isTrusted || !target?.closest || target.closest('[data-presentation-ui]')) return
      const scene = target.closest('[data-presentation-focused="true"]')
      if (!scene) return
      if (event.type === 'click') {
        if (!target.closest('button, a, input, select, textarea, summary, canvas, x-vue-echarts, [role="button"]')) return
      } else if (!target.closest('[data-presentation-chart-rows], .finance-estate-viewport')) {
        let viewport: Element | null = target
        while (viewport && scene.contains(viewport)) {
          const { overflowY, overflowX } = window.getComputedStyle(viewport)
          if ((viewport.scrollHeight > viewport.clientHeight && /^(auto|scroll)$/.test(overflowY))
            || (viewport.scrollWidth > viewport.clientWidth && /^(auto|scroll)$/.test(overflowX))) break
          if (viewport === scene) return
          viewport = viewport.parentElement
        }
      }
      pausePresentation('manual')
    }

    function onKeydown(event: KeyboardEvent) {
      if (!isActive.value) return
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return
      }

      if (event.code === 'Space') {
        event.preventDefault()
        togglePause()
      } else if (event.code === 'ArrowRight') {
        event.preventDefault()
        if (event.shiftKey) void goNextDashboard()
        else void goNextScene()
      } else if (event.code === 'ArrowLeft') {
        event.preventDefault()
        if (event.shiftKey) void goPrevDashboard()
        else void goPrevScene()
      } else if (event.code === 'KeyF') {
        event.preventDefault()
        toggleFilterPanel()
      } else if (event.code === 'Escape') {
        if (isFilterPanelOpen.value) {
          isFilterPanelOpen.value = false
        } else if (status.value === 'playing') {
          pausePresentation('fullscreen-exit')
        }
      }
    }

    function onVisibilityChange() {
      if (typeof document !== 'undefined' && document.hidden) {
        lastTickMs = null
      } else if (status.value === 'playing') {
        lastTickMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
      }
    }

    function onPointerMoveOnChart(event: Event) {
      if (status.value !== 'playing') return
      const target = event.target as HTMLElement | null
      if (target?.closest?.('.echarts-host, x-vue-echarts')) {
        markChartUserHover(3500)
      }
    }

    function attachGlobalListeners() {
      if (listenersAttached || typeof window === 'undefined') return
      window.addEventListener('wheel', onManualInteraction, { passive: true })
      window.addEventListener('touchmove', onManualInteraction, { passive: true })
      window.addEventListener('click', onManualInteraction, true)
      window.addEventListener('pointermove', onPointerMoveOnChart, { passive: true })
      window.addEventListener('keydown', onKeydown)
      document.addEventListener('fullscreenchange', onFullscreenChange)
      document.addEventListener('visibilitychange', onVisibilityChange)
      listenersAttached = true
    }

    function detachGlobalListeners() {
      if (!listenersAttached || typeof window === 'undefined') return
      window.removeEventListener('wheel', onManualInteraction)
      window.removeEventListener('touchmove', onManualInteraction)
      window.removeEventListener('click', onManualInteraction, true)
      window.removeEventListener('pointermove', onPointerMoveOnChart)
      window.removeEventListener('keydown', onKeydown)
      document.removeEventListener('fullscreenchange', onFullscreenChange)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      listenersAttached = false
    }

    async function requestHostFullscreen() {
      if (typeof document === 'undefined' || !fullscreenHost.value) return
      if (document.fullscreenElement) {
        isFullscreen.value = true
        return
      }
      if (!document.fullscreenEnabled || typeof fullscreenHost.value.requestFullscreen !== 'function') {
        fullscreenWarning.value = 'Fullscreen tidak didukung browser — berjalan dalam TV Mode jendela penuh.'
        return
      }
      try {
        await fullscreenHost.value.requestFullscreen()
        isFullscreen.value = true
      } catch {
        fullscreenWarning.value = 'Fullscreen ditolak browser — berjalan dalam TV Mode jendela penuh.'
      }
    }

    async function exitHostFullscreen() {
      if (typeof document === 'undefined' || !document.fullscreenElement) {
        isFullscreen.value = false
        return
      }
      try {
        ignoreFullscreenDrop = true
        await document.exitFullscreen()
      } catch {
        // Ignore exit error
      } finally {
        isFullscreen.value = false
        ignoreFullscreenDrop = false
      }
    }

    async function startPresentation() {
      if (activePlaylist.value.length === 0) return
      isSetupOpen.value = false
      fullscreenWarning.value = null
      consecutiveFailures.value = 0

      attachGlobalListeners()
      await requestHostFullscreen()
      await activateDashboard(0, 0, false)
    }

    function pausePresentation(reason: 'manual' | 'filter' | 'fullscreen-exit' | 'button' = 'button') {
      if (!isActive.value) return
      clearFocusedChartExplore()
      cancelFocusedAutoScroll()
      if (status.value === 'playing' || status.value === 'preparing' || status.value === 'transitioning') {
        status.value = 'paused'
        pauseReason.value = reason
        lastTickMs = null
      }
    }

    function resumePresentation() {
      if (!isActive.value) return
      isFilterPanelOpen.value = false
      if (status.value === 'paused') {
        status.value = 'playing'
        pauseReason.value = null
        lastTickMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
        ensureScheduler()
        if (!activeSceneAnchorId.value && currentScene.value) {
          const token = ++runToken
          void activateScene(currentSceneIndex.value, token, false)
        }
      }
    }

    function togglePause() {
      if (!isActive.value) return
      if (status.value === 'paused') resumePresentation()
      else if (status.value === 'playing' || status.value === 'preparing' || status.value === 'transitioning') {
        pausePresentation('button')
      }
    }

    function toggleFilterPanel() {
      if (!isActive.value) return
      const next = !isFilterPanelOpen.value
      isFilterPanelOpen.value = next
      if (next) {
        if (status.value === 'playing' || status.value === 'transitioning') {
          pausePresentation('filter')
        }
      }
    }

    async function toggleFullscreenMode() {
      if (typeof document === 'undefined') return
      if (document.fullscreenElement) {
        await exitHostFullscreen()
      } else {
        await requestHostFullscreen()
      }
      triggerChartsResize()
    }

    async function stopPresentation() {
      runToken++
      clearShowcaseOnActivePage()
      clearFocusedScenesFromDom()
      stopScheduler()
      detachGlobalListeners()
      isFilterPanelOpen.value = false
      errorMessage.value = null
      fullscreenWarning.value = null
      pauseReason.value = null
      consecutiveFailures.value = 0
      status.value = 'idle'

      await exitHostFullscreen()
      await nextTick()
      triggerChartsResize()
    }

    function openSetup() {
      isSetupOpen.value = true
    }

    function closeSetup() {
      isSetupOpen.value = false
    }

    function movePlaylistItem(index: number, direction: -1 | 1) {
      const target = index + direction
      if (target < 0 || target >= settings.value.playlist.length) return
      const copy = [...settings.value.playlist]
      const [item] = copy.splice(index, 1)
      copy.splice(target, 0, item!)
      settings.value.playlist = copy
    }

    function resetSettingsToDefault() {
      settings.value = buildDefaultSettings()
    }

    return {
      settings,
      isSetupOpen,
      isFilterPanelOpen,
      status,
      pauseReason,
      isActive,
      isStageSpotlightActive,
      activeSceneAnchorId,
      isFullscreen,
      isFullscreenSupported,
      fullscreenWarning,
      activePlaylist,
      totalCycleMinutes,
      currentDashboardIndex,
      currentSceneIndex,
      currentPlaylistItem,
      currentDashboard,
      currentScenes,
      currentScene,
      sceneElapsedSec,
      sceneDurationSec,
      sceneRemainingSec,
      sceneProgressPct,
      dashboardRemainingSec,
      dashboardProgressPct,
      activeShowcaseRow,
      activeViewModeIndex,
      activeViewModeLabel,
      activeFilterSummary,
      errorMessage,
      skipCountdownSec,
      backoffCountdownSec,
      bindAppContext,
      setFullscreenHost,
      registerPageBridge,
      openSetup,
      closeSetup,
      startPresentation,
      pausePresentation,
      resumePresentation,
      togglePause,
      toggleFilterPanel,
      toggleFullscreenMode,
      stopPresentation,
      jumpToScene,
      goPrevScene,
      goNextScene,
      goPrevDashboard,
      goNextDashboard,
      retryCurrentDashboard,
      movePlaylistItem,
      resetSettingsToDefault,
    }
  })!
}

const usePresentationStore = createAppScopedStore(createPresentationStore)

export function usePresentationMode() {
  return usePresentationStore()
}
