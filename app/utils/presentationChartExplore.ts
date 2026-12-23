import { getInstanceByDom, type ECharts } from 'echarts/core'

export interface ExploreTarget {
  instance: ECharts
  seriesIndex: number
  dataIndices: number[]
}

let lastApplied: { instance: ECharts; seriesIndex: number; dataIndex: number } | null = null
let userHoverUntilMs = 0

export function markChartUserHover(cooldownMs = 3500) {
  userHoverUntilMs = Date.now() + cooldownMs
}

/**
 * Pick up to maxSteps evenly-spaced indices so long series sweep cleanly
 * left-to-right while <=12-point series (e.g. Jan-Des) visit every single point.
 */
export function selectExploreIndices(validIndices: number[], maxSteps = 12): number[] {
  if (validIndices.length <= maxSteps) return validIndices
  const picked: number[] = []
  const last = validIndices.length - 1
  for (let i = 0; i < maxSteps; i++) {
    const pos = Math.round((i / (maxSteps - 1)) * last)
    const idx = validIndices[pos]!
    if (picked[picked.length - 1] !== idx) picked.push(idx)
  }
  return picked
}

/**
 * Compute which point index (0..pointCount-1) should display its hover tooltip
 * at the current scene elapsed time.
 * Leaves a brief 2.5s clean lead-in and 2.5s clean exit tail without tooltip.
 */
export function computeExploreStepIndex(
  elapsedSeconds: number,
  totalSceneSeconds: number,
  pointCount: number,
): number | null {
  if (pointCount <= 0 || totalSceneSeconds < 6) return null
  const leadIn = Math.min(2.2, totalSceneSeconds * 0.1)
  const tailOut = Math.min(2.0, totalSceneSeconds * 0.1)
  const activeWindow = totalSceneSeconds - leadIn - tailOut
  if (activeWindow <= 0) return null
  if (elapsedSeconds < leadIn || elapsedSeconds >= totalSceneSeconds - tailOut) return null

  const t = elapsedSeconds - leadIn
  const stepDuration = Math.max(1.8, activeWindow / pointCount)
  const step = Math.floor(t / stepDuration) % pointCount
  return Math.max(0, Math.min(pointCount - 1, step))
}

export const AUTO_SCROLL_MAX_SECONDS = 5
export const AUTO_SCROLL_MAX_PX_PER_SEC = 320

/**
 * Compute smooth ease-in-out scroll position (in px) for overflowing tables/lists/charts.
 * Scrolls all the way to maxScrollPx if reachable within 5s, otherwise caps glide at 5s max.
 */
export function computeAutoScrollPosition(
  elapsedSeconds: number,
  maxScrollPx: number,
  startDelaySec = 5,
  maxDurationSec = AUTO_SCROLL_MAX_SECONDS,
): number | null {
  if (maxScrollPx <= 32) return null
  if (elapsedSeconds < startDelaySec) return 0

  const maxReadableDistance = maxDurationSec * AUTO_SCROLL_MAX_PX_PER_SEC
  const targetDistance = Math.min(maxScrollPx, maxReadableDistance)
  const durationSec = Math.min(maxDurationSec, Math.max(1.5, targetDistance / 240))
  const t = elapsedSeconds - startDelaySec
  if (t >= durationSec) return targetDistance

  const progress = Math.max(0, Math.min(1, t / durationSec))
  const eased = 0.5 - 0.5 * Math.cos(Math.PI * progress)
  return Math.round(eased * targetDistance)
}

let activeScrollRaf: number | null = null
let activeScrollKey: string | null = null

export function cancelFocusedAutoScroll() {
  if (activeScrollRaf !== null && typeof window !== 'undefined') {
    window.cancelAnimationFrame(activeScrollRaf)
    activeScrollRaf = null
  }
  activeScrollKey = null
}

export function updateFocusedOverflowAutoScroll(
  sceneKey: string,
  anchorId: string | null,
  elapsedSeconds: number,
  enabled: boolean,
  startDelaySec = 5,
) {
  if (!enabled || !anchorId) {
    cancelFocusedAutoScroll()
    return
  }
  if (elapsedSeconds < startDelaySec || typeof document === 'undefined' || typeof window === 'undefined') return
  const interval = Math.floor((elapsedSeconds - startDelaySec) / (AUTO_SCROLL_MAX_SECONDS + 2))
  const key = sceneKey + ':' + interval
  if (activeScrollKey === key) return
  const stage = document.querySelector<HTMLElement>(
    `[data-presentation-scene="${anchorId}"][data-presentation-focused="true"]`,
  )
  const viewports = Array.from(stage?.querySelectorAll<HTMLElement>('[data-presentation-rows]') ?? [])
  const target = viewports.find(element => element.clientHeight && element.scrollHeight - element.clientHeight - element.scrollTop > 1)
    ?? viewports.find(element => element.clientHeight)
  const chart = stage?.querySelector<HTMLElement>('[data-presentation-chart-rows]')
  if (!stage || (!target?.clientHeight && !chart)) return
  cancelFocusedAutoScroll()
  activeScrollKey = key
  if (chart) {
    chart.querySelector<HTMLButtonElement>('button[data-presentation-next]:enabled')?.click()
    return
  }
  if (!target) return
  const start = target.scrollTop
  const remaining = target.scrollHeight - target.clientHeight - start
  if (remaining <= 1) {
    const next = stage.querySelector<HTMLButtonElement>('button[data-presentation-next]:enabled')
    if (next?.offsetHeight && !target.querySelector('[data-presentation-project-detail]')) {
      next.click()
      target.scrollTop = 0
    }
    return
  }
  const started = performance.now()
  const step = (now: number) => {
    if (activeScrollKey !== key || !target.isConnected || !stage.dataset.presentationFocused) return
    const elapsed = Math.max(0, now - started) / 1000
    const distance = computeAutoScrollPosition(elapsed, remaining, 0) ?? remaining
    target.scrollTop = start + distance
    activeScrollRaf = distance < remaining && elapsed < AUTO_SCROLL_MAX_SECONDS
      ? window.requestAnimationFrame(step)
      : null
  }
  activeScrollRaf = window.requestAnimationFrame(step)
}

