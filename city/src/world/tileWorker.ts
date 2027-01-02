/** Builds tile geometry off the main thread: buildings, roads and trees. */
import { fetchJson } from '../net'
import { buildBuildings, buildRoads, buildTrees, mulberry } from './builders'
import type { BuildingInput, RoadInput, TreeInput } from './builders'
import type { LampSpotOut, TileRequest, TileResult, TileStage, WorkerIn, WorkerOut } from './workerTypes'

interface WorkerScope {
  postMessage(message: WorkerOut, transfer?: Transferable[]): void
  onmessage: ((event: { data: WorkerIn }) => void) | null
}

const ctx = self as unknown as WorkerScope

let baseUrl = ''
let names: string[] = ['']
let rings: [number, number][][] = []
let lines: { width: number; pts: [number, number][] }[] = []
let parkBoxes: { minX: number; minZ: number; maxX: number; maxZ: number; poly: [number, number][] }[] = []

function decodePolygon(ring: number[]): [number, number][] {
  const pts: [number, number][] = []
  let x = ring[1] / 10
  let z = ring[2] / 10
  pts.push([x, z])
  for (let i = 3; i + 1 < ring.length; i += 2) {
    x += ring[i] / 10
    z += ring[i + 1] / 10
    pts.push([x, z])
  }
  return pts
}

function decodeLine(line: number[]): { width: number; pts: [number, number][] } {
  const width = line[0] / 10
  let x = line[1] / 10
  let z = line[2] / 10
  const pts: [number, number][] = [[x, z]]
  for (let i = 3; i + 1 < line.length; i += 2) {
    x += line[i] / 10
    z += line[i + 1] / 10
    pts.push([x, z])
  }
  return { width, pts }
}

function pointInPoly(x: number, z: number, poly: [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const pi = poly[i], pj = poly[j]
    if (pi[1] > z !== pj[1] > z && x < ((pj[0] - pi[0]) * (z - pi[1])) / (pj[1] - pi[1]) + pi[0]) inside = !inside
  }
  return inside
}

function nearLines(x: number, z: number, margin: number): boolean {
  for (const line of lines) {
    const hw = line.width / 2 + margin
    for (let i = 0; i + 1 < line.pts.length; i++) {
      const a = line.pts[i], b = line.pts[i + 1]
      const dx = b[0] - a[0], dz = b[1] - a[1]
      const len2 = dx * dx + dz * dz
      if (len2 < 0.001) continue
      let t = ((x - a[0]) * dx + (z - a[1]) * dz) / len2
      t = Math.max(0, Math.min(1, t))
      const px = a[0] + dx * t - x, pz = a[1] + dz * t - z
      if (px * px + pz * pz < hw * hw) return true
    }
  }
  return false
}

function blocked(x: number, z: number): boolean {
  for (const ring of rings) if (pointInPoly(x, z, ring)) return true
  return nearLines(x, z, 4)
}

/** Park and forest polygons with bounding boxes, so buildings near green space can be flagged. */
function initParks(rawRings: number[][]): void {
  parkBoxes = []
  for (const ring of rawRings) {
    const poly = decodePolygon(ring)
    if (poly.length < 3) continue
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity
    for (const p of poly) {
      if (p[0] < minX) minX = p[0]
      if (p[0] > maxX) maxX = p[0]
      if (p[1] < minZ) minZ = p[1]
      if (p[1] > maxZ) maxZ = p[1]
    }
    parkBoxes.push({ minX, minZ, maxX, maxZ, poly })
  }
}

/** True when a point sits inside or within `margin` metres of a park or forest. */
function nearPark(x: number, z: number, margin: number): boolean {
  const m2 = margin * margin
  for (const box of parkBoxes) {
    if (x < box.minX - margin || x > box.maxX + margin || z < box.minZ - margin || z > box.maxZ + margin) continue
    if (pointInPoly(x, z, box.poly)) return true
    const poly = box.poly
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length]
      const dx = b[0] - a[0], dz = b[1] - a[1]
      const len2 = dx * dx + dz * dz
      let t = len2 > 0 ? ((x - a[0]) * dx + (z - a[1]) * dz) / len2 : 0
      t = Math.max(0, Math.min(1, t))
      const px = a[0] + dx * t - x, pz = a[1] + dz * t - z
      if (px * px + pz * pz < m2) return true
    }
  }
  return false
}

