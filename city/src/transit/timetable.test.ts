import { describe, expect, it } from 'vitest'
import {
  ACCEL_MS2, CRUISE_KMH, DWELL_SECONDS, HEADWAY_MIN, MIN_CHANGE_SECONDS,
  SERVICE_END_MIN, SERVICE_START_MIN, TERMINUS_DWELL_SECONDS,
  activeRuns, buildTimetable, directionTimings, loadAt, minutesSinceIndiaMidnight,
  nextDepartures, positionAt, segmentSeconds, serviceDepartureMinutes, startOfIndiaDay,
  type MetroData,
} from './timetable'

/** A small two-line fixture: orange khapri–airport with Sitabuldi, aqua crossing it. */
function fixture(): MetroData {
  return {
    credit: 'test',
    lines: [
      {
        id: 'orange', name: 'Orange Line', color: '#f97316', lengthKm: 6,
        points: [[-2000, 0, 0], [-1000, 0, 2], [0, 0, 4], [1000, 0, 6]],
        stations: [
          { id: 'khapri', name: 'Khapri', nameMr: 'खपरी', lat: 0, lon: 0, km: 0, opened: '2020', layout: 'elevated', interchange: false, x: -2000, z: 0 },
          { id: 'itwara', name: 'Itwara', nameMr: 'इटवारा', lat: 0, lon: 0, km: 2, opened: '2020', layout: 'elevated', interchange: false, x: -1000, z: 0 },
          { id: 'sitabuldi', name: 'Sitabuldi', nameMr: 'सितबुलदी', lat: 0, lon: 0, km: 4, opened: '2020', layout: 'elevated', interchange: true, x: 0, z: 0 },
          { id: 'airport', name: 'Airport', nameMr: 'विमानतळ', lat: 0, lon: 0, km: 6, opened: '2020', layout: 'elevated', interchange: false, x: 1000, z: 0 },
        ],
      },
      {
        id: 'aqua', name: 'Aqua Line', color: '#06b6d4', lengthKm: 5,
        points: [[0, 0, 0], [0, 1500, 3], [0, 3000, 5]],
        stations: [
          { id: 'sitabuldi', name: 'Sitabuldi', nameMr: 'सितबुलदी', lat: 0, lon: 0, km: 0, opened: '2021', layout: 'elevated', interchange: true, x: 0, z: 0 },
          { id: 'ichora', name: 'Ichora', nameMr: 'इचोरा', lat: 0, lon: 0, km: 3, opened: '2021', layout: 'elevated', interchange: false, x: 0, z: 1500 },
          { id: 'mohpa', name: 'Mohpa', nameMr: 'मोपा', lat: 0, lon: 0, km: 5, opened: '2021', layout: 'elevated', interchange: false, x: 0, z: 3000 },
        ],
      },
    ],
  }
}

/** 08:00 India time on 15 March 2026 = 02:30 UTC. */
const morning = Date.UTC(2026, 2, 15, 2, 30)

describe('service window', () => {
  it('runs from 06:00 to 22:00 every 10 minutes', () => {
    const minutes = serviceDepartureMinutes()
    expect(minutes[0]).toBe(SERVICE_START_MIN)
    expect(minutes[minutes.length - 1]).toBe(SERVICE_END_MIN)
    expect(SERVICE_START_MIN).toBe(360)
    expect(SERVICE_END_MIN).toBe(1320)
    expect(HEADWAY_MIN).toBe(10)
    expect(minutes.length).toBe((SERVICE_END_MIN - SERVICE_START_MIN) / HEADWAY_MIN + 1)
    for (let i = 1; i < minutes.length; i++) expect(minutes[i] - minutes[i - 1]).toBe(HEADWAY_MIN)
  })

  it('computes the India day independently of the machine time zone', () => {
    // 18:30 UTC on Jan 15 is 00:00 India time on Jan 16.
    const utcEvening = Date.UTC(2026, 0, 15, 18, 30)
    expect(startOfIndiaDay(utcEvening)).toBe(utcEvening)
    expect(minutesSinceIndiaMidnight(utcEvening)).toBe(0)
    // One hour later is 01:00 India time.
    expect(minutesSinceIndiaMidnight(utcEvening + 3600_000)).toBe(60)
    // A moment just before midnight India time is still the previous day.
    expect(minutesSinceIndiaMidnight(utcEvening - 1)).toBeCloseTo(1440, 3)
    expect(minutesSinceIndiaMidnight(utcEvening - 1)).toBeLessThan(1440)
    expect(startOfIndiaDay(utcEvening - 1)).toBe(utcEvening - 86_400_000)
  })
})

