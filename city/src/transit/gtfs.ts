/**
 * The open GTFS feed (public/data/timetable.json): stops, patterns with seconds per
 * stop and departure minutes, and single fares between stations. The feed is bundled
 * at build time, so no request can fail at runtime; every pattern that does not match
 * the metro data keeps the procedural timetable instead.
 */
import type { StationInfo } from '../contract'
import { DWELL_SECONDS, TERMINUS_DWELL_SECONDS, buildTimetable, type Direction, type MetroData, type StationTiming, type Timetable } from './timetable'

interface GtfsPattern {
  line: string
  to: string
  /** Stop ids of the pattern, in track order. */
  stops: string[]
  /** Seconds from the run start to each stop, same order as stops. */
  seconds: number[]
  /** Departure minutes of the day, India time, from the origin end. */
  departures: number[]
}

export interface GtfsFeed {
  credit: string
  feedVersion: string
  everyDaySame: boolean
  stops: Record<string, [string, number, number]>
  patterns: GtfsPattern[]
  fares: Record<string, number>
}

// The feed is bundled at build time, so no request can fail at runtime; but a file
// taken away (the owner's one-missing-file rule) must not break the module graph
// either, so a missing bundle falls back to an empty feed and the procedural timetable.
const EMPTY_FEED: GtfsFeed = { credit: '', feedVersion: '', everyDaySame: true, stops: {}, patterns: [], fares: {} }
const feedMods = import.meta.glob<{ default: GtfsFeed }>('../../public/data/timetable.json', { eager: true })
export const gtfs: GtfsFeed = Object.values(feedMods)[0]?.default ?? EMPTY_FEED

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** The feed's service date as '7 Dec 2026', from feedVersion like '2026-12-07-311a147'. */
export function feedDateLabel(): string {
  const [y, m, d] = gtfs.feedVersion.split('-')
  if (!y || !m || !d) return 'the open GTFS feed'
  const mi = Number(m) - 1
  return `${Number(d)} ${MONTHS[mi] ?? m} ${y}`
}

/** Lowercase alphanumerics only, so 'Zero Mile Stone' and 'zero_mile' compare equal. */
export function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '')
}

/** Stop id without its line suffix: 'sitabuldi:orange' becomes 'sitabuldi'. */
export function baseStopId(id: string): string {
  return id.split(':')[0] ?? id
}

/** Great-circle distance in kilometres between two points of the globe. */
function distanceKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const r = 6371
  const dLat = ((bLat - aLat) * Math.PI) / 180
  const dLon = ((bLon - aLon) * Math.PI) / 180
  const la1 = (aLat * Math.PI) / 180
  const la2 = (bLat * Math.PI) / 180
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)))
}

/**
 * Matches every metro station to the feed stop of the same name and position.
 * The key is `line|stationId`, the value is the feed stop id; a name match within
 * 1 km or a stop within 300 m counts, and the closer name wins.
 */
export function matchStations(data: MetroData): Map<string, string> {
  const out = new Map<string, string>()
  const stopsOfLine = new Map<string, string[]>()
  for (const pattern of gtfs.patterns) {
    const list = stopsOfLine.get(pattern.line) ?? []
    for (const id of pattern.stops) if (!list.includes(id)) list.push(id)
    stopsOfLine.set(pattern.line, list)
  }
  for (const line of data.lines) {
    const candidates = stopsOfLine.get(line.id) ?? []
    for (const s of line.stations) {
      let best: { id: string; score: number; nameMatch: boolean; km: number } | null = null
      for (const id of candidates) {
        const stop = gtfs.stops[id]
        if (stop === undefined) continue
        const [name, lat, lon] = stop
        const nameMatch = normalizeName(baseStopId(id)) === normalizeName(s.name) || normalizeName(name) === normalizeName(s.name)
        const km = distanceKm(s.lat, s.lon, lat, lon)
        const score = (nameMatch ? 0 : 100) + km * 10
        if (best === null || score < best.score) best = { id, score, nameMatch, km }
      }
      if (best === null) continue
      if (best.nameMatch || best.km <= 0.3) out.set(`${line.id}|${s.id}`, best.id)
    }
  }
  return out
}

