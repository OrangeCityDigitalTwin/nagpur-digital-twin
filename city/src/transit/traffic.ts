/**
 * Street life beside the viaduct: one merged ribbon mesh for the roads of the
 * corridor, and instanced auto rickshaws, cars, scooters and buses that drive
 * on the left of their road. Headlight glow switches on at night.
 * Everything loads lazily on the first frame and any file that fails is left out;
 * only vehicles and people near the camera are drawn.
 */
import * as THREE from 'three'
import { fetchJson } from '../net'
import { tryLoadModel } from './models'
import { IST_OFFSET_MIN } from './timetable'

export interface RoadRec {
  class: number
  width: number
  oneway: number
  name: string
  points: [number, number][]
}

interface RoadsFile {
  credit: string
  roads: RoadRec[]
}

export type VehicleKind = 'auto' | 'car' | 'scooter' | 'bus'

const KIND_ORDER: VehicleKind[] = ['auto', 'car', 'scooter', 'bus']
/** Model file per vehicle kind. */
const MODEL_FOR: Record<VehicleKind, string> = {
  auto: 'auto-rickshaw',
  car: 'car',
  scooter: 'scooter',
  bus: 'bus',
}
/** Cruising speed in km/h per road class, 0 highway to 4 lane. */
const SPEED_KMH = [50, 42, 34, 26, 20]
/** Fallback carriageway width per class when the record carries none. */
const DEFAULT_WIDTH = [12, 10, 8, 6, 5]
/** Headlight offset in model space, model front towards -Z. */
const HEAD_OFFSET: Record<VehicleKind, [number, number, number]> = {
  auto: [0, 0.75, -1.5],
  car: [0, 0.8, -2.2],
  scooter: [0, 1.0, -1.0],
  bus: [0, 1.0, -5.3],
}
/** Cap on the fleet so the draw and CPU cost stay small. */
const FLEET_CAP = 1000
/** Street trees on station-adjacent sidewalks, capped so the merged mesh stays small. */
const TREE_CAP = 240
/** Vehicles and people are only drawn within this distance of the camera. */
const NEAR_RADIUS = 1100
/** Street lamps: one post every this many metres of major street, capped. */
const LAMP_STEP = 15
const LAMP_CAP = 240
/** People on the footpaths, capped so the frame stays light. */
const PEOPLE_CAP = 960
/** Bus stops every this many metres along a street, first one this far in. */
const BUS_STOP_STEP = 380
const BUS_STOP_START = 140
/** Clothing colours for the pedestrians, plus the shared skin tone. */
const CLOTHES = ['#d94f30', '#3b6ea8', '#e8e4d8', '#4a5560', '#f2c230', '#7a4a2f', '#5a8f4e', '#b04a7a']
const SKIN = '#b98a63'

interface Vehicle {
  kind: VehicleKind
  road: number
  s: number
  dir: 1 | -1
  speed: number
}

/** One pedestrian: walks along the footpath of a road, turning around at both ends. */
interface Ped {
  road: number
  s: number
  dir: 1 | -1
  speed: number
  side: 1 | -1
}

/** Bus dwell state: how long the bus waits at its next stop, and where that stop is. */
interface BusState {
  dwell: number
  next: number
}

interface RoadGeo {
  points: [number, number][]
  cum: number[]
  len: number
}

/** Daylight 0..1 from milliseconds of the India day, matching the dev sky. */
export function daylightAt(nowMs: number): number {
  // Minutes of the India day, not of the UTC day: 21:00 in Nagpur is 15:30 UTC.
  const istMinutes = nowMs / 60_000 + IST_OFFSET_MIN
  const min = ((istMinutes % 1440) + 1440) % 1440
  const dawn = Math.min(1, Math.max(0, (min - 330) / 120))
  const dusk = Math.min(1, Math.max(0, (1170 - min) / 120))
  return Math.min(dawn, dusk)
}

function roadWidth(rec: RoadRec): number {
  return rec.width > 0 ? rec.width : DEFAULT_WIDTH[rec.class] ?? 6
}

function prepareRoad(rec: RoadRec): RoadGeo {
  const cum = [0]
  for (let i = 1; i < rec.points.length; i++) {
    const [px, pz] = rec.points[i - 1]
    const [x, z] = rec.points[i]
    cum.push(cum[i - 1] + Math.hypot(x - px, z - pz))
  }
  return { points: rec.points, cum, len: cum[cum.length - 1] }
}

