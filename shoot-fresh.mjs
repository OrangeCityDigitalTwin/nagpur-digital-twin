/** Fresh-eyes pictures: desktop + phone, day + night. Usage: node shoot-fresh.mjs [baseUrl] */
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

mkdirSync('/work/shots-fresh', { recursive: true })
const base = process.argv[2] ?? 'http://localhost:4173/'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })

async function shot({ name, w, h, url, wait = 2500 }) {
  const context = await browser.newContext({ viewport: { width: w, height: h } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(url, { waitUntil: 'load' })
  await page.waitForTimeout(wait)
  await page.screenshot({ path: `/work/shots-fresh/${name}.png` })
  console.log(name, errors.length ? `ERRORS: ${errors.join(' | ')}` : 'ok')
  await context.close()
}

const Q = '?q=low'
const jobs = [
  { name: 'd-day-open', w: 1360, h: 860, url: base + Q },
  { name: 'd-night-open', w: 1360, h: 860, url: base + Q + '&t=21.5' },
  { name: 'd-day-sunset', w: 1360, h: 860, url: base + Q + '&t=18.2' },
  { name: 'p-day-open', w: 390, h: 844, url: base + Q },
  { name: 'p-night-open', w: 390, h: 844, url: base + Q + '&t=21.5' },
]
for (const j of jobs) await shot(j)
await browser.close()