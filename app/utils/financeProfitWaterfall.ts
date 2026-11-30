import type { FinanceProfitLossWaterfallStep } from '../../shared/api/finance.ts'

export interface ProfitWaterfallBar {
  step: FinanceProfitLossWaterfallStep
  value: number | null
  base: number | null
  height: number | null
  cumulative: number | null
  before: number | null
  connected: boolean
}

/** Preserve observed movements; reconciliation controls connector confidence. */
export function prepareProfitWaterfall(
  steps: FinanceProfitLossWaterfallStep[], basis: 'real' | 'rkap',
): ProfitWaterfallBar[] {
  const result: ProfitWaterfallBar[] = []
  for (const [index, step] of steps.entries()) {
    const value = step[basis]
    if (value === null || !Number.isFinite(value)) {
      result.push({ step, value: null, base: null, height: null, cumulative: null,
        before: result[index - 1]?.cumulative ?? null, connected: false })
      continue
    }
    const isMovement = step.type === 'deduction' || step.type === 'adjustment'
    if (!isMovement) {
      result.push({ step, value, base: Math.min(0, value), height: Math.abs(value), cumulative: value,
        before: step.type === 'start' ? 0 : result[index - 1]?.cumulative ?? null, connected: false })
      continue
    }
    const prior = result[index - 1]?.cumulative ?? null
    const verified = step[`${basis}Status`] === 'complete' && step[`${basis}Reconciliation`] === 'verified'
    if (prior === null || !verified) {
      result.push({ step, value, base: null, height: null, cumulative: null,
        before: step.id === 'depreciation' ? null : prior, connected: false })
      continue
    }
    const after = prior + value
    result.push({ step, value, base: Math.min(prior, after), height: Math.abs(value), cumulative: after,
      before: prior, connected: verified })
  }
  return result
}

export interface ProfitWaterfallDetail {
  formula: string
  substitution: string | null
  result: number | null
  before: number | null
  after: number | null
}

/** Presentation-only explanation: never infer missing accounting operands. */
export function describeProfitWaterfallStage(
  bars: ProfitWaterfallBar[], selected: ProfitWaterfallBar | null,
  basis: 'real' | 'rkap', format: (value: number | null) => string,
): ProfitWaterfallDetail {
  const unavailable: ProfitWaterfallDetail = {
    formula: 'Nilai akun sesuai laporan EVA', substitution: 'Perhitungan belum direkonsiliasi',
    result: null, before: null, after: null,
  }
  if (!selected || selected.value === null) return unavailable
  const { step, value } = selected
  if (step.type === 'start') return {
    formula: 'Nilai awal sesuai akun EVA', substitution: null, result: value,
    before: step[`${basis}Status`] === 'complete' ? 0 : null,
    after: step[`${basis}Status`] === 'complete' ? value : null,
  }
  if (step.id === 'depreciation') {
    const source = step[`${basis}SourceValue`]
    return { formula: 'Dampak penyusutan = pengurang laba',
      substitution: source === undefined || source === null ? null : `Beban sumber ${format(source)} → dampak ${format(value)}`,
      result: value, before: null, after: null }
  }
  if (step[`${basis}Reconciliation`] !== 'verified') return unavailable

  const sourcedTerms = (ids: string[]): number[] | null => {
    const values = ids.map((id) => bars.find((bar) => bar.step.id === id)?.value)
    if (values.some((item) => item === null || item === undefined || !Number.isFinite(item))) return null
    return values as number[]
  }
  const formulaFor = (ids: string[]): ProfitWaterfallDetail | null => {
    const terms = ids.map((id) => bars.find((bar) => bar.step.id === id)?.step)
    if (terms.some((term) => !term)) return null
    const values = sourcedTerms(ids)
    if (!values) return null
    const append = (render: (index: number) => string) => terms.slice(1).map((_, index) =>
      `${values[index + 1]! < 0 ? ' − ' : ' + '}${render(index + 1)}`).join('')
    return {
      formula: `${step.label} = ${terms[0]!.label}${append((index) => terms[index]!.label)}`,
      substitution: `= ${format(values[0]!)}${append((index) => format(Math.abs(values[index]!)))}`,
      result: value,
      before: selected.before,
      after: value,
    }
  }

  if (step.formulaTermIds?.length) return formulaFor(step.formulaTermIds) ?? unavailable
  if (selected.connected && selected.before !== null && selected.cumulative !== null) {
    const sign = value < 0 ? ' − ' : ' + '
    return {
      formula: `Saldo sebelumnya${sign}${step.label} = Saldo sesudah`,
      substitution: `= ${format(selected.before)}${sign}${format(Math.abs(value))}`,
      result: selected.cumulative, before: selected.before, after: selected.cumulative,
    }
  }
  if (step.type === 'subtotal' || step.type === 'total') return {
    formula: 'Nilai akun sesuai laporan EVA', substitution: null,
    result: value, before: selected.before, after: value,
  }
  return unavailable
}
