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
/** Window-pane tint multiplier: dark glass by day, full amber at night. */
const PANE_DAY = new THREE.Color('#59616b')
const PANE_NIGHT = new THREE.Color('#ffffff')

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
  bandMesh: THREE.InstancedMesh | null
  /** Window-pane materials: dark glass by day, warm amber at night. */
  bandMat: THREE.MeshBasicMaterial | null
  glowMat: THREE.MeshBasicMaterial | null
  signMesh: THREE.InstancedMesh | null
  signStripeMesh: THREE.InstancedMesh | null
  peopleMesh: THREE.InstancedMesh | null
  signalMesh: THREE.InstancedMesh | null
  signalLightMesh: THREE.InstancedMesh | null
  lightsMesh: THREE.Mesh | null
  deckLightsMesh: THREE.Mesh | null
  /** Deck edge strips in their own mesh: the colour is dimmed with the night factor. */
  stripMesh: THREE.Mesh | null
  stripMat: THREE.MeshStandardMaterial | null
  /** Warm entrance lights and ground pools at each stair-tower door, night only. */
  entranceMesh: THREE.Mesh | null
  entrancePoolMesh: THREE.Mesh | null
  entranceSpots: { x: number; z: number }[]
  headCapacity: number
  midCapacity: number
  doorCapacity: number
  lightCapacity: number
  glowCapacity: number
  midGlowCapacity: number
  bandCapacity: number
  headCount: number
  midCount: number
  doorPosCount: number
  doorNegCount: number
  lightCount: number
  glowCount: number
  midGlowCount: number
  bandCount: number
  headRuns: (TrainInfo | undefined)[]
  midRuns: (TrainInfo | undefined)[]
  signStations: (StationInfo | undefined)[]
  /** Live state of each platform person, updated every frame so they are never frozen. */
  peopleWalk: PersonWalk[]
}

/** One pedestrian on a platform: paces along the platform and gathers at the edge when a train dwells. */
interface PersonWalk {
  station: number
  baseAlong: number
  baseLateral: number
  side: number
  phase: number
  speed: number
  along: number
  lateral: number
}