describe('segmentSeconds', () => {
  it('is zero for no distance', () => {
    expect(segmentSeconds(0)).toBe(0)
    expect(segmentSeconds(-100)).toBe(0)
  })

  it('uses a triangular profile for short segments', () => {
    // Peak speed vp = sqrt(100 * 1) = 10 m/s, total 2*vp/a = 20 s.
    expect(segmentSeconds(100)).toBeCloseTo(20, 6)
  })

  it('reaches cruise speed on long segments', () => {
    // v = 40 km/h = 100/9 m/s; accel + decel take 2v/a seconds, the rest cruises at v.
    const v = (CRUISE_KMH * 1000) / 3600
    const distAccel = (v * v) / (2 * ACCEL_MS2)
    expect(segmentSeconds(1000)).toBeCloseTo((2 * v) / ACCEL_MS2 + (1000 - 2 * distAccel) / v, 6)
    expect(segmentSeconds(2000)).toBeCloseTo((2 * v) / ACCEL_MS2 + (2000 - 2 * distAccel) / v, 6)
    // The acceleration penalty is real: slower than the no-acceleration time.
    expect(segmentSeconds(1000)).toBeGreaterThan(1000 / v)
  })

  it('grows with distance', () => {
    let prev = -1
    for (let m = 0; m <= 5000; m += 100) {
      const s = segmentSeconds(m)
      expect(s).toBeGreaterThanOrEqual(prev)
      prev = s
    }
  })

  it('never exceeds the no-acceleration limit by much', () => {
    const v = (CRUISE_KMH * 1000) / 3600
    // Accelerating to cruise takes v/a seconds over v²/2a metres; the penalty is bounded.
    const penalty = 2 * v / ACCEL_MS2 - v / ACCEL_MS2
    expect(segmentSeconds(500) - 500 / v).toBeLessThanOrEqual(penalty + 1e-9)
  })
})

describe('buildTimetable', () => {
  const tt = buildTimetable(fixture())

  it('orders stations by km and adds the 25 s dwell', () => {
    const orange = tt.lines.find(l => l.id === 'orange')
    expect(orange).toBeDefined()
    const up = directionTimings(orange!, 'up')
    expect(up.map(s => s.id)).toEqual(['khapri', 'itwara', 'sitabuldi', 'airport'])
    for (const s of up) expect(s.depart - s.arrive).toBe(DWELL_SECONDS)
    for (let i = 1; i < up.length; i++) {
      expect(up[i].arrive).toBeGreaterThan(up[i - 1].depart)
      // Travel time between neighbours matches the trapezoidal profile.
      const gap = up[i].arrive - up[i - 1].depart
      expect(gap).toBeCloseTo(segmentSeconds((up[i].km - up[i - 1].km) * 1000), 6)
    }
  })

  it('mirrors the timings for the down direction', () => {
    const orange = tt.lines.find(l => l.id === 'orange')!
    const up = directionTimings(orange, 'up')
    const down = directionTimings(orange, 'down')
    expect(down.map(s => s.id)).toEqual([...up.map(s => s.id)].reverse())
    expect(down[0].arrive).toBe(0)
    expect(down[down.length - 1].arrive).toBe(0 + up[up.length - 1].arrive - up[0].arrive)
    // Same total span, reversed.
    expect(down[down.length - 1].arrive).toBeCloseTo(up[up.length - 1].arrive - up[0].arrive, 6)
  })

  it('adds the terminus dwell to the run', () => {
    const orange = tt.lines.find(l => l.id === 'orange')!
    expect(orange.tripSeconds).toBe(orange.stations[orange.stations.length - 1].arrive)
    expect(orange.runSeconds).toBe(orange.tripSeconds + TERMINUS_DWELL_SECONDS)
    expect(TERMINUS_DWELL_SECONDS).toBe(60)
  })
})

describe('positionAt', () => {
  const tt = buildTimetable(fixture())
  const run = { id: 'orange-up-0-360', lineId: 'orange', direction: 'up' as const, departureMin: 360, startMs: morning, endMs: morning + 3600_000 }

  it('stands at the first station before departure', () => {
    const p = positionAt(tt, run, morning)
    expect(p.status).toBe('dwell')
    expect(p.atStationId).toBe('khapri')
    expect(p.speedKmh).toBe(0)
    expect(p.metres).toBe(0)
  })

  it('reports nothing outside the run', () => {
    const before = positionAt(tt, run, morning - 1000)
    expect(before.status).toBe('none')
    const after = positionAt(tt, run, morning + run.endMs)
    expect(after.status).toBe('none')
  })

  it('stops for 25 seconds with doors opening and closing', () => {
    // 2 seconds into the dwell: doors ramping open.
    const open = positionAt(tt, run, morning + 2000)
    expect(open.status).toBe('dwell')
    expect(open.atStationId).toBe('khapri')
    expect(open.speedKmh).toBe(0)
    expect(open.doorOpen).toBeCloseTo(0.5, 6)
    // 10 seconds in: fully open.
    const full = positionAt(tt, run, morning + 10_000)
    expect(full.doorOpen).toBe(1)
    // Last 2 seconds: ramping closed.
    const closing = positionAt(tt, run, morning + 23_000)
    expect(closing.doorOpen).toBeCloseTo(0.5, 6)
  })

  it('moves between stations with zero speed at each end', () => {
    // Khapri departs at morning + 25 s; Itwara is 2000 m away: 180 s of travel.
    const mid = positionAt(tt, run, morning + 25_000 + 90_000)
    expect(mid.status).toBe('moving')
    expect(mid.speedKmh).toBeGreaterThan(0)
    expect(mid.speedKmh).toBeLessThanOrEqual(CRUISE_KMH + 1e-6)
    expect(mid.nextStationId).toBe('itwara')
    // Metres are between the two stations.
    expect(mid.metres).toBeGreaterThan(0)
    expect(mid.metres).toBeLessThan(2000)
  })

  it('moves monotonically along the line', () => {
    const orange = tt.lines.find(l => l.id === 'orange')!
    let prev = -1
    for (let t = 0; t <= orange.runSeconds; t += 5) {
      const p = positionAt(tt, run, morning + t * 1000)
      expect(p.metres).toBeGreaterThanOrEqual(prev - 1e-9)
      prev = p.metres
      expect(p.speedKmh).toBeGreaterThanOrEqual(0)
    }
  })

  it('averages less than cruise speed including the stops', () => {
    const orange = tt.lines.find(l => l.id === 'orange')!
    const totalMetres = orange.stations[orange.stations.length - 1].km * 1000
    const avgKmh = (totalMetres / orange.tripSeconds) * 3.6
    expect(avgKmh).toBeLessThan(CRUISE_KMH)
    expect(avgKmh).toBeGreaterThan(CRUISE_KMH * 0.5)
  })
})

