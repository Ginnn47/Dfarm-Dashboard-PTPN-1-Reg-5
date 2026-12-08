import type { RainfallAlertItem, RainfallDailyMonthBucket, RainfallEstateSummary } from '../api/rainfall.ts'

export function buildRainfallMonthlyAlerts(summaries: ReadonlyArray<RainfallEstateSummary>): RainfallAlertItem[] {
  const alerts: RainfallAlertItem[] = []
  for (const estate of summaries) {
    if (estate.monthsReported === 0 || estate.reportingStatus === 'blank' || estate.reportingStatus === 'all-zero') continue
    const { estateCode, estateName, year, climateType, totalRainfallMm, bulanKering, monthsReported } = estate
    const scope = { estateCode, estateName, year }
    const coverage = `${monthsReported} bulan teramati`

    const wetReasons: string[] = []
    if (climateType === 'A') wetReasons.push('Iklim tipe A')
    if (totalRainfallMm >= 3500) wetReasons.push(`Total CH ${totalRainfallMm.toLocaleString('id-ID')} mm (≥ 3.500 mm)`)
    if (wetReasons.length) {
      alerts.push({
        ...scope,
        id: `WET|${estateCode}|${year}`,
        severity: 'WET',
        title: 'Curah Hujan Sangat Basah',
        detail: `${wetReasons.join(' · ')}. ${coverage}.`,
        metricValue: totalRainfallMm,
      })
    }

    const dryReasons: string[] = []
    if (bulanKering >= 5) dryReasons.push(`${bulanKering} bulan kering (< 60 mm)`)
    if (climateType === 'E' || climateType === 'F' || climateType === 'G' || climateType === 'H') {
      dryReasons.push(`Iklim tipe ${climateType}`)
    }
    if (dryReasons.length) {
      alerts.push({
        ...scope,
        id: `DRY|${estateCode}|${year}`,
        severity: 'DRY',
        title: 'Risiko Kekeringan',
        detail: `${dryReasons.join(' · ')}. ${coverage}.`,
        metricValue: bulanKering,
      })
    }
  }
  return alerts
}

export function buildRainfallDailyExtremeAlerts(buckets: Readonly<Record<string, RainfallDailyMonthBucket>>): RainfallAlertItem[] {
  const alerts = new Map<string, RainfallAlertItem>()
  for (const { days, estateCode, estateName, year } of Object.values(buckets)) {
    for (const { rainfallMm, dateIso } of days) {
      if (rainfallMm === null || !Number.isFinite(rainfallMm) || rainfallMm <= 150) continue
      const id = `EXTREME|${estateCode}|${dateIso}`
      if ((alerts.get(id)?.metricValue ?? 0) >= rainfallMm) continue
      alerts.set(id, {
        id,
        severity: 'EXTREME',
        estateCode,
        estateName,
        year,
        dateIso,
        title: 'Hujan Ekstrem',
        detail: `${rainfallMm.toLocaleString('id-ID', { maximumFractionDigits: 2 })} mm/hari`,
        metricValue: rainfallMm,
      })
    }
  }
  return [...alerts.values()]
}

const severityOrder = { EXTREME: 0, WET: 1, DRY: 2 } as const

export function sortRainfallDashboardAlerts(alerts: RainfallAlertItem[]): RainfallAlertItem[] {
  return alerts.toSorted((a, b) =>
    severityOrder[a.severity] - severityOrder[b.severity]
    || (b.dateIso ?? '').localeCompare(a.dateIso ?? '')
    || b.year - a.year
    || b.metricValue - a.metricValue
    || a.estateCode.localeCompare(b.estateCode, 'id-ID', { numeric: true }),
  )
}
