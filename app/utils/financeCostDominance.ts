export function splitCostItemsByContribution<T extends { real: number | null; code: string }>(items: T[], subtotal: number | null | undefined) {
  const treemapItems: T[] = []
  const smallContributionItems: T[] = []
  for (const item of items) {
    if (item.real === null || !Number.isFinite(item.real) || item.real <= 0) continue
    if (typeof subtotal === 'number' && Number.isFinite(subtotal) && subtotal > 0 && item.real / subtotal * 100 < 3) {
      smallContributionItems.push(item)
    } else {
      treemapItems.push(item)
    }
  }
  return { treemapItems, smallContributionItems }
}
