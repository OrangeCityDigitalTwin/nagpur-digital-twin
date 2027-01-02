import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage()
await page.goto('http://localhost:4173/?q=low', { waitUntil: 'load' })
await page.waitForTimeout(2500)
await page.evaluate(() => window.__city.mode('walk'))
await page.waitForTimeout(3500)
const info = await page.evaluate(() => {
  const c = window.__city.camera
  const dir = new (window.__city.camera.constructor === Object ? Object : Object)()
  // use three via the scene's constructor chain is messy; compute manually
  const p = c.position
  // find nearest prop meshes
  const near = []
  window.__city.scene.traverse((o) => {
    if (o.isMesh && o.visible) {
      const wp = o.getWorldPosition(new o.position.constructor())
      const d = Math.hypot(wp.x - p.x, wp.z - p.z)
      if (d < 8 && o.name) near.push({ name: o.name, d: +d.toFixed(1), y: +wp.y.toFixed(1) })
    }
  })
  return { pos: { x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(1) }, near: near.slice(0, 10) }
})
console.log(JSON.stringify(info, null, 1))
await browser.close()