describe('activeRuns', () => {
  const tt = buildTimetable(fixture())

  it('has runs on both lines in both directions during the day', () => {
    const runs = activeRuns(tt, morning)
    expect(runs.length).toBeGreaterThan(0)
    const lines = new Set(runs.map(r => r.lineId))
    const dirs = new Set(runs.map(r => r.direction))
    expect(lines.has('orange')).toBe(true)
    expect(lines.has('aqua')).toBe(true)
    expect(dirs.has('up')).toBe(true)
    expect(dirs.has('down')).toBe(true)
    for (const r of runs) {
      // Every listed run is on the track right now.
      expect(r.startMs).toBeLessThanOrEqual(morning)
      expect(r.endMs).toBeGreaterThanOrEqual(morning)
    }
  })

  it('is empty late at night', () => {
    // 23:30 India time: the last train left at 22:00 and finished by ~22:45.
    const night = morning + 15.5 * 3600_000
    expect(activeRuns(tt, night)).toHaveLength(0)
  })
})

describe('loadAt', () => {
  it('stays within the bounds and changes with time', () => {
    for (let i = 0; i < 200; i++) {
      const l = loadAt('orange-up-0-' + i, morning + i * 60_000)
      expect(l).toBeGreaterThanOrEqual(0.2)
      expect(l).toBeLessThanOrEqual(0.95)
    }
    // Deterministic: same input, same output.
    expect(loadAt('run-1', morning)).toBe(loadAt('run-1', morning))
    // Peak hours are busier than the middle of the night on average.
    // 09:30 India time and 03:30 India time on the same day.
    const peakHour = Date.UTC(2026, 2, 15, 4, 0) // 09:30 IST
    const quietHour = Date.UTC(2026, 2, 14, 22, 0) // 03:30 IST
    let peak = 0
    let quiet = 0
    for (let i = 0; i < 50; i++) {
      peak += loadAt('run-' + i, peakHour + i * 60_000)
      quiet += loadAt('run-' + i, quietHour + i * 60_000)
    }
    expect(peak / 50).toBeGreaterThan(quiet / 50)
  })
})

describe('nextDepartures', () => {
  const tt = buildTimetable(fixture())

  it('lists soonest departures first, none in the past', () => {
    const deps = nextDepartures(tt, 'itwara', morning, 4)
    expect(deps).toHaveLength(4)
    for (let i = 1; i < deps.length; i++) expect(deps[i].at).toBeGreaterThanOrEqual(deps[i - 1].at)
    for (const d of deps) expect(d.at).toBeGreaterThanOrEqual(morning)
    expect(loadAt(deps[0].runId, deps[0].at)).toBe(deps[0].load)
  })

  it('includes both lines at the interchange', () => {
    const deps = nextDepartures(tt, 'sitabuldi', morning, 6)
    const lines = new Set(deps.map(d => d.lineId))
    expect(lines.has('orange')).toBe(true)
    expect(lines.has('aqua')).toBe(true)
  })

  it('rolls into the next morning at night', () => {
    const night = morning + 14.5 * 3600_000 // 22:30 India time
    const deps = nextDepartures(tt, 'khapri', night, 3)
    expect(deps).toHaveLength(3)
    for (const d of deps) expect(d.at).toBeGreaterThan(night)
    // The first departure is the next morning, not tonight.
    const first = deps[0].at
    const hoursIndia = ((first / 3600_000 + 5.5) % 24)
    expect(hoursIndia).toBeGreaterThanOrEqual(6)
    expect(hoursIndia).toBeLessThan(7)
  })

  it('returns nothing for an unknown station', () => {
    expect(nextDepartures(tt, 'nowhere', morning)).toHaveLength(0)
  })

  it('respects the minimum change time constant', () => {
    expect(MIN_CHANGE_SECONDS).toBe(180)
  })
})