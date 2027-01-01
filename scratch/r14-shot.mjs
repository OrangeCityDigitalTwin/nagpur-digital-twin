// Round-14 fresh-eyes: desktop day, desktop night, phone day, phone night.
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ configFile: '/work/city/vite.config.ts', root: '/work/city', logLevel: 'error' })
await server.listen(4191)

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const errors = []

async function shoot(name, viewport, url, wait = 9000) {
  const page = await browser.newPage({ viewport })
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`) })
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`))
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.waitForTimeout(wait)
  await page.screenshot({ path: `/work/scratch/r14-${name}.png` })
  await page.close()
}

const desk = { width: 1360, height: 860 }
const phone = { width: 390, height: 844 }
await shoot('day', desk, 'http://localhost:4191/?t=13')
await shoot('night', desk, 'http://localhost:4191/?t=22.5')
await shoot('phone-day', phone, 'http://localhost:4191/?t=13')
await shoot('phone-night', phone, 'http://localhost:4191/?t=22.5')

await browser.close()
await server.close()
console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'console clean')