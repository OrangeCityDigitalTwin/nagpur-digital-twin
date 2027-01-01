/** Streams tiles from public/data: worker builds geometry, main thread adds meshes and evicts far tiles. */
import * as THREE from 'three'
import type { Spot } from '../contract'
import { flatMaterial, makeBuildingMaterial } from './materials'
import { makeTreeMeshes } from './trees'
import type { BuildingMeta, RoadMeta } from './builders'
import type { TileResult, WorkerOut } from './workerTypes'

export interface TileEntry {
  key: string; col: number; row: number; detail: 'near' | 'far'
  group: THREE.Group
  buildings: THREE.Mesh; roads: THREE.Mesh; trees: THREE.Group
  treeTrunk: THREE.InstancedMesh; treeCanopy: THREE.InstancedMesh
  buildingMetas: BuildingMeta[]
  roadMetas: RoadMeta[]
  buildingTriIds: Uint32Array
  roadTriIds: Uint32Array
  buildingCount: number
}

interface QueueItem { col: number; row: number; dist: number; detail: 'near' | 'far' }

function geometryOf(pack: { position: Float32Array; normal: Float32Array; color: Float32Array; win?: Float32Array; seed?: Float32Array; wall?: Float32Array; triIndex?: Uint32Array; ids?: Uint32Array }): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pack.position, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(pack.normal, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(pack.color, 3))
  if (pack.win && pack.seed && pack.wall) {
    geo.setAttribute('aWin', new THREE.BufferAttribute(pack.win, 2))
    geo.setAttribute('aSeed', new THREE.BufferAttribute(pack.seed, 1))
    geo.setAttribute('aWall', new THREE.BufferAttribute(pack.wall, 1))
  }
  if (pack.triIndex && pack.triIndex.length > 0) geo.setIndex(new THREE.BufferAttribute(pack.triIndex, 1))
  geo.computeBoundingSphere()
  return geo
}

export class TileManager {
  private worker: Worker
  private entries = new Map<string, TileEntry>()
  private queue: QueueItem[] = []
  private inFlight = 0
  private pending = new Set<string>()
  private missing = new Set<string>()
  private started = false
  private buildingMat: ReturnType<typeof makeBuildingMaterial>
  private roadMat: THREE.MeshLambertMaterial
  private baseUrl: string
  radius = 3200
  nearRadius = 1500
  onTile: ((entry: TileEntry, isReplace: boolean) => void) | null = null
  onLost: (() => void) | null = null
  buildingCount = 0

