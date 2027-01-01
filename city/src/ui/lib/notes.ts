/** Two or three honest sentences about a landmark or district, from the data and a few sure facts. */
import type { StationInfo } from '../../contract'
import type { RawPlace } from '../stand-in/data'

/** Only facts I am sure of; everything else is composed from the data itself. */
const CURATED: Record<string, string[]> = {
  'Deekshabhoomi': [
    'A Buddhist stupa and monument in Nagpur.',
    'On 14 October 1956 B. R. Ambedkar embraced Buddhism here, together with hundreds of thousands of his followers.',
  ],
  'Deeksha Bhoomi': [
    'The same stupa and monument as Deekshabhoomi, written a second way in the open data.',
    'On 14 October 1956 B. R. Ambedkar embraced Buddhism here, together with hundreds of thousands of his followers.',
  ],
  'Zero Mile Stone': [
    'A stone pillar marking the zero kilometre from which distances of the region were measured in the colonial surveys.',
    'Its name lives on in the locality and the nearby metro station.',
  ],
  'Gorewada Zoo': [
    'A zoo and forest tract on the eastern edge of the city.',
    'It takes its name from the Gorewada lake beside it.',
  ],
}

const TYPE_LABEL: Record<string, string> = {
  hospital: 'hospital',
  place_of_worship: 'place of worship',
  college: 'college',
  historic: 'historic place',
  university: 'university',
  artwork: 'artwork',
  museum: 'museum',
  attraction: 'attraction',
  bus_station: 'bus station',
  theme_park: 'theme park',
  zoo: 'zoo',
  marketplace: 'marketplace',
  aquarium: 'aquarium',
  neighbourhood: 'neighbourhood',
  suburb: 'suburb',
}

function direction(dx: number, dz: number): string {
  const eastWest = dx > 60 ? 'east' : dx < -60 ? 'west' : ''
  const northSouth = dz > 60 ? 'south' : dz < -60 ? 'north' : ''
  const parts = [northSouth, eastWest].filter(Boolean)
  return parts.length ? parts.join('-') : 'central'
}

/** Two or three sentences about a place, given the metro stations of the sim. */
export function describePlace(place: RawPlace, stations: StationInfo[]): string[] {
  const curated = CURATED[place.name]
  if (curated) return curated
  const d = Math.hypot(place.x, place.z) / 1000
  const dir = direction(place.x, place.z)
  let best: StationInfo | null = null
  let bestD = Infinity
  for (const s of stations) {
    const sd = Math.hypot(s.at.x - place.x, s.at.z - place.z)
    if (sd < bestD) { best = s; bestD = sd }
  }
  const lines: string[] = []
  const kind = TYPE_LABEL[place.type] ?? place.type
  lines.push(`A ${kind}${place.mr ? `, ${place.mr},` : ''} about ${d.toFixed(1)} km ${dir} of Sitabuldi, the origin of this map.`)
  if (best) lines.push(`The nearest metro station is ${best.name} on the ${best.line} line, ${Math.round(bestD)} m away.`)
  return lines
}