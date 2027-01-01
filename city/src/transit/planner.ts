/**
 * The trip planner: pure functions over the timetable. A trip is one leg on a
 * shared line, or two legs with a change at an interchange station (at least three
 * minutes at the platform). Points are resolved to the nearest station; strings are
 * matched against station ids and names, English or Marathi.
 */
import type { StationInfo, Trip } from '../contract'
import { departureMinutesFor, directionTimings, MIN_CHANGE_SECONDS, startOfIndiaDay, type LineTimetable, type Timetable } from './timetable'

/** Fare in whole rupees by distance along the lines; the tiers are the fallback when the feed has no fare. */
export function fareFor(km: number): number {
  if (km <= 3) return 10
  if (km <= 6) return 15
  if (km <= 9) return 20
  if (km <= 12) return 25
  if (km <= 18) return 30
  return 35
}

/** Seconds of walking for `metres` at 5 km/h. */
function walkSeconds(metres: number): number {
  return (metres / 1000) * 3600 / 5
}

/** Finds the stations matching a query: id or name, English or Marathi, case-insensitive. */
export function findStations(stations: StationInfo[], query: string): StationInfo[] {
  const q = query.trim().toLowerCase()
  if (q === '') return []
  return stations.filter(s => s.id.toLowerCase() === q || s.name.toLowerCase() === q || s.nameMr === query.trim() || s.name.toLowerCase().startsWith(q) || (s.nameMr !== '' && s.nameMr.toLowerCase().includes(q)))
}

/** The station nearest to a point, with the walking distance in metres. */
export function nearestStation(stations: StationInfo[], x: number, z: number): { station: StationInfo; metres: number } | null {
  let best: { station: StationInfo; metres: number } | null = null
  for (const s of stations) {
    const d = Math.hypot(s.at.x - x, s.at.z - z)
    if (best === null || d < best.metres) best = { station: s, metres: d }
  }
  return best
}

interface Route {
  /** The line of the first leg. */
  lineA: string
  /** The line of the second leg, null for a direct trip. */
  lineB: string | null
  /** The interchange station id for a change, null for a direct trip. */
  viaId: string | null
}

function entriesOf(stations: StationInfo[], id: string, line?: string): StationInfo[] {
  return stations.filter(s => s.id === id && (line === undefined || s.line === line))
}

function resolve(stations: StationInfo[], place: { x: number; z: number } | string): { station: StationInfo; metres: number } | null {
  if (typeof place === 'string') {
    const matches = findStations(stations, place)
    return matches.length > 0 ? { station: matches[0], metres: 0 } : null
  }
  return nearestStation(stations, place.x, place.z)
}

function routesBetween(stations: StationInfo[], from: StationInfo, to: StationInfo): Route[] {
  const routes: Route[] = []
  if (from.id === to.id && from.line === to.line) return routes
  const fromLines = [...new Set(entriesOf(stations, from.id).map(s => s.line))]
  const toLines = [...new Set(entriesOf(stations, to.id).map(s => s.line))]
  for (const lineA of fromLines) {
    for (const lineB of toLines) {
      if (lineA === lineB) {
        routes.push({ lineA, lineB: null, viaId: null })
        continue
      }
      const idsOnA = new Set(stations.filter(s => s.line === lineA).map(s => s.id))
      for (const s of stations) {
        if (s.line !== lineB) continue
        if (idsOnA.has(s.id) && s.id !== from.id && s.id !== to.id) routes.push({ lineA, lineB, viaId: s.id })
      }
    }
  }
  return routes
}


function directionFor(line: LineTimetable, fromId: string, toId: string): 'up' | 'down' | null {
  const a = line.stations.find(s => s.id === fromId)
  const b = line.stations.find(s => s.id === toId)
  if (a === undefined || b === undefined || a.km === b.km) return null
  return b.km > a.km ? 'up' : 'down'
}

/** Up to `count` run starts, each origin departure at or after `notBeforeMs`, rolling into the next morning. */
function candidateRuns(line: LineTimetable, notBeforeMs: number, count: number): number[] {
  const out: number[] = []
  let cursor = notBeforeMs
  for (let day = 0; day < 2 && out.length < count; day++) {
    const dayStart = startOfIndiaDay(notBeforeMs) + day * 86_400_000
    for (const m of departureMinutesFor(line, 'up').concat(departureMinutesFor(line, 'down'))) {
      const start = dayStart + m * 60_000
      if (start >= cursor) {
        out.push(start)
        cursor = start + 1000
      }
      if (out.length >= count) break
    }
  }
  return out
}

