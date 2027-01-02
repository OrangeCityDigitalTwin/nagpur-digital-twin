/** Tidy name signs from labels.json: a small icon and a colour per kind, a view
 *  range per importance rank, at most 12 signs at once (4 on a phone), never
 *  covering each other or the station signs. Signs closer than 40 m stay hidden
 *  and none grows past 180 px on screen (140 px on a phone). Duplicate names
 *  within 300 m are merged into one sign. */
import { CanvasTexture, Group, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three'
import type { PerspectiveCamera, Scene } from 'three'
import type { Spot } from '../contract'
import { chipRects } from '../screenRects'

export interface LabelsFile {
  credit: string
  dataDate: string
  columns: string[]
  labels: [string, string, number, number, string, number][]
}

export interface LabelRow { name: string; nameMr: string; x: number; z: number; kind: string; rank: number }

interface LabelHost {
  scene: Scene
  camera: PerspectiveCamera
  onFrame(fn: () => void): () => void
  /** The metro station spots, so a label never lands on a station sign. */
  stationSpots(): Spot[]
  /** The viewport size in pixels, so on-screen sizes can be capped. */
  viewport(): { w: number; h: number }
}

/** Rank 1 is seen from farthest, rank 4 only from close by. */
const RANK_RANGE: Record<number, number> = { 1: 3500, 2: 1500, 3: 650, 4: 300 }

/** Sort penalty: when the sign cap is reached, sights, parks, markets and colleges
 *  win over hospitals, pharmacies and ATMs, so the far ones drop first. */
const KIND_PREFER: Record<string, number> = {
  sight: 0, park: 0, college: 0, school: 0, food: 0, shop: 0,
  worship: 400, public: 400, hotel: 400, rail: 400, area: 500, water: 600,
  bus: 900, bank: 1100, building: 1200, atm: 1800, fuel: 1800, pharmacy: 2200, hospital: 3000,
}

/** Keeps a sign name short enough to stay inside the on-screen width cap. */
function fitName(name: string): string {
  if (name.length <= 24) return name
  const cut = name.slice(0, 24)
  const sp = cut.lastIndexOf(' ')
  return (sp >= 8 ? cut.slice(0, sp) : cut) + '…'
}

interface KindStyle { bg: string; icon: string }

const KIND_STYLE: Record<string, KindStyle> = {
  shop: { bg: '#b45309', icon: 'bag' },
  hospital: { bg: '#b91c1c', icon: 'cross' },
  worship: { bg: '#7c3aed', icon: 'flame' },
  park: { bg: '#15803d', icon: 'tree' },
  food: { bg: '#ea580c', icon: 'fork' },
  area: { bg: '#64748b', icon: 'pin' },
  public: { bg: '#1d4ed8', icon: 'dome' },
  school: { bg: '#0f766e', icon: 'book' },
  bank: { bg: '#475569', icon: 'columns' },
  hotel: { bg: '#9d174d', icon: 'bed' },
  bus: { bg: '#a16207', icon: 'bus' },
  fuel: { bg: '#ca8a04', icon: 'pump' },
  pharmacy: { bg: '#059669', icon: 'pill' },
  college: { bg: '#4f46e5', icon: 'cap' },
  sight: { bg: '#d97706', icon: 'star' },
  atm: { bg: '#52525b', icon: 'card' },
  building: { bg: '#78716c', icon: 'towers' },
  rail: { bg: '#334155', icon: 'train' },
  water: { bg: '#0e7490', icon: 'wave' },
}

/** Turns the raw rows of labels.json into label rows, skipping empty names. */
export function parseLabels(file: LabelsFile | null): LabelRow[] {
  if (!file || !Array.isArray(file.labels)) return []
  const out: LabelRow[] = []
  for (const row of file.labels) {
    const name = (row[0] ?? '').trim()
    if (!name) continue
    out.push({ name, nameMr: (row[1] ?? '').trim(), x: row[2], z: row[3], kind: row[4], rank: row[5] })
  }
  return out
}

/** Merges duplicate names within 300 m, keeping the more important rank first. */
export function mergeDuplicateNames(rows: LabelRow[]): LabelRow[] {
  const sorted = [...rows].sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
  const kept: LabelRow[] = []
  const seen = new Map<string, LabelRow[]>()
  for (const r of sorted) {
    const key = r.name.toLowerCase()
    let near = seen.get(key)
    if (!near) { near = []; seen.set(key, near) }
    if (near.some((o) => Math.hypot(o.x - r.x, o.z - r.z) < 300)) continue
    near.push(r)
    kept.push(r)
  }
  return kept
}

interface Rect { x0: number; x1: number; y0: number; y1: number }

function overlaps(a: Rect, b: Rect): boolean {
  const gap = 0.03
  return a.x0 < b.x1 + gap && a.x1 > b.x0 - gap && a.y0 < b.y1 + gap && a.y1 > b.y0 - gap
}

/** Edges of the DOM chrome (left panel, top bar, folded bottom sheet, right button column)
 *  in NDC, so a pill that straddles one is hidden instead of being cut in half by it. */
function chromeEdge(vp: { w: number; h: number }, phone: boolean): Rect[] {
  const out: Rect[] = []
  // The top row of DOM controls: a full-width strip on phones, but on desktop only the
  // Explore + time card cluster at the top right (the middle of the top edge is empty sky).
  if (phone) out.push({ x0: -1, x1: 1, y0: 1 - (2 * 100) / vp.h, y1: 1 })
  else out.push({ x0: 1 - (2 * 350) / vp.w, x1: 1, y0: 1 - (2 * 70) / vp.h, y1: 1 })
  // The folded bottom sheet covers the bottom of a phone screen; desktop has no bottom bar.
  if (phone) out.push({ x0: -1, x1: 1, y0: -1, y1: -1 + (2 * 115) / vp.h })
  // The left panel on desktop and the zoom/locate button column on both.
  if (!phone) out.push({ x0: -1, x1: -1 + (2 * 356) / vp.w, y0: -1, y1: 1 })
  out.push({ x0: 1 - (2 * (phone ? 64 : 60)) / vp.w, x1: 1, y0: -1, y1: 1 })
  return out
}

/** The on-screen rectangles of the station signs, so labels never cover them. */
function stationRects(host: LabelHost, cam: PerspectiveCamera, tanHalf: number, aspect: number, vp: { w: number; h: number }): Rect[] {
  const out: Rect[] = []
  const v = new Vector3()
  for (const s of host.stationSpots()) {
    v.set(s.x, 30, s.z)
    const d = cam.position.distanceTo(v)
    if (d < 40) continue // station signs closer than 40 m stay hidden (stationSigns.ts)
    v.project(cam)
    if (v.z >= 1 || v.z <= -1) continue
    // The station sign is 9 to 160 pixels tall on screen (stationSigns.ts), anchored at its bottom,
    // and its width never passes the on-screen cap (130 px on a phone, 180 px on desktop).
    const px = Math.min(160, Math.max(9, d * 0.042))
    let hh = px / Math.max(1, d * tanHalf)
    const widthPx = (px * vp.h / (2 * Math.max(1, d * tanHalf))) * 3.0
    const wCap = vp.w < 700 ? 130 : 180
    if (widthPx > wCap) hh *= wCap / widthPx
    const hw = (hh * 3.0) / aspect
    out.push({ x0: v.x - hw, x1: v.x + hw, y0: v.y, y1: v.y + hh })
  }
  return out
}

/** Draws one kind icon in a s×s box at (x, y); the grid below is 24 units wide. */
function drawIcon(g: CanvasRenderingContext2D, icon: string, x: number, y: number, s: number, bg: string): void {
  g.save()
  g.translate(x, y)
  const u = s / 24
  g.fillStyle = '#fff'
  g.strokeStyle = '#fff'
  g.lineWidth = 2 * u
  switch (icon) {
    case 'bag':
      g.beginPath(); g.moveTo(4 * u, 8 * u); g.lineTo(20 * u, 8 * u); g.lineTo(18 * u, 22 * u); g.lineTo(6 * u, 22 * u); g.closePath(); g.fill()
      g.beginPath(); g.arc(12 * u, 9 * u, 4 * u, Math.PI, 2 * Math.PI); g.stroke()
      break
    case 'cross':
      g.fillRect(9 * u, 3 * u, 6 * u, 18 * u); g.fillRect(3 * u, 9 * u, 18 * u, 6 * u)
      break
    case 'flame':
      g.beginPath(); g.moveTo(12 * u, 2 * u); g.quadraticCurveTo(20 * u, 12 * u, 12 * u, 22 * u); g.quadraticCurveTo(4 * u, 12 * u, 12 * u, 2 * u); g.fill()
      break
    case 'tree':
      g.beginPath(); g.arc(12 * u, 9 * u, 7 * u, 0, Math.PI * 2); g.fill()
      g.fillRect(10.5 * u, 14 * u, 3 * u, 8 * u)
      break
    case 'fork':
      g.fillRect(7 * u, 12 * u, 2 * u, 10 * u)
      for (let i = 0; i < 3; i++) g.fillRect(4.5 * u + i * 2.5 * u, 3 * u, 1.5 * u, 7 * u)
      g.fillRect(4.5 * u, 9 * u, 6.5 * u, 3 * u)
      g.beginPath(); g.ellipse(17 * u, 6 * u, 3 * u, 4.5 * u, 0, 0, Math.PI * 2); g.fill()
      g.fillRect(16 * u, 10 * u, 2 * u, 12 * u)
      break
    case 'pin':
      g.beginPath(); g.arc(12 * u, 9 * u, 6 * u, 0, Math.PI * 2); g.fill()
      g.beginPath(); g.moveTo(7 * u, 12 * u); g.lineTo(12 * u, 22 * u); g.lineTo(17 * u, 12 * u); g.closePath(); g.fill()
      g.fillStyle = bg
      g.beginPath(); g.arc(12 * u, 9 * u, 2.5 * u, 0, Math.PI * 2); g.fill()
      break
    case 'dome':
      g.beginPath(); g.arc(12 * u, 12 * u, 7 * u, Math.PI, 2 * Math.PI); g.fill()
      g.fillRect(11 * u, 2 * u, 2 * u, 3 * u)
      g.fillRect(4 * u, 12 * u, 16 * u, 2 * u)
      g.fillRect(6 * u, 14 * u, 12 * u, 8 * u)
      break
    case 'book':
      g.beginPath(); g.moveTo(12 * u, 6 * u); g.lineTo(3 * u, 4 * u); g.lineTo(3 * u, 18 * u); g.lineTo(12 * u, 20 * u); g.closePath(); g.fill()
      g.beginPath(); g.moveTo(12 * u, 6 * u); g.lineTo(21 * u, 4 * u); g.lineTo(21 * u, 18 * u); g.lineTo(12 * u, 20 * u); g.closePath(); g.fill()
      break
    case 'columns':
      g.beginPath(); g.moveTo(12 * u, 2 * u); g.lineTo(22 * u, 8 * u); g.lineTo(2 * u, 8 * u); g.closePath(); g.fill()
      g.fillRect(4 * u, 9 * u, 3 * u, 10 * u); g.fillRect(10.5 * u, 9 * u, 3 * u, 10 * u); g.fillRect(17 * u, 9 * u, 3 * u, 10 * u)
      g.fillRect(2 * u, 20 * u, 20 * u, 2.5 * u)
      break
    case 'bed':
      g.fillRect(2 * u, 8 * u, 3 * u, 12 * u)
      g.fillRect(5 * u, 15 * u, 17 * u, 5 * u)
      g.fillRect(6 * u, 11 * u, 6 * u, 4 * u)
      break
    case 'bus':
      g.beginPath(); g.roundRect(3 * u, 5 * u, 18 * u, 14 * u, 3 * u); g.fill()
      g.fillStyle = bg
      g.fillRect(5 * u, 7 * u, 6 * u, 4 * u); g.fillRect(13 * u, 7 * u, 6 * u, 4 * u)
      g.fillStyle = '#fff'
      g.beginPath(); g.arc(7 * u, 19 * u, 2.5 * u, 0, Math.PI * 2); g.fill()
      g.beginPath(); g.arc(17 * u, 19 * u, 2.5 * u, 0, Math.PI * 2); g.fill()
      break
    case 'pump':
      g.fillRect(5 * u, 4 * u, 9 * u, 15 * u)
      g.fillRect(3 * u, 19 * u, 13 * u, 2 * u)
      g.fillStyle = bg
      g.fillRect(7 * u, 6 * u, 5 * u, 4 * u)
      g.fillStyle = '#fff'
      g.beginPath(); g.moveTo(14 * u, 7 * u); g.lineTo(18 * u, 7 * u); g.lineTo(18 * u, 14 * u); g.stroke()
      g.fillRect(16.5 * u, 14 * u, 3 * u, 3 * u)
      break
    case 'pill':
      g.save(); g.translate(12 * u, 12 * u); g.rotate(-Math.PI / 4)
      g.beginPath(); g.roundRect(-9 * u, -4 * u, 18 * u, 8 * u, 4 * u); g.fill()
      g.fillStyle = bg
      g.fillRect(-0.75 * u, -4 * u, 1.5 * u, 8 * u)
      g.restore()
      break
    case 'cap':
      g.beginPath(); g.moveTo(12 * u, 4 * u); g.lineTo(23 * u, 9 * u); g.lineTo(12 * u, 14 * u); g.lineTo(1 * u, 9 * u); g.closePath(); g.fill()
      g.beginPath(); g.moveTo(5 * u, 12 * u); g.lineTo(5 * u, 18 * u); g.quadraticCurveTo(12 * u, 22 * u, 19 * u, 18 * u); g.lineTo(19 * u, 12 * u); g.lineTo(12 * u, 15.5 * u); g.closePath(); g.fill()
      g.beginPath(); g.moveTo(21 * u, 10 * u); g.lineTo(21 * u, 17 * u); g.stroke()
      break
    case 'star':
      g.beginPath()
      for (let i = 0; i < 10; i++) {
        const r = (i % 2 === 0 ? 10 : 4.5) * u
        const a = -Math.PI / 2 + (i * Math.PI) / 5
        const px = 12 * u + r * Math.cos(a)
        const py = 12 * u + r * Math.sin(a)
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py)
      }
      g.closePath(); g.fill()
      break
    case 'card':
      g.beginPath(); g.roundRect(2 * u, 6 * u, 20 * u, 13 * u, 2 * u); g.fill()
      g.fillStyle = bg
      g.fillRect(2 * u, 9 * u, 20 * u, 3 * u)
      g.fillStyle = '#fff'
      g.fillRect(4 * u, 14 * u, 6 * u, 3 * u)
      break
    case 'towers':
      g.fillRect(2 * u, 12 * u, 5 * u, 10 * u)
      g.fillRect(9 * u, 5 * u, 6 * u, 17 * u)
      g.fillRect(17 * u, 9 * u, 5 * u, 13 * u)
      g.fillStyle = bg
      for (let yy = 0; yy < 3; yy++) for (let xx = 0; xx < 2; xx++) g.fillRect((10 + xx * 2.5) * u, (7 + yy * 4) * u, 1.2 * u, 1.6 * u)
      break
    case 'train':
      g.beginPath(); g.roundRect(5 * u, 3 * u, 14 * u, 16 * u, 3 * u); g.fill()
      g.fillStyle = bg
      g.fillRect(7 * u, 6 * u, 10 * u, 5 * u)
      g.fillStyle = '#fff'
      g.beginPath(); g.arc(8 * u, 15 * u, 1.5 * u, 0, Math.PI * 2); g.fill()
      g.beginPath(); g.arc(16 * u, 15 * u, 1.5 * u, 0, Math.PI * 2); g.fill()
      g.fillRect(4 * u, 20 * u, 16 * u, 2 * u)
      break
    case 'wave':
      g.beginPath(); g.moveTo(3 * u, 10 * u); g.quadraticCurveTo(7.5 * u, 5 * u, 12 * u, 10 * u); g.quadraticCurveTo(16.5 * u, 15 * u, 21 * u, 10 * u); g.stroke()
      g.beginPath(); g.moveTo(3 * u, 17 * u); g.quadraticCurveTo(7.5 * u, 12 * u, 12 * u, 17 * u); g.quadraticCurveTo(16.5 * u, 22 * u, 21 * u, 17 * u); g.stroke()
      break
  }
  g.restore()
}

