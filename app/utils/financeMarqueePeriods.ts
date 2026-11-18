import type { FinanceEstateFinancialStripItem } from '../../shared/api/finance.ts'

/** Cash Cost follows the active filter; operating profit uses audited July YTD. */
export function combineFinanceMarqueePeriods(
  current: FinanceEstateFinancialStripItem[] | null,
  july: FinanceEstateFinancialStripItem[] | null,
): FinanceEstateFinancialStripItem[] | null {
  if (!current) return null
  const julyByEstate = new Map((july ?? []).map((item) => [`${item.estateCode}|${item.commodities.join(',')}`, item]))
  return current.map((item) => ({
    ...item,
    operatingProfit: julyByEstate.get(`${item.estateCode}|${item.commodities.join(',')}`)?.operatingProfit
      ?? { real: null, rkap: null, variance: null, achievementPercent: null, status: 'unavailable' },
  }))
}
