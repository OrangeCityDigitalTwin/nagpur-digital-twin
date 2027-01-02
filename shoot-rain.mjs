/** Rain close-up check. Usage: node shoot-rain.mjs [baseUrl] */
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

mkdirSync('/work/shots-rain', { recursive: true })
const base = process.argv[2] ?? 'http://localhost:4173/'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const context = await browser.newContext({ viewport: { width: 1360, height: 860 } })
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
await page.goto(base + '?q=low', { waitUntil: 'load' })
await page.waitForTimeout(2500)
await page.click('[aria-label^="Explore"]')
await page.waitForTimeout(400)
await page.screenshot({ path: '/work/shots-rain/popover.png' })
await page.click('button:has-text("rain")')
await page.waitForTimeout(400)
// fly close to the street so rain is near the camera
await page.evaluate(() => window.__city.fly(29, 13, { distance: 60, pitch: 1.25 }))
await page.waitForTimeout(3000)
await page.screenshot({ path: '/work/shots-rain/close.png' })
console.log(errors.length ? `ERRORS: ${errors.join(' | ')}` : 'ok')
await browser.close()