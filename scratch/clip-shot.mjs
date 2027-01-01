// Zoom into the white patch at night: desktop night with a clip region.
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ configFile: '/work/city/vite.config.ts', root: '/work/city', logLevel: 'error' })
await server.listen(4184)
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const errors = []
const page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
page.on('pageerror', (e) => errors.push(e.message))
await page.goto('http://localhost:4184/?q=low&t=21.5', { waitUntil: 'networkidle' })
await page.waitForTimeout(7000)
await page.screenshot({ path: '/work/scratch/r12-night-clip.png', clip: { x: 950, y: 180, width: 410, height: 260 } })
await browser.close()
await server.close()
console.log(errors.length ? errors.join('\n') : 'console clean')