  constructor(baseUrl: string, rings: number[][], lines: number[][], names: string[]) {
    this.baseUrl = baseUrl
    this.buildingMat = makeBuildingMaterial()
    this.roadMat = flatMaterial()
    this.worker = new Worker(new URL('./tileWorker.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = (event: MessageEvent<WorkerOut>) => {
      const msg = event.data
      if (msg.type === 'miss') {
        this.inFlight = Math.max(0, this.inFlight - 1)
        this.pending.delete(this.key(msg.col, msg.row))
        this.missing.add(this.key(msg.col, msg.row))
        this.pump()
        return
      }
      this.receive(msg)
    }
    this.worker.onerror = () => this.onLost?.()
    this.worker.postMessage({ type: 'init', baseUrl, names, rings, lines })
  }

  /** Sends the water, park and line polygons so generated houses avoid them. */
  setObstacles(names: string[], base: { water: number[][]; park: number[][]; forest: number[][]; river: number[][]; rail: number[][]; runway: number[][]; apron: (string | number)[][] }): void {
    const rings = [...base.water, ...base.park, ...base.forest, ...base.apron] as number[][]
    const lines = [...base.river, ...base.runway, ...base.rail.map((r) => [50, ...r])]
    this.started = true
    this.worker.postMessage({ type: 'init', baseUrl: this.baseUrl, names, rings, lines })
  }

  setNight(night: number): void { this.buildingMat.setNight(night) }
  setRadius(metres: number): void { this.radius = metres }

  private key(col: number, row: number): string { return `${col}_${row}` }

  update(center: Spot): void {
    if (!this.started) return
    const colC = Math.floor(center.x / 1000)
    const rowC = Math.floor(center.z / 1000)
    const span = Math.ceil(this.radius / 1000)
    const wanted: QueueItem[] = []
    for (let col = colC - span; col <= colC + span; col++) {
      for (let row = rowC - span; row <= rowC + span; row++) {
        const key = this.key(col, row)
        const dist = Math.hypot((col - colC) * 1000, (row - rowC) * 1000)
        const detail: 'near' | 'far' = dist <= this.nearRadius ? 'near' : 'far'
        const existing = this.entries.get(key)
        if (existing) {
          // Camera approached a far tile: rebuild it with full detail.
          if (existing.detail === 'far' && detail === 'near' && !this.pending.has(key) && !this.queue.some((q) => q.col === col && q.row === row)) {
            this.queue.push({ col, row, dist, detail })
          }
          continue
        }
        if (this.pending.has(key) || this.missing.has(key)) continue
        const queued = this.queue.find((q) => q.col === col && q.row === row)
        if (queued) { queued.detail = detail; continue }
        if (dist <= this.radius + 500) wanted.push({ col, row, dist, detail })
      }
    }
    for (const w of wanted) this.queue.push(w)
    this.queue.sort((a, b) => a.dist - b.dist)
    this.pump()
    for (const entry of [...this.entries.values()]) {
      const dx = (entry.col - colC) * 1000, dz = (entry.row - rowC) * 1000
      if (Math.hypot(dx, dz) > this.radius * 1.6 + 1000) this.remove(entry.key)
    }
  }

  private pump(): void {
    while (this.queue.length > 0 && this.inFlight < 3) {
      const job = this.queue.shift()
      if (!job) break
      this.inFlight++
      this.pending.add(this.key(job.col, job.row))
      this.worker.postMessage({ type: 'tile', col: job.col, row: job.row, detail: job.detail })
    }
  }

  private receive(result: TileResult): void {
    this.inFlight = Math.max(0, this.inFlight - 1)
    const key = this.key(result.col, result.row)
    this.pending.delete(key)
    const existing = this.entries.get(key)
    if (existing) { this.upgrade(existing, result); this.pump(); return }
    const group = new THREE.Group()
    const buildings = new THREE.Mesh(geometryOf(result.building), this.buildingMat.material)
    buildings.castShadow = true
    buildings.receiveShadow = true
    const roads = new THREE.Mesh(geometryOf(result.roads), this.roadMat)
    roads.receiveShadow = true
    const treeMeshes = makeTreeMeshes(result.trees)
    group.add(buildings, roads, treeMeshes.group)
    const entry: TileEntry = {
      key, col: result.col, row: result.row, detail: result.detail,
      group, buildings, roads, trees: treeMeshes.group, treeTrunk: treeMeshes.trunk, treeCanopy: treeMeshes.canopy,
      buildingMetas: result.building.buildings,
      roadMetas: result.roads.metas,
      buildingTriIds: result.building.ids,
      roadTriIds: result.roads.ids,
      buildingCount: result.building.buildings.length,
    }
    buildings.userData.tile = entry
    roads.userData.tile = entry
    this.entries.set(key, entry)
    this.buildingCount += entry.buildingCount
    this.onTile?.(entry, false)
    this.pump()
  }

  /** Swaps a far tile's geometry for the near one when the camera approaches. */
  private upgrade(entry: TileEntry, result: TileResult): void {
    entry.group.remove(entry.buildings, entry.roads, entry.trees)
    entry.buildings.geometry.dispose()
    entry.roads.geometry.dispose()
    this.buildingCount -= entry.buildingCount
    const buildings = new THREE.Mesh(geometryOf(result.building), this.buildingMat.material)
    buildings.castShadow = true
    buildings.receiveShadow = true
    const roads = new THREE.Mesh(geometryOf(result.roads), this.roadMat)
    roads.receiveShadow = true
    const treeMeshes = makeTreeMeshes(result.trees)
    entry.group.add(buildings, roads, treeMeshes.group)
    entry.buildings = buildings
    entry.roads = roads
    entry.trees = treeMeshes.group
    entry.treeTrunk = treeMeshes.trunk
    entry.treeCanopy = treeMeshes.canopy
    entry.detail = result.detail
    entry.buildingMetas = result.building.buildings
    entry.roadMetas = result.roads.metas
    entry.buildingTriIds = result.building.ids
    entry.roadTriIds = result.roads.ids
    entry.buildingCount = result.building.buildings.length
    this.buildingCount += entry.buildingCount
    buildings.userData.tile = entry
    roads.userData.tile = entry
    this.onTile?.(entry, true)
  }

  private remove(key: string): void {
    const entry = this.entries.get(key)
    if (!entry) return
    this.entries.delete(key)
    this.buildingCount -= entry.buildingCount
    entry.group.removeFromParent()
    entry.buildings.geometry.dispose()
    entry.roads.geometry.dispose()
  }

  entriesList(): TileEntry[] { return [...this.entries.values()] }

  dispose(): void {
    for (const key of [...this.entries.keys()]) this.remove(key)
    this.worker.terminate()
    this.buildingMat.material.dispose()
    this.roadMat.dispose()
  }
}