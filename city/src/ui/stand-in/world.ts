/**
 * Stand-in world: a small but real 3D city so the UI can be built and reviewed
 * before world/ is merged. It reads city/public/data and satisfies contract.ts:
 * sky and light by simulated time, instanced buildings in Nagpur colours,
 * ribbons for roads, parks, water and the metro viaduct with piers and
 * platforms, moving traffic, station name labels, picking, layers, weather,
 * camera modes (orbit, fly, walk, ride, tour), a clock and stats.
 * Trains themselves belong to the transit stand-in.
 */
import * as THREE from 'three'
import type { Layer, Picked, Quality, Spot, ViewMode, Weather, World } from '../../contract'
import { cityData, type CityData } from './data'
import { polyline, pointAt, type Polyline } from '../lib/geo'

const DM = 0.1 // decimetre to metre

interface BuildingRecord {
  name: string
  use: string
  height: number
  estimated: boolean
  x: number
  z: number
  w: number
  d: number
}

interface Vehicle {
  pl: Polyline
  s: number
  speed: number
  dir: 1 | -1
}

interface Palette { sky: THREE.Color; ground: THREE.Color; fog: THREE.Color; sun: THREE.Color; sunI: number; hemiI: number; stars: number }

const KEYS = [
  { h: 0, sky: '#182642', ground: '#47523f', fog: '#22335a', sun: '#9db2d8', sunI: 0, hemiI: 0.5, stars: 1 },
  { h: 4.8, sky: '#2c3a5c', ground: '#3d4736', fog: '#34405c', sun: '#8fa2c8', sunI: 0.12, hemiI: 0.46, stars: 0.7 },
  { h: 6.2, sky: '#d99a68', ground: '#7d7a58', fog: '#d9a882', sun: '#ffb46b', sunI: 1.2, hemiI: 0.72, stars: 0.12 },
  { h: 8.5, sky: '#a9c8e8', ground: '#c2ae8c', fog: '#c6d5e4', sun: '#fff2dc', sunI: 2, hemiI: 0.95, stars: 0 },
  { h: 16.5, sky: '#a9c8e8', ground: '#c2ae8c', fog: '#c6d5e4', sun: '#fff2dc', sunI: 2, hemiI: 0.95, stars: 0 },
  { h: 18.6, sky: '#e08a52', ground: '#96785a', fog: '#dba070', sun: '#ff9a4d', sunI: 1.5, hemiI: 0.62, stars: 0.04 },
  { h: 20.2, sky: '#3d4a74', ground: '#4a4a52', fog: '#414f78', sun: '#a9bcdd', sunI: 0.25, hemiI: 0.5, stars: 0.55 },
  { h: 21.8, sky: '#182642', ground: '#47523f', fog: '#22335a', sun: '#9db2d8', sunI: 0, hemiI: 0.5, stars: 1 },
]

const HOUSE_COLORS = ['#f0e4cd', '#f2e3b8', '#e9c3bc', '#c6d5e2', '#cddac2', '#c08a63', '#f4f1e8']
const USE_BY_KIND = ['House', 'Flats', 'Shops / office', 'Civic building', 'Industrial', 'Temple / place of worship', 'Station building', 'Roof']

function lerpColor(a: THREE.Color, b: THREE.Color, t: number, out: THREE.Color): THREE.Color {
  out.copy(a).lerp(b, t)
  return out
}

function paletteAt(hour: number): Palette {
  let i = 0
  for (let k = 0; k < KEYS.length; k++) if (KEYS[k].h <= hour) i = k
  const a = KEYS[i]
  const b = KEYS[(i + 1) % KEYS.length]
  const span = (i + 1 < KEYS.length ? b.h : b.h + 24) - a.h
  const t = span > 0 ? Math.min(1, Math.max(0, (hour - a.h) / span)) : 0
  const mix = (x: string, y: string) => new THREE.Color(x).lerp(new THREE.Color(y), t)
  return {
    sky: mix(a.sky, b.sky),
    ground: mix(a.ground, b.ground),
    fog: mix(a.fog, b.fog),
    sun: mix(a.sun, b.sun),
    sunI: a.sunI + (b.sunI - a.sunI) * t,
    hemiI: a.hemiI + (b.hemiI - a.hemiI) * t,
    stars: a.stars + (b.stars - a.stars) * t,
  }
}

/** Interpolated star amount for an hour: cheap enough to run every frame. */
function starsAt(hour: number): number {
  let i = 0
  for (let k = 0; k < KEYS.length; k++) if (KEYS[k].h <= hour) i = k
  const a = KEYS[i]
  const b = KEYS[(i + 1) % KEYS.length]
  const span = (i + 1 < KEYS.length ? b.h : b.h + 24) - a.h
  const t = span > 0 ? Math.min(1, Math.max(0, (hour - a.h) / span)) : 0
  return a.stars + (b.stars - a.stars) * t
}

/** Ribbon geometry from polylines: two triangles per segment, flat on the XZ plane. */
function ribbon(paths: { pts: Spot[]; width: number }[], y: number): THREE.BufferGeometry {
  const pos: number[] = []
  for (const { pts, width } of paths) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]
      const b = pts[i + 1]
      const dx = b.x - a.x
      const dz = b.z - a.z
      const len = Math.hypot(dx, dz)
      if (len < 0.05) continue
      const nx = (-dz / len) * width * 0.5
      const nz = (dx / len) * width * 0.5
      pos.push(a.x + nx, y, a.z + nz, a.x - nx, y, a.z - nz, b.x + nx, y, b.z + nz)
      pos.push(a.x - nx, y, a.z - nz, b.x - nx, y, b.z - nz, b.x + nx, y, b.z + nz)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

