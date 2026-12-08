import type { RainfallEstateOverview } from '../../shared/rainfall/calculator'
import { formatRainfallInt, formatRainfallNumber } from './rainfallPresentation.ts'

const htmlEntities: Record<string, string> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => htmlEntities[char]!)
}

function icon(path: string, className = ''): string {
  return `<svg class="size-4 shrink-0 ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`
}

function metric(label: string, value: string, symbol: string): string {
  return `<div class="flex min-w-0 items-center gap-1.5 px-1.5 first:pl-0 last:pr-0">
    ${symbol}<div><div class="text-[9px] text-slate-600">${label}</div><strong class="text-[11px]">${value}</strong></div>
  </div>`
}

function intensity(value: number | null): string {
  return value === null ? '—' : `${formatRainfallNumber(value)} mm/HH`
}

export function formatRainfallQuadrantTooltip(
  estate: RainfallEstateOverview,
  condition: string,
  conditionColor: string,
): string {
  const peakYearIntensity = Math.max(...estate.history.map((year) =>
    year.monthsReported > 0 ? year.intensityMmPerDay ?? -Infinity : -Infinity,
  ))
  const history = estate.history.map((year) => {
    const highlighted = year.monthsReported > 0 && year.intensityMmPerDay === peakYearIntensity
    const details = year.monthsReported > 0
      ? `<span>${formatRainfallInt(year.totalRainfallMm)} mm | ${formatRainfallNumber(year.totalRainyDays)} HH</span>
         <strong class="rounded-md px-1.5 py-0.5 text-center ${highlighted ? 'bg-green-800 text-white' : 'bg-green-100 text-green-950'}">${intensity(year.intensityMmPerDay)}</strong>`
      : '<span class="col-span-2 text-slate-500">Tanpa observasi bulanan</span>'
    return `<li class="relative grid grid-cols-[auto_1fr_auto] items-center gap-x-1.5 rounded-lg border border-slate-100 bg-slate-50 px-1.5 py-0.5 before:absolute before:-left-[11px] before:top-1/2 before:size-1.5 before:-translate-y-1/2 before:rounded-full before:bg-green-700 before:content-['']">
      <span><strong>${year.year}</strong> <span class="text-slate-600">(${year.monthsReported} bln)</span></span>${details}
    </li>`
  }).join('')

  return `<div class="w-[320px] max-w-[calc(100vw-48px)] text-[10px] leading-tight text-slate-900 tabular-nums">
    <div class="flex items-center gap-2">
      <span class="grid size-7 shrink-0 place-items-center rounded-lg bg-green-50 text-green-800">${icon('M2 19l7-11 4 6 3-4 6 9H2zm5-8 2 2 2-2')}</span>
      <div class="min-w-0 break-words">
        <strong class="text-[13px]">${escapeHtml(estate.estateName)}</strong>
        <span class="ml-1 rounded-full bg-slate-100 px-1.5 text-[9px] text-slate-700">${escapeHtml(estate.estateCode)}</span>
        <div class="mt-0.5 font-bold" style="color:${conditionColor}">${escapeHtml(condition)}</div>
      </div>
    </div>
    <div class="my-1.5 grid grid-cols-[1fr_1fr_1.16fr] divide-x divide-slate-200 border-b border-slate-200 pb-1.5">
      ${metric('CH / tahun', `${formatRainfallNumber(estate.totalRainfallMm)} mm`, icon('M5 14h14a3 3 0 0 0 0-6h-2a5 5 0 0 0-10 1H5a2.5 2.5 0 0 0 0 5zm2 3-1 3m6-3-1 3m6-3-1 3', 'text-teal-700'))}
      ${metric('HH / tahun', `${formatRainfallNumber(estate.totalRainyDays)} HH`, icon('M4 5h16v15H4zM8 3v4m8-4v4M4 10h16', 'text-emerald-700'))}
      ${metric('Intensitas', intensity(estate.intensityMmPerDay), icon('M12 3l9 5-9 5-9-5 9-5zm-9 9 9 5 9-5M3 16l9 5 9-5', 'text-slate-600'))}
    </div>
    <ol class="ml-1 grid gap-0.5 border-l border-emerald-200 pl-2">${history}</ol>
    <div class="mt-1.5 flex items-start gap-1 border-t border-slate-200 pt-1.5 text-[9px] text-slate-600">
      ${icon('M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zm0-11v5m0-8h.01', 'mt-px size-3')}
      <span>Intensitas = total CH valid / total HH valid. Warna dan ukuran bubble mengikuti skala relatif kebun pada filter aktif.</span>
    </div>
  </div>`
}
