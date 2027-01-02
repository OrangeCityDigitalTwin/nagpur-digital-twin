/** createWorld: renderer, sky, lights, tiles, lamps, weather, camera rig, picking, quality and the frame loop. */
import * as THREE from 'three'
import type { Layer, LoadProgress, Picked, PlaceHit, Quality, Spot, ViewMode, Weather, World } from '../contract'
import { fetchJson } from '../net'
import { BaseLayer } from './base'
import type { BaseData } from './base'
import { CameraRig } from './cameras'
import { Lamps } from './lamps'
import { loadModel } from '../transit/models'
import { QualityGate } from './quality'
import { SkyDome, paletteFor, solar, sunVector } from './sky'
import { TileManager } from './tiles'
import type { TileEntry } from './tiles'
import { disposeTreeKit } from './trees'
import { applyOvercast, WeatherFx } from './weather'
import { mergeDuplicateNames, parseLabels, placeLabels } from './labels'
import type { LabelRow, LabelsFile } from './labels'

interface IndexData {
  origin: { lat: number; lon: number }
  kinds: string[]
  tiles: Record<string, [number, number, number]>
}

interface PlacesData {
  landmarks: [string, string, number, number, string][]
  places?: [string, string, number, number, string][]
  buildings?: [string, number, number, number, number][]
}

interface MetroFile {
  lines: { stations: { name: string; x: number; z: number }[] }[]
}

const KIND_LABELS = ['House', 'Flats', 'Commercial', 'Civic', 'Industrial', 'Religious', 'Station', 'Roof']

// Landmarks with a Blender model: places.json name -> model file. The plain tile
// box at their spot is collapsed so the model replaces it.
const LANDMARK_MODELS: [string, string][] = [
  ['Zero Mile Stone', 'zero-mile-stone'],
  ['Deekshabhoomi', 'deekshabhoomi'],
  ['Vidhan Bhavan', 'vidhan-bhavan'],
  ['DRM Central Railway', 'nagpur-junction'],
  ['Sitabuldi Fort', 'sitabuldi-fort'],
]
const LANDMARK_HIDE_RADIUS = 40

