/** Streams tiles from public/data: worker builds geometry, main thread adds meshes and evicts far tiles.
 *  Tiles arrive in stages: plain blocks first, then roofs and windows, then trees and shops;
 *  far tiles only gain their detail when the browser is idle. One broken file never stops the rest. */
import * as THREE from 'three'
import type { Spot } from '../contract'
import { makeBuildingMaterial, makeRoadMaterial } from './materials'
import { makeTreeMeshes } from './trees'
import type { BuildingMeta, RoadMeta } from './builders'
import type { LampSpotOut, TileResult, TileStage, WorkerOut } from './workerTypes'

export interface TileEntry {
  key: string; col: number; row: number; stage: TileStage
  group: THREE.Group
  buildings: THREE.Mesh; roads: THREE.Mesh; trees: THREE.Group
  treeTrunk: THREE.InstancedMesh; treeCanopy: THREE.InstancedMesh
  buildingMetas: BuildingMeta[]
  roadMetas: RoadMeta[]
  buildingTriIds: Uint32Array
  roadTriIds: Uint32Array
  buildingCount: number
  /** Street lamp spots on this tile's residential streets. */
  lampSpots: LampSpotOut[]
  /** 0..1 growth of the houses out of the ground; 1 once grown. */
  growT: number
}

interface QueueItem { col: number; row: number; dist: number; stage: TileStage }

function geometryOf(pack: { position: Float32Array; normal: Float32Array; color: Float32Array; win?: Float32Array; seed?: Float32Array; wall?: Float32Array; kind?: Float32Array; triIndex?: Uint32Array; ids?: Uint32Array }): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pack.position, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(pack.normal, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(pack.color, 3))
  if (pack.win && pack.seed && pack.wall) {
    geo.setAttribute('aWin', new THREE.BufferAttribute(pack.win, 2))
    geo.setAttribute('aSeed', new THREE.BufferAttribute(pack.seed, 1))
    geo.setAttribute('aWall', new THREE.BufferAttribute(pack.wall, 1))
    if (pack.kind) geo.setAttribute('aKind', new THREE.BufferAttribute(pack.kind, 1))
  }
  if (pack.triIndex && pack.triIndex.length > 0) geo.setIndex(new THREE.BufferAttribute(pack.triIndex, 1))
  geo.computeBoundingSphere()
  return geo
}

function buildingMesh(result: TileResult, material: THREE.Material, grow: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geometryOf(result.building), material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.scale.y = grow
  return mesh
}

export class TileManager {
  private worker: Worker
  private entries = new Map<string, TileEntry>()
  private blockQueue: QueueItem[] = []
  private detailQueue: QueueItem[] = []
  private inFlight = 0
  private pending = new Set<string>()
  private missing = new Set<string>()
  private started = false
  private buildingMat: ReturnType<typeof makeBuildingMaterial>
  private roadMat: ReturnType<typeof makeRoadMaterial>
  private baseUrl: string
  radius = 3200
  nearRadius = 1500
  onTile: ((entry: TileEntry, isReplace: boolean) => void) | null = null
  /** Fires when a tile is evicted, so its street lamps can be dropped with it. */
  onTileRemove: ((entry: TileEntry) => void) | null = null
  /** Set when a file could not be loaded after its retries; the page keeps going without it. */
  onMissing: ((note: string) => void) | null = null
  buildingCount = 0

