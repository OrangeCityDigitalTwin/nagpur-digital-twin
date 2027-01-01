import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', e => errors.push(String(e)))
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
await page.goto('http://localhost:4173/?q=low&at=13:00', { waitUntil: 'networkidle' })
await page.waitForTimeout(8000)
await page.screenshot({ path: '/work/scratch/crop-sitabuldi.png', clip: { x: 420, y: 330, width: 700, height: 160 } })
console.log('crop done', errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no errors')
await browser.close()
