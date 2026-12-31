import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { usePresentationMode } from '../app/composables/usePresentationMode.ts'
import {
  buildDefaultSettings,
  computeDualModePhase,
  computeShowcaseStep,
  formatDurationClock,
  getDashboardDefinition,
  hasCustomFilters,
  MIN_SCENE_SECONDS,
  PRESENTATION_DASHBOARDS,
  sanitizeSettings,
  scaleSceneDurations,
} from '../app/utils/presentationScenes.ts'
import {
  AUTO_SCROLL_MAX_SECONDS,
  computeAutoScrollPosition,
  computeExploreStepIndex,
  selectExploreIndices,
} from '../app/utils/presentationChartExplore.ts'

test('presentation waits for the first KPI and restores its focus after a remount', async () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const fakeWindow = Object.assign(new EventTarget(), {
    requestAnimationFrame: () => 1,
    setTimeout: (callback: () => void) => callback(),
    scrollTo() {},
  })
  const fakeDocument = new EventTarget()
  Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow })
  Object.defineProperty(globalThis, 'document', { configurable: true, value: fakeDocument })
  const mode = usePresentationMode()
  let node: { isConnected: boolean; dataset: Record<string, string> } | null = null
  const nextVisual = { isConnected: true, dataset: {} as Record<string, string> }
  let presetCalls = 0
  const host = {
    querySelector: (selector: string) => selector.includes('prod-kpi') ? node : selector.includes('prod-trend') ? nextVisual : null,
    scrollTop: 0,
  }
  const unregister = mode.registerPageBridge('production', {
    getStatus: () => 'ready',
    applyFilterPreset: () => { presetCalls++ },
  })
  async function waitUntil(condition: () => boolean) {
    const deadline = Date.now() + 2000
    while (!condition() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20))
    assert.equal(condition(), true)
  }
  try {
    mode.settings.value.playlist.forEach(item => { item.enabled = item.id === 'production' })
    mode.settings.value.autoNavigate = true
    mode.settings.value.autoExploreCharts = false
    mode.setFullscreenHost(host as unknown as HTMLElement)
    const starting = mode.startPresentation()
    await waitUntil(() => mode.status.value === 'transitioning')
    await new Promise(resolve => setTimeout(resolve, 125))
    assert.equal(mode.status.value, 'transitioning')
    assert.equal(mode.activeSceneAnchorId.value, null)
    assert.equal(mode.sceneElapsedSec.value, 0)

    const first = { isConnected: true, dataset: {} as Record<string, string> }
    node = first
    await starting
    assert.equal(mode.status.value, 'playing')
    assert.equal(first.dataset.presentationFocused, 'true')
    assert.equal(presetCalls, 1)
    await waitUntil(() => mode.sceneElapsedSec.value > 0)

    first.isConnected = false
    const replacement = { isConnected: true, dataset: {} as Record<string, string> }
    node = replacement
    await waitUntil(() => replacement.dataset.presentationFocused === 'true')
    assert.equal(first.dataset.presentationFocused, undefined)
    mode.sceneDurationSec.value = mode.sceneElapsedSec.value + 0.1
    await waitUntil(() => nextVisual.dataset.presentationFocused === 'true' && mode.status.value === 'playing')
  } finally {
    await mode.stopPresentation()
    unregister()
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow)
    else Reflect.deleteProperty(globalThis, 'window')
    if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument)
    else Reflect.deleteProperty(globalThis, 'document')
  }
})

