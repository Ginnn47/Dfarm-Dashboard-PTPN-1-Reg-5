import type { FinanceCommodity } from '../../shared/api/finance.ts'

const OCEAN_EARTHY_GLOW = [
  '#B9E9EB', '#6A994E', '#A7C957', '#F2E8CF', '#BC4749', '#DB504A', '#FF6F59',
] as const

const COMMODITY_COLORS: Record<FinanceCommodity, string> = {
  karet: OCEAN_EARTHY_GLOW[0], teh: OCEAN_EARTHY_GLOW[1], arabika: OCEAN_EARTHY_GLOW[2],
  robusta: OCEAN_EARTHY_GLOW[4], edelweis: OCEAN_EARTHY_GLOW[5], bulk: OCEAN_EARTHY_GLOW[6],
}

export function financeCommodityColor(commodity: FinanceCommodity | string | undefined): string {
  return COMMODITY_COLORS[commodity as FinanceCommodity] ?? OCEAN_EARTHY_GLOW[3]
}