function sample(road: RoadGeo, s: number): { x: number; z: number; dx: number; dz: number } {
  const n = road.points.length
  const last = road.len
  const wrapped = s < 0 ? s + last : s >= last ? s - last : s
  let i = 1
  while (i < n - 1 && road.cum[i] < wrapped) i++
  const [px, pz] = road.points[i - 1]
  const [x, z] = road.points[i]
  const seg = road.cum[i] - road.cum[i - 1]
  const t = seg > 0 ? (wrapped - road.cum[i - 1]) / seg : 0
  const dx = x - px
  const dz = z - pz
  const segLen = Math.hypot(dx, dz) || 1
  return { x: px + dx * t, z: pz + dz * t, dx: dx / segLen, dz: dz / segLen }
}

function deterministic(idx: number): number {
  const v = Math.sin(idx * 12.9898) * 43758.5453
  return v - Math.floor(v)
}

/** One merged vertex-coloured geometry per vehicle kind, for instancing. */
function bakeVehicle(root: THREE.Object3D): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = []
  root.updateMatrixWorld(true)
  root.traverse(obj => {
    if (!(obj instanceof THREE.Mesh)) return
    const geo = obj.geometry.clone()
    geo.applyMatrix4(obj.matrixWorld)
    const flat = geo.index ? geo.toNonIndexed() : geo
    flat.deleteAttribute('uv')
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material
    const color = mat instanceof THREE.MeshStandardMaterial ? mat.color : new THREE.Color('#888888')
    const count = flat.attributes.position.count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      colors[i * 3] = color.r
      colors[i * 3 + 1] = color.g
      colors[i * 3 + 2] = color.b
    }
    flat.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geos.push(flat)
  })
  const merged = mergeGeos(geos)
  geos.forEach(g => g.dispose())
  return merged
}

/** Flattens an indexed geometry to triangles and stamps a flat vertex colour on it. */
function colorizeGeo(geo: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const flat = geo.index !== null ? geo.toNonIndexed() : geo
  const color = new THREE.Color(hex)
  const count = flat.attributes.position.count
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    colors[i * 3] = color.r
    colors[i * 3 + 1] = color.g
    colors[i * 3 + 2] = color.b
  }
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return flat
}

function mergeGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // Every part already shares the same attribute layout, so merge by hand.
  let total = 0
  for (const g of geos) total += g.attributes.position.count
  const position = new Float32Array(total * 3)
  const color = new Float32Array(total * 3)
  let offset = 0
  for (const g of geos) {
    position.set(g.attributes.position.array as Float32Array, offset * 3)
    color.set(g.attributes.color.array as Float32Array, offset * 3)
    offset += g.attributes.position.count
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(position, 3))
  out.setAttribute('color', new THREE.BufferAttribute(color, 3))
  out.computeVertexNormals()
  return out
}

/** The road ribbon: asphalt per class plus a pale centre line on the major streets. */
function buildRoadMesh(roads: RoadGeo[], records: RoadRec[]): THREE.Mesh {
  const position: number[] = []
  const color: number[] = []
  const asphalt = [
    [0.24, 0.25, 0.28],
    [0.27, 0.28, 0.31],
    [0.3, 0.31, 0.34],
    [0.33, 0.34, 0.36],
    [0.35, 0.35, 0.37],
  ]
  const line = [0.82, 0.79, 0.7]
  const y = 0.03
  roads.forEach((road, ri) => {
    const rec = records[ri]
    const w = roadWidth(rec) / 2
    const shade = asphalt[rec.class] ?? asphalt[3]
    const pts = road.points
    for (let i = 1; i < pts.length; i++) {
      const [x0, z0] = pts[i - 1]
      const [x1, z1] = pts[i]
      const dx = x1 - x0
      const dz = z1 - z0
      const len = Math.hypot(dx, dz) || 1
      const lx = dz / len
      const lz = -dx / len
      const ax = x0 + lx * w
      const az = z0 + lz * w
      const bx = x0 - lx * w
      const bz = z0 - lz * w
      const cx = x1 + lx * w
      const cz = z1 + lz * w
      const ex = x1 - lx * w
      const ez = z1 - lz * w
      position.push(ax, y, az, bx, y, bz, cx, y, cz)
      position.push(bx, y, bz, ex, y, ez, cx, y, cz)
      for (let v = 0; v < 6; v++) color.push(shade[0], shade[1], shade[2])
      if (rec.class <= 1) {
        const lw = 0.12
        const mx0 = x0 + lx * lw
        const mz0 = z0 + lz * lw
        const nx0 = x0 - lx * lw
        const nz0 = z0 - lz * lw
        const mx1 = x1 + lx * lw
        const mz1 = z1 + lz * lw
        const nx1 = x1 - lx * lw
        const nz1 = z1 - lz * lw
        position.push(mx0, y + 0.005, mz0, nx0, y + 0.005, nz0, mx1, y + 0.005, mz1)
        position.push(nx0, y + 0.005, nz0, nx1, y + 0.005, nz1, mx1, y + 0.005, mz1)
        for (let v = 0; v < 6; v++) color.push(line[0], line[1], line[2])
      }
    }
  })
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  geo.computeVertexNormals()
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 })
  mat.polygonOffset = true
  mat.polygonOffsetFactor = -1
  const mesh = new THREE.Mesh(geo, mat)
  mesh.receiveShadow = true
  mesh.name = 'roads'
  return mesh
}

