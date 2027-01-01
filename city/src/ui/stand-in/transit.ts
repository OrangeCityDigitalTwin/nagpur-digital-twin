/**
 * Stand-in transit: stations, trains running on the viaduct (built here as
 * moving meshes so world/ and transit/ can be reviewed apart), departures and
 * the trip planner. Reads city/public/data/metro.json through the shared
 * loader; when the real transit/ is merged this file goes away.
 */
import * as THREE from 'three'
import type { StationInfo, Spot, Transit, TrainInfo, Trip } from '../../contract'
import { cityData, type RawLine, type RawStation } from './data'
import { polyline, pointAt, type Polyline } from '../lib/geo'
import { fareFor } from '../lib/format'

const SPEED = 9.2 // metres per second, about 33 km/h including stops
const DWELL = 25_000 // ms at each station
const FIRST = 360 // 06:00 in IST minutes
const LAST = 1320 // 22:00
const HEADWAY = 10 // minutes

interface Slot { dir: 1 | -1; departAt: number; journey: number; stations: number[] }

interface TrainState {
  line: RawLine
  dir: 1 | -1
  slot: number
  group: THREE.Group
  cars: THREE.Mesh[]
  timeline: { s0: number; s1: number; t0: number; t1: number }[]
  dwells: { s: number; t0: number; t1: number; station: number }[]
  pl: Polyline
  stationArcs: number[]
  load: number
}

function istMinutes(ms: number): number {
  return ms / 60_000 + 330 // IST is UTC+5:30
}

function msFromIst(minutes: number): number {
  const d = new Date()
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
  return midnight + (minutes - 330) * 60_000
}

function nextSlot(minutes: number): number {
  const k = Math.ceil((minutes - FIRST) / HEADWAY)
  let s = FIRST + k * HEADWAY
  if (s > LAST) s = (Math.floor(minutes / 1440) + 1) * 1440 + FIRST
  return s
}

function hashOf(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h
}

function loadFor(stationKey: string, slot: number): number {
  const hour = (FIRST + (slot % 1440)) % 1440 / 60
  const peak = (hour >= 8 && hour <= 10) || (hour >= 17 && hour <= 20) ? 0.25 : 0
  const base = 0.25 + ((hashOf(`${stationKey}:${slot}`) % 1000) / 1000) * 0.5
  return Math.min(0.97, base + peak)
}

