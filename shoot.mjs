/** Capture check pictures for the fresh-eyes pass. Usage: node shoot.mjs <baseUrl> */
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

mkdirSync('/work/shots', { recursive: true })
const base = process.argv[2] ?? 'http://localhost:4178/'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })

async function shot({ name, w, h, url, tab, reduced = false, ticket = false, wait = 2200 }) {
  const context = await browser.newContext({
    viewport: { width: w, height: h },
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(url, { waitUntil: 'load' })
  if (tab) await page.click(`#ui-tab-${tab}`)
  await page.waitForTimeout(wait)
  if (ticket) {
    await page.click('.fare-buy')
    await page.waitForTimeout(1500)
  }
  await page.screenshot({ path: `/work/shots/${name}.png` })
  console.log(name, errors.length ? `ERRORS: ${errors.join(' | ')}` : 'ok')
  await context.close()
}

const Q = '?q=low'
const jobs = [
  // desktop 1360, day
  { name: '1360-day-fares', w: 1360, h: 900, url: base + Q, tab: 'fares' },
  { name: '1360-day-trip', w: 1360, h: 900, url: base + Q, tab: 'trip' },
  { name: '1360-day-stations', w: 1360, h: 900, url: base + Q, tab: 'stations' },
  { name: '1360-day-city', w: 1360, h: 900, url: base + Q, tab: 'city' },
  { name: '1360-day-learn', w: 1360, h: 900, url: base + Q, tab: 'learn' },
  { name: '1360-day-ticket', w: 1360, h: 900, url: base + Q, tab: 'fares', ticket: true },
  { name: '1360-day-ride', w: 1360, h: 900, url: base + Q + '&mode=ride', wait: 4000 },
  { name: '1360-day-refs', w: 1360, h: 900, url: base + 'references.html', wait: 1200 },
  // desktop 1360, night
  { name: '1360-night-fares', w: 1360, h: 900, url: base + Q + '&at=21:30', tab: 'fares' },
  { name: '1360-night-city', w: 1360, h: 900, url: base + Q + '&at=21:30', tab: 'city' },
  { name: '1360-night-learn', w: 1360, h: 900, url: base + Q + '&at=21:30', tab: 'learn' },
  { name: '1360-night-trip', w: 1360, h: 900, url: base + Q + '&at=21:30', tab: 'trip' },
  // phone 360, day
  { name: '360-day-fares', w: 360, h: 780, url: base + Q, tab: 'fares' },
  { name: '360-day-trip', w: 360, h: 780, url: base + Q, tab: 'trip' },
  { name: '360-day-stations', w: 360, h: 780, url: base + Q, tab: 'stations' },
  { name: '360-day-city', w: 360, h: 780, url: base + Q, tab: 'city' },
  { name: '360-day-learn', w: 360, h: 780, url: base + Q, tab: 'learn' },
  { name: '360-day-ticket', w: 360, h: 780, url: base + Q, tab: 'fares', ticket: true },
  // phone 360, night
  { name: '360-night-city', w: 360, h: 780, url: base + Q + '&at=21:30', tab: 'city' },
  // phone 390
  { name: '390-day-fares', w: 390, h: 844, url: base + Q, tab: 'fares' },
  { name: '390-day-learn', w: 390, h: 844, url: base + Q, tab: 'learn' },
  // tablet 768
  { name: '768-day-fares', w: 768, h: 1024, url: base + Q, tab: 'fares' },
  { name: '768-day-city', w: 768, h: 1024, url: base + Q, tab: 'city' },
  { name: '768-night-fares', w: 768, h: 1024, url: base + Q + '&at=21:30', tab: 'fares' },
  // reduced motion, learn tab
  { name: '1360-learn-reduced', w: 1360, h: 900, url: base + Q, tab: 'learn', reduced: true },
]

for (const j of jobs) await shot(j)
await browser.close()
console.log('done')