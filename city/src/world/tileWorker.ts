/** Builds tile geometry off the main thread: buildings, roads, trees and generated houses. */
import { buildBuildings, buildRoads, buildTrees, mulberry } from './builders'
import type { BuildingInput, RoadInput, TreeInput } from './builders'
import type { TileRequest, TileResult, WorkerIn, WorkerOut } from './workerTypes'

interface WorkerScope {
  postMessage(message: WorkerOut, transfer?: Transferable[]): void
  onmessage: ((event: { data: WorkerIn }) => void) | null
}

const ctx = self as unknown as WorkerScope

let baseUrl = ''
let names: string[] = ['']
let rings: [number, number][][] = []
let lines: { width: number; pts: [number, number][] }[] = []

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

/** Fills sparse residential tiles with generated houses along the streets. */
function generateHouses(roads: RoadInput[], existing: number, seed: number): BuildingInput[] {
  const houses: BuildingInput[] = []
  if (existing >= 30) return houses
  const residential = roads.filter((r) => r.cls >= 3 && r.pts.length > 1)
  if (residential.length < 3) return houses
  const rnd = mulberry(seed)
  for (const road of residential) {
    for (let i = 0; i + 1 < road.pts.length && houses.length < 140; i++) {
      const p = road.pts[i], q = road.pts[i + 1]
      const dx = q[0] - p[0], dz = q[1] - p[1]
      const len = Math.hypot(dx, dz)
      if (len < 1) continue
      const ux = dx / len, uz = dz / len
      const nx = -uz, nz = ux
      let t = 8 + rnd() * 8
      while (t + 10 < len && houses.length < 140) {
        for (const side of [1, -1]) {
          const offset = road.width / 2 + 5 + rnd() * 6
          const cx = p[0] + ux * t + nx * side * offset
          const cz = p[1] + uz * t + nz * side * offset
          if (blocked(cx, cz)) continue
          if (rnd() < 0.25) { t += 6 + rnd() * 8; continue }
          const w = 7 + rnd() * 4, d = 6 + rnd() * 3
          const ang = Math.atan2(uz, ux) + (rnd() - 0.5) * 0.4
          const ca = Math.cos(ang), sa = Math.sin(ang)
          const corner = (ax: number, az: number): [number, number] => [cx + ax * ca - az * sa, cz + ax * sa + az * ca]
          const pts: [number, number][] = [corner(-w / 2, -d / 2), corner(w / 2, -d / 2), corner(w / 2, d / 2), corner(-w / 2, d / 2)]
          houses.push({ pts, h: 3.5 + rnd() * 6.5, kind: 0, known: false, simulated: true, seed: rnd() })
          t += w / 2 + 2
        }
        t += 9 + rnd() * 7
      }
    }
  }
  return houses
}

/** Lines residential and secondary streets with street trees so the city reads green. */
function generateTrees(roads: RoadInput[], seed: number): TreeInput[] {
  const trees: TreeInput[] = []
  const rnd = mulberry(seed)
  for (const road of roads) {
    if (road.pts.length < 2) continue
    const spacing = road.cls >= 3 ? 15 : 24
    const off = road.width / 2 + 2.2
    for (let i = 0; i + 1 < road.pts.length && trees.length < 110; i++) {
      const p = road.pts[i], q = road.pts[i + 1]
      const dx = q[0] - p[0], dz = q[1] - p[1]
      const len = Math.hypot(dx, dz)
      if (len < 6) continue
      const ux = dx / len, uz = dz / len
      const nx = -uz, nz = ux
      let t = 6 + rnd() * 6
      while (t + 4 < len && trees.length < 110) {
        for (const side of [1, -1]) {
          const cx = p[0] + ux * t + nx * side * off
          const cz = p[1] + uz * t + nz * side * off
          if (!blocked(cx, cz) && rnd() < 0.85) trees.push({ x: cx, z: cz, seed: rnd() })
        }
        t += spacing + rnd() * 6
      }
    }
  }
  return trees
}

function decodeTile(data: { b: number[][]; r: number[][]; t: number[][] }, col: number, row: number): TileResult {
  void col; void row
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
    buildings.push({ pts, h: rec[0] / 10, kind: rec[1], known: rec[2] === 1, simulated: false, seed: rnd() })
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
  for (const t of data.t) trees.push({ x: t[0] / 10, z: t[1] / 10, seed: rnd() })
  for (const tr of generateTrees(roads, 555 + col * 31 + row * 17)) trees.push(tr)
  for (const h of generateHouses(roads, data.b.length, 777 + col * 91 + row * 47)) buildings.push(h)
  const building = buildBuildings(buildings)
  const packedRoads = buildRoads(roads, true, true)
  const packedTrees = buildTrees(trees)
  return { type: 'tile', col, row, building, roads: packedRoads, trees: packedTrees }
}

async function handleTile(req: TileRequest): Promise<void> {
  const url = `${baseUrl}/tiles/${req.col}_${req.row}.json`
  const response = await fetch(url)
  if (!response.ok) {
    ctx.postMessage({ type: 'miss', col: req.col, row: req.row }, [])
    return
  }
  const data = (await response.json()) as { b: number[][]; r: number[][]; t: number[][] }
  const result = decodeTile(data, req.col, req.row)
  ctx.postMessage(result)
}

ctx.onmessage = (event: { data: WorkerIn }) => {
  const msg = event.data
  if (msg.type === 'init') {
    baseUrl = msg.baseUrl
    names = msg.names
    rings = msg.rings.map(decodePolygon)
    lines = msg.lines.map(decodeLine)
    return
  }
  void handleTile(msg)
}