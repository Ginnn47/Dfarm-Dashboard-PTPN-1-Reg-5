import test from 'node:test'
import assert from 'node:assert'
import fs from 'node:fs'

test('Financial Ratio Tooltip 1: Component file exists and contains the approved three-block structure', () => {
  const file = fs.readFileSync('app/components/dashboard/finance/FncSummaryFinancialRatio.vue', 'utf8')
  assert.ok(file.includes('<!-- BLOCK A — MAIN RESULT -->'))
  assert.ok(file.includes('<!-- BLOCK B — FORMULA AND CALCULATION -->'))
  assert.ok(file.includes('<!-- BLOCK C — DETAILS AND STATUS DATA -->'))
})

test('Financial Ratio Tooltip 2: Removes financial performance judgments from tooltip', () => {
  const file = fs.readFileSync('app/components/dashboard/finance/FncSummaryFinancialRatio.vue', 'utf8')
  const tooltipSection = file.split('<!-- REDESIGNED TOOLTIP')[1] ?? ''
  assert.ok(!tooltipSection.includes('Di bawah anggaran'))
  assert.ok(!tooltipSection.includes('Melebihi anggaran'))
  assert.ok(!tooltipSection.includes('Memenuhi anggaran'))
  assert.ok(!tooltipSection.includes('statusLabel(item)'))
})

test('Financial Ratio Tooltip 3: Block B contains approved formulas for all three gauges', () => {
  const file = fs.readFileSync('app/components/dashboard/finance/FncSummaryFinancialRatio.vue', 'utf8')
  assert.ok(file.includes('Cash Cost REAL ÷ Cash Cost RKAP × 100%'))
  assert.ok(file.includes('Cash Cost REAL ÷ Penjualan Bersih REAL × 100%'))
  assert.ok(file.includes('Laba Kotor REAL ÷ Penjualan Bersih REAL × 100%'))
  assert.ok(file.includes('Rumus'))
  assert.ok(file.includes('CalculatorIcon'))
})

test('Financial Ratio Tooltip 4: Block C defines required detail rows and Status data with fallback indicator', () => {
  const file = fs.readFileSync('app/components/dashboard/finance/FncSummaryFinancialRatio.vue', 'utf8')
  assert.ok(file.includes('Selisih anggaran'))
  assert.ok(file.includes('Cash Cost REAL'))
  assert.ok(file.includes('Revenue REAL'))
  assert.ok(file.includes('Laba Kotor REAL'))
  assert.ok(file.includes('Status data'))
  assert.ok(file.includes('Latest valid:'))
  assert.ok(file.includes("item.metric.availability?.isFallback ? 'fallback' : null"))
  assert.ok(file.includes("item.metric.availability?.isPartial ? 'cakupan parsial' : null"))
})

test('Financial Ratio Tooltip 5: Formatting utilities handle compact values without trailing zeroes', () => {
  const file = fs.readFileSync('app/components/dashboard/finance/FncSummaryFinancialRatio.vue', 'utf8')
  assert.ok(file.includes('cleanBriefRupiah'))
  assert.ok(file.includes('deltaValueFormatted'))
  assert.ok(file.includes('deltaArrow'))
})

test('Financial Ratio Tooltip 6: Result and delta use one divider and responsive bounded positioning', () => {
  const file = fs.readFileSync('app/components/dashboard/finance/FncSummaryFinancialRatio.vue', 'utf8')
  assert.ok(file.includes('grid-cols-[minmax(0,1fr)_1px_auto]'))
  assert.ok(file.includes('h-12 w-px bg-slate-200'))
  assert.ok(file.includes('w-[min(360px,calc(100vw-2rem))]'))
  assert.ok(file.includes('tooltipPositionClass(index)'))
})
