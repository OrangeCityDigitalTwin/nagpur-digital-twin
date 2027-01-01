/** Names of places, shops, hospitals, schools, parks and sights from labels.json, for the search. */
import { fetchJson } from '../../net'

export interface LabelEntry {
  name: string
  nameMr: string
  x: number
  z: number
  kind: string
  rank: number
}

let cache: Promise<LabelEntry[] | null> | null = null

/** One shared load of data/labels.json; null when it cannot be read. */
export function loadLabels(): Promise<LabelEntry[] | null> {
  if (!cache) {
    cache = fetchJson<{ credit?: string; dataDate?: string; columns: string[]; labels: (string | number)[][] }>(new URL('data/labels.json', document.baseURI).href)
      .then((d) => {
        if (!d || !Array.isArray(d.labels)) return null
        return d.labels.map((row) => ({
          name: String(row[0] ?? ''),
          nameMr: String(row[1] ?? ''),
          x: Number(row[2]) || 0,
          z: Number(row[3]) || 0,
          kind: String(row[4] ?? ''),
          rank: Number(row[5]) || 0,
        }))
      })
      .catch(() => null)
  }
  return cache
}

/** A short human label for the kind of a place. */
export const KIND_LABEL: Record<string, string> = {
  shop: 'Shop', hospital: 'Hospital', worship: 'Place of worship', park: 'Park', food: 'Food',
  area: 'Area', public: 'Public place', school: 'School', bank: 'Bank', hotel: 'Hotel',
  bus: 'Bus stop', fuel: 'Fuel', pharmacy: 'Pharmacy', college: 'College', sight: 'Sight',
  atm: 'ATM', building: 'Building', rail: 'Railway', water: 'Water',
}