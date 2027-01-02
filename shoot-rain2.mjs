/** Rain check with exact selector. Usage: node shoot-rain2.mjs [baseUrl] */
import { chromium } from 'playwright'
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
const btns = await page.$$eval('button', (bs) => bs.map((b) => b.textContent.trim()).filter((t) => /rain|haze|clear/i.test(t)))
console.log('weather buttons:', JSON.stringify(btns))
await page.getByText('rain', { exact: true }).click()
await page.waitForTimeout(400)
// fly low over the street so rain is near the camera
await page.evaluate(() => window.__city.fly(29, 13, { distance: 120, pitch: 1.35 }))
await page.waitForTimeout(3500)
await page.screenshot({ path: '/work/shots-rain/close2.png' })
console.log(errors.length ? `ERRORS: ${errors.join(' | ')}` : 'ok')
await browser.close()