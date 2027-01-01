import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const errs = (page) => {
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE ERROR:', m.text()) })
  page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message))
}

// 1. desktop day: run a trip
let ctx = await browser.newContext({ viewport: { width: 1360, height: 860 } })
let page = await ctx.newPage(); errs(page)
await page.goto('http://localhost:4173/?q=low', { waitUntil: 'networkidle' })
await page.waitForTimeout(7000)
await page.click('text=Zero Mile → Deekshabhoomi')
await page.waitForTimeout(2500)
await page.screenshot({ path: '/work/scratch/r2-desktop-trip.png' })

// 2. stations tab
await page.click('#ui-tab-stations')
await page.waitForTimeout(1000)
await page.screenshot({ path: '/work/scratch/r2-desktop-stations.png' })

// 3. explore popover
await page.click('text=Explore')
await page.waitForTimeout(800)
await page.screenshot({ path: '/work/scratch/r2-desktop-explore.png' })
await page.keyboard.press('Escape')
await ctx.close()

// 4. phone night
ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
page = await ctx.newPage(); errs(page)
await page.goto('http://localhost:4173/?q=low&at=22:30', { waitUntil: 'networkidle' })
await page.waitForTimeout(7000)
await page.screenshot({ path: '/work/scratch/r2-phone-night.png' })

// 5. phone: buy ticket flow
await page.click('#ui-tab-trip')
await page.waitForTimeout(800)
await page.click('text=Sitabuldi → Airport')
await page.waitForTimeout(2000)
const buy = page.locator('text=Get a ticket').first()
if (await buy.count()) { await buy.click(); await page.waitForTimeout(1200) }
await page.screenshot({ path: '/work/scratch/r2-phone-ticket.png' })
await ctx.close()

await browser.close()
console.log('done')