function kindFor(roadIndex: number, vehicleIndex: number, rec: RoadRec): VehicleKind {
  // The city's streets run on autos, scooters and buses: cars are the minority.
  const pick = (roadIndex * 7 + vehicleIndex * 3 + rec.class) % 4
  switch (rec.class) {
    case 0:
      return pick === 0 ? 'bus' : pick === 1 ? 'bus' : pick === 2 ? 'auto' : 'car'
    case 1:
      return pick === 0 ? 'auto' : pick === 1 ? 'auto' : pick === 2 ? 'car' : 'scooter'
    case 2:
      return pick === 0 ? 'auto' : pick === 1 ? 'scooter' : pick === 2 ? 'auto' : 'car'
    case 3:
      return pick === 0 ? 'scooter' : pick === 1 ? 'auto' : 'scooter'
    default:
      return pick === 0 ? 'scooter' : 'auto'
  }
}

/** Believable density: streets closer to the camera get more vehicles than far ones. */
function streetDensity(road: RoadGeo, rec: RoadRec, stationBoost: number): number {
  const mid = road.points[Math.floor(road.points.length / 2)]
  const d = Math.hypot(mid[0], mid[1])
  const tier = d < 500 ? 0 : d < 1500 ? 1 : d < 3500 ? 2 : 3
  // The fleet cap is spent near the centre first, so the opening view of the
  // city centre needs a higher density here or its streets read empty.
  const count = tier === 0 ? 26 : tier === 1 ? 12 : tier === 2 ? 4 : 2
  return count + (rec.class <= 1 ? 2 : rec.class === 2 ? 1 : 0) + stationBoost
}

/** Streets beside a metro station carry extra vehicles, so the station area reads busy. */
function stationBoostOf(road: RoadGeo, stations: { x: number; z: number }[]): number {
  const mid = road.points[Math.floor(road.points.length / 2)]
  return stations.some(st => Math.hypot(mid[0] - st.x, mid[1] - st.z) < 260) ? 6 : 0
}

/** The fleet: every eligible street gets a vehicle, closest streets first, capped. */
function buildFleet(roads: RoadGeo[], records: RoadRec[], stations: { x: number; z: number }[]): Vehicle[] {
  const eligible: number[] = []
  for (let ri = 0; ri < records.length; ri++) {
    const min = records[ri].class <= 2 ? 40 : 80
    if (roads[ri].len >= min) eligible.push(ri)
  }
  const boost = new Map<number, number>()
  for (const ri of eligible) boost.set(ri, stationBoostOf(roads[ri], stations))
  const boostOf = (ri: number): number => boost.get(ri) ?? 0
  eligible.sort((a, b) => streetDensity(roads[b], records[b], boostOf(b)) - streetDensity(roads[a], records[a], boostOf(a)))
  const counts = new Map<number, number>()
  let used = 0
  for (const ri of eligible) {
    if (used >= FLEET_CAP) break
    counts.set(ri, 1)
    used++
  }
  for (const ri of eligible) {
    if (used >= FLEET_CAP) break
    const add = Math.min(streetDensity(roads[ri], records[ri], boostOf(ri)), FLEET_CAP - used)
    counts.set(ri, (counts.get(ri) ?? 0) + add)
    used += add
  }
  const fleet: Vehicle[] = []
  for (const [ri, count] of counts) {
    const rec = records[ri]
    const road = roads[ri]
    for (let vi = 0; vi < count; vi++) {
      fleet.push({
        kind: kindFor(ri, vi, rec),
        road: ri,
        s: deterministic(ri * 13 + vi) * road.len,
        dir: rec.oneway === 1 ? 1 : ((ri + vi) % 2 === 0 ? 1 : -1),
        speed: (SPEED_KMH[rec.class] ?? 26) / 3.6,
      })
    }
  }
  return fleet
}

export interface Traffic {
  update: (nowMs: number) => void
  ready: Promise<void>
  dispose: () => void
  /** A point on the nearest sidewalk to `near`, for placing street-level props. */
  roadside: (near: { x: number; z: number }) => { x: number; z: number; yaw: number } | null
}

