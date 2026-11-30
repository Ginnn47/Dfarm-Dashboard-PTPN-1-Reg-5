export interface ProfitComparisonFill {
  value: [number, number, number, number, number, number, number]
}

/** Flat, non-overlapping fills: the area nearest each line uses that line's color. */
export function buildProfitComparisonFills(real: Array<number | null>, rkap: Array<number | null>): ProfitComparisonFill[] {
  const fills: ProfitComparisonFill[] = []
  const add = (x0: number, x1: number, a0: number, a1: number, b0: number, b1: number, color: number) => {
    if (Math.abs(a0 - b0) < 1e-9 && Math.abs(a1 - b1) < 1e-9) return
    fills.push({ value: [x0, x1, a0, a1, b0, b1, color] })
  }
  for (let index = 1; index < Math.min(real.length, rkap.length); index++) {
    const r0 = real[index - 1], r1 = real[index]
    const k0 = rkap[index - 1], k1 = rkap[index]
    if (r0 == null || r1 == null || k0 == null || k1 == null) continue
    const cuts = [0, 1]
    const split = (a: number, b: number) => {
      if (a * b < 0) cuts.push(a / (a - b))
    }
    split(r0, r1)
    split(k0, k1)
    split(r0 - k0, r1 - k1)
    cuts.sort((a, b) => a - b)
    const at = (a: number, b: number, t: number) => a + (b - a) * t
    for (let part = 1; part < cuts.length; part++) {
      const t0 = cuts[part - 1]!, t1 = cuts[part]!
      const x0 = index - 1 + t0, x1 = index - 1 + t1
      const ra = at(r0, r1, t0), rb = at(r0, r1, t1)
      const ka = at(k0, k1, t0), kb = at(k0, k1, t1)
      const rm = (ra + rb) / 2, km = (ka + kb) / 2
      if (rm >= 0 && km >= 0) {
        const realAbove = rm >= km
        add(x0, x1, 0, 0, realAbove ? ka : ra, realAbove ? kb : rb, realAbove ? 1 : 0)
        add(x0, x1, realAbove ? ka : ra, realAbove ? kb : rb,
          realAbove ? ra : ka, realAbove ? rb : kb, realAbove ? 2 : 3)
      } else if (rm <= 0 && km <= 0) {
        const realNearZero = rm >= km
        add(x0, x1, 0, 0, realNearZero ? ra : ka, realNearZero ? rb : kb, realNearZero ? 0 : 1)
        add(x0, x1, realNearZero ? ra : ka, realNearZero ? rb : kb,
          realNearZero ? ka : ra, realNearZero ? kb : rb, realNearZero ? 3 : 2)
      } else {
        add(x0, x1, 0, 0, ra, rb, 0)
        add(x0, x1, 0, 0, ka, kb, 1)
      }
    }
  }
  return fills
}
