/** Pure geometry builders shared by the tile worker and the base layer. No renderer access. */
import { ShapeUtils, Vector2 } from 'three'

export interface BuildingMeta { x: number; z: number; h: number; kind: number; known: boolean; simulated: boolean }
export interface RoadMeta { name: string; width: number; cls: number }

export interface BuildingInput { pts: [number, number][]; h: number; kind: number; known: boolean; simulated: boolean; seed: number; name?: string }
export interface RoadInput { cls: number; width: number; name: string; pts: [number, number][] }
export interface TreeInput { x: number; z: number; seed: number }

export interface MeshPack {
  position: Float32Array; normal: Float32Array; color: Float32Array
  win: Float32Array; seed: Float32Array; wall: Float32Array
  triIndex: Uint32Array; ids: Uint32Array
}
export interface BuildingPack extends MeshPack { buildings: BuildingMeta[] }
export interface TreePack { position: Float32Array; normal: Float32Array; color: Float32Array; triIndex: Uint32Array; count: number }

type V3 = [number, number, number]
type V2 = [number, number]

/** Nagpur house colours: cream, pale yellow, pink, pale blue, light green, brick, white. */
const HOUSE_COLORS = ['#e9cfa2', '#f0d194', '#eab199', '#b7d3e2', '#c2d9a4', '#b97a4e', '#f1e7d2', '#dfc09a', '#d3b189', '#e6c6a0']
const FLAT_COLORS = ['#e0d2ba', '#cdbfa8', '#e6d8bc', '#c6d2c6', '#d8ccb2']
const CIVIC_COLORS = ['#e2d2b4', '#d2bd9c', '#efe6d2', '#c6bca2']
const INDUSTRIAL_COLORS = ['#adb4ae', '#a2aca8', '#bcc0b6']
const RELIGIOUS_COLORS = ['#f0e8d6', '#e6d2b4', '#eedcbe', '#e2ccae']

const KIND_COLORS: string[][] = [HOUSE_COLORS, FLAT_COLORS, HOUSE_COLORS, CIVIC_COLORS, INDUSTRIAL_COLORS, RELIGIOUS_COLORS, CIVIC_COLORS, ['#98a2a8']]
export const CANOPY = ['#4f7d3f', '#5d8a48', '#436f38', '#679a52', '#55854a']

