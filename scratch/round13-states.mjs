// Round-13 state pass: explore popover, stations, tickets, city, learn, time card, share, phone.
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ configFile: '/work/city/vite.config.ts', root: '/work/city', logLevel: 'error' })
await server.listen(4186)
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const errors = []

async function shoot(name, viewport, url, actions) {
  const page = await browser.newPage({ viewport })
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`) })
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`))
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.waitForTimeout(5000)
  if (actions) await actions(page)
  await page.screenshot({ path: `/work/scratch/r13s-${name}.png` })
  await page.close()
}

const q = '?q=low'
await shoot('explore-day', { width: 1360, height: 860 }, `http://localhost:4186/${q}`, async (p) => {
  await p.getByRole('button', { name: /explore/i }).first().click()
  await p.waitForTimeout(600)
})
await shoot('explore-night', { width: 1360, height: 860 }, `http://localhost:4186/${q}&t=21.5`, async (p) => {
  await p.getByRole('button', { name: /explore/i }).first().click()
  await p.waitForTimeout(600)
})
await shoot('stations', { width: 1360, height: 860 }, `http://localhost:4186/${q}`, async (p) => {
  await p.getByRole('tab', { name: /stations/i }).first().click()
  await p.waitForTimeout(800)
})
await shoot('city-tab', { width: 1360, height: 860 }, `http://localhost:4186/${q}`, async (p) => {
  await p.getByRole('tab', { name: /^city/i }).first().click()
  await p.waitForTimeout(800)
})
await shoot('learn-tab', { width: 1360, height: 860 }, `http://localhost:4186/${q}`, async (p) => {
  await p.getByRole('tab', { name: /^learn/i }).first().click()
  await p.waitForTimeout(800)
  await p.mouse.wheel(0, 600)
  await p.waitForTimeout(400)
})
await shoot('phone-explore', { width: 390, height: 844 }, `http://localhost:4186/${q}`, async (p) => {
  await p.getByRole('button', { name: /explore/i }).first().click()
  await p.waitForTimeout(600)
})
await shoot('phone-stations', { width: 390, height: 844 }, `http://localhost:4186/${q}`, async (p) => {
  await p.getByRole('tab', { name: /stations/i }).first().click()
  await p.waitForTimeout(800)
})

await browser.close()
await server.close()
console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'console clean')