function makeSign(row: LabelRow): Sprite {
  const style = KIND_STYLE[row.kind] ?? KIND_STYLE.area
  const c = document.createElement('canvas')
  const g = c.getContext('2d')!
  const nameFont = '700 36px "Noto Sans", "Noto Sans Devanagari", system-ui, sans-serif'
  const mrFont = '600 26px "Noto Sans Devanagari", "Noto Sans", system-ui, sans-serif'
  const name = fitName(row.name)
  g.font = nameFont
  const wName = g.measureText(name).width
  g.font = mrFont
  const wMr = row.nameMr ? g.measureText(row.nameMr).width : 0
  const padL = 16, iconBox = 32, gap = 14, padR = 20
  c.width = Math.ceil(padL + iconBox + gap + Math.max(wName, wMr) + padR)
  c.height = row.nameMr ? 100 : 68
  g.fillStyle = style.bg
  g.beginPath(); g.roundRect(0, 4, c.width, c.height - 8, 26); g.fill()
  // the icon sits on a slightly darker rounded square so it reads at small sizes
  const iy = (c.height - iconBox) / 2 - 2
  g.fillStyle = 'rgba(0,0,0,0.25)'
  g.beginPath(); g.roundRect(padL - 3, iy - 3, iconBox + 6, iconBox + 6, 10); g.fill()
  drawIcon(g, style.icon, padL, iy, iconBox, style.bg)
  g.fillStyle = '#fff'
  g.textAlign = 'left'
  g.textBaseline = 'middle'
  g.font = nameFont
  g.fillText(name, padL + iconBox + gap, row.nameMr ? 34 : c.height / 2)
  if (row.nameMr) {
    g.font = mrFont
    g.fillText(row.nameMr, padL + iconBox + gap, 70)
  }
  const map = new CanvasTexture(c)
  map.colorSpace = SRGBColorSpace
  const sp = new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false, depthTest: false, fog: false, toneMapped: false }))
  sp.userData.size = [c.width / 150, c.height / 150]
  // The name font size as a fraction of the canvas height, so the on-screen text size in pixels
  // can be checked against the readability floor (11 px desktop, 10 px phone).
  sp.userData.textRatio = 36 / c.height
  sp.raycast = () => undefined
  return sp
}

