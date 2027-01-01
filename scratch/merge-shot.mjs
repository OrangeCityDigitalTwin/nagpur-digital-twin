// Screenshot the merged app: desktop day, desktop night, phone day.
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ configFile: '/work/city/vite.config.ts', root: '/work/city', logLevel: 'error' })
await server.listen(4183)

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const errors = []

async function shoot(name, viewport, url, actions) {
  const page = await browser.newPage({ viewport })
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`) })
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`))
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.waitForTimeout(6000)
  if (actions) await actions(page)
  await page.screenshot({ path: `/work/scratch/merge-${name}.png` })
  await page.close()
}

await shoot('desktop-day', { width: 1360, height: 860 }, 'http://localhost:4183/?q=low')
await shoot('desktop-night', { width: 1360, height: 860 }, 'http://localhost:4183/?q=low&t=21.5')
await shoot('phone-day', { width: 390, height: 844 }, 'http://localhost:4183/?q=low')

// Stations tab search check on desktop: type a place query and screenshot the list
{
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
  page.on('pageerror', (e) => errors.push(`stations: ${e.message}`))
  await page.goto('http://localhost:4183/?q=low', { waitUntil: 'networkidle' })
  await page.waitForTimeout(5000)
  await page.getByRole('button', { name: /^stations/i }).first().click()
  await page.waitForTimeout(500)
  await page.fill('input[aria-label="Search stations in English or Marathi"]', 'bank')
  await page.waitForTimeout(2500)
  await page.screenshot({ path: '/work/scratch/merge-stations-search.png' })
  await page.close()
}

await browser.close()
await server.close()
console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'console clean')