test('Presentation Scenes 1: All 7 active dashboards have valid routes, 40s visual pacing, and complete sections', () => {
  assert.equal(PRESENTATION_DASHBOARDS.length, 7)
  const leadTrend = getDashboardDefinition('lead-measure').scenes.find(scene => scene.id === 'L1')
  assert.equal(leadTrend?.dualMode, true)
  assert.deepEqual(leadTrend.dualModeLabels, ['Bulanan', 'Harian'])

  const kayu = getDashboardDefinition('kayu')
  assert.equal(kayu.route, '/production/kayu')
  assert.equal(kayu.defaultDurationMinutes, 4)
  assert.equal(kayu.scenes.length, 6)
  assert.equal(kayu.defaultEnabled, true)

  const gulpa = getDashboardDefinition('gulpa')
  assert.equal(gulpa.route, '/production/gulpa')
  assert.equal(gulpa.defaultDurationMinutes, 3)
  assert.equal(gulpa.scenes.length, 4)
  assert.equal(gulpa.defaultEnabled, true)

  for (const dash of PRESENTATION_DASHBOARDS) {
    assert.ok(dash.scenes.every((s) => s.defaultSeconds === 40), `${dash.id} scenes must default to 40s per visual`)
  }

  const finance = getDashboardDefinition('finance')
  assert.equal(finance.defaultDurationMinutes, 11, 'Finance must default to 11 minutes (~40s x 16 scenes)')
  const financeSections = new Set(finance.scenes.map((s) => s.sectionId))
  assert.deepEqual([...financeSections], ['summary', 'cash-cost', 'profit-loss'])

  const onFarm = getDashboardDefinition('on-farm')
  assert.equal(onFarm.defaultDurationMinutes, 5, 'On-Farm must default to 5 minutes (~40s x 8 scenes)')
  assert.equal(onFarm.pilotReady, true)
  assert.equal(onFarm.defaultEnabled, true)
})

test('Presentation Auto-Explore, Dual-Mode Switch, and Max-5s Auto-Scroll behave accurately', () => {
  assert.deepEqual(selectExploreIndices([0, 1, 2, 3, 4], 12), [0, 1, 2, 3, 4])
  const sampled = selectExploreIndices(Array.from({ length: 24 }, (_, i) => i), 12)
  assert.equal(sampled.length, 12)
  assert.equal(sampled[0], 0)
  assert.equal(sampled[sampled.length - 1], 23)

  // 40s scene with 12 points: lead-in -> steps -> clean tail
  assert.equal(computeExploreStepIndex(0, 40, 12), null)
  assert.equal(computeExploreStepIndex(1.5, 40, 12), null)
  assert.equal(computeExploreStepIndex(2.5, 40, 12), 0)
  assert.equal(computeExploreStepIndex(39, 40, 12), null)

  // Dual-mode phase switches cleanly at 50%
  assert.equal(computeDualModePhase(0, 40, true, true), 0)
  assert.equal(computeDualModePhase(19.9, 40, true, true), 0)
  assert.equal(computeDualModePhase(20, 40, true, true), 1)
  assert.equal(computeDualModePhase(35, 40, true, false), 0)

  // Auto-scroll reaches full bottom for moderate overflow and caps cleanly at 5s for huge overflow
  assert.equal(computeAutoScrollPosition(6, 20), null, 'No scroll when overflow <= 32px')
  assert.equal(computeAutoScrollPosition(3, 600, 5), 0, 'Holds at top during start delay')
  assert.equal(computeAutoScrollPosition(5 + AUTO_SCROLL_MAX_SECONDS, 600, 5), 600, 'Reaches full bottom')
  const hugeScrollAt5s = computeAutoScrollPosition(5 + AUTO_SCROLL_MAX_SECONDS, 5000, 5)
  const hugeScrollAt15s = computeAutoScrollPosition(15, 5000, 5)
  assert.equal(hugeScrollAt5s, hugeScrollAt15s, 'Huge overflow stops gliding after 5s cap')
  assert.ok(hugeScrollAt5s !== null && hugeScrollAt5s <= 1600)
})

