// Zoom into the white blob area on the night view.
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ configFile: '/work/city/vite.config.ts', root: '/work/city', logLevel: 'error' })
await server.listen(4184)
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(e.message))
await page.goto('http://localhost:4184/?q=low&t=21.5', { waitUntil: 'networkidle' })
await page.waitForTimeout(6000)
await page.screenshot({ path: '/work/scratch/r13-zoom-night.png', clip: { x: 1000, y: 200, width: 360, height: 260 } })
await browser.close()
await server.close()
console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'console clean')