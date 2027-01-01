import { chromium } from 'playwright'

const base = 'http://localhost:4173/'
const query = process.argv[2] || ''
const mode = process.argv[3] || ''
const out = process.argv[4] || '/tmp/fly.png'
const walkTo = process.argv[5] || ''

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({
  viewport: process.env.VP === 'phone' ? { width: 390, height: 844 } : { width: 1360, height: 860 },
})
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto(base + query, { waitUntil: 'load', timeout: 60000 })
await page.waitForTimeout(9000)
if (walkTo) {
  await page.evaluate(() => { window.__city.mode('walk'); window.__city.fly(0, 0, { seconds: 0.5 }) })
  await page.waitForTimeout(3000)
} else if (mode) {
  await page.evaluate((m) => { window.__city.fly(0, 0, { seconds: 1.5 }); window.__city.mode(m) }, mode)
  await page.waitForTimeout(3000)
}
console.log('errors:', errors.slice(0, 3))
await page.screenshot({ path: out })
await browser.close()
console.log('saved', out)