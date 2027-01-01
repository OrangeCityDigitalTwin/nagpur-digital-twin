// Close-up check: walk mode on the street, day.
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ configFile: '/work/city/vite.config.ts', root: '/work/city', logLevel: 'error' })
await server.listen(4193)
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(e.message))
await page.goto('http://localhost:4193/?t=13&mode=walk', { waitUntil: 'networkidle' })
await page.waitForTimeout(12000)
console.log('cam', await page.evaluate(() => { const c = window.__city.camera.position; return [c.x, c.y, c.z].map((v) => +v.toFixed(1)) }))
await page.screenshot({ path: '/work/scratch/r14-walk.png' })
await page.close()
await browser.close()
await server.close()
console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'console clean')