  constructor(baseUrl: string, rings: number[][], lines: number[][], names: string[]) {
    this.baseUrl = baseUrl
    this.buildingMat = makeBuildingMaterial()
    this.roadMat = makeRoadMaterial()
    this.worker = new Worker(new URL('./tileWorker.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = (event: MessageEvent<WorkerOut>) => {
      const msg = event.data
      if (msg.type === 'miss') {
        this.inFlight = Math.max(0, this.inFlight - 1)
        this.pending.delete(this.key(msg.col, msg.row))
        this.missing.add(this.key(msg.col, msg.row))
        this.onMissing?.(msg.note)
        this.pump()
        return
      }
      this.receive(msg)
    }
    this.worker.onerror = () => this.onMissing?.('the tile builder stopped')
    this.worker.postMessage({ type: 'init', baseUrl, names, rings, lines, parks: [] })
  }

  /** Sends the water, park and line polygons so generated houses avoid them. */
  setObstacles(names: string[], base: { water: number[][]; park: number[][]; forest: number[][]; river: number[][]; rail: number[][]; runway: number[][]; apron: (string | number)[][] }): void {
    const rings = [...base.water, ...base.park, ...base.forest, ...base.apron] as number[][]
    const lines = [...base.river, ...base.rail.map((r) => [50, ...r]), ...(base.runway.length ? base.runway : [])]
    this.started = true
    this.worker.postMessage({ type: 'init', baseUrl: this.baseUrl, names, rings, lines, parks: [...base.park, ...base.forest] })
  }

  setNight(night: number): void {
    this.buildingMat.setNight(night)
    this.roadMat.setNight(night)
  }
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
        const stage: TileStage = dist <= this.nearRadius ? 'near' : 'far'
        const existing = this.entries.get(key)
        if (existing) {
          // A block waiting for its roofs, windows and trees.
          if (existing.stage === 'block' && !this.pending.has(key) && !this.queued(key)) {
            this.detailQueue.push({ col, row, dist, stage })
          }
          continue
        }
        if (this.pending.has(key) || this.missing.has(key)) continue
        const queued = this.blockQueue.find((q) => q.col === col && q.row === row) ?? this.detailQueue.find((q) => q.col === col && q.row === row)
        if (queued) continue
        if (dist <= this.radius + 500) wanted.push({ col, row, dist, stage: 'block' })
      }
    }
    for (const w of wanted) this.blockQueue.push(w)
    this.blockQueue.sort((a, b) => a.dist - b.dist)
    this.detailQueue.sort((a, b) => a.dist - b.dist)
    this.pump()
    for (const entry of [...this.entries.values()]) {
      const dx = (entry.col - colC) * 1000, dz = (entry.row - rowC) * 1000
      if (Math.hypot(dx, dz) > this.radius * 1.6 + 1000) this.remove(entry.key)
    }
  }

  private queued(key: string): boolean {
    return this.blockQueue.some((q) => this.key(q.col, q.row) === key) || this.detailQueue.some((q) => this.key(q.col, q.row) === key)
  }

  /** Near tiles gain their detail right after the blocks; far tiles only when the browser is idle. */
  private pump(): void {
    // Near upgrades reserve one of the three worker slots while blocks are still loading,
    // so the foreground reaches its windows and roof detail instead of standing as
    // featureless blocks until every tile in range has been built.
    const reserve = this.detailQueue.some((q) => q.stage === 'near') ? 1 : 0
    while (this.blockQueue.length > 0 && this.inFlight < 3 - reserve) {
      const job = this.blockQueue.shift()
      if (!job) break
      this.inFlight++
      this.pending.add(this.key(job.col, job.row))
      this.worker.postMessage({ type: 'tile', col: job.col, row: job.row, detail: job.stage })
    }
    const idle = this.blockQueue.length === 0 && this.inFlight === 0 && this.detailQueue.length > 0
    while (this.detailQueue.length > 0 && this.inFlight < 3 && (idle || this.detailQueue[0].stage === 'near')) {
      const job = this.detailQueue.shift()
      if (!job) break
      this.inFlight++
      this.pending.add(this.key(job.col, job.row))
      this.worker.postMessage({ type: 'tile', col: job.col, row: job.row, detail: job.stage })
    }
  }

  private receive(result: TileResult): void {
    this.inFlight = Math.max(0, this.inFlight - 1)
    const key = this.key(result.col, result.row)
    this.pending.delete(key)
    const existing = this.entries.get(key)
    if (existing) { this.upgrade(existing, result); this.pump(); return }
    const group = new THREE.Group()
    const grow = 0.001
    const buildings = buildingMesh(result, this.buildingMat.material, grow)
    buildings.scale.y = grow
    const roads = new THREE.Mesh(geometryOf(result.roads), this.roadMat.material)
    roads.receiveShadow = true
    const treeMeshes = makeTreeMeshes(result.trees)
    group.add(buildings, roads, treeMeshes.group)
    const entry: TileEntry = {
      key, col: result.col, row: result.row, stage: result.detail,
      group, buildings, roads, trees: treeMeshes.group, treeTrunk: treeMeshes.trunk, treeCanopy: treeMeshes.canopy,
      buildingMetas: result.building.buildings,
      roadMetas: result.roads.metas,
      buildingTriIds: result.building.ids,
      roadTriIds: result.roads.ids,
      buildingCount: result.building.buildings.length,
      lampSpots: result.lampSpots ?? [],
      growT: result.detail === 'block' ? 0 : 1,
    }
    buildings.userData.tile = entry
    roads.userData.tile = entry
    this.entries.set(key, entry)
    this.buildingCount += entry.buildingCount
    this.onTile?.(entry, false)
    this.pump()
  }

  /** Swaps a tile's geometry for its next stage (blocks become the detailed city). */
  private upgrade(entry: TileEntry, result: TileResult): void {
    entry.group.remove(entry.buildings, entry.roads, entry.trees)
    entry.buildings.geometry.dispose()
    entry.roads.geometry.dispose()
    this.buildingCount -= entry.buildingCount
    const buildings = buildingMesh(result, this.buildingMat.material, Math.max(0.001, entry.growT))
    buildings.scale.y = Math.max(0.001, entry.growT)
    const roads = new THREE.Mesh(geometryOf(result.roads), this.roadMat.material)
    roads.receiveShadow = true
    const treeMeshes = makeTreeMeshes(result.trees)
    entry.group.add(buildings, roads, treeMeshes.group)
    entry.buildings = buildings
    entry.roads = roads
    entry.trees = treeMeshes.group
    entry.treeTrunk = treeMeshes.trunk
    entry.treeCanopy = treeMeshes.canopy
    entry.stage = result.detail
    entry.buildingMetas = result.building.buildings
    entry.roadMetas = result.roads.metas
    entry.buildingTriIds = result.building.ids
    entry.roadTriIds = result.roads.ids
    entry.buildingCount = result.building.buildings.length
    entry.lampSpots = result.lampSpots ?? []
    this.buildingCount += entry.buildingCount
    buildings.userData.tile = entry
    roads.userData.tile = entry
    this.onTile?.(entry, true)
  }

  /** Grows houses out of the ground over about 0.4 s; returns true while any tile is still growing. */
  grow(dt: number, reducedMotion: boolean): boolean {
    let any = false
    for (const entry of this.entries.values()) {
      if (entry.growT >= 1) continue
      any = true
      if (reducedMotion) entry.growT = 1
      else entry.growT = Math.min(1, entry.growT + dt / 0.4)
      const t = entry.growT
      const eased = 1 - (1 - t) * (1 - t)
      entry.buildings.scale.y = Math.max(0.001, eased)
    }
    return any
  }

  private remove(key: string): void {
    const entry = this.entries.get(key)
    if (!entry) return
    this.entries.delete(key)
    this.buildingCount -= entry.buildingCount
    this.onTileRemove?.(entry)
    entry.group.removeFromParent()
    entry.buildings.geometry.dispose()
    entry.roads.geometry.dispose()
  }

  entriesList(): TileEntry[] { return [...this.entries.values()] }

  /** Tiles the load rule can actually reach from the given spot (same distance check as update()). */
  wantedCount(center: Spot): number {
    const colC = Math.floor(center.x / 1000)
    const rowC = Math.floor(center.z / 1000)
    const span = Math.ceil(this.radius / 1000)
    let n = 0
    for (let col = colC - span; col <= colC + span; col++) {
      for (let row = rowC - span; row <= rowC + span; row++) {
        if (Math.hypot((col - colC) * 1000, (row - rowC) * 1000) <= this.radius + 500) n++
      }
    }
    return n
  }

  /** Tiles whose file could not be read at all; they will never arrive, so progress counts them as done. */
  missingCount(): number { return this.missing.size }

  dispose(): void {
    for (const key of [...this.entries.keys()]) this.remove(key)
    this.worker.terminate()
    this.buildingMat.material.dispose()
    this.roadMat.material.dispose()
  }
}