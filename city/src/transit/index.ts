/**
 * The transit module: stations, live trains, departures and trip planning,
 * wired into the world's frame loop. metro.json is fetched at runtime (never inside
 * the script chunk): two tries, then the metro is left out and the rest of the
 * page keeps working. The timetable comes from the open GTFS feed bundled at
 * build time, with the procedural timetable underneath it. Model and prop files
 * load in the background; the timetable is pure data and answers immediately.
 */
import type { Transit, World } from '../contract'
import { fetchJson } from '../net'
import { activeRuns, departureMinutesFor, nextDepartures, type MetroData, type Timetable } from './timetable'
import { buildGtfsTimetable, fareBetweenStations, matchStations } from './gtfs'
import { plan } from './planner'
import { loadProps } from './props'
import { createTransitScene, type TransitScene } from './scene'

const EMPTY_METRO: MetroData = { credit: 'Metro data unavailable', lines: [] }

async function fetchMetro(dataBase: string): Promise<MetroData | null> {
  return fetchJson<MetroData>(dataBase + 'metro.json')
}

export function createTransit(world: World): Transit {
  let scene: TransitScene | null = null
  let timetable: Timetable | null = null
  let stationMatches: Map<string, string> = new Map()
  const stations: Transit['stations'] = []
  // Stations appear once metro.json has arrived; the UI re-reads the same array.
  const ready = (async (): Promise<void> => {
    const dataBase = new URL('data/', document.baseURI).href
    const metro = await fetchMetro(dataBase) ?? EMPTY_METRO
    timetable = buildGtfsTimetable(metro)
    stationMatches = matchStations(metro)
    scene = createTransitScene(world, metro, timetable)
    stations.push(...scene.stations())
    world.onFrame((_dt, simNow) => { scene?.update(simNow) })
    // The simple geometry is up at once; the Blender models and city props arrive in the
    // background. Props wait for the scene so the sidewalk placement can use the road file.
    await scene.ready
    await loadProps(world, stations, scene.roadside)
  })()

  return {
    stations,
    trains: () => scene?.trains() ?? [],
    // the shown count comes from the timetable at the displayed minute, so two views of
    // the same minute always agree; the scene list is what the camera follows
    trainsAt: (atMs: number) => (timetable ? activeRuns(timetable, Math.floor(atMs / 60_000) * 60_000).length : 0),
    serviceWindow: () => {
      if (!timetable) return null
      let firstMin = Infinity
      let lastMin = -Infinity
      for (const line of timetable.lines) {
        for (const direction of ['up', 'down'] as const) {
          for (const m of departureMinutesFor(line, direction)) {
            firstMin = Math.min(firstMin, m)
            lastMin = Math.max(lastMin, m + Math.ceil(line.runSeconds / 60))
          }
        }
      }
      return firstMin === Infinity ? null : { firstMin, lastMin }
    },
    departures: (stationId, count = 4) =>
      timetable ? nextDepartures(timetable, stationId, world.clock.now(), count).map(d => ({ line: d.lineId, to: d.to, at: d.at, load: d.load })) : [],
    plan: (from, to, at) =>
      timetable && scene ? plan(timetable, scene.stations(), from, to, at, (a, b) => fareBetweenStations(stationMatches, a, b)) : [],
    ready,
  }
}