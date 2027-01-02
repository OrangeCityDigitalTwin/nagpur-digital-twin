import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
for (const [name, url] of [['day', 'http://localhost:4173/?q=low'], ['night', 'http://localhost:4173/?q=low&t=21.5']]) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(url, { waitUntil: 'load' })
  await page.waitForTimeout(4000)
  await page.evaluate(() => window.__city.mode('walk'))
  await page.waitForTimeout(3000)
  console.log(name, errors.length ? 'ERRORS: ' + errors.join(' | ') : 'clean')
  await page.close()
}
await browser.close()
