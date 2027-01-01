// Fly straight to the Sitabuldi interchange hall via ?x=&z=.
import { chromium } from 'playwright'

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const errs = []
page.on('pageerror', e => errs.push(String(e)))
page.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })

await page.goto('http://localhost:4173/?q=low&at=13:00&x=113.7&z=-22.3', { waitUntil: 'domcontentloaded', timeout: 90000 })
await page.waitForTimeout(9000)
await page.screenshot({ path: '/work/scratch/chk21-hall.png', timeout: 60000 })

// Drag to orbit around the hall so both long faces are seen.
await page.mouse.move(900, 500)
await page.mouse.down()
await page.mouse.move(600, 480, { steps: 12 })
await page.mouse.up()
await page.waitForTimeout(3000)
await page.screenshot({ path: '/work/scratch/chk21-hall-b.png', timeout: 60000 })
console.log(errs.length === 0 ? 'no errors' : errs.join('\n'))
await browser.close()