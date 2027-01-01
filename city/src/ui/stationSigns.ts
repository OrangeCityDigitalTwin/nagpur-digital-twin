/**
 * Name signs above the metro stations, in the colour of their line. A station that
 * belongs to two lines (an interchange) gets one sign with both colours split down
 * the middle. Beyond the readable distance the text chip is replaced by a small round
 * marker in the line colour(s). When two signs would overlap, the nearer one stays and
 * the other moves above it; if there is no room above, it fades out.
 */
import { CanvasTexture, Group, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three'
import type { StationInfo, World } from '../contract'
import { chipRects, type ScreenRect } from '../screenRects'

/** Line colours, fetched from metro.json below; these are the fallback until it arrives. */
const LINE_COLORS: Record<string, string> = { orange: '#f97316', aqua: '#06b6d4' }
/** Below this chip pixel height the text is unreadable, so the sign becomes a dot. */
const READABLE_PX = 30
/** The round marker keeps this fraction of the screen height, whatever the distance. */
const DOT_NDC = 0.022
/** Keep signs this far from the viewport edge. */
const EDGE = 0.02

interface SignEntry {
  chip: Sprite
  dot: Sprite
  base: Vector3
  name: string
  nameMr: string
  lineIds: string[]
  size: [number, number]
  d: number
}

function chipColors(e: SignEntry): string[] {
  return e.lineIds.map((id) => LINE_COLORS[id] ?? '#7a2e0b')
}

function chipCanvas(colors: string[], name: string, nameMr: string): HTMLCanvasElement {
  const c = document.createElement('canvas')
  const g = c.getContext('2d')!
  const font = '700 52px "Noto Sans", "Noto Sans Devanagari", system-ui, sans-serif'
  const small = '600 34px "Noto Sans Devanagari", "Noto Sans", system-ui, sans-serif'
  g.font = font
  const w1 = g.measureText(name).width
  g.font = small
  c.width = Math.ceil(Math.max(w1, g.measureText(nameMr).width)) + 64
  c.height = nameMr ? 150 : 104
  // An interchange is split into its two line colours, white divider between.
  g.save()
  g.beginPath(); g.roundRect(0, 0, c.width, c.height - 18, 26); g.clip()
  if (colors.length > 1) {
    g.fillStyle = colors[0]; g.fillRect(0, 0, c.width / 2, c.height)
    g.fillStyle = colors[1]; g.fillRect(c.width / 2, 0, c.width / 2, c.height)
    g.fillStyle = '#ffffff'; g.fillRect(c.width / 2 - 2, 0, 4, c.height - 18)
  } else {
    g.fillStyle = colors[0] ?? '#7a2e0b'; g.fillRect(0, 0, c.width, c.height)
  }
  g.restore()
  g.fillStyle = colors[0] ?? '#7a2e0b'
  g.beginPath(); g.moveTo(c.width / 2 - 18, c.height - 19); g.lineTo(c.width / 2 + 18, c.height - 19); g.lineTo(c.width / 2, c.height); g.fill()
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.font = font; g.fillText(name, c.width / 2, 45)
  if (nameMr) { g.font = small; g.fillText(nameMr, c.width / 2, 100) }
  return c
}

function dotCanvas(colors: string[]): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 64
  const g = c.getContext('2d')!
  g.beginPath(); g.arc(32, 32, 30, 0, Math.PI * 2)
  g.save(); g.clip()
  if (colors.length > 1) {
    g.fillStyle = colors[0]; g.fillRect(0, 0, 32, 64)
    g.fillStyle = colors[1]; g.fillRect(32, 0, 32, 64)
    g.fillStyle = '#ffffff'; g.fillRect(30, 0, 4, 64)
  } else {
    g.fillStyle = colors[0] ?? '#7a2e0b'; g.fillRect(0, 0, 64, 64)
  }
  g.restore()
  return c
}

function setCanvas(sp: Sprite, canvas: HTMLCanvasElement): void {
  const old = sp.material.map
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  sp.material.map = map
  sp.material.needsUpdate = true
  old?.dispose()
}

