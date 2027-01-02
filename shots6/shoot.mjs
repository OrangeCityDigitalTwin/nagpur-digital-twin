/** Capture transit check pictures. Usage: node shoot.mjs <baseUrl> [name-filter] */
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
  { name: 'day-default', w: 1360, h: 860, url: base + '?q=low' },
  { name: 'night-default', w: 1360, h: 860, url: base + '?q=low&at=21:30' },
  { name: 'day-street', w: 1360, h: 860, url: base + '?q=low&mode=walk&x=0&z=120', wait: 4500 },
  { name: 'night-street', w: 1360, h: 860, url: base + '?q=low&at=21:30&mode=walk&x=0&z=120', wait: 4500 },
]
for (const j of jobs) await shot(j)
await browser.close()
console.log('done')
