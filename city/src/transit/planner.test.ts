import { describe, expect, it } from 'vitest'
import type { StationInfo } from '../contract'
import { buildTimetable } from './timetable'
import { fareFor, findStations, nearestStation, plan } from './planner'

/** Two lines crossing at Sitabuldi, the same fixture as the timetable tests. */
const stations: StationInfo[] = [
  { id: 'khapri', line: 'orange', name: 'Khapri', nameMr: 'खपरी', km: 0, at: { x: -2000, z: 0 } },
  { id: 'itwara', line: 'orange', name: 'Itwara', nameMr: 'इटवारा', km: 2, at: { x: -1000, z: 0 } },
  { id: 'sitabuldi', line: 'orange', name: 'Sitabuldi', nameMr: 'सितबुलदी', km: 4, at: { x: 0, z: 0 } },
  { id: 'airport', line: 'orange', name: 'Airport', nameMr: 'विमानतळ', km: 6, at: { x: 1000, z: 0 } },
  { id: 'sitabuldi', line: 'aqua', name: 'Sitabuldi', nameMr: 'सितबुलदी', km: 0, at: { x: 0, z: 0 } },
  { id: 'ichora', line: 'aqua', name: 'Ichora', nameMr: 'इचोरा', km: 3, at: { x: 0, z: 1500 } },
  { id: 'mohpa', line: 'aqua', name: 'Mohpa', nameMr: 'मोपा', km: 5, at: { x: 0, z: 3000 } },
]

const timetable = buildTimetable({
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
})

/** 08:00 India time on 15 March 2026. */
const morning = Date.UTC(2026, 2, 15, 2, 30)

describe('fareFor', () => {
  it('uses the same tiers as the demo app', () => {
    expect(fareFor(0)).toBe(10)
    expect(fareFor(3)).toBe(10)
    expect(fareFor(3.1)).toBe(15)
    expect(fareFor(6)).toBe(15)
    expect(fareFor(6.1)).toBe(20)
    expect(fareFor(9)).toBe(20)
    expect(fareFor(9.1)).toBe(25)
    expect(fareFor(12)).toBe(25)
    expect(fareFor(12.1)).toBe(30)
    expect(fareFor(18)).toBe(30)
    expect(fareFor(18.1)).toBe(35)
    expect(fareFor(30)).toBe(35)
  })
})

describe('findStations', () => {
  it('matches ids, names and Marathi, case-insensitively', () => {
    expect(findStations(stations, 'khapri').map(s => s.id)).toEqual(['khapri'])
    expect(findStations(stations, 'Khapri').map(s => s.id)).toEqual(['khapri'])
    expect(findStations(stations, 'kha').map(s => s.id)).toEqual(['khapri'])
    expect(findStations(stations, 'सितबुलदी').map(s => s.line).sort()).toEqual(['aqua', 'orange'])
    expect(findStations(stations, 'sitabuldi').map(s => s.line).sort()).toEqual(['aqua', 'orange'])
    expect(findStations(stations, '')).toEqual([])
    expect(findStations(stations, 'nowhere')).toEqual([])
  })
})

describe('nearestStation', () => {
  it('finds the closest station and its walking distance', () => {
    const near = nearestStation(stations, -1050, 50)
    expect(near).not.toBeNull()
    expect(near!.station.id).toBe('itwara')
    expect(near!.metres).toBeCloseTo(Math.hypot(50, 50), 6)
    const far = nearestStation(stations, 5000, 5000)
    expect(far!.station.id).toBe('mohpa')
  })
})

describe('plan', () => {
  it('plans a direct trip on one line', () => {
    const trips = plan(timetable, stations, 'khapri', 'airport', morning)
    expect(trips.length).toBeGreaterThan(0)
    const trip = trips[0]
    expect(trip.legs).toHaveLength(1)
    expect(trip.legs[0].line).toBe('orange')
    expect(trip.legs[0].from.id).toBe('khapri')
    expect(trip.legs[0].to.id).toBe('airport')
    expect(trip.legs[0].toward).toBe('Airport')
    // khapri -> itwara -> sitabuldi -> airport: two intermediate stations.
    expect(trip.legs[0].stops).toBe(2)
    expect(trip.departs).toBeGreaterThanOrEqual(morning)
    expect(trip.arrives).toBeGreaterThan(trip.departs)
    // 6 km -> ₹15.
    expect(trip.fare).toBe(15)
    expect(trip.walkMetres).toBe(0)
  })

  it('plans a change at the interchange with enough time to change', () => {
    const trips = plan(timetable, stations, 'khapri', 'mohpa', morning)
    expect(trips.length).toBeGreaterThan(0)
    const trip = trips[0]
    expect(trip.legs).toHaveLength(2)
    expect(trip.legs[0].line).toBe('orange')
    expect(trip.legs[0].to.id).toBe('sitabuldi')
    expect(trip.legs[1].line).toBe('aqua')
    expect(trip.legs[1].from.id).toBe('sitabuldi')
    expect(trip.legs[1].to.id).toBe('mohpa')
    // At least three minutes at the platform.
    expect(trip.legs[1].departs - trip.legs[0].arrives).toBeGreaterThanOrEqual(180_000)
    // The walking distance includes the 150 m platform change.
    expect(trip.walkMetres).toBeGreaterThanOrEqual(150)
    // 4 + 5 = 9 km -> ₹20.
    expect(trip.fare).toBe(20)
  })

  it('returns at most three trips, soonest first', () => {
    const trips = plan(timetable, stations, 'itwara', 'ichora', morning)
    expect(trips.length).toBeGreaterThan(0)
    expect(trips.length).toBeLessThanOrEqual(3)
    for (let i = 1; i < trips.length; i++) {
      expect(trips[i].departs).toBeGreaterThanOrEqual(trips[i - 1].departs)
    }
  })

  it('rolls into the next morning at night', () => {
    const night = morning + 15 * 3600_000 // 23:00 India time
    const trips = plan(timetable, stations, 'khapri', 'mohpa', night)
    expect(trips.length).toBeGreaterThan(0)
    for (const trip of trips) expect(trip.departs).toBeGreaterThan(night)
  })

  it('walks from a point to the nearest station', () => {
    const trips = plan(timetable, stations, { x: -2050, z: 10 }, 'airport', morning)
    expect(trips.length).toBeGreaterThan(0)
    expect(trips[0].walkMetres).toBeGreaterThanOrEqual(50)
  })

  it('returns nothing for unknown places', () => {
    expect(plan(timetable, stations, 'nowhere', 'airport', morning)).toEqual([])
    expect(plan(timetable, stations, 'khapri', 'nowhere', morning)).toEqual([])
  })

  it('returns nothing when both ends are the same station', () => {
    expect(plan(timetable, stations, 'sitabuldi', 'sitabuldi', morning)).toEqual([])
  })
})