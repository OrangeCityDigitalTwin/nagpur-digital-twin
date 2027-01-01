// Probe what the white night blobs are: raycast at their screen positions.
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ configFile: '/work/city/vite.config.ts', root: '/work/city', logLevel: 'error' })
await server.listen(4185)
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
await page.goto('http://localhost:4185/?q=low&t=21.5', { waitUntil: 'networkidle' })
await page.waitForTimeout(7000)
const picks = await page.evaluate(() => {
  const w = window.__city
  return {
    blob1: w.pick(1190, 305),
    blob2: w.pick(1230, 320),
    state: w.state(),
  }
})
console.log(JSON.stringify(picks, null, 1))
await browser.close()
await server.close()
