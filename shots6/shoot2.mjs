import { chromium } from 'playwright'
const base = 'http://localhost:4173/'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
async function shot({ name, w, h, url, wait = 4500 }) {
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
  { name: 'day-ride', w: 1360, h: 860, url: base + '?q=low&mode=ride' },
  { name: 'night-ride', w: 1360, h: 860, url: base + '?q=low&at=21:30&mode=ride' },
  { name: 'day-station', w: 1360, h: 860, url: base + '?q=low&mode=walk&x=58&z=60' },
  { name: 'night-station', w: 1360, h: 860, url: base + '?q=low&at=21:30&mode=walk&x=58&z=60' },
]
for (const j of jobs) await shot(j)
await browser.close()
console.log('done')
