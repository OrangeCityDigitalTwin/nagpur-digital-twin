// Round-15 fresh-eyes: walk-mode view, road close-up, water/park, late settle.
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ configFile: '/work/city/vite.config.ts', root: '/work/city', logLevel: 'error' })
await server.listen(4196)
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const errors = []

async function shoot(name, viewport, url, fn, wait = 12000) {
  const page = await browser.newPage({ viewport })
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`) })
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`))
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.waitForTimeout(wait)
  if (fn) await fn(page)
  await page.screenshot({ path: `/work/scratch/r15-${name}.png` })
  await page.close()
}

const desk = { width: 1360, height: 860 }
// Walk mode at a street
await shoot('walk', desk, 'http://localhost:4196/?mode=walk&t=13', async (page) => {
  await page.waitForTimeout(9000)
})
// Road close-up: fly over a road with lane marks
await shoot('road', desk, 'http://localhost:4196/?t=13', async (page) => {
  await page.evaluate(() => {
    const w = window.__city
    w.camera.position.set(79.0, 14, -150)
    w.camera.lookAt(79, 0, 0)
  })
  await page.waitForTimeout(4000)
})
// Water + park: look at the river / park area
await shoot('park', desk, 'http://localhost:4196/?t=13', async (page) => {
  await page.evaluate(() => {
    const w = window.__city
    w.camera.position.set(-300, 120, -500)
    w.camera.lookAt(-200, 0, -300)
  })
  await page.waitForTimeout(4000)
})

await browser.close()
await server.close()
console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'console clean')