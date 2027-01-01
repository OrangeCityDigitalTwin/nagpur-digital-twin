/**
 * The metro timetable: pure functions over the line data, no rendering.
 * Service runs 06:00 to 22:00 India time, a train every 10 minutes from each
 * end, 25 seconds at every station. All times are milliseconds since the epoch;
 * the service window is computed in fixed India offset minutes, so results do
 * not depend on the machine time zone.
 */

export interface StationInput {
  id: string
  name: string
  nameMr: string
  lat: number
  lon: number
  km: number
  opened: string
  layout: string
  interchange: boolean
  x: number
  z: number
}

export interface LineInput {
  id: string
  name: string
  color: string
  lengthKm: number
  /** Track points [x, z, km] in metres, first absolute then steps are already resolved. */
  points: [number, number, number][]
  stations: StationInput[]
}

export interface MetroData {
  credit: string
  lines: LineInput[]
}

/** India has a single time zone, UTC+05:30 all year. */
export const IST_OFFSET_MIN = 330
/** The first train leaves each end at 06:00 India time. */
export const SERVICE_START_MIN = 360
/** The last train leaves each end at 22:00 India time. */
export const SERVICE_END_MIN = 1320
/** Trains leave every 10 minutes. */
export const HEADWAY_MIN = 10
/** Seconds a train stops at every station. */
export const DWELL_SECONDS = 25
/** Cruising speed between stations, in km/h. */
export const CRUISE_KMH = 40
/** Acceleration and braking, in m/s². */
export const ACCEL_MS2 = 1.0
/** Seconds of doors opening and closing at each end of the stop. */
export const DOOR_RAMP_SECONDS = 4
/** Minimum change time at an interchange, in seconds. */
export const MIN_CHANGE_SECONDS = 180
/** Seconds after the last arrival the train stays at the terminus platform. */
export const TERMINUS_DWELL_SECONDS = 60

/** Every departure minute of a day, India time: 360, 370, ..., 1320. */
export function serviceDepartureMinutes(): number[] {
  const minutes: number[] = []
  for (let m = SERVICE_START_MIN; m <= SERVICE_END_MIN; m += HEADWAY_MIN) minutes.push(m)
  return minutes
}

/** Midnight (00:00) of the India day `at` lies in, in milliseconds. */
export function startOfIndiaDay(atMs: number): number {
  const istMinutes = atMs / 60_000 + IST_OFFSET_MIN
  const dayIndex = Math.floor(istMinutes / 1440)
  return (dayIndex * 1440 - IST_OFFSET_MIN) * 60_000
}

/** Minutes since India midnight, as a float in [0, 1440). */
export function minutesSinceIndiaMidnight(atMs: number): number {
  const istMinutes = atMs / 60_000 + IST_OFFSET_MIN
  return ((istMinutes % 1440) + 1440) % 1440
}

/** Time in seconds of one segment of `metres`, accelerating to cruise and braking into the next station. */
export function segmentSeconds(metres: number): number {
  if (metres <= 0) return 0
  const v = (CRUISE_KMH * 1000) / 3600
  const distAccel = (v * v) / (2 * ACCEL_MS2)
  if (metres <= 2 * distAccel) {
    // Triangular profile: never reaches cruise speed.
    const vp = Math.sqrt(metres * ACCEL_MS2)
    return (2 * vp) / ACCEL_MS2
  }
  // Accel + decel each take v/a seconds; the rest is cruised at v.
  return (2 * v) / ACCEL_MS2 + (metres - 2 * distAccel) / v
}

export interface StationTiming {
  id: string
  name: string
  nameMr: string
  km: number
  x: number
  z: number
  interchange: boolean
  layout: string
  /** Seconds since the run start when the train arrives at this station. */
  arrive: number
  /** Seconds since the run start when the train leaves this station. */
  depart: number
}

export interface LineTimetable {
  id: string
  name: string
  color: string
  lengthKm: number
  /** Stations in track order (increasing km). */
  stations: StationTiming[]
  /** Seconds from the first departure to the last arrival, one way. */
  tripSeconds: number
  /** Seconds from the first departure to the end of the terminus stop. */
  runSeconds: number
  /** Departure minutes of the day per direction, from the open GTFS feed; absent directions keep the 10-minute headway. */
  departureMinutes?: { up: number[]; down: number[] }
  /** Station timings of the down direction from the feed; absent mirrors the up timings. */
  downTimings?: StationTiming[]
}

export interface Timetable {
  lines: LineTimetable[]
}

