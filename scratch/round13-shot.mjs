// Round-13 fresh-eyes pass: desktop day/night, phone day/night, plus panel states; plus morning shot.
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ configFile: '/work/city/vite.config.ts', root: '/work/city', logLevel: 'error' })
await server.listen(4183)

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const errors = []

async function shoot(name, viewport, url, actions, wait = 7000) {
  const page = await browser.newPage({ viewport })
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`) })
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`))
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.waitForTimeout(6000)
  if (actions) await actions(page)
  await page.waitForTimeout(wait - 6000)
  await page.screenshot({ path: `/work/scratch/r13-${name}.png` })
  await page.close()
}

const q = '?q=low'
await shoot('desktop-day', { width: 1360, height: 860 }, `http://localhost:4183/${q}`)
await shoot('desktop-night', { width: 1360, height: 860 }, `http://localhost:4183/${q}&t=21.5`)
await shoot('phone-day', { width: 390, height: 844 }, `http://localhost:4183/${q}`)
await shoot('phone-night', { width: 390, height: 844 }, `http://localhost:4183/${q}&t=21.5`)
await shoot('desktop-plan', { width: 1360, height: 860 }, `http://localhost:4183/${q}`, async (page) => {
  // open the panel and plan a trip
  await page.getByRole('button', { name: /plan a trip|expand/i }).first().click().catch(() => {})
  await page.waitForTimeout(400)
  await page.fill('input[aria-label^="From"]', 'Sitabuldi').catch(() => {})
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  await page.fill('input[aria-label^="To"]', 'Airport').catch(() => {})
  await page.keyboard.press('Enter')
  const find = page.getByRole('button', { name: /^find trips$/i }).first()
  if (await find.count()) await find.click()
  await page.waitForTimeout(1500)
})
await shoot('morning', { width: 1360, height: 860 }, 'http://localhost:4183/?q=low&t=7')

await browser.close()
await server.close()
console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'console clean')