/** Probe: any instance within 8 m of the walk spawn (29, 0, 13)? */
import { chromium } from 'playwright'
const base = process.argv[2] ?? 'http://localhost:4173/'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const context = await browser.newContext({ viewport: { width: 1360, height: 860 } })
const page = await context.newPage()
page.on('pageerror', (e) => console.log('PAGEERR', e.message))
await page.goto(base + '?q=low', { waitUntil: 'load' })
await page.waitForTimeout(4000)
const res = await page.evaluate(() => {
  const scene = window.__city.scene
  const out = []
  const m = { elements: null }
  scene.traverse((o) => {
    if (o.isInstancedMesh && o.visible) {
      const count = o.count
      for (let i = 0; i < count; i++) {
        const mat = new (o.matrixWorld.constructor)()
        o.getMatrixAt(i, mat)
        const p = mat.elements ? { x: mat.elements[12], y: mat.elements[13], z: mat.elements[14] } : null
        if (p && Math.hypot(p.x - 29, p.z - 13) < 10) {
          out.push({ name: o.name || o.parent?.name || o.type, i, x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z) })
        }
      }
    }
  })
  return out.slice(0, 20)
})
console.log(JSON.stringify(res))
await browser.close()