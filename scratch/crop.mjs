// Crop a PNG via a browser page (no PIL available).
import { chromium } from 'playwright'
import fs from 'fs'

const [, , src, out, x, y, w, h, scale] = process.argv
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 4000, height: 4000 } })
const b64 = fs.readFileSync(src).toString('base64')
const img = `<img id="im" src="data:image/png;base64,${b64}" style="display:block">`
await page.setContent(`<body style="margin:0">${img}</body>`)
await page.waitForFunction(() => document.getElementById('im').complete)
const dims = await page.evaluate(() => {
  const im = document.getElementById('im')
  return { w: im.naturalWidth, h: im.naturalHeight }
})
const s = Number(scale || 1)
await page.screenshot({ path: out, clip: { x: Number(x) * s, y: Number(y) * s, width: Number(w) * s, height: Number(h) * s } })
console.log('cropped', dims, '->', out)
await browser.close()
