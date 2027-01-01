import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
let errors = []
function watch(page) {
  page.on('console', (m) => { if (m.type() === 'error') { errors.push('CONSOLE: ' + m.text()); } })
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message))
}

// desktop day
let ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
let page = await ctx.newPage(); watch(page)
await page.goto('http://localhost:4173/?q=low', { waitUntil: 'networkidle' })
await page.waitForTimeout(7000)
await page.screenshot({ path: '/work/scratch/v2-desktop-day.png' })
await ctx.close()

// desktop night
ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
page = await ctx.newPage(); watch(page)
await page.goto('http://localhost:4173/?q=low&at=22:30', { waitUntil: 'networkidle' })
await page.waitForTimeout(7000)
await page.screenshot({ path: '/work/scratch/v2-desktop-night.png' })
await ctx.close()

// phone city tab, scrolled to landmarks
ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
page = await ctx.newPage(); watch(page)
await page.goto('http://localhost:4173/?q=low', { waitUntil: 'networkidle' })
await page.waitForTimeout(7000)
await page.click('#ui-tab-city')
await page.waitForTimeout(1000)
await page.evaluate(() => document.querySelector('.ui-scroll')?.scrollTo(0, 350))
await page.waitForTimeout(400)
await page.screenshot({ path: '/work/scratch/v2-phone-city.png' })
await ctx.close()

await browser.close()
console.log(errors.length ? errors.join('\n') : 'no errors')