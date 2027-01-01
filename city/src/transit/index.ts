/**
 * The transit module: stations, live trains, departures and trip planning,
 * wired into the world's frame loop. Model files load in the background; the
 * timetable is pure data and answers immediately.
 */
import type { Transit, World } from '../contract'
import metroJson from '../../public/data/metro.json'
import { buildTimetable, nextDepartures, type MetroData } from './timetable'
import { plan } from './planner'
import { createTransitScene } from './scene'

const metro = metroJson as unknown as MetroData
const timetable = buildTimetable(metro)

export function createTransit(world: World): Transit {
  const scene = createTransitScene(world, metro, timetable)
  world.onFrame((_dt, simNow) => {
    scene.update(simNow)
  })
  return {
    stations: scene.stations(),
    trains: () => scene.trains(),
    departures: (stationId, count = 4) =>
      nextDepartures(timetable, stationId, world.clock.now(), count).map(d => ({ line: d.lineId, to: d.to, at: d.at, load: d.load })),
    plan: (from, to, at) => plan(timetable, scene.stations(), from, to, at),
    ready: scene.ready,
  }
}