export function createTransit(world: import('../../contract').World): Transit {
  let stations: StationInfo[] = []
  const byKey = new Map<string, StationInfo>()
  const byName = new Map<string, StationInfo>()
  const lineById = new Map<string, RawLine>()
  const trains: TrainState[] = []
  const lineCache = new Map<string, { pl: Polyline; stationArcs: number[] }>()
  let readyResolve: () => void = () => {}
  const ready = new Promise<void>((resolve) => { readyResolve = resolve })
  let simNow = Date.now()

  function lineGeom(line: RawLine) {
    let g = lineCache.get(line.id)
    if (g) return g
    const pts = line.points.map((p) => ({ x: p[0], z: p[1] }))
    const pl = polyline(pts)
    // project each station onto the polyline to get its arc position
    const stationArcs: number[] = []
    for (const st of line.stations) {
      let best = 0
      let bestD = Infinity
      for (let i = 0; i < pl.pts.length - 1; i++) {
        const a = pl.pts[i]
        const b = pl.pts[i + 1]
        const dx = b.x - a.x
        const dz = b.z - a.z
        const len2 = dx * dx + dz * dz
        const t = len2 > 0 ? Math.max(0, Math.min(1, ((st.x - a.x) * dx + (st.z - a.z) * dz) / len2)) : 0
        const d = Math.hypot(st.x - (a.x + dx * t), st.z - (a.z + dz * t))
        if (d < bestD) { bestD = d; best = pl.cum[i] + t * Math.sqrt(len2) }
      }
      stationArcs.push(best)
    }
    g = { pl, stationArcs }
    lineCache.set(line.id, g)
    return g
}

  function buildTrains(): void {
    for (const line of stationLines) {
      const g = lineGeom(line)
      for (const dir of [1, -1] as const) {
        const order = dir === 1 ? line.stations.map((_, i) => i) : line.stations.map((_, i) => line.stations.length - 1 - i)
        // timeline: depart first station, dwell, travel, dwell at each next station
        let t = 0
        const timeline: TrainState['timeline'] = []
        const dwells: TrainState['dwells'] = []
        for (let k = 0; k < order.length - 1; k++) {
          const i0 = order[k]
          const i1 = order[k + 1]
          const s0 = g.stationArcs[i0]
          const s1 = g.stationArcs[i1]
          const dist = Math.abs(s1 - s0)
          const travel = (dist / SPEED) * 1000
          timeline.push({ s0, s1, t0: t, t1: t + travel })
          t += travel
          dwells.push({ s: s1, t0: t, t1: t + DWELL, station: i1 })
          t += DWELL
        }
        const journey = t
        for (let slot = FIRST; slot <= LAST; slot += HEADWAY) {
          const group = new THREE.Group()
          group.userData.pick = 'train'
          const bodyMat = new THREE.MeshLambertMaterial({ color: '#ece7dd' })
          bodyMat.name = 'glow-train'
          const stripeMat = new THREE.MeshLambertMaterial({ color: line.color })
          stripeMat.name = 'glow-stripe'
          const cars: THREE.Mesh[] = []
          for (let c = 0; c < 3; c++) {
            const car = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.4, 16), bodyMat)
            car.position.set(0, 1.7, -8 - c * 17)
            const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.5, 15), stripeMat)
            stripe.position.set(0, 3.1, -8 - c * 17)
            car.add(stripe)
            group.add(car)
            cars.push(car)
          }
          group.visible = false
          const metroGroup = world.scene.getObjectByName('metro')
          ;(metroGroup ?? world.scene).add(group)
          trains.push({ line, dir, slot, group, cars, timeline, dwells, pl: g.pl, stationArcs: g.stationArcs, load: 0 })
        }
      }
    }
  }

  const stationLines: RawLine[] = []

  function resolveStation(input: string): StationInfo | undefined {
    const key = input.toLowerCase()
    return byKey.get(key) ?? byName.get(key)
  }

  function nearestStation(at: Spot): { station: StationInfo; metres: number } {
    let best: StationInfo | undefined
    let bestD = Infinity
    for (const st of stations) {
      const d = Math.hypot(st.at.x - at.x, st.at.z - at.z)
      if (d < bestD) { bestD = d; best = st }
    }
    return { station: best as StationInfo, metres: Math.round(bestD) }
  }

  function updateTrains(now: number): void {
    for (const tr of trains) {
      const departAt = msFromIst(tr.slot)
      const local = now - departAt
      if (local < 0 || local > tr.timeline[tr.timeline.length - 1].t1 + DWELL) {
        tr.group.visible = false
        continue
      }
      tr.group.visible = true
      let s = tr.timeline[0].s0
      let heading = 0
      let stopped = false
      for (const seg of tr.timeline) {
        if (local >= seg.t0 && local <= seg.t1) {
          const f = seg.t1 > seg.t0 ? (local - seg.t0) / (seg.t1 - seg.t0) : 0
          s = seg.s0 + (seg.s1 - seg.s0) * f
          const p1 = pointAt(tr.pl, Math.min(tr.pl.total, s + 2))
          heading = p1.heading
          stopped = false
          break
        }
      }
      for (const d of tr.dwells) {
        if (local >= d.t0 && local <= d.t1) {
          s = d.s
          stopped = true
          break
        }
      }
      const { at, heading: h } = pointAt(tr.pl, s)
      tr.group.position.set(at.x, 9.8, at.z)
      if (!stopped) tr.group.rotation.y = h + (tr.dir === -1 ? Math.PI : 0)
    }
  }

  function trainInfo(tr: TrainState, now: number): TrainInfo | undefined {
    const local = now - msFromIst(tr.slot)
    const last = tr.timeline[tr.timeline.length - 1]
    if (local < 0 || local > last.t1 + DWELL) return undefined
    // next station ahead
    let s = last.s0
    for (const seg of tr.timeline) {
      if (local >= seg.t0 && local <= seg.t1) { s = seg.s0 + (seg.s1 - seg.s0) * ((local - seg.t0) / (seg.t1 - seg.t0)); break }
    }
    for (const d of tr.dwells) if (local >= d.t0 && local <= d.t1) s = d.s
    const order = tr.dir === 1
      ? tr.line.stations.map((_, i) => i)
      : tr.line.stations.map((_, i) => tr.line.stations.length - 1 - i)
    let nextIdx = -1
    let nextAt = 0
    for (let k = 0; k < order.length - 1; k++) {
      const i1 = order[k + 1]
      const arc = tr.stationArcs[i1]
      if (tr.dir === 1 ? arc > s + 1 : arc < s - 1) {
        nextIdx = i1
        nextAt = msFromIst(tr.slot) + tr.dwells[k].t0
        break
      }
    }
    const fromIdx = order[0]
    const toIdx = order[order.length - 1]
    return {
      id: `${tr.line.id}-${tr.dir}-${tr.slot}`,
      line: tr.line.id,
      from: tr.line.stations[fromIdx].name,
      to: tr.line.stations[toIdx].name,
      next: nextIdx >= 0 ? tr.line.stations[nextIdx].name : 'terminus',
      nextAt: nextIdx >= 0 ? nextAt : msFromIst(tr.slot) + last.t1 + DWELL,
      load: tr.load,
      object: tr.group,
    }
  }

  function planLeg(line: RawLine, fromIdx: number, toIdx: number, departs: number): { leg: Trip['legs'][number]; arrives: number; km: number } {
    const g = lineGeom(line)
    const dir = toIdx > fromIdx ? 1 : -1
    const s0 = g.stationArcs[fromIdx]
    const s1 = g.stationArcs[toIdx]
    const km = Math.abs(s1 - s0) / 1000
    const stops = Math.abs(toIdx - fromIdx)
    // travel time with dwells at intermediate stations
    let travel = 0
    const lo = Math.min(fromIdx, toIdx)
    const hi = Math.max(fromIdx, toIdx)
    for (let i = lo; i < hi; i++) {
      travel += Math.abs(g.stationArcs[i + 1] - g.stationArcs[i]) / SPEED * 1000
      if (i + 1 < hi) travel += DWELL
    }
    const nextName = toIdx + dir >= 0 && toIdx + dir < line.stations.length
      ? line.stations[toIdx + dir].name
      : 'terminus'
    return {
      leg: {
        line: line.id,
        from: stations.find((st) => st.id === `${line.id}-${line.stations[fromIdx].id}`) as StationInfo,
        to: stations.find((st) => st.id === `${line.id}-${line.stations[toIdx].id}`) as StationInfo,
        toward: nextName,
        departs,
        arrives: departs + travel,
        stops,
      },
      arrives: departs + travel,
      km,
    }
  }

  const transit: Transit = {
    get stations() { return stations },
    trains() {
      return trains.map((tr) => trainInfo(tr, simNow)).filter((t): t is TrainInfo => t !== undefined)
    },
    departures(stationId, count = 4) {
      const st = byKey.get(stationId.toLowerCase())
      if (!st) return []
      const nowMin = istMinutes(simNow)
      const out: { line: string; to: string; at: number; load: number }[] = []
      for (const line of stationLines) {
        const idx = line.stations.findIndex((s) => `${line.id}-${s.id}` === stationId)
        if (idx < 0) continue
        for (const dir of [1, -1] as const) {
          const order = dir === 1 ? line.stations : [...line.stations].reverse()
          const pos = order.findIndex((s) => `${line.id}-${s.id}` === stationId)
          const nextIdx = pos + (dir === 1 ? 1 : -1)
          if (nextIdx < 0 || nextIdx >= order.length) continue
          let slot = nextSlot(nowMin)
          for (let n = 0; n < count; n++) {
            if (slot > LAST) break
            out.push({ line: line.id, to: order[nextIdx].name, at: msFromIst(slot), load: loadFor(stationId, slot + (dir === 1 ? 0 : 5) + n * 7) })
            slot += HEADWAY
          }
        }
      }
      out.sort((a, b) => a.at - b.at)
      return out.slice(0, count)
    },
    plan(from, to, at) {
      const results: Trip[] = []
      const fromSpot = typeof from === 'string' ? undefined : from
      const toSpot = typeof to === 'string' ? undefined : to
      const fromSt = typeof from === 'string' ? resolveStation(from) : undefined
      const toSt = typeof to === 'string' ? resolveStation(to) : undefined
      if (typeof from === 'string' && !fromSt) return results
      if (typeof to === 'string' && !toSt) return results
      const fromFinal = fromSt ?? nearestStation(fromSpot as Spot).station
      const toFinal = toSt ?? nearestStation(toSpot as Spot).station
      if (!fromFinal || !toFinal) return results
      const fromMetres = fromSt ? 0 : nearestStation(fromSpot as Spot).metres
      const toMetres = toSt ? 0 : nearestStation(toSpot as Spot).metres
      const walkMetres = fromMetres + toMetres
      const walkMinutes = Math.max(2, Math.round(walkMetres / 80))
      if (fromFinal.id === toFinal.id) {
        results.push({ legs: [], walkMetres, departs: at, arrives: at + walkMinutes * 60_000, fare: 0 })
        return results
      }
      // BFS over the station graph (lines + the Sitabuldi interchange)
      const adj = new Map<string, { key: string; cost: number }[]>()
      for (const line of stationLines) {
        const g = lineGeom(line)
        for (let i = 0; i < line.stations.length - 1; i++) {
          const a = `${line.id}-${line.stations[i].id}`
          const b = `${line.id}-${line.stations[i + 1].id}`
          const cost = Math.abs(g.stationArcs[i + 1] - g.stationArcs[i])
          if (!adj.has(a)) adj.set(a, [])
          if (!adj.has(b)) adj.set(b, [])
          adj.get(a)!.push({ key: b, cost })
          adj.get(b)!.push({ key: a, cost })
        }
      }
      // interchange: same-named station on different lines
      const byShort = new Map<string, string[]>()
      for (const st of stations) {
        const short = st.id.split('-')[1]
        const list = byShort.get(short)
        if (list) list.push(st.id)
        else byShort.set(short, [st.id])
      }
      for (const list of byShort.values()) {
        for (let i = 0; i < list.length; i++)
          for (let j = i + 1; j < list.length; j++) {
            if (!adj.has(list[i])) adj.set(list[i], [])
            if (!adj.has(list[j])) adj.set(list[j], [])
            adj.get(list[i])!.push({ key: list[j], cost: 0 })
            adj.get(list[j])!.push({ key: list[i], cost: 0 })
          }
      }
      const dist = new Map<string, number>()
      const prev = new Map<string, string>()
      dist.set(fromFinal.id, 0)
      const queue = [fromFinal.id]
      while (queue.length) {
        const cur = queue.shift() as string
        for (const e of adj.get(cur) ?? []) {
          const nd = (dist.get(cur) ?? Infinity) + e.cost
          if (nd < (dist.get(e.key) ?? Infinity)) {
            dist.set(e.key, nd)
            prev.set(e.key, cur)
            queue.push(e.key)
          }
        }
      }
      if (!dist.has(toFinal.id)) return results
      const path: string[] = []
      let cur = toFinal.id
      while (cur !== fromFinal.id) {
        path.unshift(cur)
        cur = prev.get(cur) as string
      }
      path.unshift(fromFinal.id)
      // group the path into legs per line
      const legs: Trip['legs'] = []
      let km = 0
      let departs = msFromIst(nextSlot(istMinutes(at) + walkMinutes))
      let cursor = departs
      let i = 0
      while (i < path.length - 1) {
        const a = byKey.get(path[i]) as StationInfo
        const b = byKey.get(path[i + 1]) as StationInfo
        if (a.line === b.line) {
          // collect the run along this line
          let j = i + 1
          while (j + 1 < path.length && (byKey.get(path[j + 1]) as StationInfo).line === a.line) j++
          const c = byKey.get(path[j]) as StationInfo
          const line = lineById.get(a.line) as RawLine
          const idxA = line.stations.findIndex((s) => `${line.id}-${s.id}` === a.id)
          const idxC = line.stations.findIndex((s) => `${line.id}-${s.id}` === c.id)
          const res = planLeg(line, idxA, idxC, cursor)
          legs.push(res.leg)
          km += res.km
          cursor = res.arrives + 3 * 60_000 // transfer time
          i = j + 1
        } else {
          cursor += 3 * 60_000 // interchange walk
          i += 1
        }
      }
      const arrives = legs.length ? legs[legs.length - 1].arrives + (toSt ? 0 : toMetres / 80 * 60_000) : cursor
      const trip: Trip = {
        legs,
        walkMetres,
        departs: legs.length ? legs[0].departs : departs,
        arrives,
        fare: fareFor(km),
      }
      results.push(trip)
      // a later departure with the same route
      if (legs.length) {
        const later = legs.map((leg) => ({ ...leg, departs: leg.departs + HEADWAY * 60_000, arrives: leg.arrives + HEADWAY * 60_000 }))
        results.push({ legs: later, walkMetres, departs: later[0].departs, arrives: later[later.length - 1].arrives + (toSt ? 0 : toMetres / 80 * 60_000), fare: trip.fare })
      }
      // walking option when it is short
      if (walkMetres > 0 && walkMetres <= 1200 && results.length > 0) {
        results.push({ legs: [], walkMetres, departs: at, arrives: at + walkMinutes * 60_000, fare: 0 })
      }
      return results.slice(0, 3)
    },
    get ready() { return ready },
  }

  world.addPicker((hit) => {
    if (hit.userData.pick === 'station') {
      const st = byKey.get(hit.userData.stationKey as string)
      if (!st) return undefined
      const deps = transit.departures(st.id, 1)
      return {
        kind: 'station',
        id: st.id,
        title: st.name,
        lines: [st.nameMr || st.line, `Next: ${deps.length ? `${deps[0].to} in ${Math.max(0, Math.round((deps[0].at - simNow) / 60000))} min` : 'service has ended'}`, `Load: ${Math.round((deps[0]?.load ?? 0.5) * 100)}%`],
        at: st.at,
      }
    }
    if (hit.userData.pick === 'train') {
      for (const tr of trains) {
        if (tr.group === hit) {
          const info = trainInfo(tr, simNow)
          if (!info) return undefined
          return {
            kind: 'train',
            id: info.id,
            title: `Train ${info.line === 'orange' ? 'Orange Line' : 'Aqua Line'}`,
            lines: [`${info.from} → ${info.to}`, `Next: ${info.next}`, `Next stop at ${new Date(info.nextAt + 5.5 * 3600_000).toISOString().slice(11, 16)} IST`, `Load: ${Math.round(info.load * 100)}%`],
            at: { x: Math.round(hit.position.x), z: Math.round(hit.position.z) },
          }
        }
      }
    }
    return undefined
  })

  world.onFrame((_dt, now) => {
    simNow = now
    updateTrains(now)
  })

  cityData().then((data) => {
    for (const line of data.lines) {
      lineById.set(line.id, line)
      stationLines.push(line)
      for (const st of line.stations) {
        const info: StationInfo = {
          id: `${line.id}-${st.id}`,
          line: line.id,
          name: st.name,
          nameMr: st.nameMr,
          km: st.km,
          at: { x: st.x, z: st.z },
        }
        stations.push(info)
        byKey.set(info.id.toLowerCase(), info)
        byName.set(st.name.toLowerCase(), info)
        if (st.nameMr) byName.set(st.nameMr.toLowerCase(), info)
      }
    }
    buildTrains()
    // deterministic loads
    for (const tr of trains) tr.load = loadFor(`${tr.line.id}-${tr.slot}`, tr.slot + (tr.dir === 1 ? 0 : 5))
    readyResolve()
  }).catch((err) => {
    console.error('transit data failed to load', err)
    readyResolve()
  })

  return transit
}