/** Pure geometry builders shared by the tile worker and the base layer. No renderer access. */
import { ShapeUtils, Vector2 } from 'three'

export interface BuildingMeta { x: number; z: number; h: number; kind: number; known: boolean; simulated: boolean }
export interface RoadMeta { name: string; width: number; cls: number }

export interface BuildingInput { pts: [number, number][]; h: number; kind: number; known: boolean; simulated: boolean; seed: number; name?: string; garden?: boolean }
export interface RoadInput { cls: number; width: number; name: string; pts: [number, number][] }
export interface TreeInput { x: number; z: number; seed: number }

/** One tree per instance: position, rotation, scale and canopy colour, packed for InstancedMesh. */
export interface TreeInstances {
  count: number
  px: Float32Array; pz: Float32Array; ry: Float32Array; sc: Float32Array
  col: Float32Array
}

export interface MeshPack {
  position: Float32Array; normal: Float32Array; color: Float32Array
  win: Float32Array; seed: Float32Array; wall: Float32Array; kind: Float32Array
  triIndex: Uint32Array; ids: Uint32Array
}
export interface BuildingPack extends MeshPack { buildings: BuildingMeta[] }

type V3 = [number, number, number]
type V2 = [number, number]

/** Nagpur house colours: cream, peach, yellow, pink, mint, sky blue, terracotta, ochre, white. */
const HOUSE_COLORS = ['#f2e3c2', '#f7b98d', '#f6dd8e', '#f0b3ab', '#b9e0c0', '#a8cdec', '#c96f4e', '#f7f3e8', '#e8c08a', '#d9a878', '#e6efe2', '#e9b877']
const FLAT_COLORS = ['#e8d9bd', '#d6c6ab', '#eee2c6', '#cfdcc9', '#ded0b2', '#f2ead6', '#e6c9a8']
const CIVIC_COLORS = ['#e6d6b8', '#d8c3a2', '#f0e7d4', '#cfc5ab', '#e3d2b4', '#d3b98f', '#bfa87e']
// Warm greys, not cold concrete: the brief asks for a warm miniature, never grey boxes.
const INDUSTRIAL_COLORS = ['#c0b4a2', '#b3a794', '#cdc2ad', '#b8ac96']
const RELIGIOUS_COLORS = ['#f2ecdc', '#e8d6ba', '#f0e0c4', '#e6d0b2']
/** Coloured roofs: terracotta tiles, rust, slate, ochre — not every roof the same grey. */
const ROOF_COLORS = ['#b06a46', '#a05a44', '#7d8890', '#c49858', '#857462', '#a86654', '#6d7880']
/** Flat roofs of big blocks: lighter, warmer greys so large slabs never read as empty concrete. */
const ROOF_GREYS = ['#a5a096', '#b3aca2', '#98938a', '#aca49a', '#b8b0a4']
// Warm grey for the mega slabs: a plain cool grey makes 100 m of roof read as one dead plate.
const ROOF_WARM_GREYS = ['#b3a89a', '#a89e90', '#b5a793', '#9d9488', '#b0a494']
/** Awning and shopfront colours at street level. */
const SHOP_COLORS = ['#c2410c', '#0e7490', '#3f6212', '#a16207', '#9f1239', '#155e75', '#7c3aed']

/** Coloured facades for shops, malls and halls — terracotta, ochre, teal, sand. */
const COMMERCIAL_COLORS = ['#d9825f', '#c9a26a', '#7fa8a0', '#c77f68', '#b5986a', '#9db3a6', '#d6a35e', '#bf8a6b', '#b0624a', '#6f9d8f', '#b58a52']

// 'roof' kind (large flat-roofed halls and warehouses) gets a warm sand, not the cold
// grey-blue it had: those big boxes dominate the opening view and read as grey box models.
const KIND_COLORS: string[][] = [HOUSE_COLORS, FLAT_COLORS, COMMERCIAL_COLORS, CIVIC_COLORS, INDUSTRIAL_COLORS, RELIGIOUS_COLORS, CIVIC_COLORS, ['#c2ab8e']]
export const CANOPY = ['#4f7d3f', '#5d8a48', '#436f38', '#679a52', '#55854a', '#6d9c50']

/** Deterministic 0..1 hash, so each building gets its own stable jitter. */
function hash1(n: number): number {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453
  return x - Math.floor(x)
}

export function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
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

/** Flat typed-array vertex buffer: the worker fills thousands of vertices without object allocation. */
export class GeoBuf {
  position!: Float32Array
  normal!: Float32Array
  color!: Float32Array
  win!: Float32Array
  seed!: Float32Array
  wall!: Float32Array
  kind!: Float32Array
  triIndex!: Uint32Array
  ids!: Uint32Array
  vCount = 0
  tCount = 0

  constructor(verts = 4096, tris = 16384) { this.alloc(verts, tris) }

  private alloc(verts: number, tris: number): void {
    const oldV = this.vCount, oldT = this.tCount
    const position = new Float32Array(verts * 3)
    const normal = new Float32Array(verts * 3)
    const color = new Float32Array(verts * 3)
    const win = new Float32Array(verts * 2)
    const seed = new Float32Array(verts)
    const wall = new Float32Array(verts)
    const kind = new Float32Array(verts)
    const triIndex = new Uint32Array(tris * 3)
    const ids = new Uint32Array(tris)
    if (oldV > 0) {
      position.set(this.position.subarray(0, oldV * 3))
      normal.set(this.normal.subarray(0, oldV * 3))
      color.set(this.color.subarray(0, oldV * 3))
      win.set(this.win.subarray(0, oldV * 2))
      seed.set(this.seed.subarray(0, oldV))
      wall.set(this.wall.subarray(0, oldV))
      kind.set(this.kind.subarray(0, oldV))
    }
    if (oldT > 0) {
      triIndex.set(this.triIndex.subarray(0, oldT * 3))
      ids.set(this.ids.subarray(0, oldT))
    }
    this.position = position; this.normal = normal; this.color = color
    this.win = win; this.seed = seed; this.wall = wall; this.kind = kind
    this.triIndex = triIndex; this.ids = ids
  }

  private grow(verts: number, tris: number): void {
    this.alloc(Math.max(verts * 2, this.position.length / 3 + 1024), Math.max(tris * 2, this.triIndex.length / 3 + 4096))
  }

  addVertex(p: V3, n: V3, c: V3, w: V2, s: number, wall: number, kind = 0): number {
    if (this.vCount * 3 + 3 > this.position.length) this.grow(this.vCount + 1, Math.max(this.tCount, 1))
    const i = this.vCount++
    this.position[i * 3] = p[0]; this.position[i * 3 + 1] = p[1]; this.position[i * 3 + 2] = p[2]
    this.normal[i * 3] = n[0]; this.normal[i * 3 + 1] = n[1]; this.normal[i * 3 + 2] = n[2]
    this.color[i * 3] = c[0]; this.color[i * 3 + 1] = c[1]; this.color[i * 3 + 2] = c[2]
    this.win[i * 2] = w[0]; this.win[i * 2 + 1] = w[1]
    this.seed[i] = s
    this.wall[i] = wall
    this.kind[i] = kind
    return i
  }