export interface TransitScene {
  stations(): StationInfo[]
  trains(): TrainInfo[]
  update(nowMs: number): void
  /** Nearest sidewalk point to a spot, for placing street-level props. */
  roadside(near: { x: number; z: number }): { x: number; z: number; yaw: number } | null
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
  const named = mesh.name.startsWith('line')
  if (stripe !== null && (named || mat.name === 'line')) return stripe
  // Parapet caps stay concrete: the line colour lives on the dimmable deck strip,
  // so the viaduct edge never reads as a neon ribbon at day or night.
  if (stripe !== null && mesh.name.startsWith('stripe')) return new THREE.Color('#d5ccbb')
  // The car body carries a light tint of the line colour: real metro trains are
  // silver with coloured doors, and a fully saturated body read as a toy at close
  // range. The stripe is desaturated first — blending the saturated orange straight
  // to silver turned the cars rose-salmon at ride range.
  if (stripe !== null && mat.name === 'body') {
    const hsl = { h: 0, s: 0, l: 0 }
    stripe.getHSL(hsl)
    return new THREE.Color().setHSL(hsl.h, Math.min(hsl.s, 0.34), hsl.l).lerp(new THREE.Color('#eef0f2'), 0.62)
  }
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

/** Merges every mesh of a prop template into one vertex-colored geometry. */
function bakeTemplate(root: THREE.Object3D): THREE.BufferGeometry | null {
  root.updateMatrixWorld(true)
  const parts: THREE.BufferGeometry[] = []
  root.traverse(obj => {
    const mesh = obj as THREE.Mesh
    if (mesh.isMesh !== true) return
    parts.push(bakePart(mesh, meshColor(mesh, null)))
  })
  if (parts.length === 0) return null
  const merged = mergeGeometries(parts, false)
  for (const p of parts) p.dispose()
  return merged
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

/** Keeps text plates sharp from a distance: full mip chain plus the renderer's max anisotropy. */
function sharpen(texture: THREE.CanvasTexture, maxAnisotropy: number): void {
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.anisotropy = maxAnisotropy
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
  // The whole cell carries the board colour, so mipmaps at distance never bleed
  // transparent neighbours into the board's edges.
  ctx.fillStyle = '#1d7a4e'
  ctx.fillRect(x, y, w, h)
  roundedRect(ctx, x + pad, y + pad, w - 2 * pad, h - 2 * pad, 42)
  ctx.fill()
  ctx.lineWidth = 7
  ctx.strokeStyle = '#39c1cf'
  roundedRect(ctx, x + pad, y + pad, w - 2 * pad, h - 2 * pad, 42)
  ctx.stroke()
  ctx.fillStyle = `#${color.getHexString()}`
  ctx.fillRect(x + pad + 18, y + pad + 6, w - 2 * pad - 36, 10)
  ctx.fillRect(x + pad + 18, y + h - pad - 18, w - 2 * pad - 36, 10)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const mr = nameMr !== '' ? nameMr : name
  fitText(ctx, mr, x + w / 2, y + h * 0.42, w - 60, 56)
  fitText(ctx, nameMr !== '' ? `${mr} • ${name}` : name, x + w / 2, y + h * 0.68, w - 60, 40)
}

/**
 * Rooftop name plate cell: the line colour fills the whole plate and the station name
 * in white letters fills it, meant to be read from above and from far away. Every cell
 * of one atlas carries the same line colour, so mipmaps at distance never bleed
 * between cells.
 */
function drawRoofCell(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, name: string, nameMr: string, color: THREE.Color): void {
  ctx.fillStyle = `#${color.getHexString()}`
  ctx.fillRect(x, y, w, h)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const mr = nameMr !== '' && nameMr !== name ? nameMr : name
  // Two separated lines: Marathi on top, English below, both sized to fill the plate.
  if (mr !== name) {
    fitText(ctx, mr, x + w / 2, y + h * 0.3, w - 36, 64)
    fitText(ctx, name, x + w / 2, y + h * 0.72, w - 36, 64)
  } else {
    fitText(ctx, name, x + w / 2, y + h * 0.52, w - 36, 104)
  }
}

/** Builds one deck segment with its pier, or a plain at-grade track slab. */
function addTrackPiece(ls: LineScene, geos: THREE.BufferGeometry[], stripGeos: THREE.BufferGeometry[], midMetres: number, segLen: number): void {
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
      // Line-colour edge strips: the elevated deck itself carries the line colour,
      // so the viaduct reads as an orange or aqua ribbon from the opening view.
      // They live in their own mesh so the colour can be dimmed at night.
      for (const side of [-4.15, 4.15]) {
        const strip = new THREE.BoxGeometry(0.32, 0.26, segLen)
        strip.rotateY(yaw)
        strip.translate(tp.x + tp.tz * side, h + 0.05, tp.z - tp.tx * side)
        stripGeos.push(strip)
      }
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
    for (const side of [-4.15, 4.15]) {
      const strip = new THREE.BoxGeometry(0.32, 0.26, segLen)
      strip.rotateY(yaw)
      strip.translate(tp.x + tp.tz * side, h + 0.05, tp.z - tp.tx * side)
      stripGeos.push(strip)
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
    const band = new THREE.BoxGeometry(0.36, 0.22, segLen)
    band.rotateY(yaw)
    band.translate(tp.x + tp.tz * side, h + 0.02, tp.z - tp.tx * side)
    stripGeos.push(band)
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
      headMesh: null, midMesh: null, doorPosMesh: null, doorNegMesh: null, lightMesh: null, glowMesh: null, midGlowMesh: null, bandMesh: null, bandMat: null, glowMat: null, signMesh: null, signStripeMesh: null, peopleMesh: null, signalMesh: null, signalLightMesh: null, lightsMesh: null, deckLightsMesh: null,
      stripMesh: null, stripMat: null, entranceMesh: null, entrancePoolMesh: null, entranceSpots: [],
      headCapacity: 0, midCapacity: 0, doorCapacity: 0, lightCapacity: 0, glowCapacity: 0, midGlowCapacity: 0, bandCapacity: 0,
      headCount: 0, midCount: 0, doorPosCount: 0, doorNegCount: 0, lightCount: 0, glowCount: 0, midGlowCount: 0, bandCount: 0,
      headRuns: [], midRuns: [], signStations: [], peopleWalk: [],
    }
  })
  const stations: StationInfo[] = []
  for (const ls of lines) {
    for (const s of ls.line.stations) stations.push({ id: s.id, line: ls.line.id, name: s.name, nameMr: s.nameMr, km: s.km, at: { x: s.x, z: s.z } })
  }
  const trainObjects = new Map<string, THREE.Object3D>()
  let currentTrains: TrainInfo[] = []
  let built = false
  let lastPeopleSec = -1

  const tmpMatrix = new THREE.Matrix4()
  const tmpMatrix2 = new THREE.Matrix4()
  const tmpTrans = new THREE.Matrix4()
  const tmpVec = new THREE.Vector3()
  const tmpQuat = new THREE.Quaternion()
  const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ')
  const tmpScale = new THREE.Vector3(1, 1, 1)
  /** Puts the matrix of a roof name plate into tmpMatrix; camAzimuth chooses the reading side. */
  const placeRoofPlate = (ls: LineScene, s: { x: number; z: number; km: number }, h: number, camAzimuth: number): void => {
    const tp = pointAtExtended(ls.poly, s.km * 1000)
    let yaw = Math.atan2(-tp.tz, tp.tx)
    if (Math.cos(yaw - camAzimuth) < 0) yaw += Math.PI
    tmpMatrix.compose(tmpVec.set(s.x, h + PLATFORM_RISE + 7, s.z), tmpQuat.setFromEuler(tmpEuler.set(-Math.PI / 2, yaw, 0, 'YXZ')), tmpScale)
  }