test('Presentation Scenes 2: scaleSceneDurations preserves total and enforces readable floor', () => {
  const onFarm = getDashboardDefinition('on-farm')

  const scaled10 = scaleSceneDurations(onFarm.scenes, 600)
  assert.equal(scaled10.reduce((a, b) => a + b, 0), 600)

  const scaled5 = scaleSceneDurations(onFarm.scenes, 300)
  assert.equal(scaled5.reduce((a, b) => a + b, 0), 300)
  assert.ok(scaled5.every((sec) => sec >= MIN_SCENE_SECONDS))

  // Extremely small target still obeys minimum readable scene floor
  const scaledTiny = scaleSceneDurations(onFarm.scenes, 30)
  assert.equal(scaledTiny.reduce((a, b) => a + b, 0), onFarm.scenes.length * MIN_SCENE_SECONDS)
  assert.ok(scaledTiny.every((sec) => sec >= MIN_SCENE_SECONDS))
})

test('Presentation Scenes 3: computeShowcaseStep implements orientation -> top 3 rows -> clean close', () => {
  // 100s scene, 3 showcase rows:
  // 0..14.9s => null (orientation)
  // 15..94.9s => 0, 1, 2
  // 95..100s => null (clean close)
  assert.equal(computeShowcaseStep(0, 100, 3, true), null)
  assert.equal(computeShowcaseStep(14.9, 100, 3, true), null)
  assert.equal(computeShowcaseStep(15, 100, 3, true), 0)
  assert.equal(computeShowcaseStep(42, 100, 3, true), 1)
  assert.equal(computeShowcaseStep(70, 100, 3, true), 2)
  assert.equal(computeShowcaseStep(95, 100, 3, true), null)
  assert.equal(computeShowcaseStep(50, 100, 3, false), null, 'Disabled showcase must always return null')
})

test('Presentation Scenes 4: sanitizeSettings guards corrupted storage, clamps durations, and guarantees >=1 enabled', () => {
  const sanitized = sanitizeSettings({
    playlist: [
      { id: 'on-farm', enabled: false, durationMinutes: 999, filters: { commodity: 'Karet', period: 'INVALID' } },
      { id: 'unknown-id', enabled: true, durationMinutes: 5 },
    ],
    autoNavigate: false,
    loop: false,
    autoShowcaseDetails: true,
  })

  assert.equal(sanitized.playlist.length, 7)
  assert.equal(sanitized.playlist.some((item) => item.enabled), true, 'At least one dashboard must remain enabled')
  const onFarmItem = sanitized.playlist.find((item) => item.id === 'on-farm')!
  assert.equal(onFarmItem.durationMinutes, 60, 'Duration must clamp to 60 minutes max')
  assert.equal(onFarmItem.filters.commodity, 'Karet', 'Valid filter option must persist')
  assert.equal(onFarmItem.filters.period, 'AUTO', 'Invalid filter option must fall back to default')
  assert.equal(hasCustomFilters(onFarmItem), true)

  const defaults = buildDefaultSettings()
  assert.equal(hasCustomFilters(defaults.playlist.find((i) => i.id === 'on-farm')!), false)
  assert.equal(formatDurationClock(65), '01:05')
  assert.equal(formatDurationClock(0), '00:00')
})

