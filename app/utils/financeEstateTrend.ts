import type { ContributionMode } from './financeContributionDonut.ts'

export function estateVariancePercent(real: number | null, rkap: number | null): number | null {
  // A non-positive budget has no meaningful percentage comparison for these displays.
  if (real === null || rkap === null || !Number.isFinite(real) || !Number.isFinite(rkap) || rkap <= 0) return null
  return (real - rkap) / rkap * 100
}

export function estateVarianceFavorability(
  real: number | null, rkap: number | null, mode: ContributionMode,
): 'favorable' | 'unfavorable' | 'neutral' | 'unavailable' {
  if (estateVariancePercent(real, rkap) === null) return 'unavailable'
  const difference = real! - rkap!
  if (difference === 0) return 'neutral'
  return (mode === 'profit' ? difference > 0 : difference < 0) ? 'favorable' : 'unfavorable'
}

export function formatSignedVariancePercent(value: number | null): string {
  if (value === null) return '—'
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`
}
