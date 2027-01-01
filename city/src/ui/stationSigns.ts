/** Name signs above the metro stations, in the colour of their line. */
import { CanvasTexture, Group, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three'
import type { StationInfo, World } from '../contract'

const COLOR: Record<string, string> = { orange: '#c2410c', aqua: '#0e7490' }

function sign(s: StationInfo): Sprite {
  const c = document.createElement('canvas')
  const g = c.getContext('2d')!
  const font = '700 52px "Noto Sans", "Noto Sans Devanagari", system-ui, sans-serif'
  const small = '600 34px "Noto Sans Devanagari", "Noto Sans", system-ui, sans-serif'
  g.font = font
  const w1 = g.measureText(s.name).width
  g.font = small
  c.width = Math.ceil(Math.max(w1, g.measureText(s.nameMr).width)) + 64
  c.height = s.nameMr ? 150 : 104
  g.fillStyle = COLOR[s.line] ?? '#7a2e0b'
  g.beginPath(); g.roundRect(0, 0, c.width, c.height - 18, 26); g.fill()
  g.beginPath(); g.moveTo(c.width / 2 - 18, c.height - 19); g.lineTo(c.width / 2 + 18, c.height - 19); g.lineTo(c.width / 2, c.height); g.fill()
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.font = font; g.fillText(s.name, c.width / 2, 45)
  if (s.nameMr) { g.font = small; g.fillText(s.nameMr, c.width / 2, 100) }
  const map = new CanvasTexture(c)
  map.colorSpace = SRGBColorSpace
  const sp = new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false, toneMapped: false }))
  sp.center.set(0.5, 0)
  sp.userData.size = [c.width / 150, c.height / 150]
  sp.raycast = () => undefined
  return sp
}

/** Adds the signs; returns a function that shows or hides them and one that removes them. */
export function stationSigns(world: World, stations: StationInfo[]): { show(on: boolean): void; remove(): void } {
  const group = new Group()
  const seen = new Set<string>()
  for (const s of stations) {
    if (seen.has(s.name)) continue   // Sitabuldi belongs to both lines
    seen.add(s.name)
    const sp = sign(s)
    sp.position.set(s.at.x, world.heightAt(s.at) + 34, s.at.z)
    group.add(sp)
  }
  world.scene.add(group)
  const at = new Vector3()
  const near = (group.children as Sprite[]).map((sp) => ({ sp, d: 0 }))
  const off = world.onFrame(() => {
    for (const n of near) n.d = world.camera.position.distanceTo(n.sp.position)
    near.sort((a, b) => a.d - b.d)
    const taken: { x: number; y: number }[] = []
    for (const { sp, d } of near) {
      // a sign that would cover a nearer one stays hidden
      at.copy(sp.position).project(world.camera)
      const wide = 0.5 / Math.max(0.5, world.camera.aspect)
      sp.visible = d < 5000 && at.z < 1 && !taken.some((t) => Math.abs(t.x - at.x) < wide && Math.abs(t.y - at.y) < 0.1)
      if (!sp.visible) continue
      taken.push({ x: at.x, y: at.y })
      const h = Math.min(160, Math.max(9, d * 0.042))   // about the same size on the screen
      sp.scale.set(sp.userData.size[0] * h, sp.userData.size[1] * h, 1)
      sp.material.opacity = d > 4000 ? (5000 - d) / 1000 : 1
    }
  })
  return {
    show: (on) => { group.visible = on },
    remove: () => {
      off(); world.scene.remove(group)
      for (const sp of group.children as Sprite[]) { sp.material.map?.dispose(); sp.material.dispose() }
    },
  }
}
