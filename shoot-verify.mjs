/** Verify fixes: rain day/night, walk mode day. Usage: node shoot-verify.mjs [baseUrl] */
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

mkdirSync('/work/shots-verify', { recursive: true })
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
  await page.screenshot({ path: `/work/shots-verify/${name}.png` })
  console.log(name, errors.length ? `ERRORS: ${errors.join(' | ')}` : 'ok')
  await context.close()
}

const setRain = async (page) => {
  await page.click('[aria-label^="Explore"]')
  await page.waitForTimeout(300)
  await page.getByText('rain', { exact: true }).click()
  await page.waitForTimeout(200)
  await page.mouse.click(680, 430) // close popover by clicking the scene
}

const jobs = [
  { name: 'rain-day', w: 1360, h: 860, url: base + '?q=low', wait: 2000, actions: setRain },
  { name: 'rain-night', w: 1360, h: 860, url: base + '?q=low&t=21.5', wait: 2000, actions: setRain },
  { name: 'walk-day', w: 1360, h: 860, url: base + '?q=low', wait: 3500, actions: async (p) => { await p.waitForTimeout(1500); await p.evaluate(() => window.__city.mode('walk')) } },
]
for (const j of jobs) await shot(j)
await browser.close()