import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage()
await page.goto('http://localhost:4173/?q=low', { waitUntil: 'load' })
await page.waitForTimeout(2500)
await page.evaluate(() => window.__city.mode('walk'))
await page.waitForTimeout(3000)
const info = await page.evaluate(() => {
  const c = window.__city
  const keys = Object.keys(c)
  return { keys }
})
console.log(JSON.stringify(info))
await browser.close()