export function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function hexToRgb(hex: string): V3 {
  const n = parseInt(hex.slice(1), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

function shade(rgb: V3, f: number): V3 {
  return [Math.min(1, rgb[0] * f), Math.min(1, rgb[1] * f), Math.min(1, rgb[2] * f)]
}

function mixRgb(a: V3, b: V3, t: number): V3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

interface Vertex { p: V3; n: V3; c: V3; w: V2; s: number; wall: number }

/** Collects vertices and triangles with fixed winding toward a desired normal. */
export class GeoBuf {
  verts: Vertex[] = []
  triIndex: number[] = []

  addVertex(p: V3, n: V3, c: V3, w: V2, s: number, wall: number): number {
    this.verts.push({ p, n, c, w, s, wall })
    return this.verts.length - 1
  }

  addTri(a: number, b: number, c: number, normal: V3, triId: number): void {
    const va = this.verts[a], vb = this.verts[b], vc = this.verts[c]
    const e1: V3 = [vb.p[0] - va.p[0], vb.p[1] - va.p[1], vb.p[2] - va.p[2]]
    const e2: V3 = [vc.p[0] - va.p[0], vc.p[1] - va.p[1], vc.p[2] - va.p[2]]
    const cr: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
    const order = cr[0] * normal[0] + cr[1] * normal[1] + cr[2] * normal[2] < 0 ? [a, c, b] : [a, b, c]
    for (const i of order) this.triIndex.push(i)
    this.ids.push(triId)
  }

  ids: number[] = []

  addQuad(a: number, b: number, c: number, d: number, normal: V3, triId: number): void {
    this.addTri(a, b, c, normal, triId)
    this.addTri(a, c, d, normal, triId)
  }

  pack(): { position: Float32Array; normal: Float32Array; color: Float32Array; win: Float32Array; seed: Float32Array; wall: Float32Array; triIndex: Uint32Array; ids: Uint32Array } {
    const position = new Float32Array(this.verts.length * 3)
    const normal = new Float32Array(this.verts.length * 3)
    const color = new Float32Array(this.verts.length * 3)
    const win = new Float32Array(this.verts.length * 2)
    const seed = new Float32Array(this.verts.length)
    const wall = new Float32Array(this.verts.length)
    this.verts.forEach((v, i) => {
      position[i * 3] = v.p[0]; position[i * 3 + 1] = v.p[1]; position[i * 3 + 2] = v.p[2]
      normal[i * 3] = v.n[0]; normal[i * 3 + 1] = v.n[1]; normal[i * 3 + 2] = v.n[2]
      color[i * 3] = v.c[0]; color[i * 3 + 1] = v.c[1]; color[i * 3 + 2] = v.c[2]
      win[i * 2] = v.w[0]; win[i * 2 + 1] = v.w[1]
      seed[i] = v.s; wall[i] = v.wall
    })
    return { position, normal, color, win, seed, wall, triIndex: new Uint32Array(this.triIndex), ids: new Uint32Array(this.ids) }
  }
}

function addBox(buf: GeoBuf, x: number, z: number, y: number, w: number, d: number, h: number, color: V3, triId: number): void {
  const hw = w / 2, hd = d / 2
  const p = (sx: number, sz: number, sy: number): V3 => [x + sx * hw, y + sy * h, z + sz * hd]
  const v = (p2: V3, n: V3, c: V3, wall: number): number => buf.addVertex(p2, n, c, [0, 0], 0, wall)
  const i0 = v(p(-1, 1, 0), [0, 0, 1], color, 0)
  const i1 = v(p(1, 1, 0), [0, 0, 1], color, 0)
  const i2 = v(p(1, 1, 1), [0, 0, 1], color, 0)
  const i3 = v(p(-1, 1, 1), [0, 0, 1], color, 0)
  const j0 = v(p(1, -1, 0), [0, 0, -1], color, 0)
  const j1 = v(p(-1, -1, 0), [0, 0, -1], color, 0)
  const j2 = v(p(-1, -1, 1), [0, 0, -1], color, 0)
  const j3 = v(p(1, -1, 1), [0, 0, -1], color, 0)
  const t0 = v(p(-1, -1, 1), [0, 1, 0], shade(color, 1.06), 0)
  const t1 = v(p(1, -1, 1), [0, 1, 0], shade(color, 1.06), 0)
  const t2 = v(p(1, 1, 1), [0, 1, 0], shade(color, 1.06), 0)
  const t3 = v(p(-1, 1, 1), [0, 1, 0], shade(color, 1.06), 0)
  const s0 = v(p(-1, -1, 0), [-1, 0, 0], shade(color, 0.9), 0)
  const s1 = v(p(-1, 1, 0), [-1, 0, 0], shade(color, 0.9), 0)
  const s2 = v(p(-1, 1, 1), [-1, 0, 0], shade(color, 0.9), 0)
  const s3 = v(p(-1, -1, 1), [-1, 0, 0], shade(color, 0.9), 0)
  const r0 = v(p(1, -1, 0), [1, 0, 0], shade(color, 0.9), 0)
  const r1 = v(p(1, 1, 0), [1, 0, 0], shade(color, 0.9), 0)
  const r2 = v(p(1, 1, 1), [1, 0, 0], shade(color, 0.9), 0)
  const r3 = v(p(1, -1, 1), [1, 0, 0], shade(color, 0.9), 0)
  buf.addQuad(i0, i1, i2, i3, [0, 0, 1], triId)
  buf.addQuad(j0, j1, j2, j3, [0, 0, -1], triId)
  buf.addQuad(t0, t1, t2, t3, [0, 1, 0], triId)
  buf.addQuad(s0, s1, s2, s3, [-1, 0, 0], triId)
  buf.addQuad(r0, r1, r2, r3, [1, 0, 0], triId)
}

function addCylinder(buf: GeoBuf, x: number, z: number, y: number, r: number, h: number, color: V3, triId: number): void {
  const seg = 8
  const ring = (a: number, yy: number): [number, number, number] => [x + Math.cos(a) * r, yy, z + Math.sin(a) * r]
  const base: number[] = []
  const top: number[] = []
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2
    const n: V3 = [Math.cos(a), 0, Math.sin(a)]
    base.push(buf.addVertex(ring(a, y), n, color, [0, 0], 0, 0))
    top.push(buf.addVertex(ring(a, y + h), n, color, [0, 0], 0, 0))
  }
  for (let i = 0; i < seg; i++) {
    const j = (i + 1) % seg
    buf.addQuad(base[i], base[j], top[j], top[i], [Math.cos((i + 0.5) / seg * Math.PI * 2), 0, Math.sin((i + 0.5) / seg * Math.PI * 2)], triId)
  }
  const t0 = buf.addVertex([x - r, y + h, z - r], [0, 1, 0], shade(color, 1.2), [0, 0], 0, 0)
  const t1 = buf.addVertex([x + r, y + h, z - r], [0, 1, 0], shade(color, 1.2), [0, 0], 0, 0)
  const t2 = buf.addVertex([x + r, y + h, z + r], [0, 1, 0], shade(color, 1.2), [0, 0], 0, 0)
  const t3 = buf.addVertex([x - r, y + h, z + r], [0, 1, 0], shade(color, 1.2), [0, 0], 0, 0)
  buf.addQuad(t0, t1, t2, t3, [0, 1, 0], triId)
}

/** One building: walls with window coords, parapet, flat roof and roof props. */
function addBuilding(buf: GeoBuf, b: BuildingInput, triBase: number): void {
  const pts = b.pts
  const n = pts.length
  if (n < 3) return
  const h = b.h
  let area = 0
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n]
    area += p[0] * q[1] - q[0] * p[1]
  }
  const sign = area >= 0 ? 1 : -1
  const list = KIND_COLORS[b.kind] ?? HOUSE_COLORS
  const base = hexToRgb(list[Math.floor(b.seed * list.length) % list.length])
  const wallColor = shade(base, 0.9 + b.seed * 0.2)
  // Rooftops: concrete/tin tinted by the wall colour so the skyline reads warm and varied, not one gray.
  const roofColor = mixRgb(shade(wallColor, 0.82), hexToRgb('#9a958c'), 0.35 + b.seed * 0.4)
  const parapetColor = shade(wallColor, 1.1)
  const wallV = (p2: V3, nx: number, nz: number, w: V2): number => buf.addVertex(p2, [nx, 0, nz], wallColor, w, b.seed, 1)
  let u = 0
  let edge = 0
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n]
    const dx = q[0] - p[0], dz = q[1] - p[1]
    const len = Math.hypot(dx, dz)
    if (len < 0.05) continue
    const nx = (sign * dz) / len, nz = (sign * -dx) / len
    const u0 = u, u1 = u + len
    u = u1
    const a = wallV([p[0], 0, p[1]], nx, nz, [u0, 0])
    const c = wallV([q[0], 0, q[1]], nx, nz, [u1, 0])
    const d = wallV([q[0], h, q[1]], nx, nz, [u1, h])
    const e = wallV([p[0], h, p[1]], nx, nz, [u0, h])
    buf.addQuad(a, c, d, e, [nx, 0, nz], triBase + edge * 6)
    const px = 0.24
    const ax = p[0] + nx * px, az = p[1] + nz * px
    const bx = q[0] + nx * px, bz = q[1] + nz * px
    const f = buf.addVertex([p[0], h, p[1]], [nx, 0.35, nz], parapetColor, [0, 0], b.seed, 0)
    const g = buf.addVertex([q[0], h, q[1]], [nx, 0.35, nz], parapetColor, [0, 0], b.seed, 0)
    const i2 = buf.addVertex([bx, h + 0.75, bz], [nx, 0.35, nz], parapetColor, [0, 0], b.seed, 0)
    const j2 = buf.addVertex([ax, h + 0.75, az], [nx, 0.35, nz], parapetColor, [0, 0], b.seed, 0)
    buf.addQuad(f, g, i2, j2, [nx, 0.35, nz], triBase + edge * 6 + 2)
    const k = buf.addVertex([p[0], h + 0.75, p[1]], [0, 1, 0], shade(parapetColor, 1.12), [0, 0], b.seed, 0)
    const l = buf.addVertex([q[0], h + 0.75, q[1]], [0, 1, 0], shade(parapetColor, 1.12), [0, 0], b.seed, 0)
    buf.addQuad(k, l, i2, j2, [0, 1, 0], triBase + edge * 6 + 4)
    edge++
  }
  const contour = pts.map((p) => new Vector2(p[0], p[1]))
  const tris = ShapeUtils.triangulateShape(contour, [])
  let roofTri = triBase + edge * 6 + 6
  for (const t of tris) {
    const a = pts[t[0]], b2 = pts[t[1]], c = pts[t[2]]
    const ia = buf.addVertex([a[0], h, a[1]], [0, 1, 0], roofColor, [0, 0], b.seed, 0)
    const ib = buf.addVertex([b2[0], h, b2[1]], [0, 1, 0], roofColor, [0, 0], b.seed, 0)
    const ic = buf.addVertex([c[0], h, c[1]], [0, 1, 0], roofColor, [0, 0], b.seed, 0)
    buf.addTri(ia, ib, ic, [0, 1, 0], roofTri)
    roofTri += 2
  }
  const cx = pts.reduce((s, p) => s + p[0], 0) / n
  const cz = pts.reduce((s, p) => s + p[1], 0) / n
  addBox(buf, cx + (pts[0][0] - cx) * 0.5, cz + (pts[0][1] - cz) * 0.5, h, 2.2, 1.8, 2.4, shade(wallColor, 0.8), roofTri)
  if (b.seed > 0.35) addCylinder(buf, cx - (cx - pts[0][0]) * 0.4, cz - (cz - pts[0][1]) * 0.4, h, 0.65, 1.1, hexToRgb('#23262b'), roofTri + 12)
  if (b.kind === 0 && b.seed < 0.16) addBox(buf, cx, cz, h + 0.3, 5, 4, 0.16, hexToRgb('#9aa2a8'), roofTri + 24)
  // Paved plot: every block stands on its own concrete pad, so the city reads as planned
  // instead of boxes floating on open ground. Triangles map to this building for picking.
  let minX = pts[0][0], maxX = minX, minZ = pts[0][1], maxZ = minZ
  for (const p of pts) {
    if (p[0] < minX) minX = p[0]
    if (p[0] > maxX) maxX = p[0]
    if (p[1] < minZ) minZ = p[1]
    if (p[1] > maxZ) maxZ = p[1]
  }
  const padColor = shade(hexToRgb('#b6ae9e'), 0.94 + b.seed * 0.12)
  const pa = buf.addVertex([minX - 1.6, 0.045, minZ - 1.6], [0, 1, 0], padColor, [0, 0], b.seed, 0)
  const pb = buf.addVertex([maxX + 1.6, 0.045, minZ - 1.6], [0, 1, 0], padColor, [0, 0], b.seed, 0)
  const pc = buf.addVertex([maxX + 1.6, 0.045, maxZ + 1.6], [0, 1, 0], padColor, [0, 0], b.seed, 0)
  const pd = buf.addVertex([minX - 1.6, 0.045, maxZ + 1.6], [0, 1, 0], padColor, [0, 0], b.seed, 0)
  buf.addQuad(pa, pb, pc, pd, [0, 1, 0], triBase + edge * 6 + 8)
}

