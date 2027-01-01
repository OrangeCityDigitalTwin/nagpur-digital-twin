import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
const page = await ctx.newPage()
await page.goto('http://localhost:4173/?q=low', { waitUntil: 'networkidle' })
await page.waitForTimeout(5000)
await page.click('#ui-tab-trip')
await page.waitForTimeout(800)
// click a one-click example
await page.click('text=Zero Mile → Deekshabhoomi')
await page.waitForTimeout(2500)
await page.screenshot({ path: '/work/scratch/phone-trip-results.png' })
await browser.close()
console.log('done')
