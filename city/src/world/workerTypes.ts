/** Messages between the main thread and the tile worker. */
import type { BuildingPack, MeshPack, TreeInstances } from './builders'

export interface WorkerInit { type: 'init'; baseUrl: string; names: string[]; rings: number[][]; lines: number[][] }
export interface TileRequest { type: 'tile'; col: number; row: number; detail: 'near' | 'far' }
export type WorkerIn = WorkerInit | TileRequest

export interface WorkerMiss { type: 'miss'; col: number; row: number }
export type WorkerOut = TileResult | WorkerMiss

export interface TileResult {
  type: 'tile'; col: number; row: number; detail: 'near' | 'far'
  building: BuildingPack
  roads: MeshPack & { metas: { name: string; width: number; cls: number }[] }
  trees: TreeInstances
  timing?: { fetchMs: number; jsonMs: number; buildMs: number }
}