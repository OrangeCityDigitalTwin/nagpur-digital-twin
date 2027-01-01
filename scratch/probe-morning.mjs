// Identify the grey apron / slab / plaza surfaces in the morning view.
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ configFile: '/work/city/vite.config.ts', root: '/work/city', logLevel: 'error' })
await server.listen(4186)
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
await page.goto('http://localhost:4186/?q=low&t=7', { waitUntil: 'networkidle' })
await page.waitForTimeout(7000)
const picks = await page.evaluate(() => {
  const w = window.__city
  const at = (x, y) => w.pick(x, y)
  return {
    apronRight: at(1300, 600),
    apronMid: at(1200, 520),
    slab: at(900, 470),
    plaza: at(600, 500),
    roofBrown: at(820, 560),
    facade: at(850, 700),
  }
})
console.log(JSON.stringify(picks, null, 1))
await browser.close()
await server.close()