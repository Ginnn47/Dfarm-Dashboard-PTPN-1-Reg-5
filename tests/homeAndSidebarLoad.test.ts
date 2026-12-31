import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')

test('AppSidebar keeps desktop links clickable before hydration', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app/components/layout/AppSidebar.vue'), 'utf8')
  assert.match(src, /:inert="mounted && !isDesktop && !mobileOpen"/,
    'Sidebar must guard inert with mounted so SSR desktop links are never blocked pre-hydration')
})

test('Home page defers heavy Google Sheets preview fetches until Gallery opens', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app/pages/index.vue'), 'utf8')
  assert.match(src, /useProductionDashboard\(prodFilters,\s*\{\s*immediate:\s*false\s*\}\)/,
    'Home must pass { immediate: false } to useProductionDashboard')
  const onMountedBlock = src.match(/onMounted\(\(\) => \{[\s\S]*?\n\}\)/)?.[0] || ''
  assert.doesNotMatch(onMountedBlock, /loadRemoteOnFarmData/,
    'Home onMounted must not eagerly fetch On-Farm remote data in Hero mode')
  assert.match(src, /function goToGallery\(\)[\s\S]*?loadGalleryPreviewData\(\)/,
    'Gallery transition must trigger deferred preview data loading')
})

test('Home and sidebar image assets are optimized', () => {
  const images = ['public/images/bg1.webp', 'public/images/bg2.webp', 'public/images/logo.png']
  for (const rel of images) {
    const full = path.join(ROOT, rel)
    assert.ok(fs.existsSync(full), `${rel} must exist`)
    const sizeKB = fs.statSync(full).size / 1024
    assert.ok(sizeKB < 300, `${rel} should be < 300 KB (actual: ${sizeKB.toFixed(1)} KB)`)
  }
})