function ringToShape(ring: number[], scale: number): THREE.Shape {
  const pts: Spot[] = []
  let x = ring[0] * scale
  let z = ring[1] * scale
  pts.push({ x, z })
  for (let i = 2; i + 1 < ring.length; i += 2) {
    x += ring[i] * scale
    z += ring[i + 1] * scale
    pts.push({ x, z })
  }
  const shape = new THREE.Shape()
  shape.moveTo(pts[0].x, -pts[0].z)
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i].x, -pts[i].z)
  shape.closePath()
  return shape
}

function lineToPts(line: number[], scale: number): Spot[] {
  const pts: Spot[] = []
  for (let i = 0; i + 1 < line.length; i += 2) pts.push({ x: line[i] * scale, z: line[i + 1] * scale })
  return pts
}

export function createWorld(canvas: HTMLCanvasElement): World {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25))
  renderer.setSize(window.innerWidth, window.innerHeight)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.5, 14000)

  const groups = {} as Record<Layer, THREE.Group>
  for (const l of ['buildings', 'roads', 'metro', 'water', 'parks', 'trees', 'traffic', 'people', 'labels'] as Layer[]) {
    groups[l] = new THREE.Group()
    groups[l].name = l
    scene.add(groups[l])
  }

  const hemi = new THREE.HemisphereLight('#e4edf7', '#b7c1ae', 0.95)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight('#fff2dc', 2)
  sun.position.set(400, 500, -250)
  scene.add(sun)
  scene.add(sun.target)

  const groundMat = new THREE.MeshLambertMaterial({ color: '#a8b88a' })
  const ground = new THREE.Mesh(new THREE.CircleGeometry(9000, 48), groundMat)
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  ground.userData.pick = 'ground'
  scene.add(ground)

  // Stars for night
  const starGeo = new THREE.BufferGeometry()
  const starPos = new Float32Array(500 * 3)
  for (let i = 0; i < 700; i++) {
    const a = Math.random() * Math.PI * 2
    const e = Math.random() * Math.PI * 0.48 + 0.04
    const r = 6000
    starPos[i * 3] = Math.cos(a) * Math.cos(e) * r
    starPos[i * 3 + 1] = Math.sin(e) * r
    starPos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
  // fixed pixel size and no fog: with size attenuation the stars at r=6000 were sub-pixel,
  // and fog washed them into the sky colour, so the night sky never showed a single star
  const starMat = new THREE.PointsMaterial({ color: '#dfe8f5', size: 2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false })
  const stars = new THREE.Points(starGeo, starMat)
  scene.add(stars)

  // Rain
  const rainGeo = new THREE.BufferGeometry()
  const rainPos = new Float32Array(1200 * 3)
  for (let i = 0; i < 1200; i++) {
    rainPos[i * 3] = (Math.random() - 0.5) * 300
    rainPos[i * 3 + 1] = Math.random() * 140
    rainPos[i * 3 + 2] = (Math.random() - 0.5) * 300
  }
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3))
  const rain = new THREE.Points(rainGeo, new THREE.PointsMaterial({ color: '#cfe0ee', size: 1.4, transparent: true, opacity: 0.65, depthWrite: false }))
  rain.visible = false
  scene.add(rain)

  // Camera state
  const cam = { target: { x: 0, z: 0 } as Spot, distance: 520, pitch: 0.3, heading: Math.PI }
  let mode: ViewMode = 'orbit'
  let weather: Weather = 'clear'
  let quality: Quality | 'auto' = 'auto'
  let fpsAvg = 60
  let lastPaletteMinute = -1

  // Opening flight: far and high, easing in; any touch stops it
  const openFrom = { distance: 1500, pitch: 0.85, heading: Math.PI * 0.92 }
  const openTo = { distance: 700, pitch: 0.34, heading: Math.PI }
  let openT = reducedMotion ? 1 : 0
  let opening = !reducedMotion
  cam.distance = openFrom.distance
  cam.pitch = openFrom.pitch
  cam.heading = openFrom.heading
  if (reducedMotion) {
    cam.distance = openTo.distance
    cam.pitch = openTo.pitch
    cam.heading = openTo.heading
  }

  let flyTween: { from: typeof cam; to: { distance: number; pitch: number; heading: number }; t: number; dur: number; resolve: () => void } | null = null
  let followTarget: { obj: THREE.Object3D; distance: number; cab: boolean } | undefined
  const keys = new Set<string>()
  let roadPaths: { pts: Spot[]; width: number; nameIndex: number }[] = []
  const bucketMats: THREE.MeshLambertMaterial[] = []
  let streetLights: THREE.Points | null = null
  let vehicleMesh: THREE.InstancedMesh | null = null
  let vehicleCars: THREE.InstancedMesh | null = null
  let totalBuildingCount = 0
  let pickers: ((hit: THREE.Object3D, instance: number | undefined, at: Spot) => Picked | undefined)[] = []
  const pickSubs: ((p: Picked | undefined) => void)[] = []
  const frameCbs: ((dt: number, simNow: number) => void)[] = []
  let simNow = Date.now()
  let data: CityData | null = null
  let buildingRecords: BuildingRecord[][] = []
  const buildingGrid = new Map<string, BuildingRecord[]>()
  let vehiclePls: Polyline[] = []
  let vehicles: Vehicle[] = []
  let tourStops: Spot[] = []
  let tourT = 0
  let tourIdx = 0
  let readyResolve: () => void = () => {}
  const ready = new Promise<void>((resolve) => { readyResolve = resolve })

  const buildingMeshes: THREE.InstancedMesh[] = []
  const roadMeshes: THREE.Mesh[] = []

  function cellKey(x: number, z: number): string {
    return `${Math.floor(x / 60)},${Math.floor(z / 60)}`
  }

  function addBuilding(record: BuildingRecord): void {
    const k = cellKey(record.x, record.z)
    const list = buildingGrid.get(k)
    if (list) list.push(record)
    else buildingGrid.set(k, [record])
  }

  function hashOf(x: number, z: number, i: number): number {
    let h = Math.imul(Math.round(x * 73), 374761393) ^ Math.imul(Math.round(z * 91), 668265263) ^ Math.imul(i, 1274083)
    h = Math.imul(h ^ (h >>> 13), 1274083)
    return (h ^ (h >>> 16)) >>> 0
  }

  function buildCity(d: CityData): void {
    // Named buildings for pick titles and known heights
    const named = new Map<string, { name: string; height: number }[]>()
    for (const b of d.buildings) {
      const k = cellKey(b.x, b.z)
      const list = named.get(k)
      if (list) list.push({ name: b.name, height: b.height })
      else named.set(k, [{ name: b.name, height: b.height }])
    }

    // Buildings: one InstancedMesh per colour bucket
    const buckets = new Map<string, { records: BuildingRecord[]; mats: THREE.Matrix4[] }>()
    const box = new THREE.BoxGeometry(1, 1, 1)
    box.translate(0, 0.5, 0)
    let totalBuildings = 0
    for (const [, tile] of d.tiles) {
      tile.b.forEach((entry, i) => {
        const [heightDm, kind, heightKnown] = entry
        if (kind === 7) return // roof slabs are covered by the building box
        const ring: Spot[] = []
        let x = entry[3] * DM
        let z = entry[4] * DM
        ring.push({ x, z })
        for (let p = 5; p + 1 < entry.length; p += 2) {
          x += entry[p] * DM
          z += entry[p + 1] * DM
          ring.push({ x, z })
        }
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
        for (const p of ring) {
          minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x)
          minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z)
        }
        const w = Math.max(2.5, maxX - minX)
        const dd = Math.max(2.5, maxZ - minZ)
        const cx = (minX + maxX) / 2
        const cz = (minZ + maxZ) / 2
        const h = Math.max(3, heightDm * DM)
        const nearList = named.get(cellKey(cx, cz))
        const near = nearList ? nearList.reduce((a, b) => (b.height > a.height ? b : a)) : undefined
        const record: BuildingRecord = {
          name: near?.name ?? '',
          use: USE_BY_KIND[kind] ?? 'Building',
          height: near ? Math.max(h, near.height) : h,
          estimated: !near && heightKnown === 0,
          x: cx, z: cz, w, d: dd,
        }
        const color =
          kind === 5 ? (hashOf(cx, cz, i) % 5 === 0 ? '#e8b46a' : '#f2e6cf')
          : kind === 4 ? '#b6b8ae'
          : kind === 6 ? '#e8d9c0'
          : kind === 3 ? '#efe9dc'
          : kind === 2 ? HOUSE_COLORS[hashOf(cx, cz, i) % 3 + 4]
          : HOUSE_COLORS[hashOf(cx, cz, i) % HOUSE_COLORS.length]
        let bucket = buckets.get(color)
        if (!bucket) { bucket = { records: [], mats: [] }; buckets.set(color, bucket) }
        const m = new THREE.Matrix4()
        m.compose(new THREE.Vector3(cx, 0, cz), new THREE.Quaternion(), new THREE.Vector3(w, h, dd))
        bucket.records.push(record)
        bucket.mats.push(m)
        addBuilding(record)
        totalBuildings += 1
      })
    }
    for (const [color, bucket] of buckets) {
      const mat = new THREE.MeshLambertMaterial({ color })
      bucketMats.push(mat)
      const mesh = new THREE.InstancedMesh(box, mat, bucket.mats.length)
      bucket.mats.forEach((m, i) => mesh.setMatrixAt(i, m))
      mesh.instanceMatrix.needsUpdate = true
      mesh.userData.pick = 'building'
      mesh.userData.records = bucket.records
      mesh.castShadow = true
      mesh.receiveShadow = true
      groups.buildings.add(mesh)
      buildingMeshes.push(mesh)
    }
    totalBuildingCount = totalBuildings

    // Trees
    const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 2.2, 5)
    trunkGeo.translate(0, 1.1, 0)
    const canopyGeo = new THREE.IcosahedronGeometry(2.1, 0)
    canopyGeo.scale(1, 1.25, 1)
    canopyGeo.translate(0, 3.6, 0)
    const trunkMat = new THREE.MeshLambertMaterial({ color: '#7a5c3e' })
    const canopyMat = new THREE.MeshLambertMaterial({ color: '#5f8f4e' })
    let treeCount = 0
    const trunkMats: THREE.Matrix4[] = []
    const canopyMats: THREE.Matrix4[] = []
    for (const [, tile] of d.tiles) {
      for (const [tx, tz] of tile.t) {
        const x = tx * DM
        const z = tz * DM
        if (Math.hypot(x, z) > 4500) continue
        const s = 0.8 + (hashOf(x, z, treeCount) % 60) / 100
        const m = new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s))
        trunkMats.push(m)
        canopyMats.push(m)
        treeCount += 1
      }
    }
    if (treeCount > 0) {
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount)
      const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount)
      trunkMats.forEach((m, i) => { trunks.setMatrixAt(i, m); canopies.setMatrixAt(i, m) })
      trunks.instanceMatrix.needsUpdate = true
      canopies.instanceMatrix.needsUpdate = true
      groups.trees.add(trunks, canopies)
    }

    // Roads from tiles plus the simplified major roads from base.json
    roadPaths = []
    for (const [, tile] of d.tiles) {
      for (const r of tile.r) {
        const [, width, , , nameIndex] = r
        const pts = lineToPts(r.slice(5), DM)
        if (pts.length < 2) continue
        if (Math.hypot(pts[0].x, pts[0].z) > 4200) continue
        roadPaths.push({ pts, width: Math.max(2.5, width * DM), nameIndex })
      }
    }
    for (const r of d.base.major) {
      const [, width, , , nameIndex] = r
      const pts = lineToPts(r.slice(5), DM)
      if (pts.length < 2 || Math.hypot(pts[0].x, pts[0].z) > 9000) continue
      roadPaths.push({ pts, width: Math.max(3, width * DM), nameIndex })
    }
    const roadMat = new THREE.MeshLambertMaterial({ color: '#6b655c', side: THREE.DoubleSide })
    const roadGeo = ribbon(roadPaths, 0.05)
    const roadMesh = new THREE.Mesh(roadGeo, roadMat)
    roadMesh.userData.pick = 'road'
    roadMesh.userData.paths = roadPaths
    roadMesh.receiveShadow = true
    groups.roads.add(roadMesh)
    roadMeshes.push(roadMesh)

    // Street lights: warm points sampled along roads, only visible at night
    const streetPos: number[] = []
    const maxLights = 2600
    for (const p of roadPaths) {
      let acc = 0
      const step = 150
      for (let i = 0; i < p.pts.length - 1; i++) {
        const a = p.pts[i]
        const b = p.pts[i + 1]
        const segLen = Math.hypot(b.x - a.x, b.z - a.z)
        if (segLen < 1) continue
        for (let dd = acc % step; dd < segLen && streetPos.length / 3 < maxLights; dd += step) {
          const t = dd / segLen
          streetPos.push(a.x + (b.x - a.x) * t, 8, a.z + (b.z - a.z) * t)
        }
        acc += segLen
      }
      if (streetPos.length / 3 >= maxLights) break
    }
    if (streetPos.length > 0) {
      const streetGeo = new THREE.BufferGeometry()
      streetGeo.setAttribute('position', new THREE.Float32BufferAttribute(streetPos, 3))
      streetLights = new THREE.Points(
        streetGeo,
        // normal blending: additive points saturate to white where streets cross
        new THREE.PointsMaterial({ color: '#ffbe66', size: 6, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false })
      )
      streetLights.visible = false
      scene.add(streetLights)
    }

    // Water, parks, forest, river, runway, apron, rail from base.json
    const flatMat = (color: string) => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide })
    const addPolygon = (ring: (string | number)[], color: string, y: number, parent: THREE.Group): void => {
      const shape = ringToShape(ring.slice(1) as number[], DM)
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), flatMat(color))
      mesh.rotation.x = -Math.PI / 2
      mesh.position.y = y
      parent.add(mesh)
    }
    for (const w of d.base.water) addPolygon(w, '#5f87b8', 0.02, groups.water)
    for (const p of d.base.park) addPolygon(p, '#7fae66', 0.03, groups.parks)
    for (const f of d.base.forest) addPolygon(f, '#5d8a52', 0.03, groups.parks)
    for (const a of d.base.apron) addPolygon(a, '#8f8a80', 0.035, groups.roads)
    for (const rw of d.base.runway) {
      const width = rw[0] * DM
      const pts = lineToPts(rw.slice(1), DM)
      if (pts.length < 2) continue
      const mesh = new THREE.Mesh(ribbon([{ pts, width }], 0.04), flatMat('#9a948a'))
      groups.roads.add(mesh)
    }
    for (const rv of d.base.river) {
      const width = rv[0] * DM
      const pts = lineToPts(rv.slice(1), DM)
      if (pts.length < 2) continue
      const mesh = new THREE.Mesh(ribbon([{ pts, width }], 0.025), flatMat('#5f87b8'))
      groups.water.add(mesh)
    }
    for (const rl of d.base.rail) {
      const pts = lineToPts(rl, DM)
      if (pts.length < 2) continue
      const mesh = new THREE.Mesh(ribbon([{ pts, width: 4 }], 0.06), flatMat('#7c7368'))
      groups.roads.add(mesh)
    }

    // Metro viaduct: deck, piers, platforms; trains belong to transit
    for (const line of d.lines) {
      const pts = line.points.map((p) => ({ x: p[0], z: p[1] }))
      const pl = polyline(pts)
      const deckMat = flatMat('#cfc8bb')
      const deck = new THREE.Mesh(ribbon([{ pts, width: 7 }], 9), deckMat)
      deck.userData.pick = 'metro'
      groups.metro.add(deck)
      const stripe = new THREE.Mesh(ribbon([{ pts, width: 1.2 }], 9.06), flatMat(line.color))
      groups.metro.add(stripe)
      // piers
      const pierGeo = new THREE.BoxGeometry(1.6, 9, 2.6)
      pierGeo.translate(0, 4.5, 0)
      const pierCount = Math.floor(pl.total / 45)
      const piers = new THREE.InstancedMesh(pierGeo, flatMat('#b8b0a2'), pierCount)
      for (let i = 0; i < pierCount; i++) {
        const { at } = pointAt(pl, (i + 0.5) * 45)
        piers.setMatrixAt(i, new THREE.Matrix4().setPosition(at.x, 0, at.z))
      }
      piers.instanceMatrix.needsUpdate = true
      groups.metro.add(piers)
      // station platforms
      for (const st of line.stations) {
        const platMat = flatMat('#d8d2c6')
        const platform = new THREE.Mesh(new THREE.BoxGeometry(52, 1.2, 9), platMat)
        const roof = new THREE.Mesh(new THREE.BoxGeometry(54, 0.6, 11), flatMat('#f0ece2'))
        const col = line.stations.indexOf(st)
        const s = pl.cum[col] ?? 0
        const { at, heading } = pointAt(pl, s + 0.01)
        const dir = pointAt(pl, s + 1).at
        const angle = Math.atan2(dir.x - at.x, dir.z - at.z)
        platform.position.set(at.x, 9.6, at.z)
        platform.rotation.y = angle
        roof.position.set(at.x, 14.2, at.z)
        roof.rotation.y = angle
        platform.userData.pick = 'station'
        platform.userData.stationKey = `${line.id}-${st.id}`
        groups.metro.add(platform, roof)
        // name label
        const label = makeLabel(st.name)
        label.position.set(at.x, 19, at.z)
        groups.labels.add(label)
      }
    }

    // Traffic: a few vehicles moving along real roads near the centre
    const candidates = roadPaths.filter((p) => p.width <= 9 && Math.hypot(p.pts[0].x, p.pts[0].z) < 2600)
    vehiclePls = candidates.slice(0, 30).map((p) => polyline(p.pts))
    const autoMat = flatMat('#e0b53c')
    const carMat = flatMat('#d8d4cc')
    const autoGeo = new THREE.BoxGeometry(2.4, 1.6, 1.9)
    autoGeo.translate(0, 0.8, 0)
    const carGeo = new THREE.BoxGeometry(4, 1.4, 1.9)
    carGeo.translate(0, 0.7, 0)
    vehicles = vehiclePls.map((pl, i) => ({ pl, s: (i * 137) % pl.total, speed: 6 + (i % 5), dir: (i % 2 === 0 ? 1 : -1) as 1 | -1 }))
    if (vehicles.length > 0) {
      const autos = new THREE.InstancedMesh(autoGeo, autoMat, Math.ceil(vehicles.length / 2))
      const cars = new THREE.InstancedMesh(carGeo, carMat, Math.floor(vehicles.length / 2))
      autos.userData.vehicles = vehicles.filter((_, i) => i % 2 === 0)
      cars.userData.vehicles = vehicles.filter((_, i) => i % 2 === 1)
      groups.traffic.add(autos, cars)
      vehicleMesh = autos
      vehicleCars = cars
    }
  }

  function makeLabel(text: string): THREE.Sprite {
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 64
    const ctx = c.getContext('2d')!
    ctx.fillStyle = 'rgba(255, 253, 250, 0.92)'
    ctx.beginPath()
    ctx.roundRect(2, 6, 252, 52, 14)
    ctx.fill()
    ctx.fillStyle = '#241a12'
    ctx.font = '600 26px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 128, 33, 240)
    const tex = new THREE.CanvasTexture(c)
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }))
    sprite.scale.set(30, 7.5, 1)
    return sprite
  }

  function updateTraffic(dt: number): void {
    for (const mesh of [vehicleMesh, vehicleCars]) {
      if (!mesh) continue
      const list = mesh.userData.vehicles as Vehicle[]
      list.forEach((v, i) => {
        v.s += v.speed * v.dir * dt
        if (v.s > v.pl.total) v.s = 0
        if (v.s < 0) v.s = v.pl.total
        const { at, heading } = pointAt(v.pl, v.s)
        const m = new THREE.Matrix4()
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -heading)
        m.compose(new THREE.Vector3(at.x, 0.06, at.z), q, new THREE.Vector3(1, 1, 1))
        mesh.setMatrixAt(i, m)
      })
      mesh.instanceMatrix.needsUpdate = true
    }
  }

  function applyPalette(): void {
    const hour = ((simNow / 3600_000) + 5.5) % 24
    const minute = Math.floor(simNow / 60_000)
    // Night light runs every frame, not only when the minute changes: buildings,
    // trains and street lights finish loading after the first palette pass, and
    // the minute guard would otherwise leave them dark for up to a simulated minute.
    const night = starsAt(hour)
    const glow = night * 0.15
    for (const mat of bucketMats) {
      mat.emissive.setRGB(1 * glow, 0.62 * glow, 0.28 * glow)
    }
    scene.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined
      if (!mat || !mat.name || !mat.name.startsWith('glow-')) return
      if (mat.name === 'glow-stripe') mat.emissive.copy(mat.color).multiplyScalar(glow)
      else mat.emissive.setRGB(1 * glow, 0.62 * glow, 0.28 * glow)
    })
    if (streetLights) {
      streetLights.visible = night > 0.03 && weather !== 'rain'
      ;(streetLights.material as THREE.PointsMaterial).opacity = Math.min(0.7, night * 0.9)
    }
    for (const mesh of [vehicleMesh, vehicleCars]) {
      if (!mesh) continue
      ;(mesh.material as THREE.MeshLambertMaterial).emissive.setRGB(0.55 * night, 0.4 * night, 0.22 * night)
    }
    if (minute === lastPaletteMinute) return
    lastPaletteMinute = minute
    const p = paletteAt(hour)
    const sky = p.sky.clone()
    if (weather === 'rain') sky.lerp(new THREE.Color('#5a6470'), 0.55)
    if (weather === 'haze') sky.lerp(p.fog, 0.35)
    scene.background = sky
    const fog = p.fog.clone()
    if (weather === 'rain') fog.lerp(new THREE.Color('#4c5563'), 0.5)
    const fogNear = weather === 'haze' ? 250 : weather === 'rain' ? 350 : 900
    const fogFar = weather === 'haze' ? 2800 : weather === 'rain' ? 3600 : 7000
    const fogObj = scene.fog as THREE.Fog | null
    if (fogObj) {
      fogObj.color.copy(fog)
      fogObj.near = fogNear
      fogObj.far = fogFar
    } else {
      scene.fog = new THREE.Fog(fog, fogNear, fogFar)
    }
    groundMat.color.copy(p.ground)
    hemi.color.copy(p.sky)
    hemi.groundColor.copy(p.ground)
    hemi.intensity = (p.hemiI + night * 0.5) * (weather === 'rain' ? 0.7 : 1)
    starMat.opacity = night
    stars.visible = night > 0.02
    // sun or moon
    const sunAngle = ((hour - 6) / 12.6) * Math.PI
    const elevation = Math.sin(sunAngle)
    if (elevation > -0.05) {
      sun.color.copy(p.sun)
      sun.intensity = Math.max(0.05, p.sunI * Math.max(0.15, Math.sin(Math.max(0, sunAngle))))
      sun.position.set(Math.cos(sunAngle) * 900, Math.max(60, elevation * 900), -300)
    } else {
      sun.color.set('#9db2d8')
      sun.intensity = 0.22
      sun.position.set(-Math.cos(sunAngle) * 900, Math.max(80, -elevation * 900), -300)
    }
  }

  function heightAt(s: Spot): number {
    const gx = Math.floor(s.x / 60)
    const gz = Math.floor(s.z / 60)
    let h = 0
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        const list = buildingGrid.get(`${gx + dx},${gz + dz}`)
        if (!list) continue
        for (const r of list) {
          if (Math.abs(r.x - s.x) < r.w / 2 + 2 && Math.abs(r.z - s.z) < r.d / 2 + 2) h = Math.max(h, r.height)
        }
      }
    return h
  }

  function updateCamera(dt: number, realDt: number): void {
    if (opening) {
      openT = Math.min(1, openT + realDt / 4)
      const e = 1 - Math.pow(1 - openT, 3)
      cam.distance = openFrom.distance + (openTo.distance - openFrom.distance) * e
      cam.pitch = openFrom.pitch + (openTo.pitch - openFrom.pitch) * e
      cam.heading = openFrom.heading + (openTo.heading - openFrom.heading) * e
      if (openT >= 1) opening = false
    }
    if (flyTween) {
      flyTween.t = Math.min(1, flyTween.t + realDt / flyTween.dur)
      const e = flyTween.t < 0.5 ? 2 * flyTween.t * flyTween.t : 1 - Math.pow(-2 * flyTween.t + 2, 2) / 2
      cam.distance = flyTween.from.distance + (flyTween.to.distance - flyTween.from.distance) * e
      cam.pitch = flyTween.from.pitch + (flyTween.to.pitch - flyTween.from.pitch) * e
      cam.heading = flyTween.from.heading + (flyTween.to.heading - flyTween.from.heading) * e
      if (flyTween.t >= 1) {
        const resolve = flyTween.resolve
        flyTween = null
        resolve()
      }
    }
    if (mode === 'walk' || mode === 'fly') {
      const boost = keys.has('shift') ? 3 : 1
      const sp = (mode === 'walk' ? 6 : 45) * boost * dt
      let mx = 0
      let mz = 0
      if (keys.has('w') || keys.has('arrowup')) mz -= 1
      if (keys.has('s') || keys.has('arrowdown')) mz += 1
      if (keys.has('a') || keys.has('arrowleft')) mx -= 1
      if (keys.has('d') || keys.has('arrowright')) mx += 1
      if (mx || mz) {
        const len = Math.hypot(mx, mz)
        const sin = Math.sin(cam.heading)
        const cos = Math.cos(cam.heading)
        cam.target.x += ((-mx * cos - mz * sin) / len) * sp * -1
        cam.target.z += ((mx * sin - mz * cos) / len) * sp * -1
      }
    }
    if (mode === 'tour' && tourStops.length > 0) {
      tourT += dt
      if (tourT > 7) {
        tourT = 0
        tourIdx = (tourIdx + 1) % tourStops.length
        const stop = tourStops[tourIdx]
        void world.flyTo(stop, { distance: 320, pitch: 0.34, seconds: reducedMotion ? 0.01 : 5 })
      }
    }
    const cp = Math.cos(cam.pitch)
    const px = cam.target.x + Math.sin(cam.heading) * cp * cam.distance
    const pz = cam.target.z + Math.cos(cam.heading) * cp * cam.distance
    let py = Math.sin(cam.pitch) * cam.distance
    if (mode === 'walk') py = Math.max(1.7, heightAt(cam.target) + 1.7 + Math.sin(cam.pitch) * 2)
    if (followTarget) {
      const p = followTarget.obj.position
      const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(followTarget.obj.quaternion)
      const eye = followTarget.cab
        ? new THREE.Vector3(p.x + dir.x * 1.5, p.y + 3.4, p.z + dir.z * 1.5)
        : new THREE.Vector3(p.x - dir.x * followTarget.distance, p.y + followTarget.distance * 0.4 + 2, p.z - dir.z * followTarget.distance)
      camera.position.lerp(eye, 1 - Math.exp(-dt * 6))
      const ahead = followTarget.cab ? 40 : 0
      camera.lookAt(p.x + dir.x * ahead, p.y + (followTarget.cab ? 2 : 3), p.z + dir.z * ahead)
    } else {
      camera.position.set(px, py, pz)
      camera.lookAt(cam.target.x, mode === 'walk' ? py - 1 : 0, cam.target.z)
    }
  }

  let raf = 0
  let last = performance.now()
  let fpsAcc = 0
  let fpsCount = 0
  let fpsTimer = 0
  let autoChecked = false

  const clockState = {
    now: () => simNow,
    set(ms: number) { simNow = ms; lastPaletteMinute = -1 },
    speed: 1,
    live() { simNow = Date.now(); clockState.speed = 1; lastPaletteMinute = -1 },
  }

  function loop(t: number): void {
    raf = requestAnimationFrame(loop)
    const realDt = Math.min(1, (t - last) / 1000)
    const dt = Math.min(0.05, realDt)
    last = t
    simNow += dt * clockState.speed * 1000
    applyPalette()
    updateCamera(dt, realDt)
    updateTraffic(dt)
    if (weather === 'rain') {
      const pos = rainGeo.attributes.position as THREE.BufferAttribute
      for (let i = 1; i < pos.count * 3; i += 3) {
        let y = pos.getY(i) - 120 * dt
        if (y < 0) y = 140
        pos.setY(i, y)
      }
      pos.needsUpdate = true
      rain.position.set(camera.position.x, 0, camera.position.z)
    }
    for (const fn of frameCbs) fn(dt, simNow)
    // fps sampling for auto quality
    fpsAcc += dt
    fpsCount += 1
    fpsTimer += dt
    if (fpsTimer > 2) {
      fpsAvg = fpsCount / fpsAcc
      fpsAcc = 0
      fpsCount = 0
      fpsTimer = 0
      if (!autoChecked && quality === 'auto') {
        autoChecked = true
        if (fpsAvg < 38) applyQuality('low')
      }
    }
    renderer.render(scene, camera)
  }

  function applyQuality(q: Quality | 'auto'): void {
    quality = q
    const eff = q === 'auto' ? 'medium' : q
    renderer.setPixelRatio(eff === 'low' ? 0.6 : eff === 'high' ? Math.min(window.devicePixelRatio, 2) : Math.min(window.devicePixelRatio, 1.25))
    renderer.shadowMap.enabled = eff === 'high'
    sun.castShadow = eff === 'high'
    if (sun.castShadow) {
      sun.shadow.mapSize.set(1024, 1024)
      sun.shadow.camera.left = -400
      sun.shadow.camera.right = 400
      sun.shadow.camera.top = 400
      sun.shadow.camera.bottom = -400
      sun.shadow.camera.far = 2500
    }
    groups.traffic.visible = eff !== 'low'
    renderer.setSize(window.innerWidth, window.innerHeight)
  }

  function doPick(clientX: number, clientY: number): void {
    const ndc = new THREE.Vector2((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1)
    const ray = new THREE.Raycaster()
    ray.setFromCamera(ndc, camera)
    const hits = ray.intersectObjects(scene.children, true)
    for (const hit of hits) {
      let obj: THREE.Object3D | null = hit.object
      while (obj && !obj.userData.pick && obj.parent) obj = obj.parent
      if (!obj || !obj.userData.pick) continue
      const at: Spot = { x: Math.round(hit.point.x * 10) / 10, z: Math.round(hit.point.z * 10) / 10 }
      for (const picker of pickers) {
        const p = picker(obj, hit.instanceId, at)
        if (p) {
          for (const fn of pickSubs) fn(p)
          return
        }
      }
      const fallback = defaultPick(obj, at, hit.instanceId)
      if (fallback) {
        for (const fn of pickSubs) fn(fallback)
        return
      }
    }
  }

  function defaultPick(obj: THREE.Object3D, at: Spot, instance: number | undefined): Picked | undefined {
    if (obj.userData.pick === 'building') {
      const records = obj.userData.records as BuildingRecord[]
      const rec = records[instance ?? 0] ?? records[0]
      if (!rec) return undefined
      return {
        kind: 'building',
        id: `b-${Math.round(rec.x)}-${Math.round(rec.z)}`,
        title: rec.name || 'Building',
        lines: [rec.use, `Height: ${Math.round(rec.height)} m${rec.estimated ? ' (estimated)' : ''}`, `x ${Math.round(rec.x)}, z ${Math.round(rec.z)}`],
        at,
      }
    }
    if (obj.userData.pick === 'road') {
      let title = 'Street'
      let nearest = Infinity
      for (const p of roadPaths) {
        for (let i = 0; i < p.pts.length - 1; i++) {
          const a = p.pts[i]
          const b = p.pts[i + 1]
          const dx = b.x - a.x
          const dz = b.z - a.z
          const len2 = dx * dx + dz * dz
          const t = len2 > 0 ? Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.z - a.z) * dz) / len2)) : 0
          const d = Math.hypot(at.x - (a.x + dx * t), at.z - (a.z + dz * t))
          if (d < p.width / 2 + 2 && d < nearest) {
            nearest = d
            const name = data?.names[p.nameIndex]
            title = name && name.trim() ? name : 'Street'
          }
        }
      }
      return { kind: 'road', id: `road-${Math.round(at.x)}-${Math.round(at.z)}`, title, lines: [`x ${Math.round(at.x)} m east, z ${Math.round(at.z)} m south of Sitabuldi`], at }
    }
    if (obj.userData.pick === 'station') {
      return { kind: 'station', id: obj.userData.stationKey as string, title: 'Station', lines: [], at }
    }
    if (obj.userData.pick === 'ground' && data) {
      // landmark near the click
      let best: { name: string; mr: string; type: string; x: number; z: number } | null = null
      let bestD = 45
      for (const l of data.landmarks) {
        const d = Math.hypot(l.x - at.x, l.z - at.z)
        if (d < bestD) { bestD = d; best = l }
      }
      if (best) {
        return { kind: 'landmark', id: `lm-${best.name}`, title: best.name, lines: [best.type.replace(/_/g, ' '), best.mr || '', `x ${Math.round(best.x)}, z ${Math.round(best.z)}`].filter((s) => s), at }
      }
      return { kind: 'road', id: 'point', title: 'Point in the city', lines: [`x ${Math.round(at.x)} m east, z ${Math.round(at.z)} m south of Sitabuldi`], at }
    }
    return undefined
  }

  const world: World = {
    scene,
    camera,
    renderer,
    onFrame(fn) {
      frameCbs.push(fn)
      return () => {
        const i = frameCbs.indexOf(fn)
        if (i >= 0) frameCbs.splice(i, 1)
      }
    },
    flyTo(to, opts) {
      opening = false
      if (flyTween) flyTween.resolve()
      return new Promise<void>((resolve) => {
        flyTween = {
          from: { ...cam },
          to: { distance: opts?.distance ?? cam.distance, pitch: opts?.pitch ?? cam.pitch, heading: opts?.heading ?? cam.heading },
          t: 0,
          dur: reducedMotion ? 0.01 : Math.max(0.2, opts?.seconds ?? 1.8),
          resolve,
        }
        cam.target = { x: to.x, z: to.z }
      })
    },
    follow(target, opts) {
      followTarget = target ? { obj: target, distance: opts?.distance ?? 70, cab: opts?.cab ?? false } : undefined
    },
    setMode(m) {
      mode = m
      opening = false
      if (m === 'tour' && data) {
        const picks = data.landmarks.filter((l) => ['historic', 'attraction', 'museum', 'zoo', 'theme_park', 'artwork', 'marketplace', 'university'].includes(l.type)).slice(0, 6)
        tourStops = picks.map((l) => ({ x: l.x, z: l.z }))
        if (tourStops.length) {
          tourIdx = 0
          tourT = 0
          void world.flyTo(tourStops[0], { distance: 320, pitch: 0.34, seconds: reducedMotion ? 0.01 : 5 })
        }
      }
      if (m === 'ride') {
        let train: THREE.Object3D | undefined
        scene.traverse((o) => { if (!train && o.userData.pick === 'train') train = o })
        if (train) world.follow(train, { distance: 26, cab: true })
      }
      if (m !== 'orbit' && m !== 'fly' && m !== 'walk' && m !== 'ride' && m !== 'tour') mode = 'orbit'
    },
    clock: clockState,
    setWeather(w) {
      weather = w
      rain.visible = w === 'rain'
      lastPaletteMinute = -1
    },
    setLayer(l, on) {
      groups[l].visible = on
    },
    setQuality(q) {
      applyQuality(q)
    },
    addPicker(fn) {
      pickers.push(fn)
    },
    onPick(fn) {
      pickSubs.push(fn)
      return () => {
        const i = pickSubs.indexOf(fn)
        if (i >= 0) pickSubs.splice(i, 1)
      }
    },
    heightAt,
    stats() {
      return { fps: Math.round(fpsAvg), triangles: renderer.info.render.triangles, calls: renderer.info.render.calls, buildings: totalBuildingCount, tiles: data ? data.tiles.size : 0 }
    },
    get ready() { return ready },
    dispose() {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (mesh.geometry) mesh.geometry.dispose()
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
        else if (mat) mat.dispose()
      })
      renderer.dispose()
    },
  }

  function onResize(): void {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
  }
  let dragStart: { x: number; y: number; moved: boolean } | null = null
  function onPointerDown(e: PointerEvent): void {
    opening = false
    if (flyTween) { flyTween.resolve(); flyTween = null }
    dragStart = { x: e.clientX, y: e.clientY, moved: false }
    canvas.setPointerCapture(e.pointerId)
  }
  function onPointerMove(e: PointerEvent): void {
    if (!dragStart) return
    const dx = e.clientX - dragStart.x
    const dy = e.clientY - dragStart.y
    if (Math.abs(dx) + Math.abs(dy) > 6) dragStart.moved = true
    if (mode === 'orbit' || mode === 'fly' || mode === 'walk') {
      cam.heading -= dx * 0.005
      cam.pitch = Math.max(-0.15, Math.min(1.5, cam.pitch + dy * 0.004))
    }
    dragStart.x = e.clientX
    dragStart.y = e.clientY
  }
  function onPointerUp(e: PointerEvent): void {
    if (dragStart && !dragStart.moved) doPick(e.clientX, e.clientY)
    dragStart = null
  }
  function onWheel(e: WheelEvent): void {
    opening = false
    cam.distance = Math.max(25, Math.min(4000, cam.distance * Math.exp(e.deltaY * 0.001)))
  }
  function onKeyDown(e: KeyboardEvent): void {
    const target = e.target as HTMLElement
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return
    keys.add(e.key.toLowerCase())
    if (e.key === 'Escape' && mode === 'tour') world.setMode('orbit')
  }
  function onKeyUp(e: KeyboardEvent): void {
    keys.delete(e.key.toLowerCase())
  }

  window.addEventListener('resize', onResize)
  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('wheel', onWheel, { passive: true })
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)

  // Load data and build the city
  cityData(3).then((d) => {
    data = d
    buildCity(d)
    readyResolve()
  }).catch((err) => {
    console.error('city data failed to load', err)
    readyResolve()
  })

  applyQuality('auto')
  raf = requestAnimationFrame(loop)
  return world
}