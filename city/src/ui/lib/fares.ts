/** Single fares between stations, from the open GTFS feed (public/data/timetable.json). */
export interface FareTable { names: string[]; fare(from: string, to: string): number | undefined }
interface Raw { stops: Record<string, [string, number, number]>; fares: Record<string, number> }

export function fareTable(raw: Raw): FareTable {
  const ids = new Map<string, string[]>()
  for (const [id, [name]] of Object.entries(raw.stops)) ids.set(name, [...(ids.get(name) ?? []), id])
  return {
    names: [...ids.keys()].sort((a, b) => a.localeCompare(b)),
    // Sitabuldi is a stop of both lines: the cheapest pair counts
    fare(from, to) {
      const all: number[] = []
      for (const a of ids.get(from) ?? []) for (const b of ids.get(to) ?? []) {
        const f = raw.fares[`${a}|${b}`] ?? raw.fares[`${b}|${a}`]
        if (f !== undefined) all.push(f)
      }
      return all.length ? Math.min(...all) : undefined
    },
  }
}

export async function loadFares(): Promise<FareTable | null> {
  try {
    const r = await fetch('./data/timetable.json')
    return r.ok ? fareTable((await r.json()) as Raw) : null
  } catch { return null }
}
