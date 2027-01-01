import { chromium } from 'playwright'
import { createServer } from 'vite'
const server = await createServer({ configFile: '/work/city/vite.config.ts', root: '/work/city', logLevel: 'error' })
await server.listen(4189)
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const errors = []
async function shoot(name, viewport, url, actions) {
  const page = await browser.newPage({ viewport })
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`) })
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`))
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.waitForTimeout(5000)
  if (actions) await actions(page)
  await page.screenshot({ path: `/work/scratch/r13m-${name}.png` })
  await page.close()
}
const q = '?q=low'
await shoot('fares', { width: 1360, height: 860 }, `http://localhost:4189/${q}`, async (p) => {
  await p.getByRole('tab', { name: /fares/i }).first().click()
  await p.waitForTimeout(600)
})
await shoot('ticket', { width: 1360, height: 860 }, `http://localhost:4189/${q}`, async (p) => {
  await p.getByRole('tab', { name: /trips/i }).first().click()
  await p.waitForTimeout(300)
  // use a one-click example then buy
  await p.getByText('Sitabuldi → Airport', { exact: false }).first().click()
  await p.waitForTimeout(1200)
  const buy = p.getByRole('button', { name: /get a ticket/i }).first()
  await buy.click()
  await p.waitForTimeout(1200)
})
await shoot('infocard', { width: 1360, height: 860 }, `http://localhost:4189/${q}`, async (p) => {
  await p.mouse.click(700, 500)
  await p.waitForTimeout(800)
})
await shoot('share', { width: 1360, height: 860 }, `http://localhost:4189/${q}`, async (p) => {
  await p.getByRole('button', { name: /share this view/i }).first().click()
  await p.waitForTimeout(500)
})
await browser.close()
await server.close()
console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'console clean')