/** Merged building mesh of a tile; ids maps each triangle to its building. */
export function buildBuildings(inputs: BuildingInput[]): BuildingPack {
  const buf = new GeoBuf()
  const buildings: BuildingMeta[] = []
  let triBase = 0
  for (const b of inputs) {
    const start = buf.ids.length
    addBuilding(buf, b, triBase)
    const end = buf.ids.length
    for (let i = start; i < end; i++) buf.ids[i] = buildings.length
    const cx = b.pts.reduce((s, p) => s + p[0], 0) / b.pts.length
    const cz = b.pts.reduce((s, p) => s + p[1], 0) / b.pts.length
    buildings.push({ x: cx, z: cz, h: b.h, kind: b.kind, known: b.known, simulated: b.simulated })
    triBase += (buf.ids.length - start) + 24
  }
  const packed = buf.pack()
  return { ...packed, buildings }
}

function roadStrip(buf: GeoBuf, pts: [number, number][], width: number, cls: number, y: number, color: V3, triId: number, marks: boolean): void {
  const hw = width / 2
  for (let i = 0; i + 1 < pts.length; i++) {
    const p = pts[i], q = pts[i + 1]
    const dx = q[0] - p[0], dz = q[1] - p[1]
    const len = Math.hypot(dx, dz)
    if (len < 0.01) continue
    const nx = -dz / len, nz = dx / len
    const a = buf.addVertex([p[0] + nx * hw, y, p[1] + nz * hw], [0, 1, 0], color, [0, 0], 0, 0)
    const b = buf.addVertex([p[0] - nx * hw, y, p[1] - nz * hw], [0, 1, 0], color, [0, 0], 0, 0)
    const c = buf.addVertex([q[0] - nx * hw, y, q[1] - nz * hw], [0, 1, 0], color, [0, 0], 0, 0)
    const d = buf.addVertex([q[0] + nx * hw, y, q[1] + nz * hw], [0, 1, 0], color, [0, 0], 0, 0)
    buf.addQuad(a, b, c, d, [0, 1, 0], triId)
    // kerbs on both sides
    for (const side of [1, -1]) {
      const ox = nx * side * hw, oz = nz * side * hw
      const k0 = buf.addVertex([p[0] + ox, 0, p[1] + oz], [nx * side, 0, nz * side], hexToRgb('#b8b3a8'), [0, 0], 0, 0)
      const k1 = buf.addVertex([q[0] + ox, 0, q[1] + oz], [nx * side, 0, nz * side], hexToRgb('#b8b3a8'), [0, 0], 0, 0)
      const k2 = buf.addVertex([q[0] + ox, 0.14, q[1] + oz], [nx * side, 0.4, nz * side], hexToRgb('#c4bfb4'), [0, 0], 0, 0)
      const k3 = buf.addVertex([p[0] + ox, 0.14, p[1] + oz], [nx * side, 0.4, nz * side], hexToRgb('#c4bfb4'), [0, 0], 0, 0)
      buf.addQuad(k0, k1, k2, k3, [nx * side, 0.4, nz * side], triId)
    }
    if (marks && cls <= 1) {
      // centre dashes
      const dash = 4, gap = 4
      let t = 0
      while (t + dash < len) {
        const m0 = buf.addVertex([p[0] + (dx / len) * t - nx * 0.09, y + 0.02, p[1] + (dz / len) * t - nz * 0.09], [0, 1, 0], hexToRgb('#d9d5c6'), [0, 0], 0, 0)
        const m1 = buf.addVertex([p[0] + (dx / len) * t + nx * 0.09, y + 0.02, p[1] + (dz / len) * t + nz * 0.09], [0, 1, 0], hexToRgb('#d9d5c6'), [0, 0], 0, 0)
        const m2 = buf.addVertex([p[0] + (dx / len) * (t + dash) + nx * 0.09, y + 0.02, p[1] + (dz / len) * (t + dash) + nz * 0.09], [0, 1, 0], hexToRgb('#d9d5c6'), [0, 0], 0, 0)
        const m3 = buf.addVertex([p[0] + (dx / len) * (t + dash) - nx * 0.09, y + 0.02, p[1] + (dz / len) * (t + dash) - nz * 0.09], [0, 1, 0], hexToRgb('#d9d5c6'), [0, 0], 0, 0)
        buf.addQuad(m0, m1, m2, m3, [0, 1, 0], triId)
        t += dash + gap
      }
    }
  }
}

