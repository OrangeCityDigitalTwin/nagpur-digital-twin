/** The sources behind the app: disclaimer, references and facts with their reference and date. */

export interface Reference {
  id: string
  title: string
  publisher: string
  url: string
  licence: string
  use: string
  dataDate: string | null
  accessed: string
}
export interface Fact {
  id: string
  label: string
  value: string | number
  ref: string
  asOf: string
  note?: string
}
export interface RefDoc {
  disclaimer: string
  references: Reference[]
  facts: Fact[]
}

let cache: Promise<RefDoc | null> | null = null

/** One shared load of data/references.json; null when it cannot be read. */
export function loadReferences(): Promise<RefDoc | null> {
  if (!cache) {
    cache = fetch(new URL('data/references.json', document.baseURI).href)
      .then((r) => (r.ok ? (r.json() as Promise<RefDoc>) : null))
      .catch(() => null)
  }
  return cache
}

/** "2026-04" or "2027-01-01" -> "Apr 2026", for a small source mark. */
export function asOfText(asOf: string): string {
  const m = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(asOf)
  if (!m) return asOf
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const mi = Number(m[2])
  return mi >= 1 && mi <= 12 ? `${months[mi - 1]} ${m[1]}` : asOf
}

/** The short publisher name used in source marks. */
const SHORT: Record<string, string> = {
  osm: 'OpenStreetMap',
  overture: 'Overture Maps',
  'google-buildings': 'Google Open Buildings',
  gtfs: 'open GTFS feed',
  'mm-profile': 'Maha Metro',
  'mm-ridership': 'Maha Metro',
  'mm-timetable': 'Maha Metro',
  'mm-fares': 'Maha Metro',
  'mm-annual': 'Maha Metro',
  wikipedia: 'Wikipedia',
}

export function sourceText(ref: Reference): string {
  const who = SHORT[ref.id] ?? ref.publisher
  return `${who}, as of ${asOfText(ref.dataDate ?? ref.accessed)}`
}