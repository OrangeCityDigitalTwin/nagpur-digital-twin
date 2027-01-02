/** Capture phone + close-up check pictures. Usage: node shoot3.mjs [baseUrl] */
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

mkdirSync('/work/shots6', { recursive: true })
const base = process.argv[2] ?? 'http://localhost:4173/'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })

async function shot({ name, w, h, url, wait = 3000 }) {
  const context = await browser.newContext({ viewport: { width: w, height: h } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(url, { waitUntil: 'load' })
  await page.waitForTimeout(wait)
  await page.screenshot({ path: `/work/shots6/${name}.png` })
  console.log(name, errors.length ? `ERRORS: ${errors.join(' | ')}` : 'ok')
  await context.close()
}

const jobs = [
  { name: 'phone-day', w: 390, h: 844, url: base + '?q=low' },
  { name: 'phone-night', w: 390, h: 844, url: base + '?q=low&at=21:30' },
  { name: 'day-ride2', w: 1360, h: 860, url: base + '?q=low&mode=ride' },
  { name: 'day-entrance', w: 1360, h: 860, url: base + '?q=low&mode=walk&x=24&z=34', wait: 4500 },
]
for (const j of jobs) await shot(j)
await browser.close()
console.log('done')