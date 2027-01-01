// Probe: name the mesh directly in front of the walk-mode camera.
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
await page.waitForTimeout(12000)
const report = await page.evaluate(() => {
  const c = window.__city
  const cam = c.camera
  const scene = c.scene
  cam.updateMatrixWorld(true)
  const o = cam.position.clone()
  const d = cam.getWorldDirection(o.clone())
  const hits = []
  scene.updateMatrixWorld(true)
  scene.traverse((obj) => {
    if (!obj.visible || obj.isSprite || !obj.isMesh) return
    let chain = obj
    while (chain && chain !== scene) { if (!chain.visible) return; chain = chain.parent }
    const g = obj.geometry
    if (!g.boundingBox) g.computeBoundingBox()
    const bb = g.boundingBox.clone().applyMatrix4(obj.matrixWorld)
    // slab test, t in [0, 40]
    let tmin = 0, tmax = 40
    for (const ax of ['x', 'y', 'z']) {
      const inv = 1 / (d[ax] || 1e-12)
      let t1 = (bb.min[ax] - o[ax]) * inv
      let t2 = (bb.max[ax] - o[ax]) * inv
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp }
      tmin = Math.max(tmin, t1)
      tmax = Math.min(tmax, t2)
    }
    if (tmax >= tmin && tmin > 0 && tmin < 40) {
      const m = obj.material
      const wp = obj.getWorldPosition(o.clone())
      hits.push({
        name: obj.name || obj.parent?.name || obj.type,
        parent: obj.parent?.name || '',
        gparent: obj.parent?.parent?.name || '',
        t: +tmin.toFixed(1),
        color: m && m.color ? '#' + m.color.getHexString() : '?',
        pos: [wp.x, wp.y, wp.z].map((v) => +v.toFixed(1)),
        size: [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z].map((v) => +v.toFixed(1)),
      })
    }
  })
  hits.sort((a, b) => a.t - b.t)
  return { cam: [o.x, o.y, o.z].map((v) => +v.toFixed(1)), hits: hits.slice(0, 8) }
})
console.log(JSON.stringify(report.hits.map((h) => `${h.t} ${h.name} ${h.color} pos=${h.pos} size=${h.size} parent=${h.parent}`)))
console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'console clean')
await page.close()
await browser.close()
await server.close()