  addTri(a: number, b: number, c: number, normal: V3, triId: number): void {
    if (this.tCount * 3 + 3 > this.triIndex.length) this.grow(Math.max(this.vCount, 1), this.tCount + 1)
    const pa = this.position.subarray(a * 3, a * 3 + 3)
    const pb = this.position.subarray(b * 3, b * 3 + 3)
    const pc = this.position.subarray(c * 3, c * 3 + 3)
    const e1x = pb[0] - pa[0], e1y = pb[1] - pa[1], e1z = pb[2] - pa[2]
    const e2x = pc[0] - pa[0], e2y = pc[1] - pa[1], e2z = pc[2] - pa[2]
    const crx = e1y * e2z - e1z * e2y
    const cry = e1z * e2x - e1x * e2z
    const crz = e1x * e2y - e1y * e2x
    const flip = crx * normal[0] + cry * normal[1] + crz * normal[2] < 0
    const t = this.tCount++
    if (flip) {
      this.triIndex[t * 3] = a; this.triIndex[t * 3 + 1] = c; this.triIndex[t * 3 + 2] = b
    } else {
      this.triIndex[t * 3] = a; this.triIndex[t * 3 + 1] = b; this.triIndex[t * 3 + 2] = c
    }
    this.ids[t] = triId
  }

  addQuad(a: number, b: number, c: number, d: number, normal: V3, triId: number): void {
    this.addTri(a, b, c, normal, triId)
    this.addTri(a, c, d, normal, triId)
  }

  pack(): MeshPack {
    return {
      position: this.position.subarray(0, this.vCount * 3),
      normal: this.normal.subarray(0, this.vCount * 3),
      color: this.color.subarray(0, this.vCount * 3),
      win: this.win.subarray(0, this.vCount * 2),
      seed: this.seed.subarray(0, this.vCount),
      wall: this.wall.subarray(0, this.vCount),
      kind: this.kind.subarray(0, this.vCount),
      triIndex: this.triIndex.subarray(0, this.tCount * 3),
      ids: this.ids.subarray(0, this.tCount),
    }
  }
}

/** Box without a bottom face: six vertices, four side quads and a top quad. */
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

