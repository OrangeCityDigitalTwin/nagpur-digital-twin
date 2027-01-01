// Round-12 verification: desktop morning, desktop night, phone morning.
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ configFile: '/work/city/vite.config.ts', root: '/work/city', logLevel: 'error' })
await server.listen(4183)

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const errors = []

async function shoot(name, viewport, url, wait = 7000) {
  const page = await browser.newPage({ viewport })
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`) })
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`))
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.waitForTimeout(wait)
  await page.screenshot({ path: `/work/scratch/r12-${name}.png` })
  await page.close()
}

await shoot('morning', { width: 1360, height: 860 }, 'http://localhost:4183/?q=low&t=7')
await shoot('night', { width: 1360, height: 860 }, 'http://localhost:4183/?q=low&t=21.5')
await shoot('phone', { width: 390, height: 844 }, 'http://localhost:4183/?q=low&t=7')

await browser.close()
await server.close()
console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'console clean')