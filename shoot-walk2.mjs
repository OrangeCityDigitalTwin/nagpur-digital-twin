/** Walk-mode spawn check after the front+back scoring fix. Usage: node shoot-walk2.mjs [baseUrl] */
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

mkdirSync('/work/shots-walk2', { recursive: true })
const base = process.argv[2] ?? 'http://localhost:4173/'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })

async function shot({ name, w, h, url, wait = 2500, actions }) {
  const context = await browser.newContext({ viewport: { width: w, height: h } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(url, { waitUntil: 'load' })
  if (actions) await actions(page)
  await page.waitForTimeout(wait)
  await page.screenshot({ timeout: 60000, path: `/work/shots-walk2/${name}.png` })
  console.log(name, errors.length ? `ERRORS: ${errors.join(' | ')}` : 'ok')
  await context.close()
}

const jobs = [
  { name: 'walk-day', w: 1360, h: 860, url: base + '?q=low', wait: 4000, actions: async (p) => { await p.waitForTimeout(1500); await p.evaluate(() => window.__city.mode('walk')) } },
  { name: 'walk-night', w: 1360, h: 860, url: base + '?q=low&t=21.5', wait: 4000, actions: async (p) => { await p.waitForTimeout(1500); await p.evaluate(() => window.__city.mode('walk')) } },
]
for (const j of jobs) await shot(j)
await browser.close()