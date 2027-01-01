// Fly to the Sitabuldi places to inspect the interchange hall faces.
import { chromium } from 'playwright'

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const errs = []
page.on('pageerror', e => errs.push(String(e)))
page.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })

await page.goto('http://localhost:4173/?q=low&at=13:00', { waitUntil: 'domcontentloaded', timeout: 90000 })
await page.waitForTimeout(9000)
await page.getByText('Stations', { exact: true }).first().click()
await page.waitForTimeout(600)
const names = ['Sitabuldi\nRailway', 'Sitabuldi\nSight', 'Sitabuldi City Bus Stand']
for (let i = 0; i < names.length; i++) {
  const loc = page.locator('button.ui-row', { hasText: 'Railway' })
  const all = page.locator('button.ui-row')
  const n = await all.count()
  let clicked = false
  for (let k = 0; k < n; k++) {
    const t = await all.nth(k).innerText()
    if (t.replace(/\s+/g, ' ').trim() === names[i].replace(/\s+/g, ' ').trim()) {
      await all.nth(k).click()
      clicked = true
      break
    }
  }
  console.log(names[i], clicked)
  await page.waitForTimeout(4500)
  await page.screenshot({ path: `/work/scratch/chk19-place${i}.png`, timeout: 60000 })
}
console.log(errs.length === 0 ? 'no errors' : errs.join('\n'))
await browser.close()