  function buildStatic(ls: LineScene): void {
    ls.entranceSpots = []
    const geos: THREE.BufferGeometry[] = []
    const stripGeos: THREE.BufferGeometry[] = []
    const segCount = Math.max(1, Math.ceil(ls.poly.length / DECK_TARGET))
    const segLen = ls.poly.length / segCount
    for (let i = 0; i < segCount; i++) addTrackPiece(ls, geos, stripGeos, (i + 0.5) * segLen, segLen)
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
          // Stair-tower doors are where people enter: remember each doorstep so a
          // warm entrance light can be placed there at night.
          if (mesh.name.startsWith('towers') && mesh.name.endsWith('door')) {
            const wp = new THREE.Vector3()
            mesh.getWorldPosition(wp)
            ls.entranceSpots.push({ x: wp.x, z: wp.z })
          }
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
    // The edge strips in their own mesh with their own material: update() dims the colour
    // as night falls, so the viaduct edge never reads as a neon ribbon.
    const stripMerged = mergeGeometries(stripGeos, false)
    if (stripMerged !== null) {
      ls.stripMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#d5ccbb'), roughness: 0.5, metalness: 0.2 })
      ls.stripMesh = new THREE.Mesh(stripMerged, ls.stripMat)
      ls.stripMesh.name = `deck-strips-${ls.line.id}`
      ls.modelMeshes.push(ls.stripMesh)
      world.scene.add(ls.stripMesh)
    }
  }

