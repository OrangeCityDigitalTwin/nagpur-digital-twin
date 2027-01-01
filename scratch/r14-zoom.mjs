// Zoom into the right-edge road line at night.
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ configFile: '/work/city/vite.config.ts', root: '/work/city', logLevel: 'error' })
await server.listen(4192)
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
await page.goto('http://localhost:4192/?t=22.5', { waitUntil: 'networkidle' })
await page.waitForTimeout(9000)
await page.screenshot({ path: '/work/scratch/r14-zoom-road.png', clip: { x: 1000, y: 250, width: 360, height: 360 } })
await page.close()
await browser.close()
await server.close()
console.log('done')