import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', e => errors.push(String(e)))
await page.goto('http://localhost:4173/?q=low&at=13:00', { waitUntil: 'networkidle' })
await page.waitForTimeout(8000)
// top-center chips area
await page.screenshot({ path: '/work/scratch/cropC.png', clip: { x: 480, y: 40, width: 320, height: 120 } })
console.log(errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no errors')
await browser.close()