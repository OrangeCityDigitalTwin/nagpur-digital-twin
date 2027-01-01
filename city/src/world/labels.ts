/** Tidy name signs from labels.json: a small icon and a colour per kind, a view
 *  range per importance rank, at most 40 signs at once (18 on a phone), never
 *  covering each other or the station signs. Duplicate names within 300 m are
 *  merged into one sign. */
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
}

/** Rank 1 is seen from farthest, rank 4 only from close by. */
const RANK_RANGE: Record<number, number> = { 1: 6500, 2: 2500, 3: 1000, 4: 350 }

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
  const gap = 0.015
  return a.x0 < b.x1 + gap && a.x1 > b.x0 - gap && a.y0 < b.y1 + gap && a.y1 > b.y0 - gap
}

/** The on-screen rectangles of the station signs, so labels never cover them. */
function stationRects(host: LabelHost, cam: PerspectiveCamera, tanHalf: number, aspect: number): Rect[] {
  const out: Rect[] = []
  const v = new Vector3()
  for (const s of host.stationSpots()) {
    v.set(s.x, 30, s.z)
    const d = cam.position.distanceTo(v)
    v.project(cam)
    if (v.z >= 1 || v.z <= -1) continue
    // The station sign is 9 to 160 pixels tall on screen (stationSigns.ts), anchored at its bottom.
    const px = Math.min(160, Math.max(9, d * 0.042))
    const hh = px / Math.max(1, d * tanHalf)
    const hw = (hh * 1.8) / aspect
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
  g.font = nameFont
  const wName = g.measureText(row.name).width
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
  g.fillText(row.name, padL + iconBox + gap, row.nameMr ? 34 : c.height / 2)
  if (row.nameMr) {
    g.font = mrFont
    g.fillText(row.nameMr, padL + iconBox + gap, 70)
  }
  const map = new CanvasTexture(c)
  map.colorSpace = SRGBColorSpace
  const sp = new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false, depthTest: false, fog: false, toneMapped: false }))
  sp.userData.size = [c.width / 150, c.height / 150]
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
    const cap = cam.aspect < 0.9 ? 18 : 40
    // The station signs first, so a label never lands on top of one. When the station signs are
    // active, their actually-placed rectangles (after stacking and dot replacement) are used, so a
    // label never covers a sign that was moved away from its base position.
    const taken = chipRects.list.length > 0 ? chipRects.list.slice() : stationRects(host, cam, tanHalf, aspect)
    for (const e of entries) e.d = cam.position.distanceTo(e.pos)
    entries.sort((a, b) => a.d - b.d)
    let shown = 0
    for (const e of entries) {
      const range = RANK_RANGE[e.row.rank] ?? RANK_RANGE[1]
      if (e.d > range) { if (e.sp) e.sp.visible = false; continue }
      if (shown >= cap) { if (e.sp) e.sp.visible = false; continue }
      at.copy(e.pos).project(cam)
      if (at.z >= 1 || at.z <= -1 || Math.abs(at.x) > 1.15 || Math.abs(at.y) > 1.15) { if (e.sp) e.sp.visible = false; continue }
      if (!e.sp) {
        e.sp = makeSign(e.row)
        e.sp.position.copy(e.pos)
        group.add(e.sp)
      }
      // about the same size on the screen at any distance
      const h = Math.min(46, Math.max(7, e.d * 0.030))
      e.sp.scale.set(e.sp.userData.size[0] * h, e.sp.userData.size[1] * h, 1)
      const hx = e.sp.scale.x / 2 / Math.max(1, e.d * tanHalf * cam.aspect)
      const hy = e.sp.scale.y / 2 / Math.max(1, e.d * tanHalf)
      // a sign that would hang over the screen edge stays hidden instead of clipped
      if (at.x - hx < -0.98 || at.x + hx > 0.98 || at.y - hy < -0.96 || at.y + hy > 0.94) { e.sp.visible = false; continue }
      const rect = { x0: at.x - hx, x1: at.x + hx, y0: at.y - hy, y1: at.y + hy }
      if (taken.some((t) => overlaps(rect, t))) { e.sp.visible = false; continue }
      taken.push(rect)
      e.sp.visible = true
      // Fade from halfway out, but never below 45%: distant pills calm down without vanishing.
      const fade = e.d > range * 0.45 ? Math.max(0.45, 1 - (e.d - range * 0.45) / (range * 0.55)) : 1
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