/** Builds the timetable of both lines: arrival and departure seconds per station, per direction. */
export function buildTimetable(data: MetroData): Timetable {
  const lines: LineTimetable[] = data.lines.map(line => {
    const ordered = [...line.stations].sort((a, b) => a.km - b.km)
    const stations: StationTiming[] = []
    let seconds = 0
    for (let i = 0; i < ordered.length; i++) {
      const s = ordered[i]
      if (i > 0) {
        const prev = ordered[i - 1]
        seconds += segmentSeconds(Math.abs(s.km - prev.km) * 1000)
      }
      const arrive = seconds
      stations.push({ id: s.id, name: s.name, nameMr: s.nameMr, km: s.km, x: s.x, z: s.z, interchange: s.interchange, layout: s.layout, arrive, depart: arrive + DWELL_SECONDS })
      seconds += DWELL_SECONDS
    }
    const tripSeconds = stations.length > 0 ? stations[stations.length - 1].arrive : 0
    return { id: line.id, name: line.name, color: line.color, lengthKm: line.lengthKm, stations, tripSeconds, runSeconds: tripSeconds + TERMINUS_DWELL_SECONDS }
  })
  return { lines }
}

export type Direction = 'up' | 'down'

export interface TrainRun {
  id: string
  lineId: string
  direction: Direction
  /** Departure minute of the day, India time (360..1320). */
  departureMin: number
  /** Milliseconds of the departure from the origin end. */
  startMs: number
  /** Milliseconds the train ends its stop at the far end. */
  endMs: number
}

/** The station timings for one direction: 'up' follows increasing km, 'down' decreasing. */
export function directionTimings(line: LineTimetable, direction: Direction): StationTiming[] {
  if (direction === 'up') return line.stations
  if (line.downTimings !== undefined) return line.downTimings
  const timings = [...line.stations].reverse()
  // Shift the reversed timings so the run starts at 0 again.
  const last = timings[0]
  const span = last.arrive
  return timings.map(s => {
    const arrive = span - s.arrive
    return { ...s, arrive, depart: arrive + DWELL_SECONDS }
  })
}

/** The departure minutes of the day for one direction: the feed's list when it matched, else the 10-minute headway. */
export function departureMinutesFor(line: LineTimetable, direction: Direction): number[] {
  return line.departureMinutes?.[direction] ?? serviceDepartureMinutes()
}

/** Every run of the India day `atMs` that is still on the track at that moment. */
export function activeRuns(timetable: Timetable, atMs: number, dayOffset = 0): TrainRun[] {
  const dayStart = startOfIndiaDay(atMs) + dayOffset * 86_400_000
  const runs: TrainRun[] = []
  for (const line of timetable.lines) {
    for (const direction of ['up', 'down'] as Direction[]) {
      for (const min of departureMinutesFor(line, direction)) {
        const startMs = dayStart + min * 60_000
        const endMs = startMs + line.runSeconds * 1000
        if (atMs >= startMs && atMs <= endMs) {
          runs.push({ id: `${line.id}-${direction}-${dayOffset}-${min}`, lineId: line.id, direction, departureMin: min, startMs, endMs })
        }
      }
    }
  }
  return runs.sort((a, b) => a.startMs - b.startMs)
}

export type TrainStatus = 'none' | 'moving' | 'dwell'

export interface TrainPosition {
  runId: string
  lineId: string
  direction: Direction
  /** Metres along the line, in the direction of travel. */
  metres: number
  /** Speed in km/h, 0 while standing at a station. */
  speedKmh: number
  status: TrainStatus
  /** Station the train stands at, or undefined while moving. */
  atStationId: string | undefined
  /** Next station and its arrival time in milliseconds. */
  nextStationId: string | undefined
  nextAt: number
  /** Door opening 0..1: ramps open, holds, ramps closed during the stop. */
  doorOpen: number
}

/** Smoothstep: eases the train out of a station and into the next one. */
function smooth(u: number): number {
  return u * u * (3 - 2 * u)
}

