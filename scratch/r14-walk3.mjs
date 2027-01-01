// Walk mode: back away from the spawn to see what the black slab is.
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ configFile: '/work/city/vite.config.ts', root: '/work/city', logLevel: 'error' })
await server.listen(4197)
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(e.message))
await page.goto('http://localhost:4197/?t=13&mode=walk', { waitUntil: 'networkidle' })
await page.waitForTimeout(20000)
// back away for 3 seconds
await page.keyboard.down('s')
await page.waitForTimeout(3000)
await page.keyboard.up('s')
await page.waitForTimeout(500)
await page.screenshot({ path: '/work/scratch/r14-walk4.png' })
await page.close()
await browser.close()
await server.close()
console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'console clean')