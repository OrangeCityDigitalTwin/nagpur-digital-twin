import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', e => errors.push(String(e)))
await page.goto('http://localhost:4173/?q=low&at=13:00&x=0&z=26', { waitUntil: 'networkidle' })
await page.waitForTimeout(8000)
await page.screenshot({ path: '/work/scratch/cropZ1.png', clip: { x: 300, y: 380, width: 320, height: 140 } })
await page.screenshot({ path: '/work/scratch/cropZ2.png', clip: { x: 700, y: 340, width: 340, height: 150 } })
console.log(errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no errors')
await browser.close()