/** Where a run is at `atMs`: position, speed, status and doors. */
export function positionAt(timetable: Timetable, run: TrainRun, atMs: number): TrainPosition {
  const line = timetable.lines.find(l => l.id === run.lineId)
  if (line === undefined) throw new Error(`unknown line ${run.lineId}`)
  const timings = directionTimings(line, run.direction)
  const t = (atMs - run.startMs) / 1000
  if (t < 0 || t > line.runSeconds) {
    return { runId: run.id, lineId: run.lineId, direction: run.direction, metres: 0, speedKmh: 0, status: 'none', atStationId: undefined, nextStationId: undefined, nextAt: 0, doorOpen: 0 }
  }
  // Dwell at a station.
  for (const s of timings) {
    if (t >= s.arrive && t <= s.depart) {
      const dt = t - s.arrive
      const doorOpen = Math.min(1, Math.max(0, Math.min(dt / DOOR_RAMP_SECONDS, (s.depart - t) / DOOR_RAMP_SECONDS)))
      return { runId: run.id, lineId: run.lineId, direction: run.direction, metres: s.km * 1000, speedKmh: 0, status: 'dwell', atStationId: s.id, nextStationId: nextStationId(timetable, line, run.direction, s.id), nextAt: nextAtMs(run, s, timings), doorOpen }
    }
  }
  // Between two stations: find the segment.
  for (let i = 0; i < timings.length - 1; i++) {
    const a = timings[i]
    const b = timings[i + 1]
    if (t > a.depart && t < b.arrive) {
      const segSeconds = b.arrive - a.depart
      const u = segSeconds > 0 ? (t - a.depart) / segSeconds : 1
      const eased = smooth(u)
      const metres = (a.km + (b.km - a.km) * eased) * 1000
      // Derivative of the smoothstep gives the speed, zero at both ends.
      const speed = segSeconds > 0 ? ((b.km - a.km) * 6 * u * (1 - u)) / segSeconds * 3.6 : 0
      return { runId: run.id, lineId: run.lineId, direction: run.direction, metres, speedKmh: Math.abs(speed), status: 'moving', atStationId: undefined, nextStationId: b.id, nextAt: run.startMs + b.arrive * 1000, doorOpen: 0 }
    }
  }
  // At the very end of the run: the train waits at the terminus platform.
  const last = timings[timings.length - 1]
  return { runId: run.id, lineId: run.lineId, direction: run.direction, metres: last.km * 1000, speedKmh: 0, status: 'dwell', atStationId: last.id, nextStationId: undefined, nextAt: 0, doorOpen: Math.max(0, Math.min(1, (line.runSeconds - t) / DOOR_RAMP_SECONDS)) }
}

function nextStationId(timetable: Timetable, line: LineTimetable, direction: Direction, fromId: string): string | undefined {
  const timings = directionTimings(line, direction)
  const idx = timings.findIndex(s => s.id === fromId)
  if (idx < 0 || idx + 1 >= timings.length) return undefined
  return timings[idx + 1].id
}

function nextAtMs(run: TrainRun, station: StationTiming, timings: StationTiming[]): number {
  const idx = timings.findIndex(s => s.id === station.id)
  const next = idx >= 0 && idx + 1 < timings.length ? timings[idx + 1] : undefined
  return run.startMs + (next !== undefined ? next.arrive : station.depart) * 1000
}

/** Deterministic pseudo-random load between 0.2 and 0.95 for a run at a moment. */
export function loadAt(runId: string, atMs: number): number {
  let h = 2166136261
  for (let i = 0; i < runId.length; i++) {
    h ^= runId.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  h = (h + Math.floor(atMs / 60_000)) >>> 0
  // Peak hours are judged in India time, not the machine's zone.
  const hour = Math.floor(minutesSinceIndiaMidnight(atMs) / 60)
  // Morning and evening peaks are busier.
  const peak = hour >= 8 && hour <= 11 ? 0.25 : hour >= 17 && hour <= 20 ? 0.2 : 0
  const base = 0.2 + ((h % 1000) / 1000) * 0.4 + peak
  return Math.min(0.95, Math.max(0.2, base))
}

export interface Departure {
  lineId: string
  /** Name of the last station of the direction, the destination. */
  to: string
  at: number
  load: number
  runId: string
}

/** The next departures from a station, soonest first; rolls into the following day at night. */
export function nextDepartures(timetable: Timetable, stationId: string, atMs: number, count = 4): Departure[] {
  const out: Departure[] = []
  for (let dayOffset = 0; dayOffset < 2 && out.length < count; dayOffset++) {
    const dayStart = startOfIndiaDay(atMs) + dayOffset * 86_400_000
    for (const line of timetable.lines) {
      const timingsUp = directionTimings(line, 'up')
      const timingsDown = directionTimings(line, 'down')
      for (const direction of ['up', 'down'] as Direction[]) {
        const timings = direction === 'up' ? timingsUp : timingsDown
        const idx = timings.findIndex(s => s.id === stationId)
        if (idx < 0) continue
        const terminus = direction === 'up' ? line.stations[line.stations.length - 1] : line.stations[0]
        for (const min of departureMinutesFor(line, direction)) {
          const runStart = dayStart + min * 60_000
          const stationArrival = runStart + timings[idx].arrive * 1000
          if (stationArrival < atMs) continue
          const runId = `${line.id}-${direction}-${dayOffset}-${min}`
          out.push({ lineId: line.id, to: terminus.name, at: stationArrival, load: loadAt(runId, stationArrival), runId })
        }
      }
    }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, count)
}