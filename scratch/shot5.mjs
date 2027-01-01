import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', e => errors.push(String(e)))
await page.goto('http://localhost:4173/?q=low&at=13:00', { waitUntil: 'networkidle' })
await page.waitForTimeout(8000)
await page.screenshot({ path: '/work/scratch/cropA.png', clip: { x: 380, y: 360, width: 320, height: 100 } })
await page.screenshot({ path: '/work/scratch/cropB.png', clip: { x: 820, y: 370, width: 180, height: 70 } })
console.log(errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no errors')
await browser.close()