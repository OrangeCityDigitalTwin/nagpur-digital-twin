/** createWorld: renderer, sky, lights, tiles, lamps, weather, camera rig, picking, quality and the frame loop. */
import * as THREE from 'three'
import type { Layer, Picked, Quality, Spot, ViewMode, Weather, World } from '../contract'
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
import { WeatherFx } from './weather'

interface IndexData {
  origin: { lat: number; lon: number }
  kinds: string[]
  tiles: Record<string, [number, number, number]>
}

interface PlacesData {
  landmarks: [string, string, number, number, string][]
  buildings?: [string, number, number, number, number][]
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
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12

  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog('#e7eef3', 900, 7000)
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
  sun.shadow.bias = -0.0006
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
  let landmarkMesh: THREE.InstancedMesh | null = null
  const landmarkGroup = new THREE.Group()
  landmarkGroup.name = 'landmark-models'
  scene.add(landmarkGroup)
  const landmarkSpots: { x: number; z: number }[] = []
  const layerOn: Record<Layer, boolean> = {
    buildings: true, roads: true, metro: true, water: true, parks: true, trees: true, traffic: true, people: true, labels: true,
  }

  const tiles = new TileManager(new URL('data/', document.baseURI).href, [], [], [])

  const rig = new CameraRig(camera, canvas)
  scene.add(camera)

