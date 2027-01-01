import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
async function shot(name, url, viewport, waitMs = 8000) {
  const ctx = await browser.newContext({ viewport })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.waitForTimeout(waitMs)
  await page.screenshot({ path: `/work/scratch/${name}.png` })
  console.log(name, errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no errors')
  await ctx.close()
}
await shot('chk-day', 'http://localhost:4173/?q=low&at=13:00', { width: 1440, height: 900 })
await shot('chk-phone', 'http://localhost:4173/?q=low&at=13:00', { width: 390, height: 844 })
await browser.close()
