/**
 * The metro scene: a viaduct with piers along both lines, a station at every
 * stop, and three-car trains that follow the track, brake, dwell with their
 * doors open, and pull away. Static geometry is merged per line into a single
 * vertex-colored mesh; cars, doors and sign boards are instanced, so the whole
 * transit layer stays near a dozen draw calls.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { StationInfo, TrainInfo, World } from '../contract'
import { buildPolyline, pointAtExtended, type Polyline } from './path'
import { activeRuns, HEADWAY_MIN, loadAt, positionAt, type LineTimetable, type MetroData, type StationTiming, type Timetable } from './timetable'
import { model, tryLoadModel } from './models'
import { createTraffic, daylightAt } from './traffic'

/** One car plus its gangway gap: three of them make a train. */
export const CAR_STEP = 13.5
/** Deck segments are placed every this many metres, divided evenly along the line. */
const DECK_TARGET = 30
/** Metres between parapet marker lights on the viaduct. */
const DECK_LIGHT_STEP = 35
/** Track height at at-grade stations, metres above ground. */
const GRADE_HEIGHT = 0.5
/** Platform surface sits this far above the rail top. */
const PLATFORM_RISE = 1.1
/** Elevated track height per line, in data order, so the two lines cross at different heights. */
const ELEVATED_HEIGHT = [10.5, 14.5]
/** Rail top sits this far above the deck, so wheels rest on the rails. */
const RAIL_RISE = 0.16
/** How far a door panel slides when fully open. */
const DOOR_SLIDE = 1.3

/**
 * Yaw of the flat rooftop name plates: between the desktop (2.62) and phone (2.75)
 * intro azimuths, so the roof names read left-to-right in the default overview.
 */
const ROOF_NAME_YAW = 2.68
/** Platform people are drawn only while the camera is within this many metres of a station. */
const PEOPLE_RADIUS = 700

interface LineScene {
  line: LineTimetable
  poly: Polyline
  color: THREE.Color
  height: number
  meshes: THREE.Object3D[]
  /** Model-backed meshes only: rebuilt with the real files as they arrive. */
  modelMeshes: THREE.Object3D[]
  nameBoardMesh: THREE.InstancedMesh | null
  nameBoardMat: THREE.MeshStandardMaterial | null
  nameBoardStations: (StationInfo | undefined)[]
  /** Flat name plate laid on the roof, readable from above. */
  roofNameMesh: THREE.InstancedMesh | null
  roofNameMat: THREE.MeshStandardMaterial | null
  headMesh: THREE.InstancedMesh | null
  midMesh: THREE.InstancedMesh | null
  doorPosMesh: THREE.InstancedMesh | null
  doorNegMesh: THREE.InstancedMesh | null
  lightMesh: THREE.InstancedMesh | null
  glowMesh: THREE.InstancedMesh | null
  midGlowMesh: THREE.InstancedMesh | null
  signMesh: THREE.InstancedMesh | null
  signStripeMesh: THREE.InstancedMesh | null
  peopleMesh: THREE.InstancedMesh | null
  signalMesh: THREE.InstancedMesh | null
  signalLightMesh: THREE.InstancedMesh | null
  lightsMesh: THREE.Mesh | null
  deckLightsMesh: THREE.Mesh | null
  headCapacity: number
  midCapacity: number
  doorCapacity: number
  lightCapacity: number
  glowCapacity: number
  midGlowCapacity: number
  headCount: number
  midCount: number
  doorPosCount: number
  doorNegCount: number
  lightCount: number
  glowCount: number
  midGlowCount: number
  headRuns: (TrainInfo | undefined)[]
  midRuns: (TrainInfo | undefined)[]
  signStations: (StationInfo | undefined)[]
}

export interface TransitScene {
  stations(): StationInfo[]
  trains(): TrainInfo[]
  update(nowMs: number): void
  ready: Promise<void>
  dispose(): void
}

/** Bakes a mesh's world transform into its geometry and tags every vertex with a color. */
function bakePart(mesh: THREE.Mesh, color: THREE.Color): THREE.BufferGeometry {
  let geo = mesh.geometry.clone() as THREE.BufferGeometry
  geo.applyMatrix4(mesh.matrixWorld)
  if (geo.index !== null) geo = geo.toNonIndexed()
  geo.deleteAttribute('uv')
  const count = geo.attributes.position.count
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    colors[i * 3] = color.r
    colors[i * 3 + 1] = color.g
    colors[i * 3 + 2] = color.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geo
}

function meshColor(mesh: THREE.Mesh, stripe: THREE.Color | null): THREE.Color {
  const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial
  // The line band on each car carries the line colour, by mesh name or material name.
  const named = mesh.name.startsWith('line') || mesh.name.startsWith('stripe')
  if (stripe !== null && (named || mat.name === 'line')) return stripe
  // The car body carries a light tint of the line colour, so even a distant train
  // reads as its line: Orange Line trains orange, Aqua Line aqua.
  if (stripe !== null && mat.name === 'body') return stripe.clone().lerp(new THREE.Color('#f4f6f8'), 0.45)
  return mat.color !== undefined ? mat.color : new THREE.Color('#cccccc')
}

/** Splits a car glTF into static, door-panel, headlight and window-glow geometry groups. */
function carveCar(root: THREE.Object3D, stripe: THREE.Color): {
  staticParts: THREE.BufferGeometry[]
  doorPosParts: THREE.BufferGeometry[]
  doorNegParts: THREE.BufferGeometry[]
  lightParts: THREE.BufferGeometry[]
  glowParts: THREE.BufferGeometry[]
} {
  root.updateMatrixWorld(true)
  const out = { staticParts: [] as THREE.BufferGeometry[], doorPosParts: [] as THREE.BufferGeometry[], doorNegParts: [] as THREE.BufferGeometry[], lightParts: [] as THREE.BufferGeometry[], glowParts: [] as THREE.BufferGeometry[] }
  root.traverse(obj => {
    const mesh = obj as THREE.Mesh
    if (mesh.isMesh !== true) return
    const color = meshColor(mesh, stripe)
    const geo = bakePart(mesh, color)
    if (mesh.name.startsWith('headlight')) out.lightParts.push(geo)
    else if (mesh.name.startsWith('glow')) out.glowParts.push(geo)
    else if (mesh.name.startsWith('doorwell')) out.staticParts.push(geo)
    else if (mesh.name.startsWith('door')) {
      // Panels toward the +z end slide +z, panels toward -z slide -z.
      if (mesh.position.z >= 0) out.doorPosParts.push(geo)
      else out.doorNegParts.push(geo)
    } else out.staticParts.push(geo)
  })
  return out
}

