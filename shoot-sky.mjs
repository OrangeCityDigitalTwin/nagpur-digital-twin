/** Capture sky-focused checks: day clouds and night moon/horizon. Usage: node shoot-sky.mjs <baseUrl> */
import { chromium } from 'playwright'

const base = process.argv[2] ?? 'http://localhost:4178/'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })

async function shot({ name, url, pitch, wait = 7000 }) {
  const context = await browser.newContext({ viewport: { width: 1360, height: 900 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(url, { waitUntil: 'load' })
  await page.waitForTimeout(wait)
  await page.evaluate((p) => window.__city.fly(0, 0, { pitch: p, seconds: 1 }), pitch)
  await page.waitForTimeout(4000)
  await page.screenshot({ path: `/work/shots/${name}.png`, timeout: 120000 })
  console.log(name, errors.length ? `ERRORS: ${errors.join(' | ')}` : 'ok')
  await context.close()
}

const jobs = [
  { name: 'r2-sky-day', url: base + '?q=low', pitch: 1.47 },
  { name: 'r2-sky-night', url: base + '?q=low&at=21:30', pitch: 1.47 },
]

for (const j of jobs) await shot(j)
await browser.close()
console.log('done')