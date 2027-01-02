/** Capture round-19 check pictures: day, night, low, phone. Usage: node shoot-round.mjs <baseUrl> */
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

mkdirSync('/work/shots', { recursive: true })
const base = process.argv[2] ?? 'http://localhost:4178/'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })

async function shot({ name, w, h, url, wait = 6000 }) {
  const context = await browser.newContext({ viewport: { width: w, height: h } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(url, { waitUntil: 'load' })
  await page.waitForTimeout(wait)
  await page.screenshot({ path: `/work/shots/${name}.png`, timeout: 120000 })
  console.log(name, errors.length ? `ERRORS: ${errors.join(' | ')}` : 'ok')
  await context.close()
}

const jobs = [
  { name: 'r2-day', w: 1360, h: 900, url: base },
  { name: 'r2-night', w: 1360, h: 900, url: base + '?at=21:30' },
  { name: 'r2-low', w: 1360, h: 900, url: base + '?q=low' },
  { name: 'r2-phone', w: 390, h: 844, url: base + '?q=low' },
  { name: 'r2-phone-night', w: 390, h: 844, url: base + '?q=low&at=21:30' },
]

for (const j of jobs) await shot(j)
await browser.close()
console.log('done')