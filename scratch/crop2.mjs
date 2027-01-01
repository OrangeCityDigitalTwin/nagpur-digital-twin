// Crop + zoom a PNG via a browser page (no PIL available).
// usage: node crop2.mjs src out x y w h zoom
import { chromium } from 'playwright'
import fs from 'fs'

const [, , src, out, x, y, w, h, zs] = process.argv
const zoom = Number(zs || 1)
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 6000, height: 6000 } })
const b64 = fs.readFileSync(src).toString('base64')
await page.setContent(`<body style="margin:0"><img id="im" src="data:image/png;base64,${b64}" style="display:block"></body>`)
await page.waitForFunction(() => document.getElementById('im').complete)
const dims = await page.evaluate(() => {
  const im = document.getElementById('im')
  return { w: im.naturalWidth, h: im.naturalHeight }
})
await page.evaluate(z => {
  const im = document.getElementById('im')
  im.style.width = `${im.naturalWidth * z}px`
}, zoom)
await page.screenshot({ path: out, clip: { x: Number(x) * zoom, y: Number(y) * zoom, width: Number(w) * zoom, height: Number(h) * zoom } })
console.log('cropped', dims, 'x' + zoom, '->', out)
await browser.close()