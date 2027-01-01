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

/** Adds the signs; returns functions to show or hide them, to keep named ones visible and to remove them. */
export function stationSigns(world: World, stations: StationInfo[]): { show(on: boolean): void; setFocus(names: string[]): void; remove(): void } {
  const group = new Group()
  const seen = new Set<string>()
  const focus = new Set<string>()
  for (const s of stations) {
    if (seen.has(s.name)) continue   // Sitabuldi belongs to both lines
    seen.add(s.name)
    const sp = sign(s)
    sp.position.set(s.at.x, world.heightAt(s.at) + 34, s.at.z)
    sp.userData.base = sp.position.clone()
    sp.userData.name = s.name
    group.add(sp)
  }
  world.scene.add(group)
  const at = new Vector3()
  const right = new Vector3()
  const up = new Vector3()
  const camDir = new Vector3()
  const toAt = new Vector3()
  const near = (group.children as Sprite[]).map((sp) => ({ sp, d: 0 }))
  const off = world.onFrame(() => {
    world.camera.getWorldDirection(camDir)
    // distance from the camera to each sign, from its base position (the frame shift of the last
    // frame must not leak into the sort order)
    for (const n of near) n.d = world.camera.position.distanceTo(n.sp.userData.base as Vector3)
    near.sort((a, b) => a.d - b.d)
    // screen rectangles already placed, so a sign never lands on top of a nearer one
    const taken: { x0: number; x1: number; y0: number; y1: number }[] = []
    right.setFromMatrixColumn(world.camera.matrixWorld, 0)
    up.setFromMatrixColumn(world.camera.matrixWorld, 1)
    const tanHalf = Math.tan((world.camera.fov * Math.PI) / 360)
    // The true aspect, not clamped: on a phone (aspect ~0.46) a clamped value
    // underestimates the chip's NDC width and the edge clamp lets it hang off.
    const aspect = Math.max(0.25, world.camera.aspect)
    const m = 0.02
    for (const { sp, d } of near) {
      sp.position.copy(sp.userData.base as Vector3)
      at.copy(sp.position).project(world.camera)
      sp.visible = d < 5000 && at.z < 1
      if (!sp.visible) continue
      const h = Math.min(160, Math.max(9, d * 0.042))   // about the same size on the screen
      sp.scale.set(sp.userData.size[0] * h, sp.userData.size[1] * h, 1)
      // the anchor is the bottom middle, so the sign spans [cy, cy + H] above it
      at.copy(sp.position).project(world.camera)
      // The screen size of a camera-facing quad depends on the distance along the camera axis,
      // not the straight-line distance: near the screen edge the two differ a lot, and using the
      // straight distance made the computed rectangles smaller than the chips really are, so
      // overlapping chips slipped through the check below and edge chips clipped.
      toAt.subVectors(sp.position, world.camera.position)
      const dAxial = Math.max(1, toAt.dot(camDir))
      const w = sp.scale.x / (dAxial * tanHalf * aspect)
      const hh = sp.scale.y / (dAxial * tanHalf)
      // a sign shrinks to a colour chip near the horizon: hide it before it reads as a broken pixel
      if (hh < 0.08) { sp.visible = false; continue }
      let cx = at.x
      let cy = at.y
      // a sign that would clip at a viewport edge is nudged back inside
      if (cx + w / 2 > 1 - m) cx = 1 - m - w / 2
      else if (cx - w / 2 < -1 + m) cx = -1 + m + w / 2
      if (cy + hh > 1 - m) cy = 1 - m - hh
      else if (cy < -1 + m) cy = -1 + m
      let rect = { x0: cx - w / 2, x1: cx + w / 2, y0: cy, y1: cy + hh }
      // the gap grows with the chip, so two chips never touch or overlap even when they are wide
      const gap = Math.max(0.02, hh * 0.3)
      const collides = (r: { x0: number; x1: number; y0: number; y1: number }): boolean =>
        taken.some((t) => r.x0 < t.x1 + gap && r.x1 > t.x0 - gap && r.y0 < t.y1 + gap && r.y1 > t.y0 - gap)
      // on wide screens the panel covers the left of the view: a sign there is behind it, and the part that peeks out reads as a broken chip
      sp.visible = sp.visible && !(aspect > 1 && rect.x1 > -1 && rect.x0 < -0.45)
      // a sign that would cover a nearer one is stacked right below it instead of vanishing, so a
      // dense cluster keeps more names readable; only a sign that cannot stack anywhere stays hidden
      if (sp.visible && !focus.has(sp.userData.name as string) && collides(rect)) {
        const blocker = taken.find((t) => rect.x0 < t.x1 + gap && rect.x1 > t.x0 - gap && rect.y0 < t.y1 + gap && rect.y1 > t.y0 - gap)
        const stacked = blocker && { x0: rect.x0, x1: rect.x1, y0: blocker.y0 - gap - hh, y1: blocker.y0 - gap }
        if (stacked && stacked.y0 > -1 + m && !collides(stacked)) {
          rect = stacked
          cy = rect.y0
        } else {
          sp.visible = false
        }
      }
      if (!sp.visible) continue
      taken.push(rect)
      sp.position.addScaledVector(right, (cx - at.x) * dAxial * tanHalf * aspect)
      sp.position.addScaledVector(up, (cy - at.y) * dAxial * tanHalf)
      sp.material.opacity = d > 4000 ? (5000 - d) / 1000 : 1
    }
  })
  return {
    show: (on) => { group.visible = on },
    setFocus: (names) => { focus.clear(); for (const n of names) focus.add(n) },
    remove: () => {
      off(); world.scene.remove(group)
      for (const sp of group.children as Sprite[]) { sp.material.map?.dispose(); sp.material.dispose() }
    },
  }
}
