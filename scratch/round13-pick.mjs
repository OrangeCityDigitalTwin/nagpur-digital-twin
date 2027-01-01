// Click the white blob at night and report what the picker says.
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ configFile: '/work/city/vite.config.ts', root: '/work/city', logLevel: 'error' })
await server.listen(4185)
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(e.message))
await page.goto('http://localhost:4185/?q=low&t=21.5', { waitUntil: 'networkidle' })
await page.waitForTimeout(6000)
for (const [x, y] of [[1180, 300], [1250, 320], [1290, 340]]) {
  await page.mouse.click(x, y)
  await page.waitForTimeout(700)
  const card = await page.evaluate(() => {
    const el = document.querySelector('[class*="infocard"], [data-infocard], aside[aria-label], [role="dialog"]')
    return el ? el.textContent.slice(0, 300) : null
  })
  console.log(`click ${x},${y} ->`, card)
  // close card if open
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
}
await page.screenshot({ path: '/work/scratch/r13-pick.png', clip: { x: 1000, y: 200, width: 360, height: 300 } })
await browser.close()
await server.close()
console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'console clean')