  /** Warm light above each stair-tower door plus a ground pool, shown at night only. */
  function buildEntranceLights(ls: LineScene): void {
    if (ls.entranceMesh !== null || ls.entranceSpots.length === 0) return
    const boxes: THREE.BufferGeometry[] = []
    const pools: THREE.BufferGeometry[] = []
    for (const sp of ls.entranceSpots) {
      const lamp = new THREE.BoxGeometry(0.55, 0.4, 0.4)
      lamp.translate(sp.x, 3.1, sp.z)
      boxes.push(lamp)
      const pool = new THREE.CircleGeometry(5.5, 14)
      pool.rotateX(-Math.PI / 2)
      pool.translate(sp.x, 0.05, sp.z)
      pools.push(pool)
    }
    const boxGeo = mergeGeometries(boxes, false)
    const poolGeo = mergeGeometries(pools, false)
    if (boxGeo !== null) {
      ls.entranceMesh = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ color: '#ffd9a0' }))
      ls.meshes.push(ls.entranceMesh)
      world.scene.add(ls.entranceMesh)
    }
    if (poolGeo !== null) {
      ls.entrancePoolMesh = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({ color: '#e8c07a', transparent: true, opacity: 0.16, depthWrite: false }))
      ls.meshes.push(ls.entrancePoolMesh)
      world.scene.add(ls.entrancePoolMesh)
    }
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
    // Warm lamps tinted with the line colour: at night the lit viaduct and
    // platforms carry the line's identity instead of generic white light.
    ls.lightsMesh = new THREE.Mesh(lightsGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd9a0').lerp(ls.color, 0.45) }))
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
        // Small amber dots: full-bright white strips read as blown-out paper on the parapet at night.
        geos.push(lightBox(0.3, 0.3, 1.1, tp.x + tp.tz * side, h + 1.22, tp.z - tp.tx * side, yaw))
      }
    }
    const geo = mergeGeometries(geos, false)
    if (geo === null) return
    ls.deckLightsMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color('#e8a45c').lerp(ls.color, 0.5) }))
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
    const maxRuns = 2 * (Math.ceil(ls.line.runSeconds / (HEADWAY_MIN * 60)) + 1) + 2
    ls.headCapacity = 2 * maxRuns + 2
    ls.midCapacity = maxRuns + 2
    ls.doorCapacity = 3 * maxRuns + 3
    ls.lightCapacity = maxRuns + 2
    ls.glowCapacity = maxRuns + 2
    ls.midGlowCapacity = maxRuns + 2
    // One warm window band per car, lit at night so a train reads as a lit
    // body from far away instead of a dark mass.
    ls.bandCapacity = 3 * maxRuns + 6
    const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.15 })
    const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true })
    ls.glowMat = lightMat
    ls.headMesh = new THREE.InstancedMesh(headGeo, bodyMat, ls.headCapacity)
    ls.midMesh = new THREE.InstancedMesh(midGeo, bodyMat, ls.midCapacity)
    // Named so a test can sweep the instance counts: a parked train would show up
    // here as instances that no run of the timetable accounts for.
    ls.headMesh.name = `train-head-${ls.line.id}`
    ls.midMesh.name = `train-mid-${ls.line.id}`
    if (lightGeo !== null) ls.lightMesh = new THREE.InstancedMesh(lightGeo, lightMat, ls.lightCapacity)
    if (glowGeo !== null) ls.glowMesh = new THREE.InstancedMesh(glowGeo, lightMat, ls.glowCapacity)
    if (midGlowGeo !== null) ls.midGlowMesh = new THREE.InstancedMesh(midGlowGeo, lightMat, ls.midGlowCapacity)
    {
      // Continuous warm band along both window rows of a car. Car-local axes match
      // the glTF models: x lateral, y up, z the length axis (+Z is the cab end).
      const bandParts: THREE.BufferGeometry[] = []
      // Side window panes, proud of the body so the lit windows read from oblique
      // angles. Split into separate panes with gaps: one continuous strip read as
      // a blown-out white paper band at close range; individual panes read as
      // the lit windows of a real train, night and day alike.
      const PANE_LEN = 1.55
      const PANES = 6
      const paneGap = (11.4 - PANES * PANE_LEN) / (PANES - 1)
      for (const s of [-1.48, 1.48]) {
        for (let p = 0; p < PANES; p++) {
          const pane = new THREE.BoxGeometry(0.16, 0.9, PANE_LEN)
          pane.translate(s, 2.7, -11.4 / 2 + PANE_LEN / 2 + p * (PANE_LEN + paneGap))
          bandParts.push(colorize(pane, new THREE.Color('#f2b872')))
        }
      }
      // Warm roof-edge lines: from behind and above (ride mode, opening view) the
      // car sides turn away, so the train still reads as a lit body at night.
      // They sit just above the body top so they are not buried inside the shell.
      for (const s of [-1.2, 1.2]) {
        const edge = new THREE.BoxGeometry(0.24, 0.14, 11.6)
        edge.translate(s, 3.56, 0)
        bandParts.push(colorize(edge, new THREE.Color('#f2b872')))
      }
      // No line-colour skirt here: the body geometry is already tinted with the
      // line colour, and a full-bright skirt read as a flat saturated block
      // from behind at night.
      const bandGeo = mergeGeometries(bandParts, false)
      ls.bandMat = new THREE.MeshBasicMaterial({ vertexColors: true })
      if (bandGeo !== null) ls.bandMesh = new THREE.InstancedMesh(bandGeo, ls.bandMat, ls.bandCapacity)
    }
    if (doorPosGeo !== null) ls.doorPosMesh = new THREE.InstancedMesh(doorPosGeo, bodyMat, ls.doorCapacity)
    if (doorNegGeo !== null) ls.doorNegMesh = new THREE.InstancedMesh(doorNegGeo, bodyMat, ls.doorCapacity)
    for (const m of [ls.headMesh, ls.midMesh, ls.doorPosMesh, ls.doorNegMesh, ls.lightMesh, ls.glowMesh, ls.midGlowMesh, ls.bandMesh]) {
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
    sharpen(texture, world.renderer.capabilities.getMaxAnisotropy())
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
    // The plane's 0..1 uv spans the whole atlas; scale it to one cell before the
    // per-instance offset, otherwise every board shows the squashed whole atlas.
    const cellScale = `vec2(${(1 / cols).toFixed(6)}, ${(1 / rows).toFixed(6)})`
    mat.onBeforeCompile = shader => {
      shader.vertexShader = 'attribute vec2 aAtlasOffset;\n' + shader.vertexShader.replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>\n\tvMapUv = vMapUv * ${cellScale} + aAtlasOffset;\n\t#ifdef USE_EMISSIVEMAP\n\t\tvEmissiveMapUv = vEmissiveMapUv * ${cellScale} + aAtlasOffset;\n\t#endif`,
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

    // Rooftop name plate: one flat plate per station, lying on the roof along the
    // track; its text turns to the side on which the camera is.
    const rCanvas = document.createElement('canvas')
    rCanvas.width = cols * cellW
    rCanvas.height = rows * cellH
    const rCtx = rCanvas.getContext('2d')
    if (rCtx !== null) {
      sts.forEach((s, i) => drawRoofCell(rCtx, (i % cols) * cellW, Math.floor(i / cols) * cellH, cellW, cellH, s.name, s.nameMr, ls.color))
      const rTexture = new THREE.CanvasTexture(rCanvas)
      rTexture.colorSpace = THREE.SRGBColorSpace
      sharpen(rTexture, world.renderer.capabilities.getMaxAnisotropy())
      const rGeo = new THREE.PlaneGeometry(34, 10.6)
      // One instance per station, so each reads its own cell directly (the sign
      // boards above repeat every station four times and need their own mapping).
      const roofOffsets = new Float32Array(sts.length * 2)
      for (let i = 0; i < sts.length; i++) {
        roofOffsets[i * 2] = (i % cols) / cols
        roofOffsets[i * 2 + 1] = (rows - 1 - Math.floor(i / cols)) / rows
      }
      rGeo.setAttribute('aAtlasOffset', new THREE.InstancedBufferAttribute(roofOffsets, 2))
      const rMat = new THREE.MeshStandardMaterial({ map: rTexture, emissiveMap: rTexture, emissive: '#ffffff', emissiveIntensity: 0.2, roughness: 0.7, metalness: 0.05 })
      // Same single-cell uv scaling as the name boards: one station name per plate.
      const rCellScale = `vec2(${(1 / cols).toFixed(6)}, ${(1 / rows).toFixed(6)})`
      rMat.onBeforeCompile = shader => {
        shader.vertexShader = 'attribute vec2 aAtlasOffset;\n' + shader.vertexShader.replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>\n\tvMapUv = vMapUv * ${rCellScale} + aAtlasOffset;\n\t#ifdef USE_EMISSIVEMAP\n\t\tvEmissiveMapUv = vEmissiveMapUv * ${rCellScale} + aAtlasOffset;\n\t#endif`,
        )
      }
      ls.roofNameMat = rMat
      ls.roofNameMesh = new THREE.InstancedMesh(rGeo, rMat, sts.length)
      ls.roofNameMesh.frustumCulled = false
      sts.forEach((s, i) => {
        const h = heightAtKm(ls, s.km)
        // Lies on top of the canopy (apex: platform + 6.4), along the track; the update
        // loop turns its reading direction toward the camera's side.
        placeRoofPlate(ls, s, h, 0)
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
    const perStation = 14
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
        // The first four of each platform wait near the entrance ends, so a queue
        // forms by the stairs instead of a scatter across the platform.
        const along = j < 4 ? (j % 2 === 0 ? 1 : -1) * (13 + (j >> 1) * 3) : -18 + ((seed * 53) % 100) / 100 * 36
        const yaw = ((seed * 71) % 100) / 100 * Math.PI * 2
        ls.peopleWalk.push({
          station: i,
          baseAlong: along,
          baseLateral: lateral,
          side,
          phase: ((seed * 71) % 100) / 100 * Math.PI * 2,
          speed: 0.10 + ((seed * 13) % 10) / 10 * 0.08,
          along,
          lateral,
        })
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

  /**
   * A bench at both ends of every platform, so a platform reads as a place people
   * wait in instead of a bare slab. One instanced mesh per line.
   */
  function buildBenches(ls: LineScene): void {
    const parts: THREE.BufferGeometry[] = []
    const seat = new THREE.BoxGeometry(0.55, 0.12, 3.2)
    seat.translate(0, 0.45, 0)
    const back = new THREE.BoxGeometry(0.12, 0.6, 3.2)
    back.translate(0.24, 0.75, 0)
    const legA = new THREE.BoxGeometry(0.5, 0.45, 0.12)
    legA.translate(0, 0.22, 1.3)
    const legB = new THREE.BoxGeometry(0.5, 0.45, 0.12)
    legB.translate(0, 0.22, -1.3)
    parts.push(colorize(seat, new THREE.Color('#8a6a4a')), colorize(back, new THREE.Color('#7a5c40')))
    parts.push(colorize(legA, new THREE.Color('#5c534a')), colorize(legB, new THREE.Color('#5c534a')))
    const benchGeo = mergeGeometries(parts, false)
    if (benchGeo === null) return
    const spots: { x: number; y: number; z: number; yaw: number }[] = []
    for (const s of ls.line.stations) {
      const tp = pointAtExtended(ls.poly, s.km * 1000)
      const h = heightAtKm(ls, s.km)
      const yaw = Math.atan2(tp.tx, tp.tz)
      for (const side of [-1, 1]) {
        for (const along of [-24, 24]) {
          spots.push({ x: s.x + tp.tz * side * 4.4 + tp.tx * along, y: h + PLATFORM_RISE, z: s.z - tp.tx * side * 4.4 + tp.tz * along, yaw: side === 1 ? yaw : yaw + Math.PI })
        }
      }
    }
    if (spots.length === 0) return
    const mesh = new THREE.InstancedMesh(benchGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05 }), spots.length)
    mesh.castShadow = true
    mesh.frustumCulled = false
    spots.forEach((sp, i) => {
      tmpMatrix.compose(tmpVec.set(sp.x, sp.y, sp.z), tmpQuat.setFromEuler(tmpEuler.set(0, sp.yaw, 0)), tmpScale)
      mesh.setMatrixAt(i, tmpMatrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    ls.meshes.push(mesh)
    world.scene.add(mesh)
  }

  /**
   * Street-level entrances at both ends of every at-grade platform: a flight of
   * stairs, a lift shaft with its door and a line-coloured band, and a canopy.
   * Elevated stations carry their stairs and lift in the station tower instead.
   * One merged geometry per line, so the entrances cost a single draw call.
   */
  function buildEntrances(ls: LineScene): void {
    const parts: THREE.BufferGeometry[] = []
    const concrete = new THREE.Color('#c9c2b4')
    for (const s of ls.line.stations) {
      const h = heightAtKm(ls, s.km)
      if (h > 1.2) continue
      const tp = pointAtExtended(ls.poly, s.km * 1000)
      const yaw = Math.atan2(tp.tx, tp.tz)
      const top = h + PLATFORM_RISE
      for (const end of [-1, 1]) {
        const bx = s.x + tp.tx * end * 25
        const bz = s.z + tp.tz * end * 25
        for (let i = 0; i < 4; i++) {
          const step = new THREE.BoxGeometry(3.4, 0.34, 1.3)
          step.rotateY(yaw)
          step.translate(bx + tp.tx * end * (4 + i * 1.2), top - 0.2 - i * 0.42, bz + tp.tz * end * (4 + i * 1.2))
          parts.push(colorize(step, concrete))
        }
        const shaft = new THREE.BoxGeometry(2.2, 5.4, 2.2)
        shaft.rotateY(yaw)
        shaft.translate(bx + tp.tx * end * 11, 2.7, bz + tp.tz * end * 11)
        parts.push(colorize(shaft, concrete))
        const band = new THREE.BoxGeometry(2.3, 0.6, 2.3)
        band.rotateY(yaw)
        band.translate(bx + tp.tx * end * 11, 4.6, bz + tp.tz * end * 11)
        parts.push(colorize(band, ls.color))
        const door = new THREE.BoxGeometry(0.16, 2.3, 1.5)
        door.rotateY(yaw)
        door.translate(bx + tp.tx * end * 9.8, 1.15, bz + tp.tz * end * 9.8)
        parts.push(colorize(door, new THREE.Color('#5c6168')))
        // Remember the doorstep so a warm entrance light shines here at night.
        ls.entranceSpots.push({ x: bx + tp.tx * end * 9.8, z: bz + tp.tz * end * 9.8 })
        const canopy = new THREE.BoxGeometry(2.6, 0.3, 7.4)
        canopy.rotateY(yaw)
        canopy.translate(bx + tp.tx * end * 6, top + 3.4, bz + tp.tz * end * 6)
        parts.push(colorize(canopy, new THREE.Color('#d8d2c4')))
      }
    }
    if (parts.length === 0) return
    const geo = mergeGeometries(parts, false)
    if (geo === null) return
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05 }))
    mesh.castShadow = true
    mesh.frustumCulled = false
    mesh.name = 'entrances'
    ls.meshes.push(mesh)
    world.scene.add(mesh)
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

  /**
   * Street life around every station: a bus, two auto rickshaws, three
   * scooters, a crowd at the crossing and two food carts per station. All
   * instanced, so the whole street costs a handful of draw calls.
   */
  const STREET_SPECS: { file: string; spots: { along: number; side: number }[] }[] = [
    { file: 'bus', spots: [{ along: 34, side: 22 }, { along: -40, side: 22 }] },
    { file: 'auto-rickshaw', spots: [{ along: -26, side: 18 }, { along: -44, side: 18 }, { along: 16, side: 18 }] },
    { file: 'scooter', spots: [{ along: 12, side: -16 }, { along: 20, side: -19 }, { along: -10, side: -15 }, { along: -2, side: -17 }] },
    { file: 'fruit-cart', spots: [{ along: 8, side: -26 }, { along: -14, side: -27 }] },
    { file: 'orange-market-stall', spots: [{ along: -20, side: -24 }, { along: 26, side: -25 }] },
    { file: 'car', spots: [{ along: 46, side: 26 }, { along: -50, side: 26 }] },
  ]

  function buildStreetLife(ls: LineScene): void {
    const sts = ls.line.stations
    if (sts.length === 0) return
    for (const spec of STREET_SPECS) {
      const tpl = model(spec.file)
      if (tpl === undefined) continue
      const geo = bakeTemplate(tpl)
      if (geo === null) continue
      const count = sts.length * spec.spots.length
      const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 }), count)
      mesh.castShadow = true
      mesh.frustumCulled = false
      let idx = 0
      for (const s of sts) {
        const tp = pointAtExtended(ls.poly, s.km * 1000)
        for (const spot of spec.spots) {
          const seed = idx * 37
          const yaw = Math.atan2(tp.tx, tp.tz) + (((seed * 13) % 100) / 100 - 0.5) * 0.7
          tmpMatrix.compose(
            tmpVec.set(s.x + tp.tx * spot.along + tp.tz * spot.side, 0, s.z + tp.tz * spot.along - tp.tx * spot.side),
            tmpQuat.setFromEuler(tmpEuler.set(0, yaw, 0)),
            tmpScale,
          )
          mesh.setMatrixAt(idx, tmpMatrix)
          idx++
        }
      }
      ls.meshes.push(mesh)
      ls.modelMeshes.push(mesh)
      world.scene.add(mesh)
    }
    // People waiting at the crossing beside each station.
    const torso = new THREE.BoxGeometry(0.36, 0.8, 0.24)
    torso.translate(0, 0.4, 0)
    const head = new THREE.BoxGeometry(0.2, 0.22, 0.18)
    head.translate(0, 0.92, 0)
    const crowdGeo = mergeGeometries([torso, head], false)
    if (crowdGeo === null) return
    const crowd = new THREE.InstancedMesh(crowdGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), sts.length * 10)
    crowd.frustumCulled = false
    let ci = 0
    for (const s of sts) {
      const tp = pointAtExtended(ls.poly, s.km * 1000)
      for (let j = 0; j < 4; j++) {
        const seed = ci * 31
        const along = ((seed * 17) % 100) / 100 * 16 - 8
        const side = 11 + ((seed * 23) % 10)
        tmpMatrix.compose(
          tmpVec.set(s.x + tp.tx * along + tp.tz * side, 0, s.z + tp.tz * along - tp.tx * side),
          tmpQuat.setFromEuler(tmpEuler.set(0, ((seed * 7) % 100) / 100 * Math.PI * 2, 0)),
          tmpScale,
        )
        crowd.setMatrixAt(ci, tmpMatrix)
        crowd.setColorAt(ci, new THREE.Color(CLOTHES[seed % CLOTHES.length]))
        ci++
      }
      // People at both entrance stairs and lifts, so the entrances read busy.
      for (const end of [-1, 1]) {
        for (let j = 0; j < 3; j++) {
          const seed = ci * 31
          const along = end * (8 + ((seed * 17) % 100) / 100 * 8)
          const side = 4 + ((seed * 23) % 10)
          tmpMatrix.compose(
            tmpVec.set(s.x + tp.tx * along + tp.tz * side, 0, s.z + tp.tz * along - tp.tx * side),
            tmpQuat.setFromEuler(tmpEuler.set(0, ((seed * 7) % 100) / 100 * Math.PI * 2, 0)),
            tmpScale,
          )
          crowd.setMatrixAt(ci, tmpMatrix)
          crowd.setColorAt(ci, new THREE.Color(CLOTHES[seed % CLOTHES.length]))
          ci++
        }
      }
    }
    if (crowd.instanceColor !== null) crowd.instanceColor.needsUpdate = true
    ls.meshes.push(crowd)
    world.scene.add(crowd)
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
      ls.bandCount = 0
      for (let i = 0; i < ls.headRuns.length; i++) ls.headRuns[i] = undefined
      for (let i = 0; i < ls.midRuns.length; i++) ls.midRuns[i] = undefined
    }
    const next: TrainInfo[] = []
    // Stations where a train is dwelling right now: the platform crowd gathers there.
    const dwellStations = new Set<string>()
    for (const run of runs) {
      const ls = lines.find(l => l.line.id === run.lineId)
      if (ls === undefined) continue
      const pos = positionAt(timetable, run, nowMs)
      if (pos.status === 'none') continue
      if (pos.doorOpen > 0.15 && pos.atStationId !== undefined) dwellStations.add(ls.line.id + ':' + pos.atStationId)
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
        if (ls.bandMesh !== null && ls.bandCount < ls.bandCapacity) {
          ls.bandMesh.setMatrixAt(ls.bandCount, tmpMatrix)
          ls.bandCount++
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
    const cam = world.camera.position
    const daylight = daylightAt(nowMs)
    const night = daylight < 0.5
    const lit = 1 - daylight
    for (const ls of lines) {
      // Window panes fade from dark glass by day to warm amber at night: at full
      // amber in daylight they read as beige slabs stuck to the car sides.
      if (ls.glowMat !== null) ls.glowMat.color.copy(PANE_DAY).lerp(PANE_NIGHT, lit)
      if (ls.bandMat !== null) ls.bandMat.color.copy(PANE_DAY).lerp(PANE_NIGHT, lit)
      // The deck edge strip eases from a tinted line colour by day toward warm
      // concrete at night, so the viaduct edge never reads as a neon ribbon.
      if (ls.stripMat !== null) ls.stripMat.color.copy(ls.color).lerp(new THREE.Color('#d5ccbb'), 0.55 + 0.35 * (1 - daylight))
      if (ls.headMesh !== null) { ls.headMesh.count = ls.headCount; ls.headMesh.instanceMatrix.needsUpdate = true }
      if (ls.midMesh !== null) { ls.midMesh.count = ls.midCount; ls.midMesh.instanceMatrix.needsUpdate = true }
      if (ls.doorPosMesh !== null) { ls.doorPosMesh.count = ls.doorPosCount; ls.doorPosMesh.instanceMatrix.needsUpdate = true }
      if (ls.doorNegMesh !== null) { ls.doorNegMesh.count = ls.doorNegCount; ls.doorNegMesh.instanceMatrix.needsUpdate = true }
      if (ls.lightMesh !== null) { ls.lightMesh.count = ls.lightCount; ls.lightMesh.instanceMatrix.needsUpdate = true }
      if (ls.glowMesh !== null) { ls.glowMesh.count = ls.glowCount; ls.glowMesh.instanceMatrix.needsUpdate = true }
      if (ls.midGlowMesh !== null) { ls.midGlowMesh.count = ls.midGlowCount; ls.midGlowMesh.instanceMatrix.needsUpdate = true }
      if (ls.bandMesh !== null) { ls.bandMesh.count = ls.bandCount; ls.bandMesh.instanceMatrix.needsUpdate = true }
      if (ls.lightsMesh !== null) ls.lightsMesh.visible = night
      if (ls.deckLightsMesh !== null) ls.deckLightsMesh.visible = night
      if (ls.entranceMesh !== null) ls.entranceMesh.visible = night
      if (ls.entrancePoolMesh !== null) ls.entrancePoolMesh.visible = night
      if (ls.nameBoardMat !== null) ls.nameBoardMat.emissiveIntensity = night ? 0.55 : 0.12
      // At night the plate was a glowing slab that outshone the trains and washed
      // out its own letters; a low emissive keeps it legible, not neon.
      if (ls.roofNameMat !== null) ls.roofNameMat.emissiveIntensity = night ? 0.06 : 0.22
      if (ls.roofNameMesh !== null) {
        // The plate stays on the roof; only its reading direction turns to the camera's side.
        ls.line.stations.forEach((s, i) => {
          placeRoofPlate(ls, s, heightAtKm(ls, s.km), Math.atan2(cam.x - s.x, cam.z - s.z))
          ls.roofNameMesh?.setMatrixAt(i, tmpMatrix)
        })
        ls.roofNameMesh.instanceMatrix.needsUpdate = true
      }
      if (ls.peopleMesh !== null) ls.peopleMesh.visible = ls.line.stations.some(s => Math.hypot(s.x - cam.x, s.z - cam.z) < PEOPLE_RADIUS)
      // Platform people are live: they pace along the platform, and when a train
      // dwells at their station they drift toward the platform edge to board.
      if (ls.peopleMesh !== null && ls.peopleMesh.visible && ls.peopleWalk.length > 0) {
        const tSec = nowMs / 1000
        const dtPeople = lastPeopleSec < 0 ? 0.016 : Math.min(0.5, tSec - lastPeopleSec)
        ls.peopleWalk.forEach((p, pi) => {
          const s = ls.line.stations[p.station]
          const tp = pointAtExtended(ls.poly, s.km * 1000)
          const h = heightAtKm(ls, s.km)
          const dwelling = dwellStations.has(ls.line.id + ':' + s.id)
          const tAlong = dwelling ? p.baseAlong * 0.3 : p.baseAlong + Math.sin(tSec * p.speed + p.phase) * 4
          const tLateral = dwelling ? p.side * 2.9 : p.baseLateral
          const k = Math.min(1, dtPeople * 1.4)
          p.along += (tAlong - p.along) * k
          p.lateral += (tLateral - p.lateral) * k
          tmpMatrix.compose(
            tmpVec.set(s.x + tp.tz * p.lateral + tp.tx * p.along, h + PLATFORM_RISE, s.z - tp.tx * p.lateral + tp.tz * p.along),
            tmpQuat.setFromEuler(tmpEuler.set(0, Math.atan2(tp.tx, tp.tz), 0)),
            tmpScale,
          )
          ls.peopleMesh?.setMatrixAt(pi, tmpMatrix)
        })
        ls.peopleMesh.instanceMatrix.needsUpdate = true
      }
    }
    lastPeopleSec = nowMs / 1000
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
      buildBenches(ls)
      buildEntrances(ls)
      buildEntranceLights(ls)
      buildSignals(ls)
      buildStreetLife(ls)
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
      buildStreetLife(ls)
    }
    update(world.clock.now())
  })

  return {
    stations: () => stations,
    trains: () => currentTrains,
    update,
    roadside: (near: { x: number; z: number }) => traffic.roadside(near),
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