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
import { activeRuns, HEADWAY_MIN, loadAt, positionAt, type LineTimetable, type MetroData, type Timetable } from './timetable'
import { loadModel, model } from './models'
import { createTraffic, daylightAt } from './traffic'

/** One car plus its gangway gap: three of them make a train. */
export const CAR_STEP = 13.5
/** Deck segments are placed every this many metres, divided evenly along the line. */
const DECK_TARGET = 30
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

interface LineScene {
  line: LineTimetable
  poly: Polyline
  color: THREE.Color
  height: number
  meshes: THREE.Object3D[]
  headMesh: THREE.InstancedMesh | null
  midMesh: THREE.InstancedMesh | null
  doorPosMesh: THREE.InstancedMesh | null
  doorNegMesh: THREE.InstancedMesh | null
  lightMesh: THREE.InstancedMesh | null
  signMesh: THREE.InstancedMesh | null
  lightsMesh: THREE.Mesh | null
  headCapacity: number
  midCapacity: number
  doorCapacity: number
  lightCapacity: number
  headCount: number
  midCount: number
  doorPosCount: number
  doorNegCount: number
  lightCount: number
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
  if (mesh.name.startsWith('stripe') && stripe !== null) return stripe
  return mat.color !== undefined ? mat.color : new THREE.Color('#cccccc')
}

