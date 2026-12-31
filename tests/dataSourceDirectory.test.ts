import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  buildSeededDirectoryEntries,
  createDirectoryEntry,
  deleteDirectoryEntry,
  extractSpreadsheetIdFromUrl,
  listDirectoryEntries,
  updateDirectoryEntry,
  validateDirectoryPayload,
  type DirectoryStorage,
} from '../server/utils/dataSourceDirectory.ts'

function createMemoryStorage(): DirectoryStorage {
  const store = new Map<string, unknown>()
  return {
    getItem: (key: string) => store.get(key),
    setItem: (key: string, value: unknown) => {
      store.set(key, structuredClone(value))
    },
  }
}

test('DataSourceDirectory: builds seeded entries from runtime config without leaking tokens', () => {
  const entries = buildSeededDirectoryEntries({
    production2026SpreadsheetId: '14GpZt1aja6McJbrBCkUhFmE5DiXidSmCB-PQZaIQAsw',
    production2026SheetsJson: JSON.stringify([{ sheetName: 'Prod Per TT Karet', range: 'A1:CW530' }]),
    kayu2026SpreadsheetId: '1KayuTestSpreadsheetId1234567890',
    gulpa2026SpreadsheetId: '1GulpaTestSpreadsheetId123456789',
    leadMeasure2026SpreadsheetId: '1RCWByYt9WG8e8H7V4jgAQrx15klQOkXCTMjSZtIu6lM',
  }, {})

  const kayu = entries.find((entry) => entry.id === 'seed-kayu-2026')
  assert.ok(kayu, 'Kayu seed entry must exist')
  assert.equal(kayu.status, 'configured')
  assert.equal(kayu.sheetCount, 15)
  assert.equal(kayu.dashboardRoute, '/production/kayu')
  assert.equal(kayu.dashboardLabel, 'Produksi Kayu')
  assert.equal(kayu.sampleRange, 'Sengon!A1:HM367')
  assert.equal(kayu.url, 'https://docs.google.com/spreadsheets/d/1KayuTestSpreadsheetId1234567890/edit')

  const gulpa = entries.find((entry) => entry.id === 'seed-gulpa-2026')
  assert.ok(gulpa, 'Gulpa seed entry must exist')
  assert.equal(gulpa.status, 'configured')
  assert.equal(gulpa.sheetCount, 14)
  assert.equal(gulpa.dashboardRoute, '/production/gulpa')
  assert.equal(gulpa.dashboardLabel, 'Produksi Gula Kelapa')
  assert.equal(gulpa.sampleRange, 'RKAP 2026!A1:P32')
  assert.equal(gulpa.url, 'https://docs.google.com/spreadsheets/d/1GulpaTestSpreadsheetId123456789/edit')

  const leadMeasure = entries.find((entry) => entry.id === 'seed-lead-measure-2026')
  assert.ok(leadMeasure, 'Lead Measure seed entry must exist')
  assert.equal(leadMeasure.status, 'configured')
  assert.equal(leadMeasure.sheetCount, 25)
  assert.equal(leadMeasure.dashboardRoute, '/production/lead-measure-karet')
  assert.equal(leadMeasure.url, 'https://docs.google.com/spreadsheets/d/1RCWByYt9WG8e8H7V4jgAQrx15klQOkXCTMjSZtIu6lM/edit')

  assert.equal(entries.some((entry) => entry.id === 'seed-rainfall-2026'), false)

  const rainfall2025 = entries.find((entry) => entry.id === 'seed-rainfall-2025')
  assert.ok(rainfall2025)
  assert.equal(rainfall2025.status, 'pending')
  assert.equal(rainfall2025.url, '')

  const serialized = JSON.stringify(entries)
  assert.equal(serialized.includes('accessToken'), false)
})