/** Small cylinder (water tanks, lamp-like props): side ring plus a cap. */
function addCylinder(buf: GeoBuf, x: number, z: number, y: number, r: number, h: number, color: V3, triId: number): void {
  const seg = 7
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

/** Tilted thin slab, used for sun shades and solar panels. */
function addSlab(buf: GeoBuf, x: number, z: number, y: number, w: number, d: number, tilt: number, color: V3, triId: number, axis: 'x' | 'z'): void {
  const hw = w / 2, hd = d / 2
  const ct = Math.cos(tilt), st = Math.sin(tilt)
  const p = (sx: number, sz: number): V3 => {
    const dy = sz * st
    if (axis === 'x') return [x + sx * hw, y + dy, z + sz * hd * ct]
    return [x + sx * hw * ct, y + dy, z + sz * hd]
  }
  const v0 = buf.addVertex(p(-1, -1), [0, ct, st], color, [0, 0], 0, 0)
  const v1 = buf.addVertex(p(1, -1), [0, ct, st], color, [0, 0], 0, 0)
  const v2 = buf.addVertex(p(1, 1), [0, ct, st], color, [0, 0], 0, 0)
  const v3 = buf.addVertex(p(-1, 1), [0, ct, st], color, [0, 0], 0, 0)
  buf.addQuad(v0, v1, v2, v3, [0, ct, st], triId)
}

/** Street-level storefront on one edge: a row of individual shop units — recessed dark
 *  glass, a door, coloured shutters, a small unit sign and a striped awning on about
 *  half the units — separated by pilasters, so the base of the building reads as
 *  real shops instead of one painted colour band. */
function addStorefront(buf: GeoBuf, p: V2, q: V2, nx: number, nz: number, len: number, shopColor: V3, seed: number, triId: number): void {
  const ux = (q[0] - p[0]) / len, uz = (q[1] - p[1]) / len
  const at = (t: number, y: number, off: number): V3 => [p[0] + ux * t + nx * off, y, p[1] + uz * t + nz * off]
  const quad = (t0: number, t1: number, y0: number, y1: number, off: number, color: V3, tri: number): void => {
    buf.addQuad(
      buf.addVertex(at(t0, y0, off), [nx, 0, nz], color, [0, 0], seed, 0),
      buf.addVertex(at(t1, y0, off), [nx, 0, nz], color, [0, 0], seed, 0),
      buf.addVertex(at(t1, y1, off), [nx, 0, nz], color, [0, 0], seed, 0),
      buf.addVertex(at(t0, y1, off), [nx, 0, nz], color, [0, 0], seed, 0),
      [nx, 0, nz], tri)
  }
  const nUnits = Math.max(1, Math.min(10, Math.floor(len / 3.8)))
  const uw = len / nUnits
  const signWhite = hexToRgb('#f2ead8')
  const pilasterColor = hexToRgb('#ddd3bc')
  const awningColors: V3[] = [hexToRgb('#c2410c'), hexToRgb('#0e7490'), hexToRgb('#3f6212'), hexToRgb('#a16207'), hexToRgb('#9f1239')]
  const shutterA = hexToRgb('#b0603a'), shutterB = hexToRgb('#3f7a72')
  for (let i = 0; i < nUnits; i++) {
    const t0 = i * uw, t1 = (i + 1) * uw
    const hu = hash1(seed * 17.3 + i * 5.71)
    const hv = hash1(seed * 3.9 + i * 11.3)
    // Pilaster between units: a pale pillar that separates each shop.
    if (i > 0) {
      const pp = at(t0, 0, 0.06)
      addBox(buf, pp[0], pp[2], 0, 0.35, 0.35, 3.9, pilasterColor, triId + 30 + i)
    }
    // Recessed dark glass with one vertical mullion.
    quad(t0 + 0.55, t1 - 0.55, 0.3, 2.9, 0.12, hexToRgb('#2b4249'), triId + i * 2)
    const mid = (t0 + t1) / 2
    quad(mid - 0.06, mid + 0.06, 0.35, 2.85, 0.16, hexToRgb('#16262c'), triId + i * 2 + 1)
    // Door at one end of the glass.
    quad(t0 + 0.75, t0 + 1.95, 0.05, 2.45, 0.18, hexToRgb('#1d2b31'), triId + i * 2 + 1)
    // Coloured shutters flank the glass on some units.
    if (hu < 0.45 && t0 + 0.55 > 1.6) {
      quad(t0 + 0.15, t0 + 0.5, 0.3, 3.0, 0.1, hv > 0.5 ? shutterA : shutterB, triId + i * 2 + 1)
    }
    // Small unit sign above the glass: shop colour on some units, white on others,
    // so the row reads as separate signs, not one painted band.
    quad(t0 + 0.3, t1 - 0.3, 3.05, 3.7, 0.15, hv > 0.5 ? signWhite : shopColor, triId + i * 2 + 1)
    // Striped awning over about half the units, held by two slim posts.
    if (hu < 0.5) {
      const awCol = awningColors[Math.floor(hv * awningColors.length) % awningColors.length]
      const awT0 = t0 + 0.5, awT1 = t1 - 0.5
      const awMid = (awT0 + awT1) / 2
      buf.addQuad(
        buf.addVertex(at(awT0, 2.75, 0.1), [nx * 0.4, 0.92, nz * 0.4], awCol, [0, 0], seed, 0),
        buf.addVertex(at(awMid, 2.75, 0.1), [nx * 0.4, 0.92, nz * 0.4], awCol, [0, 0], seed, 0),
        buf.addVertex(at(awMid, 2.35, 1.0), [nx * 0.4, 0.92, nz * 0.4], shade(awCol, 1.15), [0, 0], seed, 0),
        buf.addVertex(at(awT0, 2.35, 1.0), [nx * 0.4, 0.92, nz * 0.4], shade(awCol, 1.15), [0, 0], seed, 0),
        [nx * 0.4, 0.92, nz * 0.4], triId + i * 2 + 1)
      buf.addQuad(
        buf.addVertex(at(awMid, 2.75, 0.1), [nx * 0.4, 0.92, nz * 0.4], shade(awCol, 1.15), [0, 0], seed, 0),
        buf.addVertex(at(awT1, 2.75, 0.1), [nx * 0.4, 0.92, nz * 0.4], shade(awCol, 1.15), [0, 0], seed, 0),
        buf.addVertex(at(awT1, 2.35, 1.0), [nx * 0.4, 0.92, nz * 0.4], awCol, [0, 0], seed, 0),
        buf.addVertex(at(awMid, 2.35, 1.0), [nx * 0.4, 0.92, nz * 0.4], awCol, [0, 0], seed, 0),
        [nx * 0.4, 0.92, nz * 0.4], triId + i * 2 + 1)
      const postColor = shade(awCol, 0.7)
      for (const t of [awT0 + 0.15, awT1 - 0.15]) {
        const pp = at(t, 0, 0.95)
        addBox(buf, pp[0], pp[2], 0.05, 0.07, 0.07, 2.3, postColor, triId + i * 2 + 1)
      }
    }
  }
}

/** One building: walls with window coords, parapet, flat roof and roof props. */
function addBuilding(buf: GeoBuf, b: BuildingInput, triBase: number, near: boolean): void {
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
  const areaAbs = area >= 0 ? area : -area
  const cx = pts.reduce((s, p) => s + p[0], 0) / n
  const cz = pts.reduce((s, p) => s + p[1], 0) / n
  // Kind 7: open covered areas in the map data (pavilions, carports, covered squares).
  // Draw them as a light canopy on slim columns over warm paving — never as a closed box.
  if (b.kind === 7) {
    const canopyColor = shade(hexToRgb('#d5c9b0'), 0.94 + b.seed * 0.12)
    const colColor = shade(hexToRgb('#a2957f'), 0.94 + b.seed * 0.12)
    const pavingColor = shade(hexToRgb('#c8bfa8'), 0.95 + hash1(b.seed * 4.3) * 0.1)
    const contour = pts.map((p) => new Vector2(p[0], p[1]))
    const tris = ShapeUtils.triangulateShape(contour, [])
    let tri = triBase
    for (const t of tris) {
      const a = pts[t[0]], b2 = pts[t[1]], c = pts[t[2]]
      const ia = buf.addVertex([a[0], h, a[1]], [0, 1, 0], canopyColor, [0, 0], b.seed, 0)
      const ib = buf.addVertex([b2[0], h, b2[1]], [0, 1, 0], canopyColor, [0, 0], b.seed, 0)
      const ic = buf.addVertex([c[0], h, c[1]], [0, 1, 0], canopyColor, [0, 0], b.seed, 0)
      buf.addTri(ia, ib, ic, [0, 1, 0], tri)
      tri += 2
    }
    // Slim columns every other corner.
    for (let i = 0; i < n; i += 2) {
      const p = pts[i]
      addCylinder(buf, p[0], p[1], 0.02, 0.3, Math.max(h - 0.1, 0.5), colColor, tri + i)
    }
    // Warm paving underneath.
    const cv = buf.addVertex([pts.reduce((s, p) => s + p[0], 0) / n, 0.02, pts.reduce((s, p) => s + p[1], 0) / n], [0, 1, 0], pavingColor, [0, 0], b.seed, 0)
    const outline: number[] = []
    for (const p of pts) outline.push(buf.addVertex([p[0], 0.02, p[1]], [0, 1, 0], pavingColor, [0, 0], b.seed, 0))
    for (let i = 0; i < n; i++) buf.addTri(cv, outline[i], outline[(i + 1) % n], [0, 1, 0], tri + n + 20)
    return
  }
  const list = KIND_COLORS[b.kind] ?? HOUSE_COLORS
  const base = hexToRgb(list[Math.floor(b.seed * list.length) % list.length])
  // Neighbours in one district share a subtle warmth shift, so the city reads in
  // districts instead of one beige field.
  const district = hash1(Math.floor(cx / 650) * 13.7 + Math.floor(cz / 650) * 57.3)
  const wall0 = shade(base, 0.94 + b.seed * 0.12)
  const wallColor: V3 = [
    Math.min(1, wall0[0] * (0.96 + district * 0.09)),
    Math.min(1, wall0[1] * (0.95 + district * 0.11)),
    Math.min(1, wall0[2] * (1.05 - district * 0.11)),
  ]
  const roofList = b.kind <= 2 ? ROOF_COLORS : areaAbs > 900 ? ROOF_WARM_GREYS : ROOF_GREYS
  const roofColor = shade(hexToRgb(roofList[Math.floor(b.seed * 613) % roofList.length]), 0.94 + b.seed * 0.12)
  const parapetColor = shade(wallColor, 1.12)
  // Shops and malls get a coloured street-level band; big civic blocks, stations and apartment bases too.
  const shopColor = b.kind === 2 || ((b.kind === 3 || b.kind === 6 || b.kind === 1) && areaAbs > 300) ? hexToRgb(SHOP_COLORS[Math.floor(b.seed * 997) % SHOP_COLORS.length]) : undefined
  // Storefronts go on the building's front edges only — the longest edge, plus the
  // second-longest on big blocks — never a coloured band wrapping the whole block.
  // The edge list skips degenerate edges, matching the wall loop's edge counter.
  const front = new Set<number>()
  if (shopColor) {
    const edgeLen: number[] = []
    for (let i = 0; i < n; i++) {
      const p2 = pts[i], q2 = pts[(i + 1) % n]
      const l = Math.hypot(q2[0] - p2[0], q2[1] - p2[1])
      if (l >= 0.05) edgeLen.push(l)
    }
    if (edgeLen.length >= 3) {
      let first = 0, second = 0, ll = -1, sl = -1
      for (let i = 0; i < edgeLen.length; i++) {
        if (edgeLen[i] > ll) { second = first; sl = ll; first = i; ll = edgeLen[i] } else if (edgeLen[i] > sl) { second = i; sl = edgeLen[i] }
      }
      front.add(first)
      if (areaAbs > 400) front.add(second)
    }
  }
  const wallV = (p2: V3, nx: number, nz: number, w: V2, wall: number): number => buf.addVertex(p2, [nx, 0, nz], wallColor, w, b.seed, wall, b.kind)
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
    const a = wallV([p[0], 0, p[1]], nx, nz, [u0, 0], near ? 1 : 0)
    const c = wallV([q[0], 0, q[1]], nx, nz, [u1, 0], near ? 1 : 0)
    const d = wallV([q[0], h, q[1]], nx, nz, [u1, h], near ? 1 : 0)
    const e = wallV([p[0], h, p[1]], nx, nz, [u0, h], near ? 1 : 0)
    buf.addQuad(a, c, d, e, [nx, 0, nz], triBase + edge * 6)
    if (!near) { edge++; continue }
    const px = 0.24
    const ax = p[0] + nx * px, az = p[1] + nz * px
    const bx = q[0] + nx * px, bz = q[1] + nz * px
    const f = buf.addVertex([p[0], h, p[1]], [nx, 0.35, nz], parapetColor, [0, 0], b.seed, 0)
    const g = buf.addVertex([q[0], h, q[1]], [nx, 0.35, nz], parapetColor, [0, 0], b.seed, 0)
    const i2 = buf.addVertex([bx, h + 0.75, bz], [nx, 0.35, nz], parapetColor, [0, 0], b.seed, 0)
    const j2 = buf.addVertex([ax, h + 0.75, az], [nx, 0.35, nz], parapetColor, [0, 0], b.seed, 0)
    buf.addQuad(f, g, i2, j2, [nx, 0.35, nz], triBase + edge * 6 + 2)
    const k = buf.addVertex([p[0], h + 0.75, p[1]], [0, 1, 0], shade(parapetColor, 1.14), [0, 0], b.seed, 0)
    const l = buf.addVertex([q[0], h + 0.75, q[1]], [0, 1, 0], shade(parapetColor, 1.14), [0, 0], b.seed, 0)
    buf.addQuad(k, l, i2, j2, [0, 1, 0], triBase + edge * 6 + 4)
    if (shopColor && front.has(edge)) addStorefront(buf, p, q, nx, nz, len, shopColor, b.seed, triBase + edge * 6 + 50)
    edge++
  }
  const contour = pts.map((p) => new Vector2(p[0], p[1]))
  const tris = ShapeUtils.triangulateShape(contour, [])
  let roofTri = triBase + edge * 6 + 6
  for (const t of tris) {
    const a = pts[t[0]], b2 = pts[t[1]], c = pts[t[2]]
    // Per-triangle tone patchwork: the centroid snapped to a ~14 m grid and hashed, so a
    // large flat roof reads as a quilt of slightly different slabs instead of one
    // featureless grey sheet.
    const rcx = (a[0] + b2[0] + c[0]) / 3
    const rcz = (a[1] + b2[1] + c[1]) / 3
    const patch = 0.92 + 0.16 * hash1(Math.floor(rcx / 14) * 31.7 + Math.floor(rcz / 14) * 57.1 + b.seed * 11.3)
    const triColor = shade(roofColor, patch)
    const ia = buf.addVertex([a[0], h, a[1]], [0, 1, 0], triColor, [0, 0], b.seed, 0)
    const ib = buf.addVertex([b2[0], h, b2[1]], [0, 1, 0], triColor, [0, 0], b.seed, 0)
    const ic = buf.addVertex([c[0], h, c[1]], [0, 1, 0], triColor, [0, 0], b.seed, 0)
    buf.addTri(ia, ib, ic, [0, 1, 0], roofTri)
    roofTri += 2
  }
  if (!near) return
  // Roof props, chosen by what the building is used for and how big its roof is.
  const residential = b.kind === 0 || b.kind === 1
  const big = areaAbs > 320
  // Stair head over the roof door, on every building.
  addBox(buf, cx + (pts[0][0] - cx) * 0.5, cz + (pts[0][1] - cz) * 0.5, h, 3.0, 2.4, 3.0, shade(wallColor, 0.86), roofTri)
  // Water tank: homes and workshops keep a tank on the roof.
  if ((residential || b.kind === 4) && b.seed > 0.3) addCylinder(buf, cx - (cx - pts[0][0]) * 0.4, cz - (cz - pts[0][1]) * 0.4, h, 0.65, 1.1, hexToRgb('#23262b'), roofTri + 12)
  // Solar panels: workshops and large flat roofs.
  if ((b.kind === 4 || (residential && big)) && hash1(b.seed * 7.3) > 0.45) {
    const panels = hexToRgb('#2c4a66')
    addSlab(buf, cx + (cx - pts[0][0]) * 0.2, cz + (cz - pts[0][1]) * 0.2, h + 0.5, 3.2, 2.0, 0.42, panels, roofTri + 20, 'z')
    addBox(buf, cx + (cx - pts[0][0]) * 0.2, cz + (cz - pts[0][1]) * 0.2 + 0.2, h, 0.5, 0.5, 0.5, shade(panels, 0.7), roofTri + 24)
  }
  // Air conditioning: offices, civic halls, stations and large flats.
  if ((b.kind === 2 || b.kind === 3 || b.kind === 6 || (b.kind === 1 && big)) && hash1(b.seed * 13.7) > 0.55) {
    addBox(buf, cx - (cx - pts[0][0]) * 0.3, cz - (cz - pts[0][1]) * 0.3, h, 1.4, 1.0, 0.9, hexToRgb('#b9bdb6'), roofTri + 28)
  }
  // Tin shed: workshops and large commercial roofs.
  if ((b.kind === 4 || (b.kind === 2 && big)) && hash1(b.seed * 3.1) < 0.35) {
    addSlab(buf, cx + (pts[n - 1][0] - cx) * 0.4, cz + (pts[n - 1][1] - cz) * 0.4, h + 0.6, 3.6, 2.4, 0.3, hexToRgb('#9aa4a8'), roofTri + 34, 'x')
  }
  // Skylight on very large low buildings.
  if (areaAbs > 500 && h < 40) {
    addSlab(buf, cx, cz, h + 0.25, 4.5, 3.0, 0.18, hexToRgb('#8fb4c4'), roofTri + 32, 'x')
  }
  // Flat roofs never stay bare: a grid of AC units, water tanks and a solar array so the
  // slab reads as a working roof from above. The threshold is 260 m2 (was 600) because
  // mid-size civic and office blocks — the bare grey lids in the opening view — have
  // roofs in the 260-600 m2 range and read as one dead plate from above.
  if (areaAbs > 260) {
    const ac = hexToRgb('#b9bdb6')
    // Prop count scales with the slab so 100 m roofs never read as one bare plate.
    const nAc = Math.min(12, 4 + Math.floor(areaAbs / 300))
    // Spread across the whole slab, not one line toward a corner: a deterministic
    // jittered grid keeps units inside the parapet for any outline shape.
    let bMinX = Infinity, bMaxX = -Infinity, bMinZ = Infinity, bMaxZ = -Infinity
    for (const p of pts) {
      if (p[0] < bMinX) bMinX = p[0]
      if (p[0] > bMaxX) bMaxX = p[0]
      if (p[1] < bMinZ) bMinZ = p[1]
      if (p[1] > bMaxZ) bMaxZ = p[1]
    }
    const bSpanX = bMaxX - bMinX, bSpanZ = bMaxZ - bMinZ
    const perRow = Math.max(1, Math.ceil(Math.sqrt(nAc * Math.max(1, bSpanX / Math.max(1, bSpanZ)))) )
    for (let k = 0; k < nAc; k++) {
      const col = k % perRow, row = Math.floor(k / perRow)
      const u = (col + 0.5 + (hash1(k * 7.7 + b.seed * 3.1) - 0.5) * 0.5) / perRow
      const rowsN = Math.ceil(nAc / perRow)
      const v = (row + 0.5 + (hash1(k * 3.3 + b.seed * 9.7) - 0.5) * 0.5) / rowsN
      addBox(buf, bMinX + bSpanX * (0.15 + u * 0.7), bMinZ + bSpanZ * (0.15 + v * 0.7), h, 1.6, 1.2, 0.85 + (k % 3) * 0.2, shade(ac, 0.9 + (k % 3) * 0.05), roofTri + 60 + k)
    }
    addCylinder(buf, bMinX + bSpanX * 0.7, bMinZ + bSpanZ * 0.7, h, 0.75, 1.3, hexToRgb('#23262b'), roofTri + 64)
    addSlab(buf, bMinX + bSpanX * 0.4, bMinZ + bSpanZ * 0.35, h + 0.45, 5.0, 2.4, 0.4, hexToRgb('#2c4a66'), roofTri + 66, 'z')
    // Mega slabs also get a roof garden and a second solar array.
    if (areaAbs > 1500 && n > 3) {
      addSlab(buf, cx + (cx - pts[3][0]) * 0.25, cz + (cz - pts[3][1]) * 0.25, h + 0.3, 8.0, 5.0, 0.35, hexToRgb('#6f8f5a'), roofTri + 68, 'x')
      addSlab(buf, cx + (pts[3][0] - cx) * 0.25, cz + (pts[3][1] - cz) * 0.25, h + 0.45, 4.0, 2.2, 0.4, hexToRgb('#2c4a66'), roofTri + 69, 'z')
    }
  }
  // Mega slabs (malls, big civic halls) get a full working roof: parking rows with stall
  // lines and parked cars, an HVAC grid spread across the whole slab, a roof garden with
  // planters, walkway strips and a solar field — so 100 m of roof never reads as one
  // bare plate from the air.
  if (areaAbs > 900 && n >= 3) {
    // Roof bounding box, so props can be spread over the whole slab instead of one corner.
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
    for (const p of pts) {
      if (p[0] < minX) minX = p[0]
      if (p[0] > maxX) maxX = p[0]
      if (p[1] < minZ) minZ = p[1]
      if (p[1] > maxZ) maxZ = p[1]
    }
    const spanX = maxX - minX, spanZ = maxZ - minZ
    const toward = (k: number, t: number): V2 => [cx + (pts[k % n][0] - cx) * t, cz + (pts[k % n][1] - cz) * t]
    // Parking row along one side: paved pad, stall lines and parked cars, sized to the slab.
    const e0x = (pts[0][0] + pts[1][0]) / 2, e0z = (pts[0][1] + pts[1][1]) / 2
    const dx = pts[1][0] - pts[0][0], dz = pts[1][1] - pts[0][1]
    const dl = Math.hypot(dx, dz) || 1
    const ux = dx / dl, uz = dz / dl
    const pkx = e0x - sign * uz * 6.5, pkz = e0z + sign * ux * 6.5
    const rowLen = Math.min(dl * 0.8, 42)
    const alongX = Math.abs(ux) >= Math.abs(uz)
    const padW = alongX ? 6.5 : rowLen, padD = alongX ? rowLen : 6.5
    addBox(buf, pkx, pkz, h, padW, padD, 0.08, hexToRgb('#a39d92'), roofTri + 70)
    const stall = 5.2
    const nStall = Math.max(3, Math.floor(rowLen / stall))
    for (let k = 0; k <= nStall; k++) {
      const t = (k / nStall - 0.5) * rowLen * 0.92
      addBox(buf, pkx + ux * t, pkz + uz * t, h + 0.08, alongX ? 0.12 : stall * 0.86, alongX ? stall * 0.86 : 0.12, 0.03, hexToRgb('#e8e4d8'), roofTri + 72 + k)
    }
    const cars = ['#7d8890', '#a85f4e', '#5f7d8a', '#b8b0a2', '#6e7a86', '#8f6a52', '#9aa3ad', '#7d6a8f']
    const nCar = Math.min(8, nStall - 1)
    for (let k = 0; k < nCar; k++) {
      if (hash1(k * 3.7 + b.seed * 9.1) < 0.25) continue // some stalls stay empty
      const t = ((k + 0.5) / nStall - 0.5) * rowLen * 0.92
      addBox(buf, pkx + ux * t - sign * uz * 1.7, pkz + uz * t + sign * ux * 1.7, h + 0.08, alongX ? 1.9 : 4.3, alongX ? 4.3 : 1.9, 1.25, hexToRgb(cars[k]), roofTri + 80 + k)
    }
    // A second parking row on the opposite side of the slab, so both halves read.
    const pk2x = e0x + sign * uz * 6.5, pk2z = e0z - sign * ux * 6.5
    const rowLen2 = rowLen * 0.7
    addBox(buf, pk2x, pk2z, h, alongX ? rowLen2 : 6.5, alongX ? 6.5 : rowLen2, 0.08, hexToRgb('#a39d92'), roofTri + 96)
    for (let k = 0; k <= 4; k++) {
      const t = (k / 4 - 0.5) * rowLen2 * 0.85
      addBox(buf, pk2x + ux * t, pk2z + uz * t, h + 0.08, alongX ? 0.12 : 5.2, alongX ? 5.2 : 0.12, 0.03, hexToRgb('#e8e4d8'), roofTri + 97 + k)
    }
    // HVAC grid: large cooling units every ~20 m across the whole slab, jittered and
    // kept off the edges. Units are deliberately big (2-3.5 m) so they read from
    // the opening-view distance, where small props vanish into pixels.
    const hvColor = hexToRgb('#b9bdb6')
    let hv = 0
    for (let gx = minX + 12; gx < maxX - 10 && hv < 16; gx += 20) {
      for (let gz = minZ + 10; gz < maxZ - 8 && hv < 16; gz += 20) {
        const jx = (hash1(gx * 0.37 + gz * 0.71 + b.seed * 5.3) - 0.5) * 8
        const jz = (hash1(gx * 0.91 + gz * 0.23 + b.seed * 3.9) - 0.5) * 8
        const px = gx + jx, pz = gz + jz
        if (px < minX + 6 || px > maxX - 6 || pz < minZ + 6 || pz > maxZ - 6) continue
        const s = 2.0 + hash1(px * 1.7 + pz * 2.3) * 1.5
        addBox(buf, px, pz, h, s * 1.6, s * 1.1, 1.1 + (hv % 3) * 0.3, shade(hvColor, 0.9 + (hv % 3) * 0.06), roofTri + 110 + hv)
        hv++
      }
    }
    // A large painted pad (helipad / court marking) so the slab has one bold element
    // readable from far away: light base with a lighter inner rectangle.
    if (areaAbs > 500 && spanX > 24 && spanZ > 18) {
      const padW = Math.min(spanX * 0.34, 20), padD = Math.min(spanZ * 0.32, 15)
      const padX = minX + spanX * 0.34, padZ = minZ + spanZ * 0.62
      addBox(buf, padX, padZ, h + 0.02, padW, padD, 0.05, hexToRgb('#b3ac9e'), roofTri + 160)
      addBox(buf, padX, padZ, h + 0.08, padW * 0.55, padD * 0.55, 0.03, hexToRgb('#e8e2d2'), roofTri + 161)
    }
    // Roof garden: a green strip with planters and shrubs along one long side.
    if (spanX > 40 || spanZ > 40) {
      const garden = hexToRgb('#6f8f5a')
      const alongGardenX = spanX >= spanZ
      const glen = (alongGardenX ? spanX : spanZ) * 0.45
      const gcx = alongGardenX ? minX + spanX * 0.3 : cx
      const gcz = alongGardenX ? cz : minZ + spanZ * 0.3
      addBox(buf, gcx, gcz, h + 0.05, alongGardenX ? glen : 8, alongGardenX ? 8 : glen, 0.12, shade(garden, 0.95 + hash1(b.seed * 8.3) * 0.1), roofTri + 130)
      for (let k = 0; k < 4; k++) {
        const t = (k / 3 - 0.5) * glen * 0.8
        const sx = gcx + (alongGardenX ? t : 0)
        const sz = gcz + (alongGardenX ? 0 : t)
        addBox(buf, sx, sz, h + 0.17, 1.4, 1.4, 1.1 + hash1(k * 5.1 + b.seed * 13.7) * 0.7, hexToRgb(k % 2 ? '#4a7c3f' : '#5d8a48'), roofTri + 132 + k)
      }
    }
    // Walkway strips: light paved paths crossing the slab so the roof has circulation.
    addBox(buf, cx, minZ + spanZ * 0.5, h + 0.04, spanX * 0.86, 2.2, 0.04, hexToRgb('#c9c2ae'), roofTri + 140)
    addBox(buf, minX + spanX * 0.5, cz, h + 0.04, 2.2, spanZ * 0.86, 0.04, hexToRgb('#c9c2ae'), roofTri + 141)
    // Solar field: ten tilted panels in two rows on the far side.
    const rowA = toward(2, 0.55), rowB = toward(3, 0.55)
    for (let r = 0; r < 2; r++) for (let k = 0; k < 5; k++) {
      const t = 0.1 + k * 0.2
      addSlab(buf, rowA[0] + (rowB[0] - rowA[0]) * t + (cx - rowA[0]) * r * 0.12, rowA[1] + (rowB[1] - rowA[1]) * t + (cz - rowA[1]) * r * 0.12, h + 0.5, 3.4, 2.2, 0.4, hexToRgb('#2c4a66'), roofTri + 84 + r * 5 + k, 'x')
    }
    // Two skylight strips across the middle of the slab.
    const sk = toward(1, 0.35)
    addSlab(buf, sk[0], sk[1], h + 0.25, 12, 2.6, 0.15, hexToRgb('#8fb4c4'), roofTri + 92, 'x')
    const sk2 = toward(0, 0.35)
    addSlab(buf, sk2[0], sk2[1], h + 0.25, 8, 2.0, 0.15, hexToRgb('#8fb4c4'), roofTri + 102, 'x')
    // Cooling tower on very large slabs: a pale cylinder with a dark rim.
    if (areaAbs > 2000) {
      addCylinder(buf, minX + spanX * 0.75, minZ + spanZ * 0.7, h, 2.2, 2.6, hexToRgb('#cdc8bc'), roofTri + 150)
      addCylinder(buf, minX + spanX * 0.75, minZ + spanZ * 0.7, h + 2.6, 2.2, 0.3, hexToRgb('#5f6a72'), roofTri + 151)
    }
  }
  // Balconies and sun shades on the street-facing wall of low residential blocks.
  const p0 = pts[0], p1 = pts[1]
  const fx = p1[0] - p0[0], fz = p1[1] - p0[1]
  const flen = Math.hypot(fx, fz)
  if ((b.kind === 0 || b.kind === 1) && flen > 4) {
    const ux = fx / flen, uz = fz / flen
    const nx = sign * uz, nz = -sign * ux
    const mx = (p0[0] + p1[0]) / 2 + nx * 0.35, mz = (p0[1] + p1[1]) / 2 + nz * 0.35
    const balconyColor = shade(wallColor, 1.18)
    for (let y = 3.2; y < Math.min(h - 1, 13); y += 3.1) {
      addBox(buf, mx, mz, y, Math.min(flen * 0.6, 4.2), 0.9, 0.16, balconyColor, roofTri + 40)
      addBox(buf, mx + nx * 0.85, mz + nz * 0.85, y + 0.16, Math.min(flen * 0.6, 4.2), 0.1, 0.75, balconyColor, roofTri + 44)
    }
    if (b.kind === 0) addSlab(buf, mx + nx * 0.5, mz + nz * 0.5, 3.4, Math.min(flen * 0.7, 5), 1.1, 0.5, hexToRgb(b.seed > 0.5 ? '#c96f4e' : '#f2e3c2'), roofTri + 48, 'z')
  }
  // Ground plot: a soft paved outline around each building, so the ground between
  // houses reads as yards and courtyards instead of one flat brown. The plot sits
  // just under road level, so roads and footpaths always cover its edges — no hard
  // beige triangles beside the streets. Near a park the plot turns to grass with hedges.
  let plotColor: V3
  if (b.garden) plotColor = shade(hexToRgb('#79a05a'), 0.9 + hash1(b.seed * 3.7) * 0.2)
  else if (b.kind === 4) plotColor = shade(hexToRgb('#b3a68f'), 0.92 + hash1(b.seed * 5.1) * 0.16)
  else plotColor = shade(hexToRgb('#cfc6b0'), 0.94 + hash1(b.seed * 2.3) * 0.12)
  const cv = buf.addVertex([cx, 0.02, cz], [0, 1, 0], plotColor, [0, 0], b.seed, 0)
  const outline: number[] = []
  for (let i = 0; i < n; i++) {
    const p = pts[i]
    const dx = p[0] - cx, dz = p[1] - cz
    const d = Math.hypot(dx, dz) || 1
    const off = 1.2 + hash1(b.seed * 9.1 + i * 4.7) * 2.4
    outline.push(buf.addVertex([p[0] + (dx / d) * off, 0.02, p[1] + (dz / d) * off], [0, 1, 0], plotColor, [0, 0], b.seed, 0))
  }
  for (let i = 0; i < n; i++) buf.addTri(cv, outline[i], outline[(i + 1) % n], [0, 1, 0], roofTri + 50)
  // Courtyard: a lighter gravel forecourt in front of large halls, malls and civic blocks.
  if (areaAbs > 250 && b.kind !== 0) {
    let li = 0, ll = 0
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n]
      const l = Math.hypot(q[0] - p[0], q[1] - p[1])
      if (l > ll) { ll = l; li = i }
    }
    const p = pts[li], q = pts[(li + 1) % n]
    const dx = q[0] - p[0], dz = q[1] - p[1]
    const len = Math.hypot(dx, dz) || 1
    const nx = (sign * dz) / len, nz = (sign * -dx) / len
    const gravel = shade(hexToRgb('#c9c0ab'), 0.95 + hash1(b.seed * 6.1) * 0.1)
    const g0 = buf.addVertex([p[0], 0.025, p[1]], [0, 1, 0], gravel, [0, 0], b.seed, 0)
    const g1 = buf.addVertex([q[0], 0.025, q[1]], [0, 1, 0], gravel, [0, 0], b.seed, 0)
    const g2 = buf.addVertex([q[0] + nx * 3.4, 0.025, q[1] + nz * 3.4], [0, 1, 0], gravel, [0, 0], b.seed, 0)
    const g3 = buf.addVertex([p[0] + nx * 3.4, 0.025, p[1] + nz * 3.4], [0, 1, 0], gravel, [0, 0], b.seed, 0)
    buf.addQuad(g0, g1, g2, g3, [0, 1, 0], roofTri + 52)
    // Parked cars along the forecourt so big entrances read as working places,
    // not one empty grey lot.
    const fx = (q[0] - p[0]) / len, fz = (q[1] - p[1]) / len
    const carAlongX = Math.abs(fx) >= Math.abs(fz)
    const carColors = ['#7d8890', '#a85f4e', '#5f7d8a']
    for (let k = 0; k < 3; k++) {
      const t = (k + 0.5) / 3
      addBox(buf, p[0] + (q[0] - p[0]) * t + nx * 2.0, p[1] + (q[1] - p[1]) * t + nz * 2.0, 0.12,
        carAlongX ? 4.2 : 1.8, carAlongX ? 1.8 : 4.2, 1.2, hexToRgb(carColors[k]), roofTri + 54 + k)
    }
  }
  // Hedges and shrubs around buildings that stand near a park or forest.
  if (b.garden) {
    const hedge = hexToRgb('#4a7c3f')
    for (let k = 0; k < 2; k++) {
      const p = pts[(k * 2 + 1) % n]
      const dx = p[0] - cx, dz = p[1] - cz
      const d = Math.hypot(dx, dz) || 1
      const off = d + 1.0 + hash1(b.seed * 11.3 + k * 5.7) * 1.6
      addBox(buf, p[0] + (dx / d) * off, p[1] + (dz / d) * off, 0, 1.7, 1.0, 0.9 + hash1(b.seed * 13.9 + k) * 0.5, shade(hedge, 0.9 + hash1(b.seed * 17.1 + k) * 0.25), roofTri + 54 + k * 2)
    }
  }
}