/** Splits a car glTF into static, door-panel, and headlight geometry groups. */
function carveCar(root: THREE.Object3D, stripe: THREE.Color): {
  staticParts: THREE.BufferGeometry[]
  doorPosParts: THREE.BufferGeometry[]
  doorNegParts: THREE.BufferGeometry[]
  lightParts: THREE.BufferGeometry[]
} {
  root.updateMatrixWorld(true)
  const out = { staticParts: [] as THREE.BufferGeometry[], doorPosParts: [] as THREE.BufferGeometry[], doorNegParts: [] as THREE.BufferGeometry[], lightParts: [] as THREE.BufferGeometry[] }
  root.traverse(obj => {
    const mesh = obj as THREE.Mesh
    if (mesh.isMesh !== true) return
    const color = meshColor(mesh, stripe)
    const geo = bakePart(mesh, color)
    if (mesh.name.startsWith('headlight')) out.lightParts.push(geo)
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

/** Builds one deck segment with its pier, or a plain at-grade track slab. */
function addTrackPiece(ls: LineScene, geos: THREE.BufferGeometry[], midMetres: number, segLen: number): void {
  const tp = pointAtExtended(ls.poly, midMetres)
  const h = heightAtKm(ls, midMetres / 1000)
  const yaw = Math.atan2(tp.tx, tp.tz)
  if (h > 1.2) {
    const template = model('pier-deck')
    if (template === undefined) return
    const inst = template.clone(true)
    inst.position.set(tp.x, h, tp.z)
    inst.rotation.y = yaw
    // Stretch the pier so its base meets the ground: the pier spans 12 m locally.
    const pier = inst.getObjectByName('pier')
    if (pier !== null && pier !== undefined) pier.scale.y = Math.max(0.05, (h - 1.4) / 12)
    inst.updateMatrixWorld(true)
    inst.traverse(obj => {
      const mesh = obj as THREE.Mesh
      if (mesh.isMesh) geos.push(bakePart(mesh, meshColor(mesh, null)))
    })
    return
  }
  // At-grade: a concrete slab with two rails, top at the track height.
  const slab = new THREE.BoxGeometry(8.6, 1.0, segLen)
  slab.rotateY(yaw)
  slab.translate(tp.x, h - 0.5, tp.z)
  geos.push(colorize(slab, new THREE.Color('#b9b6ad')))
  for (const side of [-0.75, 0.75]) {
    const rail = new THREE.BoxGeometry(0.14, 0.16, segLen)
    rail.rotateY(yaw)
    rail.translate(tp.x + tp.tz * side, h + 0.10, tp.z - tp.tx * side)
    geos.push(colorize(rail, new THREE.Color('#8f979e')))
  }
}

export function createTransitScene(world: World, data: MetroData, timetable: Timetable): TransitScene {
  const traffic = createTraffic(world.scene)
  const lines: LineScene[] = timetable.lines.map((lt, index) => {
    const source = data.lines.find(d => d.id === lt.id) ?? data.lines[index]
    const poly = buildPolyline((source?.points ?? []).map(p => ({ x: p[0], z: p[1] })))
    return {
      line: lt,
      poly,
      color: new THREE.Color(lt.color),
      height: ELEVATED_HEIGHT[index] ?? 10.5 + 4 * index,
      meshes: [],
      headMesh: null, midMesh: null, doorPosMesh: null, doorNegMesh: null, lightMesh: null, signMesh: null, lightsMesh: null,
      headCapacity: 0, midCapacity: 0, doorCapacity: 0, lightCapacity: 0,
      headCount: 0, midCount: 0, doorPosCount: 0, doorNegCount: 0, lightCount: 0,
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
    // Stations: platform offset to one side of the track, top above the rails.
    const stationTemplate = model('station-elevated')
    if (stationTemplate !== undefined) {
      for (const s of ls.line.stations) {
        const tp = pointAtExtended(ls.poly, s.km * 1000)
        const h = heightAtKm(ls, s.km)
        const st = stationTemplate.clone(true)
        st.position.set(s.x + tp.tz * 6.1, h + PLATFORM_RISE, s.z - tp.tx * 6.1)
        st.rotation.y = Math.atan2(tp.tx, tp.tz)
        st.updateMatrixWorld(true)
        st.traverse(obj => {
          const mesh = obj as THREE.Mesh
          if (mesh.isMesh) geos.push(bakePart(mesh, meshColor(mesh, ls.color)))
        })
      }
    }
    const merged = mergeGeometries(geos, false)
    if (merged === null) return
    const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05 }))
    mesh.castShadow = true
    mesh.receiveShadow = true
    ls.meshes.push(mesh)
    world.scene.add(mesh)
    buildStationLights(ls)
  }

  /** Warm glow under each station canopy and along both platform edges, lit at night. */
  function buildStationLights(ls: LineScene): void {
    const geos: THREE.BufferGeometry[] = []
    for (const s of ls.line.stations) {
      const tp = pointAtExtended(ls.poly, s.km * 1000)
      const h = heightAtKm(ls, s.km)
      const px = s.x + tp.tz * 6.1
      const pz = s.z - tp.tx * 6.1
      const yaw = Math.atan2(tp.tx, tp.tz)
      geos.push(lightBox(3.0, 0.12, 10, px, h + PLATFORM_RISE + 2.4, pz, yaw))
      geos.push(lightBox(0.16, 0.12, 10, px + tp.tz * 1.3, h + PLATFORM_RISE + 0.1, pz - tp.tx * 1.3, yaw))
      geos.push(lightBox(0.16, 0.12, 10, px - tp.tz * 1.3, h + PLATFORM_RISE + 0.1, pz + tp.tx * 1.3, yaw))
    }
    const lightsGeo = mergeGeometries(geos, false)
    if (lightsGeo === null) return
    ls.lightsMesh = new THREE.Mesh(lightsGeo, new THREE.MeshBasicMaterial({ color: '#ffd9a0' }))
    ls.lightsMesh.name = 'station-lights'
    ls.meshes.push(ls.lightsMesh)
    world.scene.add(ls.lightsMesh)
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
    if (head === undefined || mid === undefined) return
    const headCarve = carveCar(head, ls.color)
    const midCarve = carveCar(mid, ls.color)
    const headGeo = mergeGeometries(headCarve.staticParts, false)
    const midGeo = mergeGeometries(midCarve.staticParts, false)
    const doorPosGeo = headCarve.doorPosParts.length > 0 ? mergeGeometries([...headCarve.doorPosParts, ...midCarve.doorPosParts], false) : null
    const doorNegGeo = headCarve.doorNegParts.length > 0 ? mergeGeometries([...headCarve.doorNegParts, ...midCarve.doorNegParts], false) : null
    const lightGeo = mergeGeometries(headCarve.lightParts, false)
    if (headGeo === null || midGeo === null || lightGeo === null) return
    // Room for every train the headway can put on the line at once, plus margin.
    ls.headCapacity = 2 * (2 * Math.ceil(ls.line.runSeconds / (HEADWAY_MIN * 60)) + 2)
    ls.midCapacity = ls.headCapacity / 2
    ls.doorCapacity = ls.headCapacity
    ls.lightCapacity = ls.headCapacity
    const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.15 })
    const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true })
    ls.headMesh = new THREE.InstancedMesh(headGeo, bodyMat, ls.headCapacity)
    ls.midMesh = new THREE.InstancedMesh(midGeo, bodyMat, ls.midCapacity)
    ls.lightMesh = new THREE.InstancedMesh(lightGeo, lightMat, ls.lightCapacity)
    if (doorPosGeo !== null) ls.doorPosMesh = new THREE.InstancedMesh(doorPosGeo, bodyMat, ls.doorCapacity)
    if (doorNegGeo !== null) ls.doorNegMesh = new THREE.InstancedMesh(doorNegGeo, bodyMat, ls.doorCapacity)
    for (const m of [ls.headMesh, ls.midMesh, ls.doorPosMesh, ls.doorNegMesh, ls.lightMesh]) {
      if (m === null) continue
      m.castShadow = true
      m.frustumCulled = false
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      ls.meshes.push(m)
      world.scene.add(m)
    }
  }

  function buildSigns(ls: LineScene): void {
    const signGeo = new THREE.BoxGeometry(2.6, 1.5, 0.25)
    const signMat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness:0.2 })
    ls.signMesh = new THREE.InstancedMesh(signGeo, signMat, ls.line.stations.length)
    ls.signMesh.castShadow = true
    ls.signMesh.frustumCulled = false
    ls.signStations = ls.line.stations.map(s => ({ id: s.id, line: ls.line.id, name: s.name, nameMr: s.nameMr, km: s.km, at: { x: s.x, z: s.z } }))
    ls.line.stations.forEach((s, i) => {
      const tp = pointAtExtended(ls.poly, s.km * 1000)
      const h = heightAtKm(ls, s.km)
      tmpMatrix.compose(
        tmpVec.set(s.x + tp.tz * 6.1 + tp.tx * 23.5, h + PLATFORM_RISE + 0.8, s.z - tp.tx * 6.1 + tp.tz * 23.5),
        tmpQuat.setFromEuler(tmpEuler.set(0, Math.atan2(tp.tx, tp.tz), 0)),
        tmpScale,
      )
      ls.signMesh?.setMatrixAt(i, tmpMatrix)
      ls.signMesh?.setColorAt(i, ls.color)
    })
    if (ls.signMesh.instanceColor !== null) ls.signMesh.instanceColor.needsUpdate = true
    ls.meshes.push(ls.signMesh)
    world.scene.add(ls.signMesh)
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
        if (ls.lightMesh !== null && ls.lightCount < ls.lightCapacity) {
          ls.lightMesh.setMatrixAt(ls.lightCount, tmpMatrix)
          ls.lightCount++
        }
        if (i === 0) {
          object.position.set(tp.x, h + RAIL_RISE, tp.z)
          object.rotation.set(0, yaw, 0)
          object.updateMatrixWorld()
        }
      }
      next.push(info)
    }
    for (const ls of lines) {
      if (ls.headMesh !== null) { ls.headMesh.count = ls.headCount; ls.headMesh.instanceMatrix.needsUpdate = true }
      if (ls.midMesh !== null) { ls.midMesh.count = ls.midCount; ls.midMesh.instanceMatrix.needsUpdate = true }
      if (ls.doorPosMesh !== null) { ls.doorPosMesh.count = ls.doorPosCount; ls.doorPosMesh.instanceMatrix.needsUpdate = true }
      if (ls.doorNegMesh !== null) { ls.doorNegMesh.count = ls.doorNegCount; ls.doorNegMesh.instanceMatrix.needsUpdate = true }
      if (ls.lightMesh !== null) { ls.lightMesh.count = ls.lightCount; ls.lightMesh.instanceMatrix.needsUpdate = true }
      if (ls.lightsMesh !== null) ls.lightsMesh.visible = daylightAt(nowMs) < 0.5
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
        if (hit === ls.signMesh) {
          const s = ls.signStations[instance]
          if (s !== undefined) {
            return { kind: 'station', id: s.id, title: `${s.name} (${s.nameMr})`, lines: [s.line], at }
          }
        }
      }
      return undefined
    })
  }

  const ready = Promise.all([
    Promise.all(['metro-car-head', 'metro-car-middle', 'station-elevated', 'pier-deck'].map(name => loadModel(name))),
    traffic.ready,
  ]).then(() => {
      for (const ls of lines) {
        buildStatic(ls)
        buildTrains(ls)
        buildSigns(ls)
      }
      registerPickers()
      built = true
      update(world.clock.now())
    })

  return {
    stations: () => stations,
    trains: () => currentTrains,
    update,
    ready,
    dispose() {
      for (const ls of lines) {
        for (const m of ls.meshes) {
          m.removeFromParent()
          const mesh = m as THREE.Mesh
          if (mesh.geometry !== undefined) mesh.geometry.dispose()
          const mat = mesh.material
          if (Array.isArray(mat)) for (const mm of mat) mm.dispose()
          else if (mat !== undefined) mat.dispose()
        }
        ls.meshes = []
      }
      for (const obj of trainObjects.values()) obj.removeFromParent()
      trainObjects.clear()
      traffic.dispose()
    },
  }
}