/** Merged road mesh of a tile or of the far-view major roads. */
export function buildRoads(inputs: RoadInput[], kerbs: boolean, marks: boolean): MeshPack & { metas: RoadMeta[] } {
  const buf = new GeoBuf()
  const metas: RoadMeta[] = []
  inputs.forEach((road, ri) => {
    metas.push({ name: road.name, width: road.width, cls: road.cls })
    const jitter = 0.94 + ((ri * 37) % 13) / 100
    const color = shade(hexToRgb('#3d4046'), jitter)
    if (kerbs) roadStrip(buf, road.pts, road.width, road.cls, 0.03, color, ri * 64, marks)
    else roadStrip(buf, road.pts, road.width, road.cls, 0.025, color, ri * 64, marks)
  })
  return { ...buf.pack(), metas }
}

/** Merged trees: trunk plus two canopy cones. */
export function buildTrees(inputs: TreeInput[]): TreePack {
  const buf = new GeoBuf()
  const trunkColor = hexToRgb('#6a4a34')
  for (const t of inputs) {
    const green = hexToRgb(CANOPY[Math.floor(t.seed * CANOPY.length) % CANOPY.length])
    const seg = 6
    for (let layer = 0; layer < 2; layer++) {
      const r = layer === 0 ? 2.3 : 1.5
      const h = layer === 0 ? 3.4 : 2.2
      const y0 = layer === 0 ? 2.0 : 4.2
      const ring: number[] = []
      const tip = buf.addVertex([t.x + (layer === 1 ? 0.4 : 0), y0 + h, t.z + (layer === 1 ? 0.2 : 0)], [0, 1, 0], shade(green, 1.1), [0, 0], t.seed, 0)
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2 + t.seed * 6
        ring.push(buf.addVertex([t.x + Math.cos(a) * r, y0, t.z + Math.sin(a) * r], [Math.cos(a), 0.6, Math.sin(a)], green, [0, 0], t.seed, 0))
      }
      for (let i = 0; i < seg; i++) {
        const j = (i + 1) % seg
        buf.addTri(ring[i], ring[j], tip, [0, 1, 0], 0)
      }
    }
    const r0 = 0.16
    const ring2: number[] = []
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2
      ring2.push(buf.addVertex([t.x + Math.cos(a) * r0, 0, t.z + Math.sin(a) * r0], [Math.cos(a), 0, Math.sin(a)], trunkColor, [0, 0], t.seed, 0))
    }
    const ring3: number[] = []
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2
      ring3.push(buf.addVertex([t.x + Math.cos(a) * r0 * 0.8, 2.4, t.z + Math.sin(a) * r0 * 0.8], [Math.cos(a), 0.3, Math.sin(a)], trunkColor, [0, 0], t.seed, 0))
    }
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg
      buf.addQuad(ring2[i], ring2[j], ring3[j], ring3[i], [Math.cos((i + 0.5) / seg * Math.PI * 2), 0.2, Math.sin((i + 0.5) / seg * Math.PI * 2)], 0)
    }
  }
  const packed = buf.pack()
  return { position: packed.position, normal: packed.normal, color: packed.color, triIndex: packed.triIndex, count: inputs.length }
}

