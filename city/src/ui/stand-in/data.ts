/**
 * Reads the static city data from city/public/data. The stand-in world and
 * transit both use this; when world/ and transit/ are merged they bring their
 * own loaders and this file stays only as the stand-in's data source.
 */
import { fetchJson } from '../../net'

export interface RawPlace { name: string; mr: string; x: number; z: number; type: string }
export interface RawBuilding { name: string; x: number; z: number; height: number; kind: number }
export interface RawStation {
  id: string; name: string; nameMr: string; lat: number; lon: number
  km: number; opened: string; layout: string; interchange: boolean; x: number; z: number
}
export interface RawLine {
  id: string; name: string; color: string; lengthKm: number
  points: [number, number, number][]; stations: RawStation[]
}
export interface TileData { b: number[][]; r: number[][]; t: number[][] }

export interface CityData {
  credit: string
  metroCredit: string
  origin: { name: string; lat: number; lon: number }
  counts: { buildings: number; roads: number; trees: number; places: number; landmarks: number }
  places: RawPlace[]
  landmarks: RawPlace[]
  buildings: RawBuilding[]
  names: string[]
  lines: RawLine[]
  base: {
    water: (string | number)[][]
    park: (string | number)[][]
    forest: (string | number)[][]
    apron: (string | number)[][]
    river: number[][]
    runway: number[][]
    rail: number[][]
    major: number[][]
  }
  tileKeys: string[]
  tiles: Map<string, TileData>
  progress: { loaded: number; total: number }
}

function assetUrl(path: string): string {
  return new URL(path, document.baseURI).href
}

// places.json stores places, landmarks and buildings as compact tuples:
// place/landmark [name, mr, x, z, type], building [name, x, z, height, kind].
function toPlaces(raw: unknown): RawPlace[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((e) => (Array.isArray(e)
      ? { name: String(e[0]), mr: String(e[1] ?? ''), x: Number(e[2]), z: Number(e[3]), type: String(e[4] ?? '') }
      : e as RawPlace))
    // a tuple without a name is not a place: it once printed "null" in lists and the loading pill
    .filter((p) => typeof p.name === 'string' && p.name !== '' && p.name !== 'null')
}
function toBuildings(raw: unknown): RawBuilding[] {
  if (!Array.isArray(raw)) return []
  return raw.map((e) => (Array.isArray(e)
    ? { name: String(e[0]), x: Number(e[1]), z: Number(e[2]), height: Number(e[3]), kind: Number(e[4] ?? 0) }
    : e as RawBuilding))
}

async function getJson<T>(path: string): Promise<T | null> {
  // A file that never arrives is null, never a thrown error: the page keeps going.
  return fetchJson<T>(assetUrl(path))
}

const FALLBACK_ORIGIN = { name: 'Sitabuldi', lat: 21.14178, lon: 79.08231 }
const EMPTY_COUNTS = { buildings: 0, roads: 0, trees: 0, places: 0, landmarks: 0 }
const EMPTY_BASE: CityData['base'] = { water: [], park: [], forest: [], apron: [], river: [], runway: [], rail: [], major: [] }

/**
 * Load index, places, metro, names and base at once, then the tiles inside the
 * given radius around Sitabuldi. Progress is reported so the loading view can
 * fill its bar.
 */
export async function loadCityData(radius = 3, onProgress?: (loaded: number, total: number) => void): Promise<CityData> {
  const [index, places, metro, names, base] = await Promise.all([
    getJson<{ credit: string; origin: { name: string; lat: number; lon: number }; counts: CityData['counts']; tiles: Record<string, [number, number, number]> }>('data/index.json'),
    getJson<{ credit?: string; places: RawPlace[]; landmarks: RawPlace[]; buildings: RawBuilding[] }>('data/places.json'),
    getJson<{ credit: string; lines: RawLine[] }>('data/metro.json'),
    getJson<string[]>('data/names.json'),
    getJson<CityData['base']>('data/base.json'),
  ])
  const tileKeys = Object.keys(index?.tiles ?? {}).filter((key) => {
    const [col, row] = key.split('_').map(Number)
    return Math.abs(col) <= radius && Math.abs(row) <= radius
  })
  const tiles = new Map<string, TileData>()
  let loaded = 0
  let total = tileKeys.length
  onProgress?.(0, total)
  await Promise.all(
    tileKeys.map(async (key) => {
      const tile = await getJson<TileData>(`data/tiles/${key}.json`)
      if (tile) tiles.set(key, tile)
      loaded += 1
      onProgress?.(loaded, total)
    }),
  )
  return {
    credit: '© OpenStreetMap contributors',
    metroCredit: metro?.credit ?? '',
    origin: index?.origin ?? FALLBACK_ORIGIN,
    counts: index?.counts ?? EMPTY_COUNTS,
    places: toPlaces(places?.places),
    landmarks: toPlaces(places?.landmarks),
    buildings: toBuildings(places?.buildings),
    names: names ?? [],
    lines: metro?.lines ?? [],
    base: base ?? EMPTY_BASE,
    tileKeys,
    tiles,
    progress: { loaded, total },
  }
}

let cache: Promise<CityData> | null = null

/** One shared load: world and transit both await this. */
export function cityData(radius = 3, onProgress?: (loaded: number, total: number) => void): Promise<CityData> {
  if (!cache) {
    cache = loadCityData(radius, onProgress).catch((err) => {
      cache = null
      throw err
    })
  }
  return cache
}