import { readFileSync } from 'fs'
import { buildTimetable, activeRuns, positionAt } from '../city/src/transit/timetable'

const metro = JSON.parse(readFileSync('/work/city/public/data/metro.json', 'utf8'))
const tt = buildTimetable(metro)
for (const lt of tt.lines) {
  console.log(lt.id, 'stations:', lt.stations.length, 'runSeconds:', Math.round(lt.runSeconds))
}
const now = new Date('2026-01-01T13:00:00+05:30').getTime()
const runs = activeRuns(tt, now)
console.log('active runs:', runs.length)
for (const run of runs) {
  const p = positionAt(tt, run, now)
  console.log(run.lineId, run.id, p.status, 'metres', Math.round(p.metres), 'dir', p.direction)
}