test('DataSourceDirectory: extracts spreadsheetId and rejects unsafe or invalid payloads', () => {
  assert.equal(
    extractSpreadsheetIdFromUrl('https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz_12345/edit#gid=0'),
    '1AbCdEfGhIjKlMnOpQrStUvWxYz_12345',
  )

  assert.throws(
    () => validateDirectoryPayload({ name: '', url: 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrSt/edit', module: 'production' }),
    /Nama workbook wajib diisi/,
  )
  assert.throws(
    () => validateDirectoryPayload({ name: 'Test', url: 'javascript:alert(1)', module: 'production' }),
    /http atau https/,
  )
  assert.throws(
    () => validateDirectoryPayload({ name: 'Test', url: '', module: 'production' }),
    /Isi minimal tautan Google Sheets atau Spreadsheet ID/,
  )
})

test('DataSourceDirectory: supports full CRUD for custom entries and overrides/deletes on seeded entries', async () => {
  const storage = createMemoryStorage()
  const runtimeCfg = {
    leadMeasure2026SpreadsheetId: '1RCWByYt9WG8e8H7V4jgAQrx15klQOkXCTMjSZtIu6lM',
  }

  // 1. Create custom entry
  const created = await createDirectoryEntry({
    name: 'Investasi Off-Farm – Portofolio',
    url: 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz_12345/edit',
    module: 'investment-off-farm',
    dashboardLabel: 'Investasi Off-Farm',
    dashboardRoute: '/investment/off-farm',
    sheetCount: 3,
    sampleRange: 'Portofolio!A2:Z2000',
    status: 'pending',
  }, storage)

  assert.ok(created.id.startsWith('custom-'))
  assert.equal(created.spreadsheetId, '1AbCdEfGhIjKlMnOpQrStUvWxYz_12345')
  assert.equal(created.origin, 'custom')

  let listed = await listDirectoryEntries(runtimeCfg, storage)
  assert.ok(listed.some((entry) => entry.id === created.id))

  // 2. Update custom entry
  const updatedCustom = await updateDirectoryEntry(created.id, {
    name: 'Investasi Off-Farm – Portofolio 2026',
    url: 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz_12345/edit',
    module: 'investment-off-farm',
    dashboardLabel: 'Investasi Off-Farm',
    dashboardRoute: '/investment/off-farm',
    sheetCount: 4,
    sampleRange: 'Portofolio!A2:Z3000',
    status: 'configured',
  }, runtimeCfg, storage)
  assert.equal(updatedCustom.name, 'Investasi Off-Farm – Portofolio 2026')
  assert.equal(updatedCustom.status, 'configured')
  assert.equal(updatedCustom.sheetCount, 4)

  // 3. Update seeded entry metadata/link
  const updatedSeed = await updateDirectoryEntry('seed-lead-measure-2026', {
    name: 'Lead Measure Karet 2026 (Updated)',
    url: 'https://docs.google.com/spreadsheets/d/1RCWByYt9WG8e8H7V4jgAQrx15klQOkXCTMjSZtIu6lM/edit#gid=123',
    module: 'production',
    dashboardLabel: 'Lead Measure Karet',
    dashboardRoute: '/production/lead-measure-karet',
    sheetCount: 25,
    sampleRange: 'EvaProKebun Des26!A1:BS562',
    status: 'configured',
  }, runtimeCfg, storage)
  assert.equal(updatedSeed.name, 'Lead Measure Karet 2026 (Updated)')
  assert.equal(updatedSeed.origin, 'env-seed')

  listed = await listDirectoryEntries(runtimeCfg, storage)
  assert.equal(listed.find((e) => e.id === 'seed-lead-measure-2026')?.name, 'Lead Measure Karet 2026 (Updated)')

  // 4. Delete custom and seeded entries
  await deleteDirectoryEntry(created.id, runtimeCfg, storage)
  await deleteDirectoryEntry('seed-rainfall-2025', runtimeCfg, storage)

  listed = await listDirectoryEntries(runtimeCfg, storage)
  assert.equal(listed.some((e) => e.id === created.id), false)
  assert.equal(listed.some((e) => e.id === 'seed-rainfall-2025'), false)
})

test('DataSourceDirectory: Data Source page integrates directory section with CRUD controls', () => {
  const pagePath = path.resolve(process.cwd(), 'app/pages/data-source/index.vue')
  const compPath = path.resolve(process.cwd(), 'app/components/dashboard/datasource/DataSourceDirectorySection.vue')

  const pageContent = fs.readFileSync(pagePath, 'utf8')
  const compContent = fs.readFileSync(compPath, 'utf8')

  assert.ok(pageContent.includes('DataSourceDirectorySection'))
  assert.ok(compContent.includes('Direktori &amp; Identitas Google Sheets'))
  assert.ok(compContent.includes('Tambah Link'))
  assert.ok(compContent.includes('/api/v1/data-sources/directory'))
})