/** The feed stop ids of one station name, base forms first, for fare lookup. */
export function stopIdsOf(matches: Map<string, string>, stationId: string): string[] {
  const ids: string[] = []
  for (const [key, id] of matches) {
    const [, stationOf] = key.split('|')
    if (stationOf !== stationId) continue
    for (const variant of [id, baseStopId(id)]) if (!ids.includes(variant)) ids.push(variant)
  }
  return ids
}

/** Fare in whole rupees between two stations from the feed, or undefined when the feed has none. */
export function fareBetweenStations(matches: Map<string, string>, from: StationInfo, to: StationInfo): number | undefined {
  const a = stopIdsOf(matches, from.id)
  const b = stopIdsOf(matches, to.id)
  const all: number[] = []
  for (const x of a) for (const y of b) {
    const f = gtfs.fares[`${x}|${y}`] ?? gtfs.fares[`${y}|${x}`]
    if (f !== undefined) all.push(f)
  }
  return all.length > 0 ? Math.min(...all) : undefined
}

/**
 * The timetable of both lines from the open feed: pattern seconds become the station
 * timings, pattern departure minutes become the day's runs. A direction without a
 * matching pattern keeps the procedural timings and the 10-minute headway.
 */
export function buildGtfsTimetable(data: MetroData): Timetable {
  const timetable = buildTimetable(data)
  const matches = matchStations(data)
  const metroIdByStop = new Map<string, Map<string, string>>()
  for (const [key, stopId] of matches) {
    const [line, stationId] = key.split('|')
    let map = metroIdByStop.get(line)
    if (map === undefined) {
      map = new Map()
      metroIdByStop.set(line, map)
    }
    map.set(stopId, stationId)
  }
  for (const line of timetable.lines) {
    const byId = new Map(line.stations.map(s => [s.id, s]))
    const minutes = { up: [] as number[], down: [] as number[] }
    for (const pattern of gtfs.patterns) {
      if (pattern.line !== line.id) continue
      const ids = metroIdByStop.get(line.id)
      if (ids === undefined) continue
      const stationIds = pattern.stops.map(id => ids.get(id))
      if (stationIds.some(x => x === undefined)) continue
      if (pattern.seconds.length !== pattern.stops.length) continue
      const timings: StationTiming[] = []
      for (let i = 0; i < pattern.stops.length; i++) {
        const s = byId.get(stationIds[i] as string)
        if (s === undefined) break
        timings.push({ ...s, arrive: pattern.seconds[i], depart: pattern.seconds[i] + DWELL_SECONDS })
      }
      if (timings.length !== pattern.stops.length) continue
      const first = byId.get(stationIds[0] as string) as StationTiming
      const last = byId.get(stationIds[stationIds.length - 1] as string) as StationTiming
      const direction: Direction = last.km > first.km ? 'up' : 'down'
      if (direction === 'up') line.stations = timings
      else line.downTimings = timings
      for (const m of pattern.departures) if (!minutes[direction].includes(m)) minutes[direction].push(m)
    }
    const upLast = line.stations[line.stations.length - 1]
    const downLast = line.downTimings !== undefined ? line.downTimings[line.downTimings.length - 1] : line.stations[0]
    line.runSeconds = Math.max(
      line.stations.length > 0 ? upLast.arrive + TERMINUS_DWELL_SECONDS : line.runSeconds,
      line.downTimings !== undefined && line.downTimings.length > 0 ? downLast.arrive + TERMINUS_DWELL_SECONDS : 0,
    )
    line.tripSeconds = Math.max(upLast.arrive, line.downTimings !== undefined && line.downTimings.length > 0 ? line.downTimings[line.downTimings.length - 1].arrive : 0)
    if (minutes.up.length > 0 || minutes.down.length > 0) {
      line.departureMinutes = { up: minutes.up.sort((a, b) => a - b), down: minutes.down.sort((a, b) => a - b) }
    }
  }
  return timetable
}