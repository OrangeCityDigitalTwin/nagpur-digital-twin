// Fly to each Sitabuldi row in the Stations tab and screenshot the platform.
import { chromium } from 'playwright'

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const errs = []
page.on('pageerror', e => errs.push(String(e)))
page.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })

await page.goto('http://localhost:4173/?q=low&at=13:00', { waitUntil: 'networkidle' })
await page.waitForTimeout(6000)
await page.getByText('Stations', { exact: true }).first().click()
await page.waitForTimeout(600)
await page.getByLabel('Search stations in English or Marathi').fill('Sitabuldi')
await page.waitForTimeout(600)
const rows = page.locator('button.ui-row')
const n = await rows.count()
console.log('rows:', n)
for (let i = 0; i < Math.min(n, 2); i++) {
  await rows.nth(i).click()
  await page.waitForTimeout(3500)
  await page.screenshot({ path: `/work/scratch/shot16-row${i}.png`, timeout: 60000 })
}
console.log(errs.length === 0 ? 'no errors' : errs.join('\n'))
await browser.close()