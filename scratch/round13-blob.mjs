import { chromium } from 'playwright'
import { createServer } from 'vite'
const server = await createServer({ configFile: '/work/city/vite.config.ts', root: '/work/city', logLevel: 'error' })
await server.listen(4188)
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
await page.goto('http://localhost:4188/?q=low&t=21.5', { waitUntil: 'networkidle' })
await page.waitForTimeout(5000)
await page.getByRole('button', { name: /explore/i }).first().click()
await page.waitForTimeout(400)
await page.getByLabel('Metro', { exact: true }).click()   // uncheck metro layer
await page.waitForTimeout(800)
await page.keyboard.press('Escape')
await page.waitForTimeout(400)
await page.screenshot({ path: '/work/scratch/r13-blob-nometro.png', clip: { x: 1000, y: 200, width: 360, height: 260 } })
await browser.close()
await server.close()
console.log('done')