/** Trees may not stand on another road's carriageway or on water, parks, yards. */
function blockedByOtherRoads(x: number, z: number, self: RoadInput, roads: RoadInput[]): boolean {
  for (const road of roads) {
    if (road === self || road.pts.length < 2) continue
    const hw = road.width / 2 + 1.2
    for (let i = 0; i + 1 < road.pts.length; i++) {
      const p = road.pts[i], q = road.pts[i + 1]
      const dx = q[0] - p[0], dz = q[1] - p[1]
      const len2 = dx * dx + dz * dz
      if (len2 < 0.001) continue
      let t = ((x - p[0]) * dx + (z - p[1]) * dz) / len2
      t = Math.max(0, Math.min(1, t))
      const px = p[0] + dx * t - x, pz = p[1] + dz * t - z
      if (px * px + pz * pz < hw * hw) return true
    }
  }
  return false
}

/** Lines streets with street trees so the city reads green. Main roads go first and get
 *  the denser planting, so the opening view shows trees along its own streets. */
function generateTrees(roads: RoadInput[], seed: number): TreeInput[] {
  const trees: TreeInput[] = []
  const rnd = mulberry(seed)
  const ordered = [...roads].sort((a, b) => a.cls - b.cls)
  for (const road of ordered) {
    if (road.pts.length < 2) continue
    const spacing = road.cls <= 1 ? 8 : road.cls === 2 ? 10 : 12
    const off = road.width / 2 + 2.2
    for (let i = 0; i + 1 < road.pts.length && trees.length < 340; i++) {
      const p = road.pts[i], q = road.pts[i + 1]
      const dx = q[0] - p[0], dz = q[1] - p[1]
      const len = Math.hypot(dx, dz)
      if (len < 6) continue
      const ux = dx / len, uz = dz / len
      const nx = -uz, nz = ux
      let t = 6 + rnd() * 6
      while (t + 4 < len && trees.length < 340) {
        for (const side of [1, -1]) {
          const cx = p[0] + ux * t + nx * side * off
          const cz = p[1] + uz * t + nz * side * off
          if (!blocked(cx, cz) && !blockedByOtherRoads(cx, cz, road, roads) && rnd() < 0.95) trees.push({ x: cx, z: cz, seed: rnd() })
        }
        t += spacing + rnd() * 6
      }
    }
  }
  return trees
}

/** Street lamps on the tile's own streets: cls 3 and 4 roads (the residential grid) get
 *  alternating-side lamps, so a night view of a neighbourhood is not a field of black
 *  bands between the lit main roads. Capped per tile to keep the instance budget small. */
function generateLampSpots(roads: RoadInput[], seed: number): LampSpotOut[] {
  const spots: LampSpotOut[] = []
  const rnd = mulberry(seed)
  const ordered = [...roads].sort((a, b) => a.cls - b.cls)
  for (const road of ordered) {
    if (road.cls < 3 || road.pts.length < 2) continue
    const hw = road.width / 2 + 1.3
    const spacing = road.cls === 3 ? 44 + rnd() * 16 : 34 + rnd() * 14
    let side = 1
    for (let i = 0; i + 1 < road.pts.length && spots.length < 64; i++) {
      const p = road.pts[i], q = road.pts[i + 1]
      const dx = q[0] - p[0], dz = q[1] - p[1]
      const len = Math.hypot(dx, dz)
      if (len < 10) continue
      const ux = dx / len, uz = dz / len
      const nx = -uz, nz = ux
      let t = 8 + rnd() * 12
      while (t + 16 < len && spots.length < 64) {
        spots.push({ x: p[0] + ux * t + nx * side * hw, z: p[1] + uz * t + nz * side * hw, ang: Math.atan2(nz, nx) })
        side = -side
        t += spacing + rnd() * 10
      }
    }
  }
  return spots
}