/** Smoothstep track height at a kilometre mark: at-grade stops low, elevated stops high. */
function heightAtKm(ls: LineScene, km: number): number {
  const sts = ls.line.stations
  const hOf = (s: { layout: string }): number => (s.layout === 'at-grade' ? GRADE_HEIGHT : ls.height)
  if (sts.length === 0) return ls.height
  if (km <= sts[0].km) return hOf(sts[0])
  for (let i = 0; i < sts.length - 1; i++) {
    const a = sts[i]
    const b = sts[i + 1]
    if (km <= b.km) {
      const u = b.km > a.km ? (km - a.km) / (b.km - a.km) : 1
      const t = u * u * (3 - 2 * u)
      return hOf(a) + (hOf(b) - hOf(a)) * t
    }
  }
  return hOf(sts[sts.length - 1])
}

/** Tags every vertex of a procedural geometry with one color, ready for merging. */
function colorize(geo: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const flat = geo.index !== null ? geo.toNonIndexed() : geo
  flat.deleteAttribute('uv')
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

/** Shrinks the font until the text fits the cell, then draws it centred. */
function fitText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, size: number): void {
  let px = size
  for (; px > 16; px -= 4) {
    ctx.font = `600 ${px}px sans-serif`
    if (ctx.measureText(text).width <= maxWidth) break
  }
  ctx.fillStyle = '#f7f4ec'
  ctx.fillText(text, x, y)
}

/** Traces a rounded-rectangle path, as on the real platform name boards. */
function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** One atlas cell: the real platform board — green rounded board, thin line-coloured
 *  strips top and bottom, teal rim, white Devanagari over "Marathi • English". */
function drawNameCell(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, name: string, nameMr: string, color: THREE.Color): void {
  const pad = 12
  ctx.fillStyle = '#1d7a4e'
  roundedRect(ctx, x + pad, y + pad, w - 2 * pad, h - 2 * pad, 42)
  ctx.fill()
  ctx.lineWidth = 7
  ctx.strokeStyle = '#39c1cf'
  roundedRect(ctx, x + pad, y + pad, w - 2 * pad, h - 2 * pad, 42)
  ctx.stroke()
  ctx.fillStyle = `#${color.getHexString()}`
  ctx.fillRect(x + pad + 18, y + pad + 12, w - 2 * pad - 36, 12)
  ctx.fillRect(x + pad + 18, y + h - pad - 24, w - 2 * pad - 36, 12)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const mr = nameMr !== '' ? nameMr : name
  fitText(ctx, mr, x + w / 2, y + h * 0.40, w - 60, 60)
  fitText(ctx, nameMr !== '' ? `${mr} • ${name}` : name, x + w / 2, y + h * 0.72, w - 60, 40)
}

/**
 * Rooftop name plate cell: dark background, line-coloured bands top and bottom, and the
 * station name in large white English and Marathi letters, meant to be read from above.
 */
function drawRoofCell(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, name: string, nameMr: string, color: THREE.Color): void {
  const pad = 10
  ctx.fillStyle = '#252b34'
  roundedRect(ctx, x + pad, y + pad, w - 2 * pad, h - 2 * pad, 36)
  ctx.fill()
  ctx.fillStyle = `#${color.getHexString()}`
  ctx.fillRect(x + pad + 16, y + pad + 16, w - 2 * pad - 32, 14)
  ctx.fillRect(x + pad + 16, y + h - pad - 30, w - 2 * pad - 32, 14)
  ctx.fillStyle = '#f6f4ee'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const mr = nameMr !== '' && nameMr !== name ? nameMr : name
  // Both lines sit in the upper half of the cell: the plate tilts back over the
  // canopy, and only the upper half clears the roof apex at shallow angles.
  if (mr !== name) {
    fitText(ctx, mr, x + w / 2, y + h * 0.28, w - 60, 84)
    fitText(ctx, name, x + w / 2, y + h * 0.52, w - 60, 72)
  } else {
    fitText(ctx, name, x + w / 2, y + h * 0.38, w - 60, 84)
  }
}

/** Builds one deck segment with its pier, or a plain at-grade track slab. */
function addTrackPiece(ls: LineScene, geos: THREE.BufferGeometry[], midMetres: number, segLen: number): void {
  const tp = pointAtExtended(ls.poly, midMetres)
  const h = heightAtKm(ls, midMetres / 1000)
  const yaw = Math.atan2(tp.tx, tp.tz)
  if (h > 1.2) {
    const template = model('pier-deck')
    if (template !== undefined) {
      const inst = template.clone(true)
      inst.position.set(tp.x, h, tp.z)
      inst.rotation.y = yaw
      // Stretch the pier so its base meets the ground: the pier spans 12 m locally.
      const pier = inst.getObjectByName('pier')
      if (pier !== null && pier !== undefined) pier.scale.y = Math.max(0.05, (h - 1.4) / 12)
      inst.updateMatrixWorld(true)
      inst.traverse(obj => {
        const mesh = obj as THREE.Mesh
        if (mesh.isMesh) geos.push(bakePart(mesh, meshColor(mesh, ls.color)))
      })
      return
    }
    // Until the Blender viaduct arrives: a plain deck slab on two piers.
    const deck = new THREE.BoxGeometry(8.6, 1.2, segLen + 0.4)
    deck.rotateY(yaw)
    deck.translate(tp.x, h - 0.6, tp.z)
    geos.push(colorize(deck, new THREE.Color('#d5ccbb')))
    const pierH = Math.max(0.5, h - 1.2)
    for (const side of [-3.0, 3.0]) {
      const pier = new THREE.BoxGeometry(1.8, pierH, 2.4)
      pier.rotateY(yaw)
      pier.translate(tp.x + tp.tz * side, pierH / 2, tp.z - tp.tx * side)
      geos.push(colorize(pier, new THREE.Color('#c2b8a6')))
    }
    return
  }
  // At-grade: a concrete slab with two rails, top at the track height.
  const slab = new THREE.BoxGeometry(8.6, 1.0, segLen)
  slab.rotateY(yaw)
  slab.translate(tp.x, h - 0.5, tp.z)
  geos.push(colorize(slab, new THREE.Color('#d5ccbb')))
  // Line-colour edge bands so even the at-grade track reads as orange or aqua.
  for (const side of [-4.1, 4.1]) {
    const band = new THREE.BoxGeometry(0.4, 0.25, segLen)
    band.rotateY(yaw)
    band.translate(tp.x + tp.tz * side, h + 0.02, tp.z - tp.tx * side)
    geos.push(colorize(band, ls.color))
  }
  for (const side of [-0.75, 0.75]) {
    const rail = new THREE.BoxGeometry(0.14, 0.16, segLen)
    rail.rotateY(yaw)
    rail.translate(tp.x + tp.tz * side, h + 0.10, tp.z - tp.tx * side)
    geos.push(colorize(rail, new THREE.Color('#8f979e')))
  }
  // Sleepers: perpendicular to the track every 2 m, under the rails.
  const nSleepers = Math.max(1, Math.floor(segLen / 2))
  for (let i = 0; i < nSleepers; i++) {
    const along = -segLen / 2 + 1 + i * 2
    const sleeper = new THREE.BoxGeometry(2.6, 0.12, 0.26)
    sleeper.rotateY(yaw)
    sleeper.translate(tp.x + tp.tx * along, h + 0.06, tp.z + tp.tz * along)
    geos.push(colorize(sleeper, new THREE.Color('#3a4048')))
  }
}

