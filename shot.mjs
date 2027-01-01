import { chromium } from 'playwright'

const base = 'http://localhost:4173/'
const mode = process.argv[2] || 'day'
const size = process.argv[3] || 'desktop'
const out = process.argv[4] || `/tmp/city3d-${mode}-${size}.png`

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({
  viewport: size === 'phone' ? { width: 390, height: 844 } : { width: 1360, height: 860 },
})
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); else console.log('[console]', m.text()) })
page.on('pageerror', (e) => errors.push(String(e)))

const url = mode === 'night' ? base + '?t=22:30' : base
await page.goto(url, { waitUntil: 'load', timeout: 60000 })
await page.waitForTimeout(12000)

const perf = await page.evaluate(() => window.__city?.perf?.() ?? null)
const fps = await page.evaluate(() => window.__city?.fps?.() ?? null)
console.log(JSON.stringify({ perf, fps, errors: errors.slice(0, 5) }))

await page.screenshot({ path: out })
await browser.close()
console.log('saved', out)