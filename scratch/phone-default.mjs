import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
const page = await ctx.newPage()
await page.goto('http://localhost:4173/?q=low', { waitUntil: 'networkidle' })
await page.waitForTimeout(6000)
await page.screenshot({ path: '/work/scratch/phone-default.png' })
await browser.close()
console.log('done')
