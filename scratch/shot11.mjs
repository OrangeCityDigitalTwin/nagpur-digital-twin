import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', e => errors.push(String(e)))
// close-up of the Sitabuldi station
await page.goto('http://localhost:4173/?q=low&at=13:00&x=0&z=26', { waitUntil: 'networkidle' })
await page.waitForTimeout(8000)
await page.screenshot({ path: '/work/scratch/cropK1.png', clip: { x: 300, y: 400, width: 300, height: 180 } })
await page.screenshot({ path: '/work/scratch/cropK2.png', clip: { x: 620, y: 340, width: 400, height: 220 } })
console.log(errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no errors')
await browser.close()