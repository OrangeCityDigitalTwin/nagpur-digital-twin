/** Messages between the main thread and the tile worker. */
import type { BuildingPack, MeshPack, TreeInstances } from './builders'

export interface WorkerInit { type: 'init'; baseUrl: string; names: string[]; rings: number[][]; lines: number[][]; parks: number[][] }
/** Tiles stream in stages: plain blocks first, then roofs and windows, then trees and shops. */
export type TileStage = 'block' | 'near' | 'far'
export interface TileRequest { type: 'tile'; col: number; row: number; detail: TileStage }
export type WorkerIn = WorkerInit | TileRequest

export interface WorkerMiss { type: 'miss'; col: number; row: number; note: string }
export type WorkerOut = TileResult | WorkerMiss

/** Street lamp spot from a tile: world position and head orientation. */
export interface LampSpotOut { x: number; z: number; ang: number }

export interface TileResult {
  type: 'tile'; col: number; row: number; detail: TileStage
  building: BuildingPack
  roads: MeshPack & { metas: { name: string; width: number; cls: number }[] }
  trees: TreeInstances
  lampSpots: LampSpotOut[]
  timing?: { fetchMs: number; jsonMs: number; buildMs: number }
}