function legFor(timetable: Timetable, lineId: string, direction: 'up' | 'down', fromId: string, toId: string, startMs: number, notBeforeMs: number): Trip['legs'][number] | null {
  const line = timetable.lines.find(l => l.id === lineId)
  if (line === undefined) return null
  const timings = directionTimings(line, direction)
  const fromIdx = timings.findIndex(s => s.id === fromId)
  const toIdx = timings.findIndex(s => s.id === toId)
  if (fromIdx < 0 || toIdx < 0) return null
  const departs = startMs + timings[fromIdx].arrive * 1000
  if (departs < notBeforeMs) return null
  const arrives = startMs + timings[toIdx].arrive * 1000
  const from = timings[fromIdx]
  const to = timings[toIdx]
  return {
    line: line.id,
    from: { id: from.id, line: line.id, name: from.name, nameMr: from.nameMr, km: from.km, at: { x: from.x, z: from.z } },
    to: { id: to.id, line: line.id, name: to.name, nameMr: to.nameMr, km: to.km, at: { x: to.x, z: to.z } },
    toward: direction === 'up' ? line.stations[line.stations.length - 1].name : line.stations[0].name,
    departs,
    arrives,
    stops: Math.max(0, Math.abs(toIdx - fromIdx) - 1),
  }
}

function tripFor(timetable: Timetable, route: Route, from: StationInfo, to: StationInfo, walkMetres: number, notBefore: number, runIndex: number, fareOf?: (from: StationInfo, to: StationInfo) => number | undefined): Trip | null {
  const lineA = timetable.lines.find(l => l.id === route.lineA)
  if (lineA === undefined) return null
  const starts = candidateRuns(lineA, notBefore, 3)
  const start = starts[runIndex]
  if (start === undefined) return null
  const dirA = directionFor(lineA, from.id, route.viaId ?? to.id)
  if (dirA === null) return null
  const leg1 = legFor(timetable, route.lineA, dirA, from.id, route.viaId ?? to.id, start, notBefore)
  if (leg1 === null) return null
  const legs = [leg1]
  let walk = walkMetres
  if (route.lineB !== null && route.viaId !== null) {
    const lineB = timetable.lines.find(l => l.id === route.lineB)
    if (lineB === undefined) return null
    const dirB = directionFor(lineB, route.viaId, to.id)
    if (dirB === null) return null
    // The second leg is its own train: the first run leaving after the change.
    const notBefore2 = leg1.arrives + MIN_CHANGE_SECONDS * 1000
    const starts2 = candidateRuns(lineB, notBefore2, 1)
    const start2 = starts2[0]
    if (start2 === undefined) return null
    const leg2 = legFor(timetable, route.lineB, dirB, route.viaId, to.id, start2, notBefore2)
    if (leg2 === null) return null
    legs.push(leg2)
    walk += 150
  }
  const km = legs.reduce((sum, leg) => sum + Math.abs(leg.to.km - leg.from.km), 0)
  const fare = fareOf !== undefined ? fareOf(from, to) ?? fareFor(km) : fareFor(km)
  return { legs, walkMetres: Math.round(walk), departs: legs[0].departs, arrives: legs[legs.length - 1].arrives, fare }
}

/**
 * Up to three trips from one place to another, soonest first: direct on a shared
 * line, or with one change at an interchange. At night the search rolls into the
 * following morning, so there is always something to show while the network is open.
 */
export function plan(timetable: Timetable, stations: StationInfo[], from: { x: number; z: number } | string, to: { x: number; z: number } | string, atMs: number, fareOf?: (from: StationInfo, to: StationInfo) => number | undefined): Trip[] {
  const fromStation = resolve(stations, from)
  const toStation = resolve(stations, to)
  if (fromStation === null || toStation === null) return []
  const routes = routesBetween(stations, fromStation.station, toStation.station)
  if (routes.length === 0) return []
  const trips: Trip[] = []
  const notBefore = atMs + walkSeconds(Math.round(fromStation.metres)) * 1000
  for (const route of routes) {
    for (let runIndex = 0; runIndex < 3; runIndex++) {
      const trip = tripFor(timetable, route, fromStation.station, toStation.station, Math.round(fromStation.metres), notBefore, runIndex, fareOf)
      if (trip !== null) trips.push(trip)
    }
  }
  trips.sort((a, b) => a.departs - b.departs || a.arrives - b.arrives)
  const out: Trip[] = []
  for (const t of trips) {
    const duplicate = out.some(o => o.departs === t.departs && o.legs.length === t.legs.length && o.legs[0].from.id === t.legs[0].from.id && o.legs[o.legs.length - 1].to.id === t.legs[t.legs.length - 1].to.id)
    if (!duplicate) out.push(t)
    if (out.length >= 3) break
  }
  return out
}