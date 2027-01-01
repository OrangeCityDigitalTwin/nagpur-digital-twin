// Fly to place rows by keyword; log row texts for debugging.
import { chromium } from 'playwright'

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const errs = []
page.on('pageerror', e => errs.push(String(e)))
page.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })

await page.goto('http://localhost:4173/?q=low&at=13:00', { waitUntil: 'domcontentloaded', timeout: 90000 })
await page.waitForTimeout(9000)
await page.getByText('Stations', { exact: true }).first().click()
await page.waitForTimeout(800)
const rows = page.locator('button.ui-row')
const n = await rows.count()
const texts = []
for (let i = 0; i < n; i++) texts.push((await rows.nth(i).innerText()).replace(/\s+/g, ' '))
console.log(JSON.stringify(texts.slice(0, 14)))

for (const [tag, kw] of [['railway', 'Railway'], ['fort', 'Sight'], ['bus', 'Bus Stand']]) {
  let hit = -1
  for (let i = 0; i < n; i++) if (texts[i].includes(kw)) { hit = i; break }
  console.log(tag, hit)
  if (hit >= 0) {
    await rows.nth(hit).click()
    await page.waitForTimeout(4500)
    await page.screenshot({ path: `/work/scratch/chk20-${tag}.png`, timeout: 60000 })
  }
}
console.log(errs.length === 0 ? 'no errors' : errs.join('\n'))
await browser.close()