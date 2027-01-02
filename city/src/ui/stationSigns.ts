/**
 * Name signs above the metro stations, in the colour of their line. A station that
 * belongs to two lines (an interchange) gets one sign with both colours split down
 * the middle. Beyond the readable distance the text chip is replaced by a small round
 * marker in the line colour(s). No chip grows past 180 px on screen (130 px on a
 * phone) and none shows closer than 40 m. When two signs would overlap, the nearer
 * one stays and the other moves above it; if there is no room above, it fades out.
 * A focused sign — the endpoints of the planned trip or a tapped station — is drawn
 * slightly larger, and it too steps aside for a nearer sign, but it is never hidden.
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
/** Keep signs this many pixels from the viewport edge. 16 px reads as a deliberate
 *  margin; 10 px let a chip look stuck to the glass on a wide screen. */
const EDGE = 16
/** Closer than this, a sign would tower over the whole view, so it stays hidden. */
const NEAR = 40

/** The on-screen rectangle of a DOM element in NDC, or null when it is absent or hidden. */
function domRect(sel: string, vw: number, vh: number): ScreenRect | null {
  const el = document.querySelector(sel)
  if (el === null) return null
  const r = el.getBoundingClientRect()
  if (r.width < 2 || r.height < 2) return null
  return {
    x0: (2 * r.left) / vw - 1,
    x1: (2 * r.right) / vw - 1,
    y0: 1 - (2 * r.bottom) / vh,
    y1: 1 - (2 * r.top) / vh,
  }
}

/**
 * The screen rectangles the DOM chrome covers, measured from the live elements so their real
 * height counts — an open time card or a wrapped row on a narrow phone is taller than any
 * fixed guess. The Explore and time card row, the streaming pill, an open Explore popover,
 * the panel itself, and on desktop the right rail and credit corner. A sign that would sit
 * behind one of these moves out from under it, or fades; the world's label pills read the
 * same list, so they stay clear of the chrome too.
 */
function chromeRects(vw: number, vh: number): ScreenRect[] {
  const up = (px: number): number => (2 * px) / vh
  const across = (px: number): number => (2 * px) / vw
  const phone = vw <= 767
  const rects: ScreenRect[] = []
  const add = (r: ScreenRect | null): void => { if (r !== null) rects.push(r) }
  add(domRect('.ui-toprow', vw, vh)) // the Explore and time card row, at its real height
  add(domRect('.ui-loadline', vw, vh)) // the streaming pill while the city loads
  add(domRect('.ui-pop', vw, vh)) // the open Explore popover
  add(domRect('.ui-panel', vw, vh)) // the panel: left of the view on desktop, the sheet on phones
  if (!phone) {
    add(domRect('.ui-rail', vw, vh)) // the right rail
    add(domRect('.ui-credit', vw, vh)) // the credit corner
  }
  if (rects.length === 0) {
    // fallback for the first frames before the DOM is there
    rects.push(
      phone
        ? { x0: -1, x1: 1, y0: 1 - up(88), y1: 1 }
        : { x0: 1 - across(410), x1: 1, y0: 1 - up(66), y1: 1 },
    )
    if (phone) rects.push({ x0: -1, x1: 1, y0: -1, y1: -1 + up(124) })
    else {
      rects.push({ x0: 1 - across(64), x1: 1, y0: -up(170), y1: up(170) })
      rects.push({ x0: 1 - across(330), x1: 1, y0: -1, y1: -1 + up(70) })
    }
  }
  return rects
}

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

/** WCAG relative luminance of one 0-255 channel. */
function channelLum(c: number): number {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
}

/** Contrast of white text on a colour. */
function whiteContrast(r: number, g: number, b: number): number {
  const l = 0.2126 * channelLum(r) + 0.7152 * channelLum(g) + 0.0722 * channelLum(b)
  return 1.05 / (l + 0.05)
}

