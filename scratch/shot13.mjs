import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 3 })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', e => errors.push(String(e)))
await page.goto('http://localhost:4173/?q=low&at=13:00', { waitUntil: 'networkidle' })
await page.waitForTimeout(9000)
await page.screenshot({ path: '/work/scratch/cropChip.png', clip: { x: 790, y: 235, width: 230, height: 130 } })
console.log(errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no errors')
await browser.close()
