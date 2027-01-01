// Late screenshot: are foreground slabs upgraded to near detail after tiles settle?
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ configFile: '/work/city/vite.config.ts', root: '/work/city', logLevel: 'error' })
await server.listen(4194)
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(e.message))
await page.goto('http://localhost:4194/?t=13', { waitUntil: 'networkidle' })
await page.waitForTimeout(26000)
await page.screenshot({ path: '/work/scratch/r14-late.png' })
await page.close()
await browser.close()
await server.close()
console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'console clean')