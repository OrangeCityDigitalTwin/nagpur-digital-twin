import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })

// desktop day
let ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
let page = await ctx.newPage()
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE ERROR:', m.text()) })
page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message))
await page.goto('http://localhost:4173/?q=low', { waitUntil: 'networkidle' })
await page.waitForTimeout(7000)
await page.screenshot({ path: '/work/scratch/rv-desktop-day.png' })

await ctx.close()

// desktop night via URL time
ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
page = await ctx.newPage()
page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message))
await page.goto('http://localhost:4173/?q=low&at=22:30', { waitUntil: 'networkidle' })
await page.waitForTimeout(7000)
await page.screenshot({ path: '/work/scratch/rv-desktop-night.png' })
await ctx.close()

// phone: trip tab (check From/To labels) and city tab (check landmarks now render)
ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
page = await ctx.newPage()
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE ERROR:', m.text()) })
page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message))
await page.goto('http://localhost:4173/?q=low', { waitUntil: 'networkidle' })
await page.waitForTimeout(7000)
await page.click('#ui-tab-trip')
await page.waitForTimeout(1200)
await page.screenshot({ path: '/work/scratch/rv-phone-trip.png' })
await page.click('#ui-tab-city')
await page.waitForTimeout(1200)
await page.evaluate(() => document.querySelector('.ui-scroll')?.scrollTo(0, 400))
await page.waitForTimeout(400)
await page.screenshot({ path: '/work/scratch/rv-phone-city.png' })
await ctx.close()

await browser.close()
console.log('done')