/** Merged building mesh of a tile; ids maps each triangle to its building. */
export function buildBuildings(inputs: BuildingInput[], near: boolean): BuildingPack {
  const buf = new GeoBuf(2048, 16384)
  const buildings: BuildingMeta[] = []
  let triBase = 0
  for (const b of inputs) {
    const start = buf.tCount
    addBuilding(buf, b, triBase, near)
    const end = buf.tCount
    for (let i = start; i < end; i++) buf.ids[i] = buildings.length
    const cx = b.pts.reduce((s, p) => s + p[0], 0) / b.pts.length
    const cz = b.pts.reduce((s, p) => s + p[1], 0) / b.pts.length
    buildings.push({ x: cx, z: cz, h: b.h, kind: b.kind, known: b.known, simulated: b.simulated })
    triBase += (end - start) + 24
  }
  const packed = buf.pack()
  return { ...packed, buildings }
}

function roadStrip(buf: GeoBuf, pts: [number, number][], width: number, cls: number, color: V3, triId: number, marks: boolean): void {
  const hw = width / 2
  const asphalt = color
  const kerb = hexToRgb('#b8b3a8')
  const kerbTop = hexToRgb('#c4bfb4')
  const footpath = hexToRgb('#c9c2b2')
  const line = hexToRgb('#d9d5c6')
  for (let i = 0; i + 1 < pts.length; i++) {
    const p = pts[i], q = pts[i + 1]
    const dx = q[0] - p[0], dz = q[1] - p[1]
    const len = Math.hypot(dx, dz)
    if (len < 0.01) continue
    const ux = dx / len, uz = dz / len
    const nx = -uz, nz = ux
    const a = buf.addVertex([p[0] + nx * hw, 0.03, p[1] + nz * hw], [0, 1, 0], asphalt, [0, 0], 0, 0)
    const b = buf.addVertex([p[0] - nx * hw, 0.03, p[1] - nz * hw], [0, 1, 0], asphalt, [0, 0], 0, 0)
    const c = buf.addVertex([q[0] - nx * hw, 0.03, q[1] - nz * hw], [0, 1, 0], asphalt, [0, 0], 0, 0)
    const d = buf.addVertex([q[0] + nx * hw, 0.03, q[1] + nz * hw], [0, 1, 0], asphalt, [0, 0], 0, 0)
    buf.addQuad(a, b, c, d, [0, 1, 0], triId)
    // kerbs on both sides, then a concrete footpath behind them
    for (const side of [1, -1]) {
      const ox = nx * side * hw, oz = nz * side * hw
      const k0 = buf.addVertex([p[0] + ox, 0, p[1] + oz], [nx * side, 0, nz * side], kerb, [0, 0], 0, 0)
      const k1 = buf.addVertex([q[0] + ox, 0, q[1] + oz], [nx * side, 0, nz * side], kerb, [0, 0], 0, 0)
      const k2 = buf.addVertex([q[0] + ox, 0.16, q[1] + oz], [nx * side, 0.4, nz * side], kerbTop, [0, 0], 0, 0)
      const k3 = buf.addVertex([p[0] + ox, 0.16, p[1] + oz], [nx * side, 0.4, nz * side], kerbTop, [0, 0], 0, 0)
      buf.addQuad(k0, k1, k2, k3, [nx * side, 0.4, nz * side], triId)
      if (cls <= 2) {
        const f0 = buf.addVertex([p[0] + nx * side * (hw + 0.3), 0.05, p[1] + nz * side * (hw + 0.3)], [0, 1, 0], footpath, [0, 0], 0, 0)
        const f1 = buf.addVertex([q[0] + nx * side * (hw + 0.3), 0.05, q[1] + nz * side * (hw + 0.3)], [0, 1, 0], footpath, [0, 0], 0, 0)
        const f2 = buf.addVertex([q[0] + nx * side * (hw + 2.8), 0.05, q[1] + nz * side * (hw + 2.8)], [0, 1, 0], footpath, [0, 0], 0, 0)
        const f3 = buf.addVertex([p[0] + nx * side * (hw + 2.8), 0.05, p[1] + nz * side * (hw + 2.8)], [0, 1, 0], footpath, [0, 0], 0, 0)
        buf.addQuad(f0, f1, f2, f3, [0, 1, 0], triId)
      }
      if (marks && cls <= 1) {
        // solid edge line close to the kerb
        const e0 = buf.addVertex([p[0] + nx * side * (hw - 0.5) - ux * 0, 0.05, p[1] + nz * side * (hw - 0.5)], [0, 1, 0], line, [0, 0], 0, 0)
        const e1 = buf.addVertex([q[0] + nx * side * (hw - 0.5), 0.05, q[1] + nz * side * (hw - 0.5)], [0, 1, 0], line, [0, 0], 0, 0)
        const e2 = buf.addVertex([q[0] + nx * (side * (hw - 0.5) + 0.14) - ux * 0, 0.05, q[1] + nz * side * (hw - 0.5)], [0, 1, 0], line, [0, 0], 0, 0)
        const e3 = buf.addVertex([p[0] + nx * (side * (hw - 0.5) + 0.14), 0.05, p[1] + nz * side * (hw - 0.5)], [0, 1, 0], line, [0, 0], 0, 0)
        buf.addQuad(e0, e1, e2, e3, [0, 1, 0], triId)
        // centre dashes
        const dash = 4, gap = 4
        let t = 0
        while (t + dash < len) {
          const m0 = buf.addVertex([p[0] + ux * t - nx * 0.09, 0.05, p[1] + uz * t - nz * 0.09], [0, 1, 0], line, [0, 0], 0, 0)
          const m1 = buf.addVertex([p[0] + ux * t + nx * 0.09, 0.05, p[1] + uz * t + nz * 0.09], [0, 1, 0], line, [0, 0], 0, 0)
          const m2 = buf.addVertex([p[0] + ux * (t + dash) + nx * 0.09, 0.05, p[1] + uz * (t + dash) + nz * 0.09], [0, 1, 0], line, [0, 0], 0, 0)
          const m3 = buf.addVertex([p[0] + ux * (t + dash) - nx * 0.09, 0.05, p[1] + uz * (t + dash) - nz * 0.09], [0, 1, 0], line, [0, 0], 0, 0)
          buf.addQuad(m0, m1, m2, m3, [0, 1, 0], triId)
          t += dash + gap
        }
      }
    }
  }
}

