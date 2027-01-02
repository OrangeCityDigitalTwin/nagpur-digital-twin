/** Second pass: walk mode, weather, close range, low quality. Usage: node shoot-fresh2.mjs [baseUrl] */
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

mkdirSync('/work/shots-fresh2', { recursive: true })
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
  await page.screenshot({ path: `/work/shots-fresh2/${name}.png` })
  console.log(name, errors.length ? `ERRORS: ${errors.join(' | ')}` : 'ok')
  await context.close()
}

const walk = async (page) => {
  await page.waitForTimeout(1500)
  await page.evaluate(() => window.__city.mode('walk'))
  await page.waitForTimeout(2000)
}
const rain = async (page) => {
  await page.click('[aria-label^="Explore"]')
  await page.waitForTimeout(300)
  await page.click('button:has-text("rain")')
  await page.waitForTimeout(300)
  await page.keyboard.press('Escape')
}
const jobs = [
  { name: 'd-day-walk', w: 1360, h: 860, url: base + '?q=low', wait: 2500, actions: walk },
  { name: 'd-day-rain', w: 1360, h: 860, url: base + '?q=low', wait: 3500, actions: rain },
  { name: 'd-night-walk', w: 1360, h: 860, url: base + '?q=low&t=21.5', wait: 2500, actions: walk },
]
for (const j of jobs) await shot(j)
await browser.close()