  // Clock: simulated time offset from real time. ?t=18.5 sets the starting hour of the day.
  let simOffset = 0
  let simSpeed = 1
  const tParam = Number.parseFloat(params.get('t') ?? '')
  if (!Number.isNaN(tParam)) {
    // ?t=X sets the Nagpur hour of day (IST, UTC+5:30) to X, independent of the browser timezone.
    const now0 = new Date()
    const midnightUtc = Date.UTC(now0.getUTCFullYear(), now0.getUTCMonth(), now0.getUTCDate())
    simOffset = midnightUtc + (tParam - 5.5) * 3600000 - Date.now()
  }
  const clock: World['clock'] = {
    now: () => Date.now() + simOffset,
    set: (ms: number) => { simOffset = ms - Date.now() },
    get speed() { return simSpeed },
    set speed(v: number) { simSpeed = v },
    live: () => { simSpeed = 1; simOffset = 0 },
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
    if (landmarkMesh) objects.push(landmarkMesh)
    const hits = raycaster.intersectObjects(objects, false)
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
      if (!picked && landmarkMesh && hit.object === landmarkMesh && hit.instanceId !== undefined) {
        const lm = landmarkData[hit.instanceId]
        if (lm) {
          picked = {
            kind: 'landmark',
            id: `landmark:${hit.instanceId}`,
            title: lm[0],
            lines: [lm[4], lm[1] || ''],
            at: { x: lm[2], z: lm[3] },
          }
        }
      }
      for (const fn of pickFns) {
        const r = fn(hit.object, hit.instanceId, { x: hit.point.x, z: hit.point.z })
        if (r) { picked = r; break }
      }
      if (picked) { for (const fn of pickListeners) fn(picked); return }
    }
    for (const fn of pickListeners) fn(undefined)
  }

  canvas.addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY })
  canvas.addEventListener('pointerup', (e) => {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) < 6) pickAt(e.clientX, e.clientY)
  })

  // Load data and build the static layers.
  const loadData = async (): Promise<void> => {
    const dataBase = new URL('data/', document.baseURI).href
    const get = async <T>(name: string): Promise<T> => (await fetch(dataBase + name)).json() as Promise<T>
    const [index, places, names, baseData] = await Promise.all([
      get<IndexData>('index.json'),
      get<PlacesData>('places.json'),
      get<string[]>('names.json'),
      get<BaseData>('base.json'),
    ])
    lat = index.origin.lat
    lon = index.origin.lon
    kinds = index.kinds
    base = new BaseLayer(baseData, names)
    scene.add(base.group)
    lamps = new Lamps(baseData.major.map((rec) => ({ cls: rec[0], width: rec[1] / 10, pts: decodeRoad(rec).pts })))
    scene.add(lamps.group)
    ;(window as unknown as Record<string, unknown>).__city = {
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
    landmarkData = places.landmarks
    const markerGeo = new THREE.SphereGeometry(7, 6, 5)
    const markerMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    landmarkMesh = new THREE.InstancedMesh(markerGeo, markerMat, Math.max(1, landmarkData.length))
    const m = new THREE.Matrix4()
    landmarkData.forEach((lm, i) => {
      m.makeTranslation(lm[2], 8, lm[3])
      landmarkMesh!.setMatrixAt(i, m)
    })
    landmarkMesh.instanceMatrix.needsUpdate = true
    landmarkMesh.name = 'landmarks'
    scene.add(landmarkMesh)
    // Place the Blender models at their landmark spots, front facing the city centre.
    const findSpot = (name: string): { x: number; z: number } | undefined => {
      const lm = landmarkData.find((l) => l[0] === name)
      if (lm) return { x: lm[2], z: lm[3] }
      const b = (places.buildings ?? []).find((bb) => bb[0] === name)
      return b ? { x: b[1], z: b[2] } : undefined
    }
    for (const [name, file] of LANDMARK_MODELS) {
      const spot = findSpot(name)
      if (!spot) continue
      landmarkSpots.push(spot)
      loadModel(file).then((obj) => {
        obj.position.set(spot.x, 0, spot.z)
        obj.rotation.y = Math.atan2(spot.x, spot.z)
        obj.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true } })
        landmarkGroup.add(obj)
      }).catch(() => undefined)
    }
    applyLayers()
    // Tour stops: landmarks spread across the city.
    const stops = landmarkData.filter((_, i) => i % 24 === 0).slice(0, 12).map((lm) => ({ x: lm[2], z: lm[3] }))
    if (stops.length > 0) rig.tourStops = stops
    tiles.setObstacles(names, baseData)
    tiles.update(camera.position)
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
  tiles.onTile = (entry, isReplace) => {
    if (!isReplace) {
      scene.add(entry.group)
      tileCount++
      if (tileCount === 1) firstTileMs = Math.round(performance.now() - worldStart)
      if (tileCount >= 3) markReady()
    }
    applyTileLayer(entry)
    hideLandmarkBoxes(entry)
  }
  tiles.onLost = markReady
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
    if (landmarkMesh) landmarkMesh.visible = layerOn.labels
    landmarkGroup.visible = layerOn.buildings
  }

  let paletteTimer = 999
  let tileTimer = 0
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
      const { alt, az } = solar(simNow, lat, lon)
      sunVector(alt, az, sunDir)
      sky.update(palette, sunDir, weather.haze, simNow / 1000)
      hemi.color.copy(palette.hemiSky)
      hemi.groundColor.copy(palette.hemiGround)
      hemi.intensity = palette.hemiIntensity
      ambient.intensity = palette.ambient
      sun.color.copy(palette.sun)
      sun.intensity = palette.sunIntensity
      const fog = scene.fog as THREE.Fog
      fog.color.copy(palette.fog)
      fog.far = weather.haze > 0 ? 2200 : 7000
      tiles.setNight(palette.night)
      lamps?.setNight(palette.night)
      base?.waterMat.setSky(palette.sky, palette.night, simNow / 1000)
    }
    rig.update(dt)
    focus.copy(rig.mode === 'orbit' ? rig.target : camera.position)
    sun.position.set(focus.x + sunDir.x * 900, Math.max(80, sunDir.y * 900), focus.z + sunDir.z * 900)
    sun.target.position.copy(focus)
    tileTimer += dt
    if (tileTimer >= 0.4) { tileTimer = 0; tiles.update(camera.position) }
    weather.update(dt, camera.position)
    quality.tick(dt)
    for (const fn of [...frameFns]) fn(dt, simNow)
    renderer.render(scene, camera)
  })

  void loadData().catch(markReady)

  return {
    scene, camera, renderer,
    onFrame(fn) { frameFns.add(fn); return () => { frameFns.delete(fn) } },
    flyTo: (to, opts) => rig.flyTo(to, opts),
    follow: (target, opts) => rig.follow(target, opts),
    setMode: (m: ViewMode) => rig.setMode(m),
    clock,
    setWeather: (w: Weather) => weather.set(w),
    setLayer: (l: Layer, on: boolean) => { layerOn[l] = on; applyLayers() },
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