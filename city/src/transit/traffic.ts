/**
 * Street life beside the viaduct: one merged ribbon mesh for the roads of the
 * corridor, and instanced auto rickshaws, cars, scooters and buses that drive
 * on the left of their road. Headlight glow switches on at night.
 */
import * as THREE from 'three'
import { loadModel } from './models'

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
const FLEET_CAP = 260
/** Street lamps: one post every this many metres of major street, capped. */
const LAMP_STEP = 15
const LAMP_CAP = 240

interface Vehicle {
  kind: VehicleKind
  road: number
  s: number
  dir: 1 | -1
  speed: number
}

interface RoadGeo {
  points: [number, number][]
  cum: number[]
  len: number
}

/** Daylight 0..1 from milliseconds of the India day, matching the dev sky. */
export function daylightAt(nowMs: number): number {
  const min = (nowMs % 86_400_000) / 60_000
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
  const pick = (roadIndex * 7 + vehicleIndex * 3 + rec.class) % 2
  switch (rec.class) {
    case 0:
      return pick === 0 ? 'bus' : 'car'
    case 1:
      return pick === 0 ? 'car' : 'auto'
    case 2:
      return pick === 0 ? 'car' : 'auto'
    case 3:
      return pick === 0 ? 'auto' : 'scooter'
    default:
      return pick === 0 ? 'scooter' : 'auto'
  }
}

/** The fleet: every eligible street gets a vehicle, longest streets first, capped. */
function buildFleet(roads: RoadGeo[], records: RoadRec[]): Vehicle[] {
  const eligible: number[] = []
  for (let ri = 0; ri < records.length; ri++) {
    const min = records[ri].class <= 2 ? 40 : 80
    if (roads[ri].len >= min) eligible.push(ri)
  }
  eligible.sort((a, b) => roads[b].len - roads[a].len)
  const counts = new Map<number, number>()
  let used = 0
  for (const ri of eligible) {
    if (used >= FLEET_CAP) break
    counts.set(ri, 1)
    used++
  }
  for (const ri of eligible) {
    if (used >= FLEET_CAP) break
    counts.set(ri, 2)
    used++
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
}

/** Loads the four vehicle models and the road file, then animates traffic. */
export function createTraffic(parent: THREE.Object3D): Traffic {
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
  let lastNow = -1
  const tmpM = new THREE.Matrix4()
  const tmpT = new THREE.Matrix4()
  const tmpQ = new THREE.Quaternion()
  const tmpP = new THREE.Vector3()
  const tmpS = new THREE.Vector3(1, 1, 1)
  const tmpGlow = new THREE.Vector3(1, 1, 1)
  const up = new THREE.Vector3(0, 1, 0)

  function writeInstances(night: boolean): void {
    const counts = new Map<VehicleKind, number>()
    vehicles.forEach((v, i) => {
      const mesh = meshes.get(v.kind)
      if (!mesh) return
      const road = roads[v.road]
      const at = sample(road, v.s)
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
        const g = night ? 1.9 : 1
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

  async function init(): Promise<void> {
    const [models, file] = await Promise.all([
      Promise.all(KIND_ORDER.map(kind => loadModel(MODEL_FOR[kind]))),
      fetch(`${import.meta.env.BASE_URL}data/roads-corridor.json`).then(r => r.json() as Promise<RoadsFile>),
    ])
    records = file.roads
    roads = records.map(prepareRoad)
    vehicles = buildFleet(roads, records)
    roadMesh = buildRoadMesh(roads, records)
    parent.add(roadMesh)
    KIND_ORDER.forEach(kind => {
      const count = vehicles.filter(v => v.kind === kind).length
      if (count === 0) return
      const geo = bakeVehicle(models[KIND_ORDER.indexOf(kind)])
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
    const poolGeo = new THREE.PlaneGeometry(8, 20)
    poolGeo.rotateX(-Math.PI / 2)
    headPools = new THREE.InstancedMesh(
      poolGeo,
      new THREE.MeshBasicMaterial({ color: '#ffe9b0', transparent: true, opacity: 1.0, depthWrite: false }),
      Math.max(1, vehicles.length),
    )
    headPools.name = 'headlight-pools'
    headPools.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    parent.add(headPools)
    writeInstances(false)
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
    const headGeo = new THREE.BoxGeometry(6, 6, 6)
    const headMat = new THREE.MeshBasicMaterial({ color: '#ffd9a0' })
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
      new THREE.MeshBasicMaterial({ color: '#ffdf9e', transparent: true, opacity: 1.0, depthWrite: false }),
      Math.max(1, spots.length),
    )
    lampPools.name = 'lamp-pools'
    spots.forEach((spot, i) => {
      lampPools?.setMatrixAt(i, tmpM.makeTranslation(spot.hx, 0.06, spot.hz))
    })
    if (lampPools !== null) parent.add(lampPools)
    console.log('lamp probe', spots.length, JSON.stringify(spots[0]), JSON.stringify(spots[1]))
    console.log(
      'parent probe',
      parent.children.map(c => `${c.name}:${c.visible}:${(c as THREE.InstancedMesh).isInstancedMesh === true ? 'inst' : 'mesh'}`).join(','),
    )
  }

  function update(nowMs: number): void {
    const dt = lastNow < 0 ? 0 : Math.min(2, Math.max(0, (nowMs - lastNow) / 1000))
    lastNow = nowMs
    const night = daylightAt(nowMs) < 0.45
    if (vehicles.length > 0) {
      for (const v of vehicles) {
        const road = roads[v.road]
        v.s = (v.s + v.speed * v.dir * dt + road.len) % road.len
      }
      writeInstances(night)
      if (headMesh) headMesh.visible = night
    }
    if (lampHeads) lampHeads.visible = night
    if (lampPools) lampPools.visible = night
    if (headPools) headPools.visible = night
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
    if (roadMesh) {
      parent.remove(roadMesh)
      roadMesh.geometry.dispose()
      ;(roadMesh.material as THREE.Material).dispose()
      roadMesh = null
    }
  }

  return { update, ready: init(), dispose }
}