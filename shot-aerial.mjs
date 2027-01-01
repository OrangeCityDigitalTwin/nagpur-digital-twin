import { chromium } from 'playwright'

const base = 'http://localhost:4173/'
const out = process.argv[2] || '/tmp/city3d-aerial.png'
const px = process.argv[3] ?? '-61'
const pz = process.argv[4] ?? '315'
const dist = process.argv[5] ?? '300'

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto(base, { waitUntil: 'load', timeout: 60000 })
await page.waitForTimeout(9000)
await page.evaluate((args) => {
  window.__city = window.__city || {}
  // flyTo via the world API is not exposed on window; use the URL param path instead
}, null)
await page.goto(`${base}?x=${px}&z=${pz}&q=low`, { waitUntil: 'load', timeout: 60000 })
await page.waitForTimeout(10000)
console.log('errors:', errors.slice(0, 3))
await page.screenshot({ path: out })
await browser.close()
console.log('saved', out)