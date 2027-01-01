/** Streams tiles from public/data: worker builds geometry, main thread adds meshes and evicts far tiles. */
import * as THREE from 'three'
import type { Spot } from '../contract'
import { flatMaterial, makeBuildingMaterial } from './materials'
import type { BuildingMeta, RoadMeta } from './builders'
import type { TileResult, WorkerOut } from './workerTypes'

export interface TileEntry {
  key: string; col: number; row: number
  group: THREE.Group
  buildings: THREE.Mesh; roads: THREE.Mesh; trees: THREE.Mesh
  buildingMetas: BuildingMeta[]
  roadMetas: RoadMeta[]
  buildingTriIds: Uint32Array
  roadTriIds: Uint32Array
  buildingCount: number
}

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
  private queue: { col: number; row: number; dist: number }[] = []
  private inFlight = 0
  private pending = new Set<string>()
  private missing = new Set<string>()
  private started = false
  private buildingMat: ReturnType<typeof makeBuildingMaterial>
  private roadMat: THREE.MeshLambertMaterial
  private treeMat: THREE.MeshLambertMaterial
  private baseUrl: string
  radius = 3200
  onTile: ((entry: TileEntry) => void) | null = null
  onLost: (() => void) | null = null
  buildingCount = 0

  constructor(baseUrl: string, rings: number[][], lines: number[][], names: string[]) {
    this.baseUrl = baseUrl
    this.buildingMat = makeBuildingMaterial()
    this.roadMat = flatMaterial()
    this.treeMat = flatMaterial()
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
    const wanted: { col: number; row: number; dist: number }[] = []
    for (let col = colC - span; col <= colC + span; col++) {
      for (let row = rowC - span; row <= rowC + span; row++) {
        const key = this.key(col, row)
        if (this.entries.has(key) || this.pending.has(key) || this.missing.has(key) || this.queue.some((q) => q.col === col && q.row === row)) continue
        const dist = Math.hypot((col - colC) * 1000, (row - rowC) * 1000)
        if (dist <= this.radius + 500) wanted.push({ col, row, dist })
      }
    }
    wanted.sort((a, b) => a.dist - b.dist)
    for (const w of wanted) this.queue.push(w)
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
      this.worker.postMessage({ type: 'tile', col: job.col, row: job.row })
    }
  }

  private receive(result: TileResult): void {
    this.inFlight = Math.max(0, this.inFlight - 1)
    const key = this.key(result.col, result.row)
    this.pending.delete(key)
    if (this.entries.has(key)) { this.pump(); return }
    const group = new THREE.Group()
    const buildings = new THREE.Mesh(geometryOf(result.building), this.buildingMat.material)
    buildings.castShadow = true
    buildings.receiveShadow = true
    const roads = new THREE.Mesh(geometryOf(result.roads), this.roadMat)
    roads.receiveShadow = true
    const trees = new THREE.Mesh(geometryOf(result.trees), this.treeMat)
    trees.castShadow = true
    group.add(buildings, roads, trees)
    const entry: TileEntry = {
      key, col: result.col, row: result.row, group, buildings, roads, trees,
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
    this.onTile?.(entry)
    this.pump()
  }

  private remove(key: string): void {
    const entry = this.entries.get(key)
    if (!entry) return
    this.entries.delete(key)
    this.buildingCount -= entry.buildingCount
    entry.group.removeFromParent()
    for (const mesh of [entry.buildings, entry.roads, entry.trees]) mesh.geometry.dispose()
  }

  entriesList(): TileEntry[] { return [...this.entries.values()] }

  dispose(): void {
    for (const key of [...this.entries.keys()]) this.remove(key)
    this.worker.terminate()
    this.buildingMat.material.dispose()
    this.roadMat.dispose()
    this.treeMat.dispose()
  }
}