/** Adds the name signs; returns show/hide and remove, like the station signs.
 *  Sprites are created lazily, the first time a sign is about to be shown. */
export function placeLabels(host: LabelHost, rows: LabelRow[]): { show(on: boolean): void; remove(): void } {
  const group = new Group()
  host.scene.add(group)
  const at = new Vector3()
  const entries = rows.map((row) => ({ row, pos: new Vector3(row.x, 10, row.z), sp: null as Sprite | null, d: 0 }))
  const off = host.onFrame(() => {
    const cam = host.camera
    const tanHalf = Math.tan((cam.fov * Math.PI) / 360)
    const aspect = Math.max(0.5, cam.aspect)
    const vp = host.viewport()
    const phone = cam.aspect < 0.9
    const edges = chromeEdge(vp, phone)
    const cap = phone ? 4 : 12
    // The phone cap is wider than before (165 instead of 140): at 140 long place names
    // truncated to two or three characters of meaning ("Lot…", "Sitabuldi…") — with the
    // name budget raised to 24 chars the wider cap lets full names through, and the
    // readability floor still hides pills that would be too small to read.
    const widthCap = phone ? 165 : 210
    // The phone text floor is 10 px instead of 11: the same pills that were readable
    // ghosts on a desktop no longer vanish entirely on a small screen.
    const textFloor = phone ? 10 : 11
    // The station signs first, so a label never lands on top of one. When the station signs are
    // active, their actually-placed rectangles (after stacking and dot replacement) are used, so a
    // label never covers a sign that was moved away from its base position.
    const taken = chipRects.list.length > 0 ? chipRects.list.slice() : stationRects(host, cam, tanHalf, aspect, vp)
    for (const e of entries) e.d = cam.position.distanceTo(e.pos)
    // Nearest first, but when the cap is reached, hospitals and pharmacies give way to
    // sights, parks, markets and colleges.
    const score = (e: (typeof entries)[number]): number => e.d + (KIND_PREFER[e.row.kind] ?? 300)
    entries.sort((a, b) => score(a) - score(b))
    let shown = 0
    for (const e of entries) {
      const range = RANK_RANGE[e.row.rank] ?? RANK_RANGE[1]
      if (e.d < 40 || e.d > range) { if (e.sp) e.sp.visible = false; continue }
      if (shown >= cap) { if (e.sp) e.sp.visible = false; continue }
      at.copy(e.pos).project(cam)
      if (at.z >= 1 || at.z <= -1 || Math.abs(at.x) > 1.15 || Math.abs(at.y) > 1.15) { if (e.sp) e.sp.visible = false; continue }
      if (!e.sp) {
        e.sp = makeSign(e.row)
        e.sp.position.copy(e.pos)
        group.add(e.sp)
      }
      // The same size on screen at any distance, shrinking gently with distance so the far
      // pills read as quieter; the size never grows past the screen when the camera comes close.
      const shrink = 1 - 0.22 * Math.min(1, Math.max(0, (e.d - 600) / Math.max(1, range - 600)))
      const h = e.d * 0.058 * shrink
      e.sp.scale.set(e.sp.userData.size[0] * h, e.sp.userData.size[1] * h, 1)
      let hx = e.sp.scale.x / 2 / Math.max(1, e.d * tanHalf * cam.aspect)
      let hy = e.sp.scale.y / 2 / Math.max(1, e.d * tanHalf)
      // Cap the on-screen width at 210 px on desktop and 165 px on a phone.
      const widthPx = hx * vp.w
      if (widthPx > widthCap) {
        const s = widthCap / widthPx
        e.sp.scale.multiplyScalar(s)
        hx *= s
        hy *= s
      }
      // A sign whose text would fall under the readability floor is not shown at all.
      if ((e.sp.userData.textRatio as number) * hy * vp.h < textFloor) { e.sp.visible = false; continue }
      // a sign that would hang over the screen edge stays hidden instead of clipped; the
      // margin is in pixels (10) so a pill never sits flush against the viewport edge on
      // any screen size, where a 2% NDC margin is only ~4 px and reads as clipped
      const edgeM = 20 / vp.w
      const edgeMy = 20 / vp.h
      if (at.x - hx < -1 + edgeM || at.x + hx > 1 - edgeM || at.y - hy < -1 + edgeMy || at.y + hy > 1 - edgeMy) { e.sp.visible = false; continue }
      const rect = { x0: at.x - hx, x1: at.x + hx, y0: at.y - hy, y1: at.y + hy }
      // A pill that straddles a DOM chrome edge (top bar, left panel, sheet, button column)
      // would be cut in half by it, so it stays hidden instead.
      if (edges.some((c) => overlaps(rect, c))) { e.sp.visible = false; continue }
      if (taken.some((t) => overlaps(rect, t))) { e.sp.visible = false; continue }
      taken.push(rect)
      e.sp.visible = true
      // Fade from three-quarters out, but never below 85%: the old 65% floor let mid-distance
      // pills blend into a bright day sky (washed out) and into the dark night city (dim),
      // so the name stopped reading against both.
      const fade = e.d > range * 0.55 ? Math.max(0.85, 1 - (e.d - range * 0.55) / (range * 0.45)) : 1
      e.sp.material.opacity = fade
      shown++
    }
  })
  return {
    show: (on) => { group.visible = on },
    remove: () => {
      off(); host.scene.remove(group)
      for (const e of entries) if (e.sp) { e.sp.material.map?.dispose(); e.sp.material.dispose() }
    },
  }
}