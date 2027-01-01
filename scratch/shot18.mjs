// Fly to Sitabuldi station views + phone intro, with generous timeouts.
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
await page.getByLabel('Search stations in English or Marathi').fill('Sitabuldi')
await page.waitForTimeout(600)
const rows = page.locator('button.ui-row')
const n = await rows.count()
console.log('rows:', n)
for (let i = 0; i < Math.min(n, 2); i++) {
  await rows.nth(i).click()
  await page.waitForTimeout(4000)
  await page.screenshot({ path: `/work/scratch/chk18-station${i}.png`, timeout: 60000 })
}

const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true })
phone.on('pageerror', e => errs.push(String(e)))
phone.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })
await phone.goto('http://localhost:4173/?q=low&at=13:00', { waitUntil: 'domcontentloaded', timeout: 90000 })
await phone.waitForTimeout(9000)
await phone.screenshot({ path: '/work/scratch/chk18-intro-phone.png', timeout: 90000 })

console.log(errs.length === 0 ? 'no errors' : errs.join('\n'))
await browser.close()