const NO_TREES: TreeInput[] = []

function decodeTile(data: { b: number[][]; r: number[][]; t: number[][] }, col: number, row: number, detail: TileStage): TileResult {
  const near = detail === 'near'
  const buildings: BuildingInput[] = []
  const roads: RoadInput[] = []
  const trees: TreeInput[] = []
  const rnd = mulberry(12345 + col * 73856093 ^ row * 19349663)
  for (const rec of data.b) {
    const pts: [number, number][] = []
    let x = rec[3] / 10, z = rec[4] / 10
    pts.push([x, z])
    for (let i = 5; i + 1 < rec.length; i += 2) {
      x += rec[i] / 10
      z += rec[i + 1] / 10
      pts.push([x, z])
    }
    let cx = 0, cz = 0
    for (const p of pts) { cx += p[0]; cz += p[1] }
    cx /= pts.length; cz /= pts.length
    buildings.push({ pts, h: rec[0] / 10, kind: rec[1], known: rec[2] === 1, simulated: false, seed: rnd(), garden: detail !== 'block' && nearPark(cx, cz, 42) })
  }
  for (const rec of data.r) {
    const pts: [number, number][] = []
    let x = rec[5] / 10, z = rec[6] / 10
    pts.push([x, z])
    for (let i = 7; i + 1 < rec.length; i += 2) {
      x += rec[i] / 10
      z += rec[i + 1] / 10
      pts.push([x, z])
    }
    roads.push({ cls: rec[0], width: rec[1] / 10, name: names[rec[4]] ?? '', pts })
  }
  // Trees arrive with the last stage, after roofs and windows, so the first picture stays light.
  if (detail === 'near') {
    for (const t of data.t) trees.push({ x: t[0] / 10, z: t[1] / 10, seed: rnd() })
    for (const tr of generateTrees(roads, 555 + col * 31 + row * 17)) trees.push(tr)
  }
  const building = buildBuildings(buildings, detail !== 'block')
  const packedRoads = buildRoads(roads, true, near)
  const packedTrees = buildTrees(trees.length ? trees : NO_TREES)
  const lampSpots = generateLampSpots(roads, 777 + col * 13 + row * 29)
  return { type: 'tile', col, row, detail, building, roads: packedRoads, trees: packedTrees, lampSpots }
}

/** Fetches a tile file with retries; a tile that never arrives is left out. */
async function fetchTile(url: string): Promise<unknown> {
  const data = await fetchJson(url, 3)
  if (data === null) throw new Error('tile file unavailable')
  return data
}

async function handleTile(req: TileRequest): Promise<void> {
  const t0 = performance.now()
  const url = `${baseUrl}/tiles/${req.col}_${req.row}.json`
  let data: { b: number[][]; r: number[][]; t: number[][] }
  try {
    data = (await fetchTile(url)) as { b: number[][]; r: number[][]; t: number[][] }
  } catch {
    ctx.postMessage({ type: 'miss', col: req.col, row: req.row, note: `tile ${req.col}_${req.row} unavailable` }, [])
    return
  }
  const tFetch = performance.now() - t0
  const result = decodeTile(data, req.col, req.row, req.detail)
  const tBuild = performance.now() - t0
  ctx.postMessage({ ...result, timing: { fetchMs: Math.round(tFetch), jsonMs: Math.round(tFetch), buildMs: Math.round(tBuild) } })
}

ctx.onmessage = (event: { data: WorkerIn }) => {
  const msg = event.data
  if (msg.type === 'init') {
    baseUrl = msg.baseUrl
    names = msg.names
    rings = msg.rings.map(decodePolygon)
    lines = msg.lines.map(decodeLine)
    initParks(msg.parks ?? [])
    return
  }
  void handleTile(msg)
}