import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', e => errors.push(String(e)))
await page.goto('http://localhost:4173/?q=low&at=13:00', { waitUntil: 'networkidle' })
await page.waitForTimeout(8000)
// dump the station chip state from the scene graph
await page.screenshot({ path: '/work/scratch/cropM.png', clip: { x: 400, y: 300, width: 500, height: 200 } })
await page.screenshot({ path: '/work/scratch/cropN.png', clip: { x: 700, y: 250, width: 500, height: 250 } })
console.log(errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no errors')
await browser.close()