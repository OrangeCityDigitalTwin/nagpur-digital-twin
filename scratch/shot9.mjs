import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 3 })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', e => errors.push(String(e)))
await page.goto('http://localhost:4173/?q=low&at=13:00&x=0&z=26', { waitUntil: 'networkidle' })
await page.waitForTimeout(8000)
await page.screenshot({ path: '/work/scratch/cropZoom.png', clip: { x: 120, y: 430, width: 220, height: 120 } })
await page.screenshot({ path: '/work/scratch/cropZoom2.png', clip: { x: 300, y: 330, width: 260, height: 130 } })
console.log(errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no errors')
await browser.close()