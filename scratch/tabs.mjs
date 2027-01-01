import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
const page = await ctx.newPage()
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE ERROR:', m.text()) })
page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message))
await page.goto('http://localhost:4173/?q=low', { waitUntil: 'networkidle' })
await page.waitForTimeout(6000)
for (const tab of ['fares', 'trip', 'stations', 'city', 'learn']) {
  const id = `ui-tab-${tab}`
  await page.click(`#${id}`)
  await page.waitForTimeout(1200)
  await page.screenshot({ path: `/work/scratch/phone-${tab}.png` })
}
await browser.close()
console.log('done')