/** Zebra crossing bars across a road at a junction point. */
function addCrossing(buf: GeoBuf, pts: [number, number][], width: number, at: [number, number], triId: number): void {
  const hw = width / 2
  // direction of the road at the crossing point
  let best = 0, bestD = 1e9
  for (let i = 0; i + 1 < pts.length; i++) {
    const p = pts[i], q = pts[i + 1]
    const dx = q[0] - p[0], dz = q[1] - p[1]
    const len2 = dx * dx + dz * dz || 1
    let t = ((at[0] - p[0]) * dx + (at[1] - p[1]) * dz) / len2
    t = Math.max(0, Math.min(1, t))
    const px = p[0] + dx * t - at[0], pz = p[1] + dz * t - at[1]
    const d = px * px + pz * pz
    if (d < bestD) { bestD = d; best = i }
  }
  const p = pts[best], q = pts[best + 1]
  const dx = q[0] - p[0], dz = q[1] - p[1]
  const len = Math.hypot(dx, dz)
  if (len < 2) return
  const ux = dx / len, uz = dz / len
  const nx = -uz, nz = ux
  const white = hexToRgb('#e8e4d8')
  for (let o = -hw + 0.6; o + 0.45 < hw; o += 1.0) {
    const cx = at[0] + nx * (o + 0.22), cz = at[1] + nz * (o + 0.22)
    // 0.07, above the lane dashes (0.05) and edge lines: two white surfaces must never
    // sit at the same depth, or the night view turns into flickering noise.
    const a = buf.addVertex([cx - ux * 1.6 - nx * 0.22, 0.07, cz - uz * 1.6 - nz * 0.22], [0, 1, 0], white, [0, 0], 0, 0)
    const b = buf.addVertex([cx + ux * 1.6 - nx * 0.22, 0.07, cz + uz * 1.6 - nz * 0.22], [0, 1, 0], white, [0, 0], 0, 0)
    const c = buf.addVertex([cx + ux * 1.6 + nx * 0.22, 0.07, cz + uz * 1.6 + nz * 0.22], [0, 1, 0], white, [0, 0], 0, 0)
    const d = buf.addVertex([cx - ux * 1.6 + nx * 0.22, 0.07, cz - uz * 1.6 + nz * 0.22], [0, 1, 0], white, [0, 0], 0, 0)
    buf.addQuad(a, b, c, d, [0, 1, 0], triId)
  }
}

