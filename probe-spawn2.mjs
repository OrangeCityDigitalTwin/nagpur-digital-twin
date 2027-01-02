import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage()
await page.goto('http://localhost:4173/?q=low', { waitUntil: 'load' })
await page.waitForTimeout(2500)
const before = await page.evaluate(() => {
  const c = window.__city.camera
  return { x: c.position.x.toFixed(1), y: c.position.y.toFixed(1), z: c.position.z.toFixed(1) }
})
await page.evaluate(() => window.__city.mode('walk'))
await page.waitForTimeout(3500)
const after = await page.evaluate(() => {
  const c = window.__city.camera
  return { x: c.position.x.toFixed(1), y: c.position.y.toFixed(1), z: c.position.z.toFixed(1) }
})
console.log('before', JSON.stringify(before), 'after', JSON.stringify(after))
await browser.close()
