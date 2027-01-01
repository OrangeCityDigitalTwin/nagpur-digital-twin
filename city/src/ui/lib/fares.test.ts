import { expect, test } from 'vitest'
import raw from '../../../public/data/timetable.json'
import { fareTable } from './fares'

const t = fareTable(raw as unknown as Parameters<typeof fareTable>[0])

test('every pair of stations has a fare between 10 and 40 rupees', () => {
  expect(t.names.length).toBe(37)
  for (const a of t.names) for (const b of t.names) {
    if (a === b) continue
    const f = t.fare(a, b)
    expect(f, `${a} to ${b}`).toBeGreaterThanOrEqual(10)
    expect(f, `${a} to ${b}`).toBeLessThanOrEqual(40)
  }
})