function isValidDatum(datum: unknown): boolean {
  if (datum === null || datum === undefined) return false
  if (typeof datum === 'number') return Number.isFinite(datum)
  if (Array.isArray(datum)) return datum.some((v) => typeof v === 'number' && Number.isFinite(v))
  if (typeof datum === 'object') {
    const val = (datum as { value?: unknown }).value
    if (Array.isArray(val)) return val.some((v) => typeof v === 'number' && Number.isFinite(v))
    return val !== null && val !== undefined && (typeof val !== 'number' || Number.isFinite(val))
  }
  return false
}

function findChartTargets(anchorId: string): ExploreTarget[] {
  if (typeof document === 'undefined') return []
  const stage = document.querySelector<HTMLElement>(
    `[data-presentation-scene="${anchorId}"][data-presentation-focused="true"]`,
  )
  if (!stage) return []

  const candidates = Array.from(
    stage.querySelectorAll<HTMLElement>('[_echarts_instance_], .echarts-host'),
  )
  const targets: ExploreTarget[] = []

  for (const el of candidates) {
    if (!el.offsetWidth || !el.offsetHeight || el.closest('[aria-hidden="true"]')) continue
    const instance = getInstanceByDom(el)
    if (!instance || instance.isDisposed()) continue

    const option = instance.getOption() as {
      tooltip?: Array<{ show?: boolean }>
      series?: Array<{ type?: string; name?: string; data?: unknown[] }>
    } | null
    if (!option?.tooltip?.some(tooltip => tooltip.show !== false)) continue
    const seriesList = Array.isArray(option?.series) ? option.series : []
    if (seriesList.length === 0) continue

    // Prefer the main non-gauge, non-shadow series with valid points
    let bestSeriesIdx = -1
    let bestValidIndices: number[] = []
    for (let sIdx = 0; sIdx < seriesList.length; sIdx++) {
      const s = seriesList[sIdx]
      if (!s || s.type === 'gauge' || s.type === 'sunburst' || s.type === 'treemap') continue
      if (!Array.isArray(s.data) || !s.data.length) continue

      const valid: number[] = []
      for (let dIdx = 0; dIdx < s.data.length; dIdx++) {
        if (isValidDatum(s.data[dIdx])) valid.push(dIdx)
      }
      if (!valid.length) continue

      // Prefer a non-shadow bar/line/pie/scatter series (e.g. Realisasi over RKAP shadow)
      const isShadow = typeof s.name === 'string' && /shadow/i.test(s.name)
      if (bestSeriesIdx === -1 || (!isShadow && bestValidIndices.length <= valid.length)) {
        bestSeriesIdx = sIdx
        bestValidIndices = valid
        if (!isShadow) break
      }
    }

    if (bestSeriesIdx !== -1) {
      targets.push({
        instance,
        seriesIndex: bestSeriesIdx,
        dataIndices: selectExploreIndices(bestValidIndices, 12),
      })
    }
  }

  return targets
}

export function clearFocusedChartExplore() {
  if (!lastApplied) return
  const { instance, seriesIndex } = lastApplied
  lastApplied = null
  if (!instance.isDisposed()) {
    try {
      instance.dispatchAction({ type: 'downplay', seriesIndex })
      instance.dispatchAction({ type: 'hideTip' })
    } catch {
      // Ignore disposed or unsupported chart actions
    }
  }
}

export function updateFocusedChartExplore(
  anchorId: string | null,
  elapsedSeconds: number,
  totalSceneSeconds: number,
  enabled: boolean,
) {
  if (!enabled || !anchorId) {
    clearFocusedChartExplore()
    return
  }

  if (Date.now() < userHoverUntilMs) return

  const targets = findChartTargets(anchorId)
  const targetCount = targets.length
  const pointCount = targetCount * Math.max(0, ...targets.map(target => target.dataIndices.length))
  const stepIdx = computeExploreStepIndex(elapsedSeconds, totalSceneSeconds, pointCount)
  if (stepIdx === null) {
    clearFocusedChartExplore()
    return
  }

  const target = targets[stepIdx % targetCount]!
  const pointIndex = Math.floor(stepIdx / targetCount) % target.dataIndices.length
  const dataIndex = target.dataIndices[pointIndex]!
  if (
    lastApplied
    && lastApplied.instance === target.instance
    && lastApplied.seriesIndex === target.seriesIndex
    && lastApplied.dataIndex === dataIndex
  ) {
    return
  }

  if (lastApplied && lastApplied.instance !== target.instance) {
    clearFocusedChartExplore()
  }

  try {
    target.instance.dispatchAction({ type: 'downplay', seriesIndex: target.seriesIndex })
    target.instance.dispatchAction({
      type: 'highlight',
      seriesIndex: target.seriesIndex,
      dataIndex,
    })
    target.instance.dispatchAction({
      type: 'showTip',
      seriesIndex: target.seriesIndex,
      dataIndex,
    })
    lastApplied = { instance: target.instance, seriesIndex: target.seriesIndex, dataIndex }
  } catch {
    clearFocusedChartExplore()
  }
}