test('Presentation P1+P2 Integration: All 7 dashboards wire every scene anchor, bridge, and Top-3 showcase', () => {
  const headerContent = fs.readFileSync(path.resolve(process.cwd(), 'app/components/layout/AppHeader.vue'), 'utf-8')
  assert.equal(headerContent.includes('SwitchCameraIcon'), true, 'AppHeader must use SwitchCameraIcon')
  assert.equal(headerContent.includes('openSetup'), true, 'AppHeader button must open presentation setup')

  const shellContent = fs.readFileSync(path.resolve(process.cwd(), 'app/components/layout/AppShell.vue'), 'utf-8')
  assert.equal(shellContent.includes('bindAppContext'), true, 'AppShell must bind persistent fullscreen host and router')
  assert.equal(shellContent.includes('presentation-stage-active'), true, 'AppShell must toggle full-stage spotlight class')
  assert.equal(shellContent.includes('PresentationSetupModal'), true, 'AppShell must mount setup modal inside host')
  assert.equal(shellContent.includes('PresentationToolbar'), true, 'AppShell must mount toolbar inside host')
  assert.equal(shellContent.includes(':fullscreen'), true, 'AppShell must keep fullscreen container scrollable')

  const controllerContent = fs.readFileSync(path.resolve(process.cwd(), 'app/composables/usePresentationMode.ts'), 'utf-8')
  assert.equal(controllerContent.includes('effectScope(true)'), true, 'Controller must run in a detached effectScope')
  assert.equal(controllerContent.includes('boundRouter'), true, 'Controller must use bound router instead of calling useRouter in async callbacks')

  const pageChecks: Array<{ id: 'production' | 'rainfall' | 'finance' | 'on-farm' | 'kayu' | 'gulpa' | 'lead-measure'; anchorFile: string; bridgeFile: string }> = [
    { id: 'production', anchorFile: 'app/pages/production/index.vue', bridgeFile: 'app/pages/production/index.vue' },
    { id: 'rainfall', anchorFile: 'app/pages/production/curah-hujan/index.vue', bridgeFile: 'app/pages/production/curah-hujan/index.vue' },
    { id: 'finance', anchorFile: 'app/components/dashboard/finance/FinanceSectionSetting.vue', bridgeFile: 'app/pages/finance/index.vue' },
    { id: 'on-farm', anchorFile: 'app/pages/investment/on-farm/index.vue', bridgeFile: 'app/pages/investment/on-farm/index.vue' },
    { id: 'kayu', anchorFile: 'app/pages/production/kayu/index.vue', bridgeFile: 'app/pages/production/kayu/index.vue' },
    { id: 'gulpa', anchorFile: 'app/pages/production/gulpa/index.vue', bridgeFile: 'app/pages/production/gulpa/index.vue' },
    { id: 'lead-measure', anchorFile: 'app/pages/production/lead-measure-karet/index.vue', bridgeFile: 'app/pages/production/lead-measure-karet/index.vue' },
  ]

  for (const check of pageChecks) {
    const def = getDashboardDefinition(check.id)
    const anchorSource = fs.readFileSync(path.resolve(process.cwd(), check.anchorFile), 'utf-8')
    const bridgeSource = fs.readFileSync(path.resolve(process.cwd(), check.bridgeFile), 'utf-8')

    assert.equal(
      bridgeSource.includes(`registerPageBridge('${check.id}'`),
      true,
      `${check.bridgeFile} must register PageBridge for ${check.id}`,
    )
    assert.equal(
      bridgeSource.includes('data-presentation-filter-host'),
      true,
      `${check.bridgeFile} must wrap FilterGlobal with data-presentation-filter-host`,
    )
    for (const scene of def.scenes) {
      assert.equal(
        anchorSource.includes(`data-presentation-scene="${scene.anchorId}"`),
        true,
        `${check.anchorFile} must contain anchor ${scene.anchorId}`,
      )
    }
  }

  // Default 6-dashboard playlist sums to 31 minutes (4 + 4 + 11 + 5 + 4 + 3 at ~40s/visual)
  const defaults = buildDefaultSettings()
  const activeDefaults = defaults.playlist.filter((i) => i.enabled)
  assert.deepEqual(activeDefaults.map((i) => i.id), ['production', 'rainfall', 'finance', 'on-farm', 'kayu', 'gulpa'])
  assert.equal(activeDefaults.reduce((acc, i) => acc + i.durationMinutes, 0), 31)

  // ProductionByPlantingYearChart Produktivitas render fix regression check
  const plantingYearChart = fs.readFileSync(
    path.resolve(process.cwd(), 'app/components/dashboard/prod/ProductionByPlantingYearChart.vue'),
    'utf-8',
  )
  assert.equal(plantingYearChart.includes(':key="displayMode"'), true, 'Planting year chart must remount cleanly on mode switch')
  assert.equal(plantingYearChart.includes('{ show: false }'), true, 'Planting year chart must hide legend cleanly instead of passing undefined')
})