/** Merged road mesh of a tile or of the far-view major roads. */
export function buildRoads(inputs: RoadInput[], kerbs: boolean, marks: boolean): MeshPack & { metas: RoadMeta[] } {
  const buf = new GeoBuf(1024, 8192)
  const metas: RoadMeta[] = []
  inputs.forEach((road, ri) => {
    metas.push({ name: road.name, width: road.width, cls: road.cls })
    const jitter = 0.94 + ((ri * 37) % 13) / 100
    const color = shade(hexToRgb('#33363c'), jitter)
    if (kerbs) roadStrip(buf, road.pts, road.width, road.cls, color, ri * 64, marks)
    else roadStrip(buf, road.pts, road.width, road.cls, color, ri * 64, false)
  })
  // zebra crossings where two roads meet (deduped by junction position)
  const junctions: [number, number][] = []
  let crossCount = 0
  for (let i = 0; i < inputs.length && crossCount < 30; i++) {
    for (let j = i + 1; j < inputs.length && crossCount < 30; j++) {
      const a = inputs[i], b = inputs[j]
      if (a.cls > 2 || b.cls > 2) continue
      let found = false
      for (const e of [a.pts[0], a.pts[a.pts.length - 1], b.pts[0], b.pts[b.pts.length - 1]]) {
        if (found) break
        for (const other of [a, b]) {
          for (let s = 0; s + 1 < other.pts.length && !found; s++) {
            const p = other.pts[s], q = other.pts[s + 1]
            const dx = q[0] - p[0], dz = q[1] - p[1]
            const len2 = dx * dx + dz * dz
            if (len2 < 1) continue
            let t = ((e[0] - p[0]) * dx + (e[1] - p[1]) * dz) / len2
            t = Math.max(0, Math.min(1, t))
            const px = p[0] + dx * t - e[0], pz = p[1] + dz * t - e[1]
            if (px * px + pz * pz < 36) {
              const cx = p[0] + dx * t, cz = p[1] + dz * t
              if (junctions.some((j2) => (j2[0] - cx) ** 2 + (j2[1] - cz) ** 2 < 400)) { found = true; break }
              junctions.push([cx, cz])
              addCrossing(buf, other.pts, other.width, [cx, cz], i * 64 + crossCount * 16 + 4096)
              crossCount++
              found = true
            }
          }
        }
      }
    }
  }
  return { ...buf.pack(), metas }
}