/** Flat polygon mesh from dm rings (name + points), used for water, parks, forests, aprons. */
export function buildPolygons(rings: (string | number)[][], y: number, hex: string, shoreline = false): MeshPack {
  const buf = new GeoBuf()
  const color = hexToRgb(hex)
  const shoreColor = hexToRgb('#b7a98a')
  for (const ring of rings) {
    const pts: [number, number][] = []
    let x = Number(ring[1]) / 10, z = Number(ring[2]) / 10
    pts.push([x, z])
    for (let i = 3; i + 1 < ring.length; i += 2) { x += Number(ring[i]) / 10; z += Number(ring[i + 1]) / 10; pts.push([x, z]) }
    if (pts.length < 3) continue
    if (shoreline) {
      // sandy shore: ring pushed outward, slightly lower
      const outer: [number, number][] = pts.map((p, i) => {
        const prev = pts[(i - 1 + pts.length) % pts.length]
        const next = pts[(i + 1) % pts.length]
        const dx = next[0] - prev[0], dz = next[1] - prev[1]
        const len = Math.hypot(dx, dz) || 1
        return [p[0] + (dz / len) * 2.5, p[1] + (-dx / len) * 2.5]
      })
      const contour = outer.map((p) => new Vector2(p[0], p[1]))
      for (const t of ShapeUtils.triangulateShape(contour, [])) {
        const a = outer[t[0]], b = outer[t[1]], c = outer[t[2]]
        const ia = buf.addVertex([a[0], y - 0.01, a[1]], [0, 1, 0], shoreColor, [0, 0], 0, 0)
        const ib = buf.addVertex([b[0], y - 0.01, b[1]], [0, 1, 0], shoreColor, [0, 0], 0, 0)
        const ic = buf.addVertex([c[0], y - 0.01, c[1]], [0, 1, 0], shoreColor, [0, 0], 0, 0)
        buf.addTri(ia, ib, ic, [0, 1, 0], 0)
      }
    }
    const contour = pts.map((p) => new Vector2(p[0], p[1]))
    for (const t of ShapeUtils.triangulateShape(contour, [])) {
      const a = pts[t[0]], b = pts[t[1]], c = pts[t[2]]
      const ia = buf.addVertex([a[0], y, a[1]], [0, 1, 0], color, [0, 0], 0, 0)
      const ib = buf.addVertex([b[0], y, b[1]], [0, 1, 0], color, [0, 0], 0, 0)
      const ic = buf.addVertex([c[0], y, c[1]], [0, 1, 0], color, [0, 0], 0, 0)
      buf.addTri(ia, ib, ic, [0, 1, 0], 0)
    }
  }
  return buf.pack()
}