/**
 * Darken a line colour until white text on it reads at 4.5:1 or better. The raw line
 * colours (#f97316 orange, #06b6d4 aqua) sit near 2.5:1 under white text; the darker
 * variants keep the line recognisable and the sign readable, the way the panel itself
 * only puts white on orange from #c2410c on.
 */
function readableBg(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  let r = (n >> 16) & 255
  let g = (n >> 8) & 255
  let b = n & 255
  let s = 1
  while (whiteContrast(r * s, g * s, b * s) < 4.5 && s > 0.02) s *= 0.95
  return `#${[r, g, b].map((c) => Math.round(Math.min(255, Math.max(0, c * s))).toString(16).padStart(2, '0')).join('')}`
}

function chipColors(e: SignEntry): string[] {
  return e.lineIds.map((id) => readableBg(LINE_COLORS[id] ?? '#7a2e0b'))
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
    // depthTest off, like the label pills: a chip sliced in half by a nearer building
    // reads as a clipped sign, so it draws over the scene instead
    const chip = new Sprite(new SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false, toneMapped: false }))
    chip.center.set(0.5, 0)
    chip.raycast = () => undefined
    const dot = new Sprite(new SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false, toneMapped: false }))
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
    // screen rectangles already placed, so a sign never lands on top of a nearer one;
    // the DOM chrome counts as taken from the start, so no sign hides behind it
    const el = world.renderer.domElement
    const taken: ScreenRect[] = chromeRects(el.clientWidth || 1360, el.clientHeight || 860)
    chipRects.list = taken
    right.setFromMatrixColumn(world.camera.matrixWorld, 0)
    up.setFromMatrixColumn(world.camera.matrixWorld, 1)
    const tanHalf = Math.tan((world.camera.fov * Math.PI) / 360)
    // The true aspect, not clamped: on a phone (aspect ~0.46) a clamped value
    // underestimates the chip's NDC width and the edge clamp lets it hang off.
    const aspect = Math.max(0.25, world.camera.aspect)
    const clientH = world.renderer.domElement.clientHeight || 900
    const clientW = world.renderer.domElement.clientWidth || 1400
    // The edge margin in pixels (EDGE), per axis. An NDC margin of 0.02 is only ~4 px on a
    // 390 px phone, which reads as a chip stuck to the screen edge; 2*EDGE/clientW is EDGE px.
    const m = (2 * EDGE) / clientW
    const my = (2 * EDGE) / clientH
    // (2*EDGE/clientW is EDGE pixels in NDC x, since 1 NDC unit is clientW/2 px.)
    // The DOM control row at the top of the screen (Explore + time card, full width on a
    // phone): a sign that would hide under it is nudged just below it instead. The row is
    // measured, not guessed: an open time card or a wrapped row on a narrow phone is taller
    // than any fixed pixel line, and a sign nudged to a too-low line lands under it.
    const rowRect = domRect('.ui-toprow', clientW, clientH)
    const rowTop = rowRect !== null ? rowRect.y0 : 1 - (2 * (clientW < 700 ? 100 : 70)) / clientH
    const rowLeft = rowRect !== null ? rowRect.x0 : (clientW < 700 ? -1 : 1 - (2 * 350) / clientW)
    const widthCap = clientW < 700 ? 130 : 180
    for (const e of entries) {
      e.chip.position.copy(e.base)
      e.dot.position.copy(e.base)
      // A sign closer than 40 m would tower over the whole view, so it stays hidden.
      if (e.d < NEAR) { e.chip.visible = false; e.dot.visible = false; continue }
      at.copy(e.chip.position).project(world.camera)
      const inFront = at.z < 1 && e.d < 5000
      // A station outside the view must not leave a sign stuck to the screen edge:
      // clamping such a sign to the border puts it far from anything it names.
      const inView = at.z < 1 && Math.abs(at.x) <= 1 + (2 * 24) / clientW && Math.abs(at.y) <= 1 + (2 * 24) / clientH
      if (!inView) { e.chip.visible = false; e.dot.visible = false; continue }
      toBase.subVectors(e.base, world.camera.position)
      const dAxial = Math.max(1, toBase.dot(camDir))
      let px = Math.min(160, Math.max(9, e.d * 0.042))
      // The endpoints of the planned trip and the tapped station read a little larger, so
      // they stand out in the crowded centre of the view. Applied before the width cap,
      // so an emphasised chip still never grows past 180/130 px.
      px *= focus.has(e.name) ? 1.12 : 1
      // The chip's size on screen: the world size px at distance dAxial fills px / (dAxial * tanHalf)
      // of the viewport height, so px * height / (2 * dAxial * tanHalf) pixels. Below the readable
      // threshold the text is an unreadable ribbon, so the sign becomes a round marker.
      let chipPx = (px * clientH) / (2 * dAxial * tanHalf)
      // The chip's on-screen width never passes the cap: 180 px on desktop, 130 px on a phone.
      const widthPx = chipPx * e.size[0]
      if (widthPx > widthCap) {
        px *= widthCap / widthPx
        chipPx *= widthCap / widthPx
      }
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
        if (cy + hh > 1 - my) cy = 1 - my - hh
        else if (cy < -1 + my) cy = -1 + my
        if (cy + hh > rowTop && cx + w / 2 > rowLeft) cy = rowTop - hh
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
        if (cy + hh / 2 > 1 - my) cy = 1 - my - hh / 2
        else if (cy - hh / 2 < -1 + my) cy = -1 + my + hh / 2
        if (cy + hh / 2 > rowTop && cx + w / 2 > rowLeft) cy = rowTop - hh / 2
        rect = { x0: cx - w / 2, x1: cx + w / 2, y0: cy - hh / 2, y1: cy + hh / 2 }
        e.dot.scale.set(DOT_NDC * dAxial * tanHalf, DOT_NDC * dAxial * tanHalf, 1)
        if (aspect > 1 && rect.x1 > -1 && rect.x0 < -0.45) { e.chip.visible = false; e.dot.visible = false; continue }
        shown = e.dot
      }
      // The nearer sign stays; one that would cover it moves above it, then below it. An
      // unfocused sign fades out when there is no room; a focused one stays where it is,
      // since the tapped station's sign must never disappear.
      const blocker = collides(rect)
      if (blocker !== undefined) {
        const h = rect.y1 - rect.y0
        const gap = Math.max(0.02, h * 0.3)
        // stack above or below the blocker, keeping every edge inside the viewport
        // (HEAD's edge check), but stacking above can push a sign back under the DOM
        // control row; then it stacks below instead (incoming check).
        const stacked = { x0: rect.x0, x1: rect.x1, y0: blocker.y1 + gap, y1: blocker.y1 + gap + h }
        const under = { x0: rect.x0, x1: rect.x1, y0: blocker.y0 - gap - h, y1: blocker.y0 - gap }
        const aboveOk = stacked.y0 >= -1 + my && stacked.y1 <= 1 - my && (stacked.y1 <= rowTop || rect.x1 <= rowLeft) && collides(stacked) === undefined
        const belowOk = under.y0 >= -1 + my && under.y1 <= 1 - my && collides(under) === undefined
        if (aboveOk) rect = stacked
        else if (belowOk) rect = under
        else if (!focus.has(e.name)) {
          shown.visible = false
          continue
        }
      }
      taken.push(rect)
      shown.position.addScaledVector(right, ((rect.x0 + rect.x1) / 2 - at.x) * dAxial * tanHalf * aspect)
      shown.position.addScaledVector(up, ((chipMode ? rect.y0 : (rect.y0 + rect.y1) / 2) - at.y) * dAxial * tanHalf)
      // A chip whose text is still legible stays fully opaque: fading it between 4000 and
      // 5000 m made readable signs look half-rendered. Only the round markers — pips with
      // no text — fade with distance, which keeps the depth cue without hurting legibility.
      shown.material.opacity = shown === e.dot && e.d > 4000 ? Math.max(0, (5000 - e.d) / 1000) : 1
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