/** Adds the signs; returns functions to show or hide them, to keep named ones visible and to remove them. */
export function stationSigns(world: World, stations: StationInfo[]): { show(on: boolean): void; setFocus(names: string[]): void; remove(): void } {
  const group = new Group()
  // One sign per station name: a station on two lines (Sitabuldi) is one interchange sign.
  const byName = new Map<string, { nameMr: string; at: { x: number; z: number }; lineIds: string[] }>()
  for (const s of stations) {
    const found = byName.get(s.name)
    if (found === undefined) byName.set(s.name, { nameMr: s.nameMr, at: s.at, lineIds: [s.line] })
    else if (!found.lineIds.includes(s.line)) found.lineIds.push(s.line)
  }
  const entries: SignEntry[] = []
  for (const [name, info] of byName) {
    const chip = new Sprite(new SpriteMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false }))
    chip.center.set(0.5, 0)
    chip.raycast = () => undefined
    const dot = new Sprite(new SpriteMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false }))
    dot.center.set(0.5, 0.5)
    dot.raycast = () => undefined
    const base = new Vector3(info.at.x, world.heightAt(info.at) + 34, info.at.z)
    chip.position.copy(base)
    dot.position.copy(base)
    const entry: SignEntry = { chip, dot, base, name, nameMr: info.nameMr, lineIds: info.lineIds, size: [1, 1], d: 0 }
    const chipC = chipCanvas(chipColors(entry), name, info.nameMr)
    entry.size = [chipC.width / 150, chipC.height / 150]
    setCanvas(chip, chipC)
    setCanvas(dot, dotCanvas(chipColors(entry)))
    entries.push(entry)
    group.add(chip, dot)
  }
  // The real line colours come from metro.json; redraw every sign once they arrive.
  void fetch(new URL('data/metro.json', document.baseURI).href)
    .then(r => r.json() as Promise<{ lines: { id: string; color: string }[] }>)
    .then(m => {
      for (const l of m.lines ?? []) LINE_COLORS[l.id] = l.color
      for (const e of entries) {
        const chipC = chipCanvas(chipColors(e), e.name, e.nameMr)
        e.size = [chipC.width / 150, chipC.height / 150]
        setCanvas(e.chip, chipC)
        setCanvas(e.dot, dotCanvas(chipColors(e)))
      }
    })
    .catch(() => undefined)
  world.scene.add(group)
  const focus = new Set<string>()
  const at = new Vector3()
  const right = new Vector3()
  const up = new Vector3()
  const camDir = new Vector3()
  const toBase = new Vector3()
  const off = world.onFrame(() => {
    world.camera.getWorldDirection(camDir)
    // distance from the camera to each sign, from its base position (the frame shift of the last
    // frame must not leak into the sort order)
    for (const e of entries) e.d = world.camera.position.distanceTo(e.base)
    entries.sort((a, b) => a.d - b.d)
    // screen rectangles already placed, so a sign never lands on top of a nearer one
    const taken: ScreenRect[] = []
    chipRects.list = taken
    right.setFromMatrixColumn(world.camera.matrixWorld, 0)
    up.setFromMatrixColumn(world.camera.matrixWorld, 1)
    const tanHalf = Math.tan((world.camera.fov * Math.PI) / 360)
    // The true aspect, not clamped: on a phone (aspect ~0.46) a clamped value
    // underestimates the chip's NDC width and the edge clamp lets it hang off.
    const aspect = Math.max(0.25, world.camera.aspect)
    const m = EDGE
    for (const e of entries) {
      e.chip.position.copy(e.base)
      e.dot.position.copy(e.base)
      at.copy(e.chip.position).project(world.camera)
      const inFront = at.z < 1 && e.d < 5000
      toBase.subVectors(e.base, world.camera.position)
      const dAxial = Math.max(1, toBase.dot(camDir))
      const px = Math.min(160, Math.max(9, e.d * 0.042))
      // The chip's size on screen: the world size px at distance dAxial fills px / (dAxial * tanHalf)
      // of the viewport height, so px * height / (2 * dAxial * tanHalf) pixels. Below the readable
      // threshold the text is an unreadable ribbon, so the sign becomes a round marker.
      const chipPx = (px * (world.renderer.domElement.clientHeight || 900)) / (2 * dAxial * tanHalf)
      const chipMode = inFront && chipPx >= READABLE_PX
      e.chip.visible = chipMode
      e.dot.visible = inFront && !chipMode
      if (!inFront) continue
      const collides = (r: ScreenRect): ScreenRect | undefined =>
        taken.find(t => r.x0 < t.x1 + 0.02 && r.x1 > t.x0 - 0.02 && r.y0 < t.y1 + 0.02 && r.y1 > t.y0 - 0.02)
      let rect: ScreenRect
      let shown: Sprite
      let cx = at.x
      let cy = at.y
      if (chipMode) {
        e.chip.scale.set(e.size[0] * px, e.size[1] * px, 1)
        // the anchor is the bottom middle, so the sign spans [cy, cy + H] above it
        const w = e.chip.scale.x / (dAxial * tanHalf * aspect)
        const hh = e.chip.scale.y / (dAxial * tanHalf)
        // a sign that would clip at a viewport edge is nudged back inside
        if (cx + w / 2 > 1 - m) cx = 1 - m - w / 2
        else if (cx - w / 2 < -1 + m) cx = -1 + m + w / 2
        if (cy + hh > 1 - m) cy = 1 - m - hh
        else if (cy < -1 + m) cy = -1 + m
        rect = { x0: cx - w / 2, x1: cx + w / 2, y0: cy, y1: cy + hh }
        // On wide screens the panel covers the left of the view: a sign there is behind it.
        if (aspect > 1 && rect.x1 > -1 && rect.x0 < -0.45) { e.chip.visible = false; e.dot.visible = false; continue }
        shown = e.chip
      } else {
        // A round marker at a fixed screen size: small, but always the same shape.
        const w = DOT_NDC / aspect
        const hh = DOT_NDC
        if (cx + w / 2 > 1 - m) cx = 1 - m - w / 2
        else if (cx - w / 2 < -1 + m) cx = -1 + m + w / 2
        if (cy + hh / 2 > 1 - m) cy = 1 - m - hh / 2
        else if (cy - hh / 2 < -1 + m) cy = -1 + m + hh / 2
        rect = { x0: cx - w / 2, x1: cx + w / 2, y0: cy - hh / 2, y1: cy + hh / 2 }
        e.dot.scale.set(DOT_NDC * dAxial * tanHalf, DOT_NDC * dAxial * tanHalf, 1)
        if (aspect > 1 && rect.x1 > -1 && rect.x0 < -0.45) { e.chip.visible = false; e.dot.visible = false; continue }
        shown = e.dot
      }
      // The nearer sign stays; one that would cover it moves above it, or fades out.
      if (!focus.has(e.name)) {
        const blocker = collides(rect)
        if (blocker !== undefined) {
          const gap = Math.max(0.02, (rect.y1 - rect.y0) * 0.3)
          const stacked = { x0: rect.x0, x1: rect.x1, y0: blocker.y1 + gap, y1: blocker.y1 + gap + (rect.y1 - rect.y0) }
          if (stacked.y1 <= 1 - m && collides(stacked) === undefined) {
            rect = stacked
          } else {
            shown.visible = false
            continue
          }
        }
      }
      taken.push(rect)
      shown.position.addScaledVector(right, ((rect.x0 + rect.x1) / 2 - at.x) * dAxial * tanHalf * aspect)
      shown.position.addScaledVector(up, ((chipMode ? rect.y0 : (rect.y0 + rect.y1) / 2) - at.y) * dAxial * tanHalf)
      shown.material.opacity = e.d > 4000 ? (5000 - e.d) / 1000 : 1
    }
  })
  return {
    show: (on) => { group.visible = on; if (!on) chipRects.list = [] },
    setFocus: (names) => { focus.clear(); for (const n of names) focus.add(n) },
    remove: () => {
      off()
      world.scene.remove(group)
      chipRects.list = []
      for (const e of entries) {
        e.chip.material.map?.dispose()
        e.chip.material.dispose()
        e.dot.material.map?.dispose()
        e.dot.material.dispose()
      }
    },
  }
}