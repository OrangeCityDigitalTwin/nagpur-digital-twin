import { LINES } from '../city/src/transit/metro.ts'
import { activeRuns, positionAt } from '../city/src/transit/timetable.ts'

const now = new Date('2026-01-01T13:00:00+05:30').getTime()
for (const line of LINES) {
  const runs = activeRuns(line, now)
  console.log(line.id, 'runs:', runs.length)
  for (const r of runs.slice(0, 6)) {
    const p = positionAt(line, r, now)
    console.log('  run', r.id ?? r, 'pos', p && [p.x, p.z].map(v => Math.round(v)))
  }
}