/**
 * Loads the four vehicle models and the road file on the first update, then animates
 * traffic. Vehicles and people far from the camera are hidden.
 */
export function createTraffic(parent: THREE.Object3D, camera?: THREE.Camera, stationListIn?: { x: number; z: number }[]): Traffic {
  const camPos = camera !== undefined ? camera.position : null
  const stationList = stationListIn ?? []
  let vehicles: Vehicle[] = []
  let roads: RoadGeo[] = []
  let records: RoadRec[] = []
  let roadMesh: THREE.Mesh | null = null
  const meshes = new Map<VehicleKind, THREE.InstancedMesh>()
  let headMesh: THREE.InstancedMesh | null = null
  let lampPosts: THREE.InstancedMesh | null = null
  let lampHeads: THREE.InstancedMesh | null = null
  let lampPools: THREE.InstancedMesh | null = null
  let headPools: THREE.InstancedMesh | null = null
  let people: Ped[] = []
  let pedBodies: THREE.InstancedMesh | null = null
  let pedHeads: THREE.InstancedMesh | null = null
  const busStates = new Map<Vehicle, BusState>()
  let lastNow = -1
  const tmpM = new THREE.Matrix4()
  const tmpT = new THREE.Matrix4()
  const tmpQ = new THREE.Quaternion()
  const tmpP = new THREE.Vector3()
  const tmpS = new THREE.Vector3(1, 1, 1)
  const tmpGlow = new THREE.Vector3(1, 1, 1)
  const up = new THREE.Vector3(0, 1, 0)

  /** True when the point is close enough to the camera to be drawn. */
  function nearCamera(x: number, z: number): boolean {
    return camPos === null || Math.hypot(x - camPos.x, z - camPos.z) <= NEAR_RADIUS
  }

  /** A zero-scale matrix far below the city: the instance exists but draws nothing. */
  const hideMatrix = new THREE.Matrix4()

  /** A point on the nearest sidewalk to `near`, for placing street-level props. */
  function roadside(near: { x: number; z: number }): { x: number; z: number; yaw: number } | null {
    let ri = -1
    let bestD = Infinity
    let bestS = 0
    for (let i = 0; i < roads.length; i++) {
      const road = roads[i]
      for (let j = 0; j < road.points.length; j++) {
        const d = Math.hypot(road.points[j][0] - near.x, road.points[j][1] - near.z)
        if (d < bestD) { bestD = d; ri = i; bestS = road.cum[j] }
      }
    }
    // Anything farther than a block away is not "beside" the place asked about.
    if (ri < 0 || bestD > 250) return null
    const road = roads[ri]
    const at = sample(road, bestS)
    const verge = roadWidth(records[ri]) / 2 + 2.4
    return { x: at.x - at.dz * verge, z: at.z + at.dx * verge, yaw: Math.atan2(at.dx, at.dz) }
  }

  function writeInstances(fade: number): void {
    const counts = new Map<VehicleKind, number>()
    vehicles.forEach((v, i) => {
      const mesh = meshes.get(v.kind)
      if (!mesh) return
      const road = roads[v.road]
      const at = sample(road, v.s)
      if (!nearCamera(at.x, at.z)) {
        const slot = counts.get(v.kind) ?? 0
        tmpM.compose(tmpP.set(0, -500, 0), tmpQ.identity(), tmpS.set(0, 0, 0))
        mesh.setMatrixAt(slot, tmpM)
        counts.set(v.kind, slot + 1)
        if (headMesh) headMesh.setMatrixAt(i, hideMatrix.copy(tmpM))
        if (headPools) headPools.setMatrixAt(i, hideMatrix.copy(tmpM))
        tmpS.set(1, 1, 1)
        return
      }
      const travelX = at.dx * v.dir
      const travelZ = at.dz * v.dir
      // Left-hand traffic: keep to the left of the travel direction.
      const leftX = travelZ
      const leftZ = -travelX
      const offset = roadWidth(records[v.road]) / 4 + 0.3
      tmpP.set(at.x + leftX * offset, 0.04, at.z + leftZ * offset)
      tmpQ.setFromAxisAngle(up, Math.atan2(-travelX, -travelZ))
      tmpM.compose(tmpP, tmpQ, tmpS)
      const slot = counts.get(v.kind) ?? 0
      mesh.setMatrixAt(slot, tmpM)
      counts.set(v.kind, slot + 1)
      if (headMesh) {
        const [hx, hy, hz] = HEAD_OFFSET[v.kind]
        const g = 1 + 0.9 * fade
        tmpT.makeTranslation(hx, hy, hz)
        headMesh.setMatrixAt(i, tmpM.clone().multiply(tmpT).scale(tmpGlow.set(g, g, g)))
      }
      if (headPools) {
        tmpP.set(at.x + travelX * 5, 0.05, at.z + travelZ * 5)
        tmpQ.setFromAxisAngle(up, Math.atan2(-travelX, -travelZ))
        headPools.setMatrixAt(i, tmpM.compose(tmpP, tmpQ, tmpS))
      }
    })
    for (const mesh of meshes.values()) mesh.instanceMatrix.needsUpdate = true
    if (headMesh) headMesh.instanceMatrix.needsUpdate = true
    if (headPools) headPools.instanceMatrix.needsUpdate = true
  }

  function writePeople(): void {
    if (!pedBodies && !pedHeads) return
    people.forEach((p, i) => {
      const road = roads[p.road]
      const at = sample(road, p.s)
      const travelX = at.dx * p.dir
      const travelZ = at.dz * p.dir
      const verge = roadWidth(records[p.road]) / 2 + 1.6
      // Footpath on the given side, walking along the travel direction.
      const sideX = -travelZ * p.side
      const sideZ = travelX * p.side
      const px = at.x + sideX * verge
      const pz = at.z + sideZ * verge
      if (!nearCamera(px, pz)) {
        tmpM.compose(tmpP.set(0, -500, 0), tmpQ.identity(), tmpS.set(0, 0, 0))
        tmpS.set(1, 1, 1)
      } else {
        tmpP.set(px, 0, pz)
        tmpQ.setFromAxisAngle(up, Math.atan2(-travelX, -travelZ))
        tmpM.compose(tmpP, tmpQ, tmpS)
      }
      if (pedBodies) pedBodies.setMatrixAt(i, tmpM)
      if (pedHeads) pedHeads.setMatrixAt(i, tmpM)
    })
    if (pedBodies) pedBodies.instanceMatrix.needsUpdate = true
    if (pedHeads) pedHeads.instanceMatrix.needsUpdate = true
  }

  /** Pedestrians on the footpaths, denser near the camera, capped. */
  function buildPeople(): void {
    people = []
    const eligible: number[] = []
    for (let ri = 0; ri < records.length; ri++) {
      // Class-4 lanes join too: the small streets around the stations were dead
      // ground at street level, so they get a thinning of pedestrians.
      if (records[ri].class < 1 || records[ri].class > 4) continue
      if (roads[ri].len < 120) continue
      eligible.push(ri)
    }
    eligible.sort((a, b) => {
      const ma = roads[a].points[Math.floor(roads[a].points.length / 2)]
      const mb = roads[b].points[Math.floor(roads[b].points.length / 2)]
      return Math.hypot(ma[0], ma[1]) - Math.hypot(mb[0], mb[1])
    })
    for (const ri of eligible) {
      if (people.length >= PEOPLE_CAP) break
      const mid = roads[ri].points[Math.floor(roads[ri].points.length / 2)]
      const d = Math.hypot(mid[0], mid[1])
      const base = d < 500 ? 22 : d < 1500 ? 10 : d < 3500 ? 4 : 2
      const count = records[ri].class >= 4 ? Math.max(1, Math.round(base * 0.5)) : base
      for (let k = 0; k < count && people.length < PEOPLE_CAP; k++) {
        const seed = deterministic(ri * 31 + k * 7)
        people.push({
          road: ri,
          s: seed * roads[ri].len,
          dir: k % 2 === 0 ? 1 : -1,
          speed: 1.1 + seed * 0.5,
          side: k % 3 === 0 ? -1 : 1,
        })
      }
      // Crowds at both road ends: the crossing crowds at every junction.
      for (const end of [0, 1]) {
        for (let k = 0; k < 3 && people.length < PEOPLE_CAP; k++) {
          const seed = deterministic(ri * 17 + end * 5 + k * 3)
          const base = end === 0 ? 2 : roads[ri].len - 2
          people.push({
            road: ri,
            s: base + (end === 0 ? 1 : -1) * seed * 8,
            dir: k % 2 === 0 ? 1 : -1,
            speed: 1.0 + seed * 0.4,
            side: k % 3 === 0 ? -1 : 1,
          })
        }
      }
    }
    // Crowds at each station: clusters on the footpath beside the nearest street,
    // so the entrances read as busy rather than empty.
    for (const st of stationList) {
      let ri = -1
      let bestD = 260
      for (const cand of eligible) {
        const mid = roads[cand].points[Math.floor(roads[cand].points.length / 2)]
        const d = Math.hypot(mid[0] - st.x, mid[1] - st.z)
        if (d < bestD) { bestD = d; ri = cand }
      }
      if (ri < 0) continue
      const road = roads[ri]
      let sAt = 0
      let bestPoint = Number.MAX_VALUE
      for (let i = 0; i < road.points.length; i++) {
        const d = Math.hypot(road.points[i][0] - st.x, road.points[i][1] - st.z)
        if (d < bestPoint) { bestPoint = d; sAt = road.cum[i] }
      }
      for (let k = 0; k < 20 && people.length < PEOPLE_CAP; k++) {
        const seed = deterministic(Math.round(st.x) * 13 + Math.round(st.z) * 7 + k * 5)
        people.push({
          road: ri,
          s: sAt + (seed - 0.5) * 44,
          dir: k % 2 === 0 ? 1 : -1,
          speed: 0.9 + seed * 0.4,
          side: k % 3 === 0 ? -1 : 1,
        })
      }
      // Crossing crowds at both junctions of that street, so the entrances
      // read busy at the crossing as well as on the footpath.
      for (const end of [0, 1]) {
        const base = end === 0 ? 4 : road.len - 4
        for (let k = 0; k < 7 && people.length < PEOPLE_CAP; k++) {
          const seed = deterministic(Math.round(st.x) * 11 + end * 3 + k * 5)
          people.push({
            road: ri,
            s: base + (seed - 0.5) * 10,
            dir: k % 2 === 0 ? 1 : -1,
            speed: 0.8 + seed * 0.3,
            side: k % 2 === 0 ? 1 : -1,
          })
        }
      }
    }
    if (people.length === 0) return
    const torso = new THREE.BoxGeometry(0.36, 0.8, 0.24)
    torso.translate(0, 0.4, 0)
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 })
    pedBodies = new THREE.InstancedMesh(torso, bodyMat, Math.max(1, people.length))
    pedBodies.name = 'people-bodies'
    pedBodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    pedBodies.castShadow = true
    const cloth = new THREE.Color()
    people.forEach((_, i) => pedBodies!.setColorAt(i, cloth.set(CLOTHES[i % CLOTHES.length])))
    parent.add(pedBodies)
    const head = new THREE.BoxGeometry(0.2, 0.22, 0.18)
    head.translate(0, 0.95, 0)
    pedHeads = new THREE.InstancedMesh(head, new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.85 }), Math.max(1, people.length))
    pedHeads.name = 'people-heads'
    pedHeads.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    parent.add(pedHeads)
    writePeople()
  }

  /** Bus stops along a road: every BUS_STOP_STEP metres from BUS_STOP_START. */
  function stopsFor(road: RoadGeo): number[] {
    const stops: number[] = []
    for (let st = BUS_STOP_START; st < road.len; st += BUS_STOP_STEP) stops.push(st)
    return stops.length > 0 ? stops : [road.len / 2]
  }

  /** Every bus gets its next stop; it slows, dwells, then rolls on. */
  function buildBusStops(): void {
    busStates.clear()
    for (const v of vehicles) {
      if (v.kind !== 'bus') continue
      const road = roads[v.road]
      const stops = stopsFor(road)
      const ahead = (st: number): number =>
        v.dir === 1 ? (st - v.s + road.len) % road.len : (v.s - st + road.len) % road.len
      busStates.set(v, { dwell: 0, next: stops.find(st => ahead(st) > 0) ?? stops[0] })
    }
  }

  async function init(): Promise<void> {
    // A road file that fails to load leaves the streets empty instead of erroring.
    const file = await fetchJson<RoadsFile>(`${import.meta.env.BASE_URL}data/roads-corridor.json`)
    if (file === null || !Array.isArray(file.roads)) return
    records = file.roads
    roads = records.map(prepareRoad)
    vehicles = buildFleet(roads, records, stationList)
    roadMesh = buildRoadMesh(roads, records)
    parent.add(roadMesh)
    const models = await Promise.all(KIND_ORDER.map(kind => tryLoadModel(MODEL_FOR[kind])))
    KIND_ORDER.forEach((kind, ki) => {
      const root = models[ki]
      if (root === undefined) return
      const count = vehicles.filter(v => v.kind === kind).length
      if (count === 0) return
      const geo = bakeVehicle(root)
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 })
      const mesh = new THREE.InstancedMesh(geo, mat, count)
      mesh.castShadow = true
      mesh.name = `vehicles-${kind}`
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      meshes.set(kind, mesh)
      parent.add(mesh)
    })
    const headGeo = new THREE.BoxGeometry(0.5, 0.16, 0.1)
    const headMat = new THREE.MeshBasicMaterial({ color: '#ffe9b0' })
    headMesh = new THREE.InstancedMesh(headGeo, headMat, Math.max(1, vehicles.length))
    headMesh.name = 'headlight-glow'
    headMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    parent.add(headMesh)
    buildLamps()
    buildStreetTrees()
    const poolGeo = new THREE.PlaneGeometry(8, 20)
    poolGeo.rotateX(-Math.PI / 2)
    headPools = new THREE.InstancedMesh(
      poolGeo,
      // Soft warm pool, not a white slab: at full opacity the 8x20 m plane
      // reads as a blown-out strip on the night road.
      new THREE.MeshBasicMaterial({ color: '#e8c07a', transparent: true, opacity: 0.3, depthWrite: false }),
      Math.max(1, vehicles.length),
    )
    headPools.name = 'headlight-pools'
    headPools.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    parent.add(headPools)
    buildPeople()
    buildBusStops()
    writeInstances(0)
  }

  /** Street lamps along the major streets: one instanced post and one glowing head. */
  function buildLamps(): void {
    const spots: { px: number; pz: number; hx: number; hz: number; yaw: number }[] = []
    for (let ri = 0; ri < records.length && spots.length < LAMP_CAP; ri++) {
      const rec = records[ri]
      if (rec.class > 2) continue
      const road = roads[ri]
      const verge = roadWidth(rec) / 2 + 0.7
      for (let s = 25; s < road.len && spots.length < LAMP_CAP; s += LAMP_STEP) {
        const at = sample(road, s)
        // The post stands on the right-hand verge, the head reaches over the carriageway.
        const rx = -at.dz
        const rz = at.dx
        spots.push({
          px: at.x + rx * verge,
          pz: at.z + rz * verge,
          hx: at.x + rx * (verge - 1.2),
          hz: at.z + rz * (verge - 1.2),
          yaw: Math.atan2(-rx, -rz),
        })
      }
    }
    const postGeo = new THREE.BoxGeometry(1.5, 12, 1.5)
    postGeo.translate(0, 6, 0)
    const postMat = new THREE.MeshStandardMaterial({ color: '#7b8087', roughness: 0.7, metalness: 0.3 })
    lampPosts = new THREE.InstancedMesh(postGeo, postMat, Math.max(1, spots.length))
    lampPosts.name = 'lamp-posts'
    // 6 m full-bright cubes merged into white patches along the viaduct at night;
    // smaller amber heads read as lamps instead of glowing slabs.
    const headGeo = new THREE.BoxGeometry(2.2, 2.4, 2.2)
    const headMat = new THREE.MeshBasicMaterial({ color: '#e8a45c' })
    lampHeads = new THREE.InstancedMesh(headGeo, headMat, Math.max(1, spots.length))
    lampHeads.name = 'lamp-heads'
    spots.forEach((spot, i) => {
      tmpQ.setFromAxisAngle(up, spot.yaw)
      tmpP.set(spot.px, 0, spot.pz)
      lampPosts?.setMatrixAt(i, tmpM.compose(tmpP, tmpQ, tmpS))
      tmpP.set(spot.hx, 5.35, spot.hz)
      lampHeads?.setMatrixAt(i, tmpM.compose(tmpP, tmpQ, tmpS))
    })
    if (lampPosts !== null) parent.add(lampPosts)
    if (lampHeads !== null) parent.add(lampHeads)
    const poolGeo = new THREE.CircleGeometry(12, 16)
    poolGeo.rotateX(-Math.PI / 2)
    lampPools = new THREE.InstancedMesh(
      poolGeo,
      new THREE.MeshBasicMaterial({ color: '#e8c07a', transparent: true, opacity: 0.32, depthWrite: false }),
      Math.max(1, spots.length),
    )
    lampPools.name = 'lamp-pools'
    spots.forEach((spot, i) => {
      lampPools?.setMatrixAt(i, tmpM.makeTranslation(spot.hx, 0.06, spot.hz))
    })
    if (lampPools !== null) parent.add(lampPools)
  }

  /**
   * Street trees on the sidewalks of the streets beside a metro station: a trunk and
   * a canopy per tree, merged into one mesh. They soften the empty ground near
   * the entrances, where the city reads as bare tan between buildings.
   */
  function buildStreetTrees(): void {
    const geos: THREE.BufferGeometry[] = []
    let planted = 0
    for (let ri = 0; ri < records.length && planted < TREE_CAP; ri++) {
      if (stationBoostOf(roads[ri], stationList) === 0) continue
      const road = roads[ri]
      const verge = roadWidth(records[ri]) / 2 + 2.0
      for (let s = 10; s < road.len && planted < TREE_CAP; s += 16) {
        const at = sample(road, s)
        const side = planted % 2 === 0 ? 1 : -1
        const px = at.x - at.dz * verge * side
        const pz = at.z + at.dx * verge * side
        const trunk = new THREE.CylinderGeometry(0.16, 0.24, 2.6, 6)
        trunk.translate(px, 1.3, pz)
        geos.push(colorizeGeo(trunk, '#6b4a33'))
        const canopy = new THREE.IcosahedronGeometry(1.6, 0)
        canopy.translate(px, 3.4, pz)
        geos.push(colorizeGeo(canopy, '#4d8a55'))
        planted++
      }
    }
    if (geos.length === 0) return
    const mesh = new THREE.Mesh(mergeGeos(geos), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }))
    mesh.name = 'street-trees'
    mesh.castShadow = true
    parent.add(mesh)
  }

  /** init runs on the first frame, so the city is never held back by traffic. */
  let started = false
  let readyResolve: () => void = () => undefined
  const ready = new Promise<void>(resolve => { readyResolve = resolve })
  function start(): void {
    if (started) return
    started = true
    void init().catch(() => undefined).then(readyResolve)
  }

  function update(nowMs: number): void {
    start()
    const dt = lastNow < 0 ? 0 : Math.min(2, Math.max(0, (nowMs - lastNow) / 1000))
    lastNow = nowMs
    const daylight = daylightAt(nowMs)
    const night = daylight < 0.45
    // Headlight and lamp pools fade in with the dark instead of switching on full
    // brightness: at full opacity the basic-material planes read as blown-out slabs.
    const fade = Math.max(0, Math.min(1, (0.45 - daylight) / 0.25))
    if (vehicles.length > 0) {
      for (const v of vehicles) {
        const road = roads[v.road]
        let speed = v.speed
        const st = v.kind === 'bus' ? busStates.get(v) : undefined
        if (st) {
          if (st.dwell > 0) {
            st.dwell -= dt
            speed = 0
          } else {
            const ahead = v.dir === 1 ? (st.next - v.s + road.len) % road.len : (v.s - st.next + road.len) % road.len
            // Ease into the stop over the last 25 m, then dwell like a real city bus.
            if (ahead < 25) speed *= Math.max(0.05, ahead / 25)
            if (ahead < 3) {
              st.dwell = 4 + deterministic(v.road * 13 + v.s) * 5
              const stops = stopsFor(road)
              const idx = stops.indexOf(st.next)
              st.next = stops[(idx + 1) % stops.length]
            }
          }
        }
        v.s = (v.s + speed * v.dir * dt + road.len) % road.len
      }
      writeInstances(fade)
      if (headMesh) headMesh.visible = night
    }
    if (people.length > 0) {
      for (const p of people) {
        const road = roads[p.road]
        p.s += p.speed * p.dir * dt
        // Walk the footpath and turn back at the ends of the street.
        if (p.s > road.len - 2) p.dir = -1
        if (p.s < 2) p.dir = 1
        p.s = Math.max(2, Math.min(road.len - 2, p.s))
      }
      writePeople()
    }
    if (lampHeads) lampHeads.visible = night
    if (lampPools) {
      lampPools.visible = night
      ;(lampPools.material as THREE.MeshBasicMaterial).opacity = 0.32 * fade
    }
    if (headPools) {
      headPools.visible = night
      ;(headPools.material as THREE.MeshBasicMaterial).opacity = 0.3 * fade
    }
  }

  function dispose(): void {
    for (const mesh of meshes.values()) {
      parent.remove(mesh)
      mesh.geometry.dispose()
      ;(mesh.material as THREE.Material).dispose()
    }
    meshes.clear()
    if (headMesh) {
      parent.remove(headMesh)
      headMesh.geometry.dispose()
      ;(headMesh.material as THREE.Material).dispose()
      headMesh = null
    }
    for (const lamps of [lampPosts, lampHeads, lampPools, headPools]) {
      if (lamps === null) continue
      parent.remove(lamps)
      lamps.geometry.dispose()
      ;(lamps.material as THREE.Material).dispose()
    }
    lampPosts = null
    lampHeads = null
    for (const ped of [pedBodies, pedHeads]) {
      if (ped === null) continue
      parent.remove(ped)
      ped.geometry.dispose()
      ;(ped.material as THREE.Material).dispose()
    }
    pedBodies = null
    pedHeads = null
    if (roadMesh) {
      parent.remove(roadMesh)
      roadMesh.geometry.dispose()
      ;(roadMesh.material as THREE.Material).dispose()
      roadMesh = null
    }
  }

  return { update, ready, dispose, roadside }
}