/** Tree instances: trunk plus canopy, one canopy colour per tree. */
export function buildTrees(inputs: TreeInput[]): TreeInstances {
  const count = inputs.length
  const px = new Float32Array(count), pz = new Float32Array(count)
  const ry = new Float32Array(count), sc = new Float32Array(count)
  const col = new Float32Array(count * 3)
  const rnd = mulberry(97531)
  inputs.forEach((t, i) => {
    px[i] = t.x; pz[i] = t.z
    ry[i] = rnd() * Math.PI * 2
    sc[i] = 0.75 + rnd() * 0.6
    const c = hexToRgb(CANOPY[Math.floor(t.seed * CANOPY.length) % CANOPY.length])
    const f = 0.88 + rnd() * 0.28
    col[i * 3] = Math.min(1, c[0] * f); col[i * 3 + 1] = Math.min(1, c[1] * f); col[i * 3 + 2] = Math.min(1, c[2] * f)
  })
  return { count, px, pz, ry, sc, col }
}

/** Flat polygon mesh from dm rings (name + points), used for water, parks, forests, aprons. */
export function buildPolygons(rings: (string | number)[][], y: number, hex: string, shoreline = false): MeshPack {
  const buf = new GeoBuf(512, 2048)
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
  const buf = new GeoBuf(64, 256)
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