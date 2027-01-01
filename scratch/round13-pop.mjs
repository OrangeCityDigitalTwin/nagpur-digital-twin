import { chromium } from 'playwright'
import { createServer } from 'vite'
const server = await createServer({ configFile: '/work/city/vite.config.ts', root: '/work/city', logLevel: 'error' })
await server.listen(4187)
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: 2 })
await page.goto('http://localhost:4187/?q=low', { waitUntil: 'networkidle' })
await page.waitForTimeout(4000)
await page.getByRole('button', { name: /explore/i }).first().click()
await page.waitForTimeout(500)
await page.locator('.ui-pop').screenshot({ path: '/work/scratch/r13-zoom-popover-day.png' })
await browser.close()
await server.close()
console.log('done')