/** Ribbon mesh from a dm line [width, x0, z0, dx, dz, ...]. */
export function buildRibbon(line: number[], y: number, hex: string): MeshPack {
  const width = line[0] / 10
  const pts: [number, number][] = []
  let x = line[1] / 10, z = line[2] / 10
  pts.push([x, z])
  for (let i = 3; i + 1 < line.length; i += 2) { x += line[i] / 10; z += line[i + 1] / 10; pts.push([x, z]) }
  const buf = new GeoBuf()
  const color = hexToRgb(hex)
  const hw = width / 2
  for (let i = 0; i + 1 < pts.length; i++) {
    const p = pts[i], q = pts[i + 1]
    const dx = q[0] - p[0], dz = q[1] - p[1]
    const len = Math.hypot(dx, dz)
    if (len < 0.01) continue
    const nx = -dz / len, nz = dx / len
    const a = buf.addVertex([p[0] + nx * hw, y, p[1] + nz * hw], [0, 1, 0], color, [0, 0], 0, 0)
    const b = buf.addVertex([p[0] - nx * hw, y, p[1] - nz * hw], [0, 1, 0], color, [0, 0], 0, 0)
    const c = buf.addVertex([q[0] - nx * hw, y, q[1] - nz * hw], [0, 1, 0], color, [0, 0], 0, 0)
    const d = buf.addVertex([q[0] + nx * hw, y, q[1] + nz * hw], [0, 1, 0], color, [0, 0], 0, 0)
    buf.addQuad(a, b, c, d, [0, 1, 0], i)
  }
  return buf.pack()
}