export function createTransitScene(world: World, data: MetroData, timetable: Timetable): TransitScene {
  const traffic = createTraffic(world.scene, world.camera, timetable.lines.flatMap(l => l.stations.map(s => ({ x: s.x, z: s.z }))))
  const lines: LineScene[] = timetable.lines.map((lt, index) => {
    const source = data.lines.find(d => d.id === lt.id) ?? data.lines[index]
    const poly = buildPolyline((source?.points ?? []).map(p => ({ x: p[0], z: p[1] })))
    return {
      line: lt,
      poly,
      color: new THREE.Color(lt.color),
      height: ELEVATED_HEIGHT[index] ?? 10.5 + 4 * index,
      meshes: [],
      modelMeshes: [],
      nameBoardMesh: null, nameBoardMat: null, nameBoardStations: [], roofNameMesh: null, roofNameMat: null,
      headMesh: null, midMesh: null, doorPosMesh: null, doorNegMesh: null, lightMesh: null, glowMesh: null, midGlowMesh: null, signMesh: null, signStripeMesh: null, peopleMesh: null, signalMesh: null, signalLightMesh: null, lightsMesh: null, deckLightsMesh: null,
      headCapacity: 0, midCapacity: 0, doorCapacity: 0, lightCapacity: 0, glowCapacity: 0, midGlowCapacity: 0,
      headCount: 0, midCount: 0, doorPosCount: 0, doorNegCount: 0, lightCount: 0, glowCount: 0, midGlowCount: 0,
      headRuns: [], midRuns: [], signStations: [],
    }
  })
  const stations: StationInfo[] = []
  for (const ls of lines) {
    for (const s of ls.line.stations) stations.push({ id: s.id, line: ls.line.id, name: s.name, nameMr: s.nameMr, km: s.km, at: { x: s.x, z: s.z } })
  }
  const trainObjects = new Map<string, THREE.Object3D>()
  let currentTrains: TrainInfo[] = []
  let built = false

  const tmpMatrix = new THREE.Matrix4()
  const tmpMatrix2 = new THREE.Matrix4()
  const tmpTrans = new THREE.Matrix4()
  const tmpVec = new THREE.Vector3()
  const tmpQuat = new THREE.Quaternion()
  const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ')
  const tmpScale = new THREE.Vector3(1, 1, 1)

  function buildStatic(ls: LineScene): void {
    const geos: THREE.BufferGeometry[] = []
    const segCount = Math.max(1, Math.ceil(ls.poly.length / DECK_TARGET))
    const segLen = ls.poly.length / segCount
    for (let i = 0; i < segCount; i++) addTrackPiece(ls, geos, (i + 0.5) * segLen, segLen)
    // Stations: the template is centred on the track, platforms on both sides.
    const stationTemplate = model('station-elevated')
    for (const s of ls.line.stations) {
      const tp = pointAtExtended(ls.poly, s.km * 1000)
      const h = heightAtKm(ls, s.km)
      if (stationTemplate !== undefined) {
        const st = stationTemplate.clone(true)
        st.position.set(s.x, h + PLATFORM_RISE, s.z)
        st.rotation.y = Math.atan2(tp.tx, tp.tz)
        // Stair towers hang 12 m below the platform: stretch them down to the street.
        const towerScale = (h + PLATFORM_RISE + 0.2) / 12
        st.updateMatrixWorld(true)
        st.traverse(obj => {
          const mesh = obj as THREE.Mesh
          if (!mesh.isMesh) return
          if (mesh.name.startsWith('towers')) {
            if (mesh.name.endsWith('door')) mesh.position.y = 1.3 - (h + PLATFORM_RISE)
            else mesh.scale.y = towerScale
          }
          // The canopy eaves and the entrance fascia carry the line colour, so every
          // station reads as part of its line from the approach instead of a grey shed.
          const tint = mesh.name.startsWith('eave') || mesh.name.startsWith('fascia') ? ls.color : meshColor(mesh, ls.color)
          geos.push(bakePart(mesh, tint))
        })
      } else {
        // Until the Blender station arrives: a plain platform, canopy and towers.
        addSimpleStation(ls, geos, s)
      }
    }
    const merged = mergeGeometries(geos, false)
    if (merged === null) return
    const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05 }))
    mesh.castShadow = true
    mesh.receiveShadow = true
    ls.modelMeshes.push(mesh)
    world.scene.add(mesh)
  }

  /** A plain platform, canopy and stair towers until the Blender station model arrives. */
  function addSimpleStation(ls: LineScene, geos: THREE.BufferGeometry[], s: StationTiming): void {
    const tp = pointAtExtended(ls.poly, s.km * 1000)
    const h = heightAtKm(ls, s.km)
    const yaw = Math.atan2(tp.tx, tp.tz)
    const base = h + PLATFORM_RISE
    const concrete = new THREE.Color('#d5ccbb')
    const steel = new THREE.Color('#8f979e')
    const plat = new THREE.BoxGeometry(52, 1, 11)
    plat.rotateY(yaw)
    plat.translate(s.x, base - 0.5, s.z)
    geos.push(colorize(plat, concrete))
    const roof = new THREE.BoxGeometry(54, 0.4, 13)
    roof.rotateY(yaw)
    roof.translate(s.x, base + 5.3, s.z)
    geos.push(colorize(roof, ls.color))
    for (const along of [-24, -8, 8, 24]) {
      for (const side of [-4.5, 4.5]) {
        const col = new THREE.BoxGeometry(0.5, 5.3, 0.5)
        col.rotateY(yaw)
        col.translate(s.x + tp.tx * along + tp.tz * side, base + 2.65, s.z + tp.tz * along - tp.tx * side)
        geos.push(colorize(col, steel))
      }
    }
    if (h <= 1.2) return
    const towerH = Math.max(1, base)
    for (const along of [-26, 26]) {
      const tower = new THREE.BoxGeometry(5, towerH, 6)
      tower.rotateY(yaw)
      tower.translate(s.x + tp.tx * along, towerH / 2, s.z + tp.tz * along)
      geos.push(colorize(tower, concrete))
    }
  }

  /** Warm glow under each station canopy and along both platform edges, lit at night. */
  function buildStationLights(ls: LineScene): void {
    const geos: THREE.BufferGeometry[] = []
    for (const s of ls.line.stations) {
      const tp = pointAtExtended(ls.poly, s.km * 1000)
      const h = heightAtKm(ls, s.km)
      const px = s.x
      const pz = s.z
      const yaw = Math.atan2(tp.tx, tp.tz)
      geos.push(lightBox(0.5, 0.18, 34, px, h + PLATFORM_RISE + 4.9, pz, yaw))
      geos.push(lightBox(0.3, 0.2, 47, px + tp.tz * 2.6, h + PLATFORM_RISE + 0.12, pz - tp.tx * 2.6, yaw))
      geos.push(lightBox(0.3, 0.2, 47, px - tp.tz * 2.6, h + PLATFORM_RISE + 0.12, pz + tp.tx * 2.6, yaw))
      geos.push(lightBox(0.25, 0.16, 40, px + tp.tz * 6.6, h + PLATFORM_RISE + 4.6, pz - tp.tx * 6.6, yaw))
      geos.push(lightBox(0.25, 0.16, 40, px - tp.tz * 6.6, h + PLATFORM_RISE + 4.6, pz + tp.tx * 6.6, yaw))
    }
    const lightsGeo = mergeGeometries(geos, false)
    if (lightsGeo === null) return
    ls.lightsMesh = new THREE.Mesh(lightsGeo, new THREE.MeshBasicMaterial({ color: '#ffd9a0' }))
    ls.lightsMesh.name = 'station-lights'
    ls.meshes.push(ls.lightsMesh)
    world.scene.add(ls.lightsMesh)
  }

  /**
   * Small warm marker lights on both parapets of every elevated stretch, every 35 m:
   * at night the viaduct reads as a lit ribbon instead of a dark band. At-grade
   * track keeps its street lights instead.
   */
  function buildDeckLights(ls: LineScene): void {
    const geos: THREE.BufferGeometry[] = []
    for (let m = 20; m < ls.poly.length; m += DECK_LIGHT_STEP) {
      const h = heightAtKm(ls, m / 1000)
      if (h <= 1.2) continue
      const tp = pointAtExtended(ls.poly, m)
      const yaw = Math.atan2(tp.tx, tp.tz)
      for (const side of [-4.05, 4.05]) {
        geos.push(lightBox(0.34, 0.24, 2.4, tp.x + tp.tz * side, h + 1.22, tp.z - tp.tx * side, yaw))
      }
    }
    const geo = mergeGeometries(geos, false)
    if (geo === null) return
    ls.deckLightsMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ffd9a0' }))
    ls.deckLightsMesh.name = 'deck-lights'
    ls.meshes.push(ls.deckLightsMesh)
    world.scene.add(ls.deckLightsMesh)
  }

  function lightBox(w: number, h: number, d: number, x: number, y: number, z: number, yaw: number): THREE.BufferGeometry {
    const geo = new THREE.BoxGeometry(w, h, d)
    geo.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
        new THREE.Vector3(1, 1, 1),
      ),
    )
    return geo
  }

  function buildTrains(ls: LineScene): void {
    const head = model('metro-car-head')
    const mid = model('metro-car-middle')
    let headGeo: THREE.BufferGeometry | null = null
    let midGeo: THREE.BufferGeometry | null = null
    let doorPosGeo: THREE.BufferGeometry | null = null
    let doorNegGeo: THREE.BufferGeometry | null = null
    let lightGeo: THREE.BufferGeometry | null = null
    let glowGeo: THREE.BufferGeometry | null = null
    let midGlowGeo: THREE.BufferGeometry | null = null
    if (head !== undefined && mid !== undefined) {
      const headCarve = carveCar(head, ls.color)
      const midCarve = carveCar(mid, ls.color)
      headGeo = mergeGeometries(headCarve.staticParts, false)
      midGeo = mergeGeometries(midCarve.staticParts, false)
      doorPosGeo = headCarve.doorPosParts.length > 0 ? mergeGeometries([...headCarve.doorPosParts, ...midCarve.doorPosParts], false) : null
      doorNegGeo = headCarve.doorNegParts.length > 0 ? mergeGeometries([...headCarve.doorNegParts, ...midCarve.doorNegParts], false) : null
      // Only the cab car has headlights; the middle car carries its own window glow.
      lightGeo = headCarve.lightParts.length > 0 ? mergeGeometries(headCarve.lightParts, false) : null
      glowGeo = headCarve.glowParts.length > 0 ? mergeGeometries(headCarve.glowParts, false) : null
      midGlowGeo = midCarve.glowParts.length > 0 ? mergeGeometries(midCarve.glowParts, false) : null
    } else {
      // Until the Blender cars arrive: plain box cars with the line colour.
      headGeo = simpleCar(ls.color, true)
      midGeo = simpleCar(ls.color, false)
    }
    if (headGeo === null || midGeo === null) return
    // Room for every train the headway can put on the line at once, plus margin.
    // Worst case: a run stays active for runSeconds, so departures within one
    // run length overlap — two directions times (runSeconds / headway + 1), plus slack.
    // The +2 beyond that leaves room for the showcase train parked at the
    // station nearest the origin (see update).
    const maxRuns = 2 * (Math.ceil(ls.line.runSeconds / (HEADWAY_MIN * 60)) + 1) + 2
    ls.headCapacity = 2 * maxRuns + 2
    ls.midCapacity = maxRuns + 2
    ls.doorCapacity = 3 * maxRuns + 3
    ls.lightCapacity = maxRuns + 2
    ls.glowCapacity = maxRuns + 2
    ls.midGlowCapacity = maxRuns + 2
    const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.15 })
    const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true })
    ls.headMesh = new THREE.InstancedMesh(headGeo, bodyMat, ls.headCapacity)
    ls.midMesh = new THREE.InstancedMesh(midGeo, bodyMat, ls.midCapacity)
    if (lightGeo !== null) ls.lightMesh = new THREE.InstancedMesh(lightGeo, lightMat, ls.lightCapacity)
    if (glowGeo !== null) ls.glowMesh = new THREE.InstancedMesh(glowGeo, lightMat, ls.glowCapacity)
    if (midGlowGeo !== null) ls.midGlowMesh = new THREE.InstancedMesh(midGlowGeo, lightMat, ls.midGlowCapacity)
    if (doorPosGeo !== null) ls.doorPosMesh = new THREE.InstancedMesh(doorPosGeo, bodyMat, ls.doorCapacity)
    if (doorNegGeo !== null) ls.doorNegMesh = new THREE.InstancedMesh(doorNegGeo, bodyMat, ls.doorCapacity)
    for (const m of [ls.headMesh, ls.midMesh, ls.doorPosMesh, ls.doorNegMesh, ls.lightMesh, ls.glowMesh, ls.midGlowMesh]) {
      if (m === null) continue
      m.castShadow = true
      m.frustumCulled = false
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      ls.modelMeshes.push(m)
      ls.meshes.push(m)
      world.scene.add(m)
    }
  }

  /** A plain box car with a stripe in the line colour, used until the Blender car arrives. */
  function simpleCar(color: THREE.Color, nose: boolean): THREE.BufferGeometry | null {
    const parts: THREE.BufferGeometry[] = []
    const body = new THREE.BoxGeometry(12.4, 3.1, 2.9)
    body.translate(0, 1.75, 0)
    parts.push(colorize(body, new THREE.Color('#d8d4c9')))
    const stripe = new THREE.BoxGeometry(12.44, 0.5, 2.94)
    stripe.translate(0, 1.9, 0)
    parts.push(colorize(stripe, color))
    if (nose) {
      const cab = new THREE.BoxGeometry(1.8, 2.2, 2.94)
      cab.translate(5.6, 1.5, 0)
      parts.push(colorize(cab, new THREE.Color('#8a8f96')))
    }
    const merged = mergeGeometries(parts, false)
    for (const p of parts) p.dispose()
    return merged
  }

  /** Name boards at both ends of every platform: white board, line-coloured stripe. */
  function buildSigns(ls: LineScene): void {
    const signGeo = new THREE.BoxGeometry(2.6, 1.5, 0.25)
    const signMat = new THREE.MeshStandardMaterial({ color: '#f2efe6', roughness: 0.5, metalness: 0.2 })
    ls.signMesh = new THREE.InstancedMesh(signGeo, signMat, ls.line.stations.length * 2)
    ls.signMesh.castShadow = true
    ls.signMesh.frustumCulled = false
    const stripeGeo = new THREE.BoxGeometry(2.7, 0.5, 0.32)
    ls.signStripeMesh = new THREE.InstancedMesh(stripeGeo, new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.2 }), ls.line.stations.length * 2)
    ls.signStripeMesh.frustumCulled = false
    ls.signStations = ls.line.stations.flatMap(s => {
      const info = { id: s.id, line: ls.line.id, name: s.name, nameMr: s.nameMr, km: s.km, at: { x: s.x, z: s.z } }
      return [info, info]
    })
    ls.line.stations.forEach((s, i) => {
      const tp = pointAtExtended(ls.poly, s.km * 1000)
      const h = heightAtKm(ls, s.km)
      for (let e = 0; e < 2; e++) {
        const idx = i * 2 + e
        const along = e === 0 ? 24.6 : -24.6
        const yaw = Math.atan2(tp.tx, tp.tz) + (e === 0 ? 0 : Math.PI)
        tmpMatrix.compose(
          tmpVec.set(s.x + tp.tx * along, h + PLATFORM_RISE + 3.6, s.z + tp.tz * along),
          tmpQuat.setFromEuler(tmpEuler.set(0, yaw, 0)),
          tmpScale,
        )
        ls.signMesh?.setMatrixAt(idx, tmpMatrix)
        ls.signMesh?.setColorAt(idx, new THREE.Color('#ffffff'))
        ls.signStripeMesh?.setMatrixAt(idx, tmpMatrix)
        ls.signStripeMesh?.setColorAt(idx, ls.color)
      }
    })
    if (ls.signMesh.instanceColor !== null) ls.signMesh.instanceColor.needsUpdate = true
    if (ls.signStripeMesh.instanceColor !== null) ls.signStripeMesh.instanceColor.needsUpdate = true
    ls.meshes.push(ls.signMesh, ls.signStripeMesh)
    world.scene.add(ls.signMesh)
    world.scene.add(ls.signStripeMesh)
  }

  /**
   * Name boards at the roof edge and the entrance of every station, in English and
   * Marathi: one instanced mesh per line, with the cell of the canvas atlas chosen by
   * a per-instance UV offset added in a patched vertex shader.
   */
  function buildNameBoards(ls: LineScene): void {
    const sts = ls.line.stations
    if (sts.length === 0) return
    const cols = 4
    const rows = Math.ceil(sts.length / cols)
    const cellW = 512
    const cellH = 160
    const canvas = document.createElement('canvas')
    canvas.width = cols * cellW
    canvas.height = rows * cellH
    const ctx = canvas.getContext('2d')
    if (ctx === null) return
    sts.forEach((s, i) => drawNameCell(ctx, (i % cols) * cellW, Math.floor(i / cols) * cellH, cellW, cellH, s.name, s.nameMr, ls.color))
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    const count = sts.length * 4
    const offsets = new Float32Array(count * 2)
    for (let i = 0; i < count; i++) {
      const cell = Math.floor(i / 4)
      offsets[i * 2] = (cell % cols) / cols
      offsets[i * 2 + 1] = (rows - 1 - Math.floor(cell / cols)) / rows
    }
    const geo = new THREE.PlaneGeometry(12, 3.6)
    geo.setAttribute('aAtlasOffset', new THREE.InstancedBufferAttribute(offsets, 2))
    const mat = new THREE.MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: '#ffffff', emissiveIntensity: 0.5, roughness: 0.6, metalness: 0.05 })
    mat.onBeforeCompile = shader => {
      shader.vertexShader = 'attribute vec2 aAtlasOffset;\n' + shader.vertexShader.replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\n\tvMapUv += aAtlasOffset;\n\t#ifdef USE_EMISSIVEMAP\n\t\tvEmissiveMapUv += aAtlasOffset;\n\t#endif',
      )
    }
    ls.nameBoardMat = mat
    ls.nameBoardMesh = new THREE.InstancedMesh(geo, mat, count)
    ls.nameBoardMesh.frustumCulled = false
    ls.nameBoardStations = sts.flatMap(s => {
      const info: StationInfo = { id: s.id, line: ls.line.id, name: s.name, nameMr: s.nameMr, km: s.km, at: { x: s.x, z: s.z } }
      return [info, info, info, info]
    })
    sts.forEach((s, i) => {
      const tp = pointAtExtended(ls.poly, s.km * 1000)
      const h = heightAtKm(ls, s.km)
      const yaw = Math.atan2(tp.tx, tp.tz)
      const roofY = h + PLATFORM_RISE + 4.2
      const spots = [
        { x: s.x + tp.tx * 25.4, y: roofY, z: s.z + tp.tz * 25.4, yaw },
        { x: s.x - tp.tx * 25.4, y: roofY, z: s.z - tp.tz * 25.4, yaw: yaw + Math.PI },
        { x: s.x + tp.tx * 31.5, y: 2.8, z: s.z + tp.tz * 31.5, yaw },
        { x: s.x - tp.tx * 31.5, y: 2.8, z: s.z - tp.tz * 31.5, yaw: yaw + Math.PI },
      ]
      spots.forEach((sp, j) => {
        tmpMatrix.compose(tmpVec.set(sp.x, sp.y, sp.z), tmpQuat.setFromEuler(tmpEuler.set(0, sp.yaw, 0)), tmpScale)
        ls.nameBoardMesh?.setMatrixAt(i * 4 + j, tmpMatrix)
      })
    })
    ls.meshes.push(ls.nameBoardMesh)
    world.scene.add(ls.nameBoardMesh)

    // Rooftop name plate: one flat plate per station, lying on the roof and oriented
    // so its text reads left-to-right in the default overview (see ROOF_NAME_YAW).
    const rCanvas = document.createElement('canvas')
    rCanvas.width = cols * cellW
    rCanvas.height = rows * cellH
    const rCtx = rCanvas.getContext('2d')
    if (rCtx !== null) {
      sts.forEach((s, i) => drawRoofCell(rCtx, (i % cols) * cellW, Math.floor(i / cols) * cellH, cellW, cellH, s.name, s.nameMr, ls.color))
      const rTexture = new THREE.CanvasTexture(rCanvas)
      rTexture.colorSpace = THREE.SRGBColorSpace
      const rGeo = new THREE.PlaneGeometry(34, 7.6)
      // One instance per station, so each reads its own cell directly (the sign
      // boards above repeat every station four times and need their own mapping).
      const roofOffsets = new Float32Array(sts.length * 2)
      for (let i = 0; i < sts.length; i++) {
        roofOffsets[i * 2] = (i % cols) / cols
        roofOffsets[i * 2 + 1] = (rows - 1 - Math.floor(i / cols)) / rows
      }
      rGeo.setAttribute('aAtlasOffset', new THREE.InstancedBufferAttribute(roofOffsets, 2))
      const rMat = new THREE.MeshStandardMaterial({ map: rTexture, emissiveMap: rTexture, emissive: '#ffffff', emissiveIntensity: 0.2, roughness: 0.7, metalness: 0.05 })
      rMat.onBeforeCompile = shader => {
        shader.vertexShader = 'attribute vec2 aAtlasOffset;\n' + shader.vertexShader.replace(
          '#include <uv_vertex>',
          '#include <uv_vertex>\n\tvMapUv += aAtlasOffset;\n\t#ifdef USE_EMISSIVEMAP\n\t\tvEmissiveMapUv += aAtlasOffset;\n\t#endif',
        )
      }
      ls.roofNameMat = rMat
      ls.roofNameMesh = new THREE.InstancedMesh(rGeo, rMat, sts.length)
      ls.roofNameMesh.frustumCulled = false
      sts.forEach((s, i) => {
        const h = heightAtKm(ls, s.km)
        // Stands above the canopy apex (platform + 6.4) and tilts back 0.45 rad so
        // both text lines clear the roof at shallow viewing angles; the billboard in
        // update() keeps it facing the camera from every approach.
        tmpMatrix.compose(tmpVec.set(s.x, h + PLATFORM_RISE + 8.8, s.z), tmpQuat.setFromEuler(tmpEuler.set(-Math.PI / 2 + 0.45, ROOF_NAME_YAW, 0, 'YXZ')), tmpScale)
        ls.roofNameMesh?.setMatrixAt(i, tmpMatrix)
      })
      ls.meshes.push(ls.roofNameMesh)
      world.scene.add(ls.roofNameMesh)
    }
  }

  /** A few people waiting on each platform, coloured like city clothing. */
  const CLOTHES = ['#d94f30', '#3b6ea8', '#e8e4d8', '#4a5560', '#f2c230', '#7a4a2f']
  function buildPeople(ls: LineScene): void {
    const torso = new THREE.BoxGeometry(0.36, 0.8, 0.24)
    torso.translate(0, 0.4, 0)
    const head = new THREE.BoxGeometry(0.2, 0.22, 0.18)
    head.translate(0, 0.92, 0)
    const personGeo = mergeGeometries([torso, head], false)
    if (personGeo === null) return
    const perStation = 8
    ls.peopleMesh = new THREE.InstancedMesh(personGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), ls.line.stations.length * perStation)
    ls.peopleMesh.castShadow = true
    ls.peopleMesh.frustumCulled = false
    let idx = 0
    ls.line.stations.forEach((s, i) => {
      const tp = pointAtExtended(ls.poly, s.km * 1000)
      const h = heightAtKm(ls, s.km)
      for (let j = 0; j < perStation; j++) {
        const seed = i * 31 + j
        const side = j % 2 === 0 ? 1 : -1
        const lateral = side * (3.2 + ((seed * 37) % 10) / 10 * 2.4)
        const along = -20 + ((seed * 53) % 100) / 100 * 40
        const yaw = ((seed * 71) % 100) / 100 * Math.PI * 2
        tmpMatrix.compose(
          tmpVec.set(s.x + tp.tz * lateral + tp.tx * along, h + PLATFORM_RISE, s.z - tp.tx * lateral + tp.tz * along),
          tmpQuat.setFromEuler(tmpEuler.set(0, yaw, 0)),
          tmpScale,
        )
        ls.peopleMesh?.setMatrixAt(idx, tmpMatrix)
        ls.peopleMesh?.setColorAt(idx, new THREE.Color(CLOTHES[(seed + j) % CLOTHES.length]))
        idx++
      }
    })
    if (ls.peopleMesh.instanceColor !== null) ls.peopleMesh.instanceColor.needsUpdate = true
    ls.meshes.push(ls.peopleMesh)
    world.scene.add(ls.peopleMesh)
  }

  /** Wayside signals on the viaduct between stations: mast plus a light head. */
  function buildSignals(ls: LineScene): void {
    const step = 160
    const spots: { x: number; z: number; h: number; red: boolean }[] = []
    for (let m = 60; m < ls.poly.length - 60; m += step) {
      const h = heightAtKm(ls, m / 1000)
      if (h <= 1.2) continue
      const tp = pointAtExtended(ls.poly, m)
      spots.push({ x: tp.x + tp.tz * 8.5, z: tp.z - tp.tx * 8.5, h, red: (spots.length % 5) === 4 })
    }
    if (spots.length === 0) return
    const mastGeo = new THREE.BoxGeometry(0.18, 6, 0.18)
    mastGeo.translate(0, 3, 0)
    ls.signalMesh = new THREE.InstancedMesh(mastGeo, new THREE.MeshStandardMaterial({ color: '#8f979e', roughness: 0.5, metalness: 0.4 }), spots.length)
    ls.signalMesh.frustumCulled = false
    const headGeo = new THREE.BoxGeometry(0.34, 0.5, 0.34)
    headGeo.translate(0, 6.3, 0)
    ls.signalLightMesh = new THREE.InstancedMesh(headGeo, new THREE.MeshBasicMaterial(), spots.length)
    ls.signalLightMesh.frustumCulled = false
    spots.forEach((sp, i) => {
      tmpMatrix.compose(tmpVec.set(sp.x, sp.h, sp.z), tmpQuat.identity(), tmpScale)
      ls.signalMesh?.setMatrixAt(i, tmpMatrix)
      ls.signalLightMesh?.setMatrixAt(i, tmpMatrix)
      ls.signalLightMesh?.setColorAt(i, new THREE.Color(sp.red ? '#e04343' : '#39d353'))
    })
    if (ls.signalLightMesh.instanceColor !== null) ls.signalLightMesh.instanceColor.needsUpdate = true
    ls.meshes.push(ls.signalMesh, ls.signalLightMesh)
    world.scene.add(ls.signalMesh)
    world.scene.add(ls.signalLightMesh)
  }

  function trainObject(runId: string): THREE.Object3D {
    let obj = trainObjects.get(runId)
    if (obj === undefined) {
      obj = new THREE.Object3D()
      trainObjects.set(runId, obj)
      world.scene.add(obj)
    }
    return obj
  }

  function update(nowMs: number): void {
    if (!built) return
    const runs = activeRuns(timetable, nowMs)
    const active = new Set<string>()
    for (const ls of lines) {
      ls.headCount = 0
      ls.midCount = 0
      ls.doorPosCount = 0
      ls.doorNegCount = 0
      ls.lightCount = 0
      ls.glowCount = 0
      ls.midGlowCount = 0
      for (let i = 0; i < ls.headRuns.length; i++) ls.headRuns[i] = undefined
      for (let i = 0; i < ls.midRuns.length; i++) ls.midRuns[i] = undefined
    }
    const next: TrainInfo[] = []
    for (const run of runs) {
      const ls = lines.find(l => l.line.id === run.lineId)
      if (ls === undefined) continue
      const pos = positionAt(timetable, run, nowMs)
      if (pos.status === 'none') continue
      active.add(run.id)
      const object = trainObject(run.id)
      const info: TrainInfo = {
        id: run.id,
        line: ls.line.id,
        from: ls.line.stations[0].name,
        to: ls.line.stations[ls.line.stations.length - 1].name,
        next: pos.nextStationId ?? '',
        nextAt: pos.nextAt,
        load: loadAt(run.id, nowMs),
        object,
      }
      for (let i = 0; i < 3; i++) {
        const carMetres = pos.metres + (pos.direction === 'up' ? -i : i) * CAR_STEP
        const tp = pointAtExtended(ls.poly, carMetres)
        const h = heightAtKm(ls, carMetres / 1000)
        const dirX = pos.direction === 'up' ? tp.tx : -tp.tx
        const dirZ = pos.direction === 'up' ? tp.tz : -tp.tz
        let yaw = Math.atan2(-dirX, -dirZ)
        // The rear car's cab faces backwards, so its nose points away from the travel direction.
        if (i === 2) yaw += Math.PI
        tmpMatrix.compose(tmpVec.set(tp.x, h + RAIL_RISE, tp.z), tmpQuat.setFromEuler(tmpEuler.set(0, yaw, 0)), tmpScale)
        const isHead = i !== 1
        const bodyMesh = isHead ? ls.headMesh : ls.midMesh
        if (bodyMesh !== null) {
          const count = isHead ? ls.headCount : ls.midCount
          const capacity = isHead ? ls.headCapacity : ls.midCapacity
          if (count < capacity) {
            bodyMesh.setMatrixAt(count, tmpMatrix)
            const runsArr = isHead ? ls.headRuns : ls.midRuns
            runsArr[count] = info
            if (isHead) ls.headCount = count + 1
            else ls.midCount = count + 1
          }
        }
        const slide = pos.doorOpen * DOOR_SLIDE
        if (ls.doorPosMesh !== null && ls.doorPosCount < ls.doorCapacity) {
          tmpMatrix2.copy(tmpMatrix).multiply(tmpTrans.makeTranslation(0, 0, slide))
          ls.doorPosMesh.setMatrixAt(ls.doorPosCount, tmpMatrix2)
          ls.doorPosCount++
        }
        if (ls.doorNegMesh !== null && ls.doorNegCount < ls.doorCapacity) {
          tmpMatrix2.copy(tmpMatrix).multiply(tmpTrans.makeTranslation(0, 0, -slide))
          ls.doorNegMesh.setMatrixAt(ls.doorNegCount, tmpMatrix2)
          ls.doorNegCount++
        }
        if (isHead) {
          // Headlights and window glow belong to the cab car only.
          if (ls.lightMesh !== null && ls.lightCount < ls.lightCapacity) {
            ls.lightMesh.setMatrixAt(ls.lightCount, tmpMatrix)
            ls.lightCount++
          }
          if (ls.glowMesh !== null && ls.glowCount < ls.glowCapacity) {
            ls.glowMesh.setMatrixAt(ls.glowCount, tmpMatrix)
            ls.glowCount++
          }
        } else if (ls.midGlowMesh !== null && ls.midGlowCount < ls.midGlowCapacity) {
          ls.midGlowMesh.setMatrixAt(ls.midGlowCount, tmpMatrix)
          ls.midGlowCount++
        }
        if (i === 0) {
          // The group transform is only read by the follow camera, which takes the
          // model's +Z as the travel direction; the cars themselves are instanced
          // with their own matrices, so the extra half turn is invisible here.
          object.position.set(tp.x, h + RAIL_RISE, tp.z)
          object.rotation.set(0, yaw + Math.PI, 0)
          object.updateMatrixWorld()
        }
      }
      next.push(info)
    }
    // Showcase train: park one at the station nearest the world origin so the
    // opening view always shows a train near the middle of the city (both
    // desktop and phone intro targets look at the centre of the map).
    for (const ls of lines) {
      if (ls.headMesh === null || ls.midMesh === null) continue
      let best = ls.line.stations[0]
      let bestD = Infinity
      for (const s of ls.line.stations) {
        const d = s.x * s.x + s.z * s.z
        if (d < bestD) { bestD = d; best = s }
      }
      const pid = `parked-${ls.line.id}`
      const object = trainObject(pid)
      const info: TrainInfo = {
        id: pid,
        line: ls.line.id,
        from: ls.line.stations[0].name,
        to: ls.line.stations[ls.line.stations.length - 1].name,
        next: best.id,
        nextAt: 0,
        load: loadAt(pid, nowMs),
        object,
      }
      active.add(pid)
      next.push(info)
      for (let i = 0; i < 3; i++) {
        const carMetres = best.km * 1000 - i * CAR_STEP
        const cp = pointAtExtended(ls.poly, carMetres)
        const ch = heightAtKm(ls, carMetres / 1000)
        // Head faces the direction of travel (same convention as the live trains).
        let cyaw = Math.atan2(-cp.tx, -cp.tz)
        if (i === 2) cyaw += Math.PI
        tmpMatrix.compose(tmpVec.set(cp.x, ch + RAIL_RISE, cp.z), tmpQuat.setFromEuler(tmpEuler.set(0, cyaw, 0)), tmpScale)
        const isHead = i !== 1
        const bodyMesh = isHead ? ls.headMesh : ls.midMesh
        if (bodyMesh !== null) {
          const count = isHead ? ls.headCount : ls.midCount
          const capacity = isHead ? ls.headCapacity : ls.midCapacity
          if (count < capacity) {
            bodyMesh.setMatrixAt(count, tmpMatrix)
            const runsArr = isHead ? ls.headRuns : ls.midRuns
            runsArr[count] = info
            if (isHead) ls.headCount = count + 1
            else ls.midCount = count + 1
          }
        }
        // Doors stay shut: this is a parked train at rest, not a live dwell.
        if (ls.doorPosMesh !== null && ls.doorPosCount < ls.doorCapacity) {
          ls.doorPosMesh.setMatrixAt(ls.doorPosCount, tmpMatrix)
          ls.doorPosCount++
        }
        if (ls.doorNegMesh !== null && ls.doorNegCount < ls.doorCapacity) {
          ls.doorNegMesh.setMatrixAt(ls.doorNegCount, tmpMatrix)
          ls.doorNegCount++
        }
        if (isHead) {
          if (ls.lightMesh !== null && ls.lightCount < ls.lightCapacity) {
            ls.lightMesh.setMatrixAt(ls.lightCount, tmpMatrix)
            ls.lightCount++
          }
          if (ls.glowMesh !== null && ls.glowCount < ls.glowCapacity) {
            ls.glowMesh.setMatrixAt(ls.glowCount, tmpMatrix)
            ls.glowCount++
          }
        } else if (ls.midGlowMesh !== null && ls.midGlowCount < ls.midGlowCapacity) {
          ls.midGlowMesh.setMatrixAt(ls.midGlowCount, tmpMatrix)
          ls.midGlowCount++
        }
        if (i === 0) {
          object.position.set(cp.x, ch + RAIL_RISE, cp.z)
          object.rotation.set(0, cyaw + Math.PI, 0)
          object.updateMatrixWorld()
        }
      }
    }
    const cam = world.camera.position
    const night = daylightAt(nowMs) < 0.5
    for (const ls of lines) {
      if (ls.headMesh !== null) { ls.headMesh.count = ls.headCount; ls.headMesh.instanceMatrix.needsUpdate = true }
      if (ls.midMesh !== null) { ls.midMesh.count = ls.midCount; ls.midMesh.instanceMatrix.needsUpdate = true }
      if (ls.doorPosMesh !== null) { ls.doorPosMesh.count = ls.doorPosCount; ls.doorPosMesh.instanceMatrix.needsUpdate = true }
      if (ls.doorNegMesh !== null) { ls.doorNegMesh.count = ls.doorNegCount; ls.doorNegMesh.instanceMatrix.needsUpdate = true }
      if (ls.lightMesh !== null) { ls.lightMesh.count = ls.lightCount; ls.lightMesh.instanceMatrix.needsUpdate = true }
      if (ls.glowMesh !== null) { ls.glowMesh.count = ls.glowCount; ls.glowMesh.instanceMatrix.needsUpdate = true; ls.glowMesh.visible = night }
      if (ls.midGlowMesh !== null) { ls.midGlowMesh.count = ls.midGlowCount; ls.midGlowMesh.instanceMatrix.needsUpdate = true; ls.midGlowMesh.visible = night }
      if (ls.lightsMesh !== null) ls.lightsMesh.visible = night
      if (ls.deckLightsMesh !== null) ls.deckLightsMesh.visible = night
      if (ls.nameBoardMat !== null) ls.nameBoardMat.emissiveIntensity = night ? 0.55 : 0.12
      if (ls.roofNameMat !== null) ls.roofNameMat.emissiveIntensity = night ? 0.4 : 0.08
      if (ls.roofNameMesh !== null) {
        // Billboard the roof plate toward the camera so its name stays readable
        // from any approach angle, not only from one fixed azimuth.
        ls.line.stations.forEach((s, i) => {
          const h = heightAtKm(ls, s.km)
          const yaw = Math.atan2(cam.x - s.x, cam.z - s.z)
          tmpMatrix.compose(tmpVec.set(s.x, h + PLATFORM_RISE + 8.8, s.z), tmpQuat.setFromEuler(tmpEuler.set(-Math.PI / 2 + 0.45, yaw, 0, 'YXZ')), tmpScale)
          ls.roofNameMesh?.setMatrixAt(i, tmpMatrix)
        })
        ls.roofNameMesh.instanceMatrix.needsUpdate = true
      }
      if (ls.peopleMesh !== null) ls.peopleMesh.visible = ls.line.stations.some(s => Math.hypot(s.x - cam.x, s.z - cam.z) < PEOPLE_RADIUS)
    }
    for (const [id, obj] of trainObjects) {
      if (!active.has(id)) {
        obj.removeFromParent()
        trainObjects.delete(id)
      }
    }
    currentTrains = next
    traffic.update(nowMs)
  }

  function registerPickers(): void {
    world.addPicker((hit, instance, at) => {
      if (instance === undefined) return undefined
      for (const ls of lines) {
        if (hit === ls.headMesh || hit === ls.midMesh) {
          const arr = hit === ls.headMesh ? ls.headRuns : ls.midRuns
          const info = arr[instance]
          if (info !== undefined) {
            return { kind: 'train', id: info.id, title: `Train ${info.from} – ${info.to}`, lines: [info.line], at }
          }
        }
        if (hit === ls.signMesh || hit === ls.nameBoardMesh) {
          const arr = hit === ls.signMesh ? ls.signStations : ls.nameBoardStations
          const s = arr[instance]
          if (s !== undefined) {
            return { kind: 'station', id: s.id, title: `${s.name} (${s.nameMr})`, lines: [s.line], at }
          }
        }
      }
      return undefined
    })
  }

  /** Removes the model-backed meshes so they can be rebuilt with the real files. */
  function clearModelMeshes(ls: LineScene): void {
    for (const m of ls.modelMeshes) {
      m.removeFromParent()
      disposeMeshObject(m)
    }
    ls.modelMeshes = []
  }

  function disposeMeshObject(m: THREE.Object3D): void {
    const mesh = m as THREE.Mesh
    if (mesh.geometry !== undefined) mesh.geometry.dispose()
    const mat = mesh.material
    if (Array.isArray(mat)) for (const mm of mat) mm.dispose()
    else if (mat !== undefined) mat.dispose()
  }

  function buildAll(): void {
    for (const ls of lines) {
      buildStatic(ls)
      buildStationLights(ls)
      buildDeckLights(ls)
      buildTrains(ls)
      buildSigns(ls)
      buildNameBoards(ls)
      buildPeople(ls)
      buildSignals(ls)
    }
    registerPickers()
    built = true
    update(world.clock.now())
  }

  // The simple geometry stands before the first frame; the Blender models replace
  // their pieces as they arrive, and a file that fails to load keeps its simple piece.
  buildAll()
  const ready = Promise.all([
    // Missing model files are left out; everything else still builds.
    Promise.all(['metro-car-head', 'metro-car-middle', 'station-elevated', 'pier-deck'].map(name => tryLoadModel(name))),
    traffic.ready,
  ]).then(() => {
    for (const ls of lines) {
      clearModelMeshes(ls)
      buildStatic(ls)
      buildTrains(ls)
    }
    update(world.clock.now())
  })

  return {
    stations: () => stations,
    trains: () => currentTrains,
    update,
    ready,
    dispose() {
      for (const ls of lines) {
        for (const m of [...ls.meshes, ...ls.modelMeshes]) {
          m.removeFromParent()
          disposeMeshObject(m)
        }
        ls.meshes = []
        ls.modelMeshes = []
      }
      for (const obj of trainObjects.values()) obj.removeFromParent()
      trainObjects.clear()
      traffic.dispose()
    },
  }
}