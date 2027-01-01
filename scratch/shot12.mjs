import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', e => errors.push(String(e)))
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()) })
// intro view, day
await page.goto('http://localhost:4173/?q=low&at=13:00', { waitUntil: 'networkidle' })
await page.waitForTimeout(9000)
await page.screenshot({ path: '/work/scratch/chk12-day.png' })
// night
await page.goto('http://localhost:4173/?q=low&at=21:30', { waitUntil: 'networkidle' })
await page.waitForTimeout(6000)
await page.screenshot({ path: '/work/scratch/chk12-night.png' })
console.log(errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no errors')
await browser.close()