export function createWorld(canvas: HTMLCanvasElement): World {
  const params = new URLSearchParams(window.location.search)
  const forced = params.get('q')
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: forced !== 'low' })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12

  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog('#e7eef3', 1200, 7600)
  const camera = new THREE.PerspectiveCamera(55, 1, 0.5, 20000)

  // Lights
  const sun = new THREE.DirectionalLight('#fff3da', 2.4)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.near = 20
  sun.shadow.camera.far = 2400
  sun.shadow.camera.left = -260
  sun.shadow.camera.right = 260
  sun.shadow.camera.top = 260
  sun.shadow.camera.bottom = -260
  sun.shadow.bias = -0.0002
  // normalBias pushes the shadow lookup along the surface normal: this is what removes
  // the dotted self-shadow pattern (shadow acne) on sunlit walls and roofs. The shadow
  // map texel is ~0.25 m (520 m / 2048), so ~1 m of bias is 4 texels — enough to
  // cover slope error without detaching contact shadows.
  sun.shadow.normalBias = 1.0
  // Softer shadow edges (radius applies with PCFShadowMap): morning light reads gentle.
  sun.shadow.radius = 3.5
  scene.add(sun, sun.target)
  const hemi = new THREE.HemisphereLight('#b9d2e6', '#8d927c', 0.75)
  const ambient = new THREE.AmbientLight('#f2e9d8', 0.32)
  scene.add(hemi, ambient)

  const sky = new SkyDome()
  scene.add(sky.mesh)

  const weather = new WeatherFx()
  scene.add(weather.object)

  let resolveReady!: () => void
  let readyDone = false
  const ready = new Promise<void>((res) => { resolveReady = res })
  const markReady = (): void => { if (!readyDone) { readyDone = true; resolveReady() } }

  let lat = 21.14178
  let lon = 79.08231
  let kinds = KIND_LABELS
  let base: BaseLayer | null = null
  let lamps: Lamps | null = null
  let labels: { show(on: boolean): void; remove(): void } | null = null
  let labelRows: LabelRow[] = []
  let stationSpots: Spot[] = []
  const landmarkGroup = new THREE.Group()
  landmarkGroup.name = 'landmark-models'
  scene.add(landmarkGroup)
  const landmarkSpots: { x: number; z: number }[] = []
  const pendingModels: { spot: { x: number; z: number }; file: string; tried: boolean }[] = []
  const layerOn: Record<Layer, boolean> = {
    buildings: true, roads: true, metro: true, water: true, parks: true, trees: true, traffic: true, people: true, labels: true,
  }

  const tiles = new TileManager(new URL('data/', document.baseURI).href, [], [], [])

  const rig = new CameraRig(camera, canvas, scene)
  scene.add(camera)

  // Clock: simulated time offset from real time. ?t=18.5 sets the starting hour of the day.
  // Until the visitor chooses a time, the opening view uses bright morning light.
  let simOffset = 0
  let simSpeed = 1
  let timeChosen = false
  const tParam = Number.parseFloat(params.get('t') ?? '')
  if (!Number.isNaN(tParam)) {
    // ?t=X sets the Nagpur hour of day (IST, UTC+5:30) to X, independent of the browser timezone.
    const now0 = new Date()
    const midnightUtc = Date.UTC(now0.getUTCFullYear(), now0.getUTCMonth(), now0.getUTCDate())
    simOffset = midnightUtc + (tParam - 5.5) * 3600000 - Date.now()
    timeChosen = true
  }
  if (!timeChosen) {
    // 08:28:40 in Nagpur: bright morning light, and by the open timetable an Aqua Line train
    // reaches Sitabuldi at 08:29, in the middle of the opening view.
    const now0 = new Date()
    simOffset = Date.UTC(now0.getUTCFullYear(), now0.getUTCMonth(), now0.getUTCDate()) + 3 * 3600000 - 80000 - Date.now()
  }
  const clock: World['clock'] = {
    now: () => Date.now() + simOffset,
    set: (ms: number) => { timeChosen = true; simOffset = ms - Date.now() },
    get speed() { return simSpeed },
    set speed(v: number) { simSpeed = v },
    live: () => { timeChosen = true; simSpeed = 1; simOffset = 0 },
  }

  const frameFns = new Set<(dt: number, simNow: number) => void>()

  const resize = (): void => {
    const w = canvas.clientWidth || window.innerWidth
    const h = canvas.clientHeight || window.innerHeight
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
  }
  window.addEventListener('resize', resize)
  resize()
  tiles.update(camera.position)

  // Quality
  const quality = new QualityGate(forced === 'low' ? 'low' : 'auto')
  const applyQuality = (q: Quality): void => {
    const dpr = window.devicePixelRatio || 1
    const ratio = q === 'low' ? Math.min(dpr, 1) : q === 'medium' ? Math.min(dpr, 1.5) : Math.min(dpr, 2)
    renderer.setPixelRatio(ratio)
    sun.castShadow = q !== 'low'
    const size = q === 'high' ? 2048 : 1024
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null }
    sun.shadow.mapSize.set(size, size)
    tiles.setRadius(q === 'low' ? 1400 : q === 'medium' ? 2200 : 3200)
    tiles.update(camera.position)
    resize()
  }
  quality.onChange = applyQuality
  if (forced === 'low') quality.set('low')

  // Picking
  const pickFns: ((hit: THREE.Object3D, instance: number | undefined, at: Spot) => Picked | undefined)[] = []
  const pickListeners: ((p: Picked | undefined) => void)[] = []
  const raycaster = new THREE.Raycaster()
  let downX = 0, downY = 0
  let landmarkData: [string, string, number, number, string][] = []

  const pickAt = (clientX: number, clientY: number): void => {
    const rect = canvas.getBoundingClientRect()
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
    raycaster.setFromCamera(ndc, camera)
    const objects: THREE.Object3D[] = []
    for (const entry of tiles.entriesList()) {
      objects.push(entry.buildings, entry.roads)
    }
    const hits = raycaster.intersectObjects(objects, false)
    // Landmark picking by math: a ray-sphere test, so no hidden marker mesh is drawn.
    let lmPick: Picked | undefined
    let lmDist = Infinity
    const lmSphere = new THREE.Sphere()
    const lmPoint = new THREE.Vector3()
    for (let i = 0; i < landmarkData.length; i++) {
      const lm = landmarkData[i]
      lmSphere.center.set(lm[2], 8, lm[3])
      lmSphere.radius = 9
      if (raycaster.ray.intersectSphere(lmSphere, lmPoint)) {
        const d = lmPoint.distanceTo(raycaster.ray.origin)
        if (d < lmDist) {
          lmDist = d
          lmPick = { kind: 'landmark', id: `landmark:${i}`, title: lm[0], lines: [lm[4], lm[1] || ''], at: { x: lm[2], z: lm[3] } }
        }
      }
    }
    for (const hit of hits) {
      let picked: Picked | undefined
      const entry = hit.object.userData.tile as TileEntry | undefined
      if (entry && hit.faceIndex != null && (hit.object === entry.buildings || hit.object === entry.roads)) {
        const ids = hit.object === entry.buildings ? entry.buildingTriIds : entry.roadTriIds
        const idx = ids[hit.faceIndex]
        if (hit.object === entry.buildings && idx < entry.buildingMetas.length) {
          const meta = entry.buildingMetas[idx]
          picked = {
            kind: 'building',
            id: `${entry.key}:${idx}`,
            title: `${kinds[meta.kind] ?? KIND_LABELS[meta.kind] ?? 'Building'}${meta.simulated ? ' (simulated)' : ''}`,
            lines: [`${Math.round(meta.h)} m high`, meta.known ? 'Real footprint from the map' : 'Simulated house, not on the map'],
            at: { x: meta.x, z: meta.z },
          }
        } else if (hit.object === entry.roads && idx < entry.roadMetas.length) {
          const road = entry.roadMetas[idx]
          picked = {
            kind: 'road',
            id: `${entry.key}:${idx}`,
            title: road.name || 'Road',
            lines: [`${Math.round(road.width)} m wide`],
            at: { x: hit.point.x, z: hit.point.z },
          }
        }
      }
      for (const fn of pickFns) {
        const r = fn(hit.object, hit.instanceId, { x: hit.point.x, z: hit.point.z })
        if (r) { picked = r; break }
      }
      if (picked) {
        if (lmPick && lmDist < hit.distance) { for (const fn of pickListeners) fn(lmPick); return }
        for (const fn of pickListeners) fn(picked); return
      }
    }
    if (lmPick) { for (const fn of pickListeners) fn(lmPick); return }
    for (const fn of pickListeners) fn(undefined)
  }

  canvas.addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY })
  canvas.addEventListener('pointerup', (e) => {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) < 6) pickAt(e.clientX, e.clientY)
  })

  // Load data and build the static layers. Every file loads on its own: two tries,
  // then it is left out with a small note. One broken file never stops the page.
  const dataBase = new URL('data/', document.baseURI).href
  const missingFiles: string[] = []
  let progressFn: ((p: LoadProgress | null) => void) | undefined = undefined
  let placeList: [string, string, number, number, string][] = []
  const noteMissing = (text: string): void => {
    if (!missingFiles.includes(text)) missingFiles.push(text)
    emitProgress()
  }
  function emitProgress(): void {
    if (!progressFn) return
    // Count only tiles the loader can actually reach (same distance rule as the queue), plus
    // files that already failed — otherwise the pill can never complete and never disappears.
    const loaded = tiles.entriesList().length + tiles.missingCount()
    const total = Math.max(loaded, tiles.wantedCount(camera.position))
    progressFn({ loaded, total, label: `Houses near ${nearestAreaName()}, ${loaded} of ${total}`, missing: [...missingFiles] })
  }
  function nearestAreaName(): string {
    let best = 'Sitabuldi'
    let bestDist = Infinity
    for (const p of placeList) {
      const d = Math.hypot(p[2] - camera.position.x, p[3] - camera.position.z)
      if (d < bestDist) { bestDist = d; best = p[0] }
    }
    return best
  }
  async function getJson<T>(name: string): Promise<T | null> {
    const data = await fetchJson<T>(dataBase + name)
    if (data === null) noteMissing(`${name} could not be loaded`)
    return data
  }

  const emptyBase: BaseData = { water: [], park: [], forest: [], river: [], rail: [], runway: [], apron: [], major: [] }

  const loadData = async (): Promise<void> => {
    const [index, places, names, baseData, labelsFile, metroFile] = await Promise.all([
      getJson<IndexData>('index.json'),
      getJson<PlacesData>('places.json'),
      getJson<string[]>('names.json'),
      getJson<BaseData>('base.json'),
      getJson<LabelsFile>('labels.json'),
      getJson<MetroFile>('metro.json'),
    ])
    if (index) { lat = index.origin.lat; lon = index.origin.lon; kinds = index.kinds }
    placeList = places?.places ?? []
    base = new BaseLayer(baseData ?? emptyBase, names ?? [])
    scene.add(base.group)
    lamps = new Lamps((baseData?.major ?? []).map((rec) => ({ cls: rec[0], width: rec[1] / 10, pts: decodeRoad(rec).pts })))
    scene.add(lamps.group)
    ;(window as unknown as Record<string, unknown>).__city = {
      scene, camera,
      stats: () => ({ fps: quality.fpsNow, triangles: renderer.info.render.triangles, calls: renderer.info.render.calls, buildings: tiles.buildingCount, tiles: tiles.entriesList().length }),
      breakdown: () => {
        const out: Record<string, { tris: number; calls: number }> = {}
        scene.traverse((o) => {
          if ((o as THREE.Sprite).isSprite) {
            const e = out['sprites'] ?? (out['sprites'] = { tris: 0, calls: 0 })
            e.calls += 1
            return
          }
          const m = o as THREE.Mesh
          if (!(m as THREE.Mesh).isMesh || !m.visible || !m.geometry) return
          const g = m.geometry as THREE.BufferGeometry
          const tris = ((g.index ? g.index.count : (g.getAttribute('position')?.count ?? 0)) / 3) * (m instanceof THREE.InstancedMesh ? m.count : 1)
          const key = m.name || (m.parent && m.parent.name) || 'unnamed'
          const e = out[key] ?? (out[key] = { tris: 0, calls: 0 })
          e.tris += tris
          e.calls += 1
        })
        return out
      },
      tree: () => {
        const out: { path: string; tris: number; calls: number; inst: number }[] = []
        const walk = (o: THREE.Object3D, path: string): void => {
          const m = o as THREE.Mesh
          if (m.isMesh && m.visible) {
            const g = m.geometry as THREE.BufferGeometry
            const per = (g.index ? g.index.count : (g.getAttribute('position')?.count ?? 0)) / 3
            const inst = m instanceof THREE.InstancedMesh ? m.count : 1
            out.push({ path, tris: per * inst, calls: 1, inst })
          }
          for (const c of o.children) walk(c, `${path}/${c.name || c.type}`)
        }
        for (const c of scene.children) walk(c, c.name || c.type)
        return out
      },
      probe: () => {
        const out: { name: string; calls: number; tris: number }[] = []
        const children = [...scene.children]
        const saved = children.map((c) => c.visible)
        const names = children.map((c, i) => `${i}:${c.name || c.type}`)
        for (let i = 0; i < children.length; i++) {
          for (let j = 0; j < children.length; j++) children[j].visible = j === i ? saved[j] : false
          renderer.render(scene, camera)
          out.push({ name: names[i], calls: renderer.info.render.calls, tris: renderer.info.render.triangles })
        }
        for (let j = 0; j < children.length; j++) children[j].visible = saved[j]
        renderer.render(scene, camera)
        return out
      },
      kids: (idx?: number) => {
        const out: { i: number; name: string; type: string; tris: number; meshes: number; visible: boolean; parts?: { name: string; tris: number; mat: string; shadow: string }[] }[] = []
        scene.children.forEach((c, i) => {
          let tris = 0
          let meshes = 0
          const parts: { name: string; tris: number; mat: string; shadow: string }[] = []
          c.traverse((o) => {
            const m = o as THREE.Mesh
            if (!m.isMesh || !m.visible || !m.geometry) return
            meshes += 1
            const g = m.geometry as THREE.BufferGeometry
            const t = ((g.index ? g.index.count : (g.getAttribute('position')?.count ?? 0)) / 3) * (m instanceof THREE.InstancedMesh ? m.count : 1)
            tris += t
            const mat = (m.material as THREE.Material) ?? undefined
            parts.push({ name: m.name || m.parent?.name || m.type, tris: t, mat: mat ? mat.type : '?', shadow: m.castShadow ? 'cast' : '' })
          })
          const row = { i, name: c.name || c.type, type: c.type, tris, meshes, visible: c.visible }
          if (idx === undefined || idx === i) out.push({ ...row, parts })
          else out.push(row)
        })
        return out
      },
      pick: (px: number, py: number) => {
        const rect = canvas.getBoundingClientRect()
        const rc = new THREE.Raycaster()
        rc.setFromCamera(new THREE.Vector2((px / rect.width) * 2 - 1, -(py / rect.height) * 2 + 1), camera)
        return rc.intersectObjects(scene.children, true).slice(0, 4).map((h) => {
          const o = h.object as THREE.Mesh
          const mat = o.material as THREE.Material & { emissive?: THREE.Color; color?: THREE.Color }
          return {
            name: o.name || o.parent?.name || o.type,
            mat: mat?.type,
            color: mat && 'color' in mat && mat.color ? mat.color.getHexString() : '',
            emissive: mat && 'emissive' in mat && mat.emissive ? mat.emissive.getHexString() : '',
          }
        })
      },
      instanceCounts: () => {
        const out: Record<string, { count: number; tris: number }> = {}
        scene.traverse((o) => {
          const m = o as THREE.InstancedMesh
          if (!m.isInstancedMesh || !m.visible) return
          const g = m.geometry as THREE.BufferGeometry
          const tris = ((g.index ? g.index.count : (g.getAttribute('position')?.count ?? 0)) / 3)
          const key = m.name || m.parent?.name || 'unnamed'
          out[key] = { count: m.count, tris }
        })
        return out
      },
      lamps: () => lamps?.info() ?? null,
      points: () => renderer.info.render.points,
      perf: () => ({ firstFrameMs, firstTileMs }),
      state: () => ({
        night: palette.night, golden: palette.golden,
        sunIntensity: palette.sunIntensity, hemiIntensity: palette.hemiIntensity, ambient: palette.ambient,
        exposure: renderer.toneMappingExposure,
      }),
      fly: (x: number, z: number, opts?: { distance?: number; pitch?: number; heading?: number; seconds?: number }) => rig.flyTo({ x, z }, opts),
      mode: (m: string) => rig.setMode(m as ViewMode),
      proj: (): { inFront: number; inView: number; sample: { x: number; y: number; z: number }[] } => {
        if (!lamps) return { inFront: 0, inView: 0, sample: [] }
        const v = new THREE.Vector3()
        let inFront = 0
        let inView = 0
        const sample: { x: number; y: number; z: number }[] = []
        const rect = canvas.getBoundingClientRect()
        const spots = lamps.spotsList()
        for (let i = 0; i < spots.length; i++) {
          v.set(spots[i].x, 7, spots[i].z)
          const world = v.clone()
          v.project(camera)
          if (v.z < 1 && v.z > -1) {
            inFront++
            const px = (v.x * 0.5 + 0.5) * rect.width
            const py = (-v.y * 0.5 + 0.5) * rect.height
            if (v.x >= -1 && v.x <= 1 && v.y >= -1 && v.y <= 1 && px >= 0 && px <= rect.width && py >= 0 && py <= rect.height) inView++
            if (i < 5) sample.push({ x: Math.round(px), y: Math.round(py), z: Math.round(world.z) })
          }
        }
        return { inFront, inView, sample }
      },
    }
    landmarkData = places?.landmarks ?? []
    // Place the Blender models at their landmark spots, front facing the city centre.
    const findSpot = (name: string): { x: number; z: number } | undefined => {
      const lm = landmarkData.find((l) => l[0] === name)
      if (lm) return { x: lm[2], z: lm[3] }
      const b = (places?.buildings ?? []).find((bb) => bb[0] === name)
      return b ? { x: b[1], z: b[2] } : undefined
    }
    for (const [name, file] of LANDMARK_MODELS) {
      const spot = findSpot(name)
      if (!spot) continue
      landmarkSpots.push(spot)
      // Models load only when the camera comes near, after the houses around them.
      pendingModels.push({ spot, file, tried: false })
    }
    // Name signs come from labels.json: real OSM names with a kind and a rank.
    // Metro stations get their sign from the station UI, so their place pills
    // (and any pill named after them, e.g. "Sitabuldi (Aqua Line)") are left out.
    const metroNames = new Set<string>(
      (metroFile?.lines ?? []).flatMap((l) => l.stations.map((s) => s.name.toLowerCase())),
    )
    labelRows = mergeDuplicateNames(parseLabels(labelsFile)).filter((r) => {
      const base = r.name.split('(')[0].trim().toLowerCase()
      return !metroNames.has(base) && !metroNames.has(r.name.toLowerCase())
    })
    stationSpots = (metroFile?.lines ?? []).flatMap((l) => l.stations.map((s) => ({ x: s.x, z: s.z })))
    applyLayers()
    // Tour stops: landmarks spread across the city.
    const stops = landmarkData.filter((_, i) => i % 24 === 0).slice(0, 12).map((lm) => ({ x: lm[2], z: lm[3] }))
    if (stops.length > 0) rig.tourStops = stops
    tiles.setObstacles(names ?? [], baseData ?? emptyBase)
    tiles.update(camera.position)
    // The first picture is up: sky, ground, water, main roads; controls are usable now.
    markReady()
  }

  let tileCount = 0
  let firstFrameMs = -1
  let firstTileMs = -1
  const worldStart = performance.now()
  /** Collapse the plain tile boxes that sit on a landmark spot, so the model shows. */
  const hideLandmarkBoxes = (entry: TileEntry): void => {
    if (landmarkSpots.length === 0) return
    const hit: number[] = []
    entry.buildingMetas.forEach((meta, bi) => {
      if (landmarkSpots.some((s) => Math.hypot(meta.x - s.x, meta.z - s.z) < LANDMARK_HIDE_RADIUS)) hit.push(bi)
    })
    if (hit.length === 0) return
    const geo = entry.buildings.geometry as THREE.BufferGeometry
    const pos = geo.getAttribute('position') as THREE.BufferAttribute
    const index = geo.getIndex()
    const ids = entry.buildingTriIds
    const arr = pos.array as Float32Array
    for (let f = 0; f < ids.length; f++) {
      if (!hit.includes(ids[f])) continue
      for (let k = 0; k < 3; k++) {
        const v = index ? index.getX(f * 3 + k) : f * 3 + k
        arr[v * 3] = 0
        arr[v * 3 + 1] = -100
        arr[v * 3 + 2] = 0
      }
    }
    pos.needsUpdate = true
    geo.computeBoundingSphere()
  }
  /** Name signs mount only after the first houses have arrived. */
  const mountLabels = (): void => {
    if (labels) return
    labels = placeLabels(
      {
        scene,
        camera,
        onFrame: (fn) => {
          frameFns.add(fn)
          return () => {
            frameFns.delete(fn)
          }
        },
        stationSpots: () => stationSpots,
        viewport: () => ({ w: renderer.domElement.clientWidth || 1280, h: renderer.domElement.clientHeight || 800 }),
      },
      labelRows,
    )
    labels.show(layerOn.labels)
  }
  tiles.onTile = (entry, isReplace) => {
    if (!isReplace) {
      scene.add(entry.group)
      tileCount++
      if (tileCount === 1) {
        firstTileMs = Math.round(performance.now() - worldStart)
        mountLabels()
      }
      if (tileCount >= 1) markReady()
    }
    // Each tile brings street lamps for its residential streets; a replacement swaps them.
    if (lamps) {
      if (isReplace) lamps.removeSpots(entry.key)
      lamps.addSpots(entry.key, entry.lampSpots)
    }
    applyTileLayer(entry)
    hideLandmarkBoxes(entry)
    emitProgress()
  }
  tiles.onTileRemove = (entry) => lamps?.removeSpots(entry.key)
  tiles.onMissing = (note) => noteMissing(note)
  window.setTimeout(markReady, 9000)

  const applyTileLayer = (entry: TileEntry): void => {
    entry.buildings.visible = layerOn.buildings
    entry.roads.visible = layerOn.roads
    entry.trees.visible = layerOn.trees
  }

  const applyLayers = (): void => {
    for (const entry of tiles.entriesList()) applyTileLayer(entry)
    if (base) {
      base.water.visible = layerOn.water
      if (base.rivers) base.rivers.visible = layerOn.water
      base.parks.visible = layerOn.parks
      base.forest.visible = layerOn.parks
      base.treesMesh.visible = layerOn.trees
      base.roads.visible = layerOn.roads
    }
    landmarkGroup.visible = layerOn.buildings
    labels?.show(layerOn.labels)
  }

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let paletteTimer = 999
  let tileTimer = 0
  let progressTimer = 999
  let last = performance.now()
  let palette = paletteFor(Date.now(), lat, lon)
  const sunDir = new THREE.Vector3()
  const focus = new THREE.Vector3()

  renderer.setAnimationLoop(() => {
    const now = performance.now()
    if (firstFrameMs < 0) firstFrameMs = Math.round(now - worldStart)
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    const simNow = clock.now()
    paletteTimer += dt
    if (paletteTimer >= 0.25) {
      paletteTimer = 0
      palette = paletteFor(simNow, lat, lon)
      // Rain also changes the sky and lights, not only the particles: an overcast grey
      // blend keeps the scene from reading as a clear day with dust in the air.
      applyOvercast(palette, weather.overcast)
      const { alt, az } = solar(simNow, lat, lon)
      sunVector(alt, az, sunDir)
      // Wrapped to a day so the shader keeps float32 precision: at ~1.77e9 the ulp is
      // ~128, which would freeze the cloud pattern and star twinkle to a constant.
      sky.update(palette, sunDir, weather.haze, (simNow / 1000) % 86400)
      hemi.color.copy(palette.hemiSky)
      hemi.groundColor.copy(palette.hemiGround)
      hemi.intensity = palette.hemiIntensity
      ambient.intensity = palette.ambient
      sun.color.copy(palette.sun)
      sun.intensity = palette.sunIntensity
      // Exposure lifts with golden hour so dawn and dusk stay bright and warm.
      renderer.toneMappingExposure = 1.12 + palette.golden * 0.2
      const fog = scene.fog as THREE.Fog
      fog.color.copy(palette.fog)
      fog.far = weather.haze > 0 ? 2200 : 7600
      tiles.setNight(palette.night)
      base?.setNight(palette.night)
      lamps?.setNight(palette.night)
      base?.waterMat.setSky(palette.sky, palette.night, (simNow / 1000) % 3600)
    }
    rig.update(dt)
    tiles.grow(dt, reduceMotion.matches)
    focus.copy(rig.mode === 'orbit' ? rig.target : camera.position)
    sun.position.set(focus.x + sunDir.x * 900, Math.max(80, sunDir.y * 900), focus.z + sunDir.z * 900)
    sun.target.position.copy(focus)
    tileTimer += dt
    if (tileTimer >= 0.4) {
      tileTimer = 0
      tiles.update(camera.position)
      // The shadow box is ±260 m around the focus: tiles farther out never show a shadow
      // edge, and skipping their casters keeps the shadow pass small.
      for (const entry of tiles.entriesList()) {
        const near = Math.hypot((entry.col + 0.5) * 1000 - focus.x, (entry.row + 0.5) * 1000 - focus.z) < 1000
        entry.buildings.castShadow = near
        entry.treeTrunk.castShadow = near
        entry.treeCanopy.castShadow = near
      }
      // Far trees are a speck in the fog; only the nearby ones draw their triangles.
      base?.cullTrees(focus, 3000)
    }
    progressTimer += dt
    if (progressTimer >= 0.5) { progressTimer = 0; emitProgress() }
    // Landmark models load only when the camera comes near, after the houses arrived.
    if (tileCount > 0) {
      for (const lm of pendingModels) {
        if (lm.tried) continue
        if (Math.hypot(lm.spot.x - camera.position.x, lm.spot.z - camera.position.z) > 1600) continue
        lm.tried = true
        loadModel(lm.file).then((obj) => {
          obj.position.set(lm.spot.x, 0, lm.spot.z)
          obj.rotation.y = Math.atan2(lm.spot.x, lm.spot.z)
          obj.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true } })
          landmarkGroup.add(obj)
        }).catch(() => noteMissing(`${lm.file} model could not load`))
      }
    }
    weather.update(dt, camera.position)
    quality.tick(dt)
    for (const fn of [...frameFns]) fn(dt, simNow)
    renderer.render(scene, camera)
  })

  void loadData().catch(() => { noteMissing('the city data could not be loaded'); markReady() })

  return {
    scene, camera, renderer,
    onFrame(fn) { frameFns.add(fn); return () => { frameFns.delete(fn) } },
    onProgress(fn) { progressFn = fn; emitProgress() },
    flyTo: (to, opts) => rig.flyTo(to, opts),
    follow: (target, opts) => rig.follow(target, opts),
    setMode: (m: ViewMode) => rig.setMode(m),
    clock,
    setWeather: (w: Weather) => weather.set(w),
    setLayer: (l: Layer, on: boolean) => { layerOn[l] = on; applyLayers() },
    searchPlaces(q: string): PlaceHit[] {
      const query = q.trim().toLowerCase()
      if (!query) return []
      const out: PlaceHit[] = []
      for (const r of labelRows) {
        if (r.name.toLowerCase().includes(query) || r.nameMr.toLowerCase().includes(query)) {
          out.push({ name: r.name, nameMr: r.nameMr, kind: r.kind, at: { x: r.x, z: r.z } })
          if (out.length >= 8) break
        }
      }
      return out
    },
    setQuality: (q: Quality | 'auto') => quality.set(q),
    addPicker: (fn) => { pickFns.push(fn) },
    onPick(fn) { pickListeners.push(fn); return () => { const i = pickListeners.indexOf(fn); if (i >= 0) pickListeners.splice(i, 1) } },
    heightAt: () => 0,
    stats: () => ({
      fps: quality.fpsNow,
      triangles: renderer.info.render.triangles,
      calls: renderer.info.render.calls,
      buildings: tiles.buildingCount,
      tiles: tiles.entriesList().length,
    }),
    ready,
    dispose: () => {
      renderer.setAnimationLoop(null)
      window.removeEventListener('resize', resize)
      rig.dispose()
      tiles.dispose()
      base?.dispose()
      lamps?.dispose()
      weather.dispose()
      labels?.remove()
      disposeTreeKit()
      renderer.dispose()
    },
  }
}

function decodeRoad(rec: number[]): { cls: number; width: number; pts: [number, number][] } {
  const pts: [number, number][] = []
  let x = rec[5] / 10, z = rec[6] / 10
  pts.push([x, z])
  for (let i = 7; i + 1 < rec.length; i += 2) {
    x += rec[i] / 10
    z += rec[i + 1] / 10
    pts.push([x, z])
  }
  return { cls: rec[0], width: rec[1] / 10, pts }
}