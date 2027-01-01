/** City tab: landmarks, districts and a guided tour of the landmarks. */
import { useState } from 'react'
import type { Spot, StationInfo } from '../contract'
import type { CityData, RawPlace } from './stand-in/data'
import type { RefDoc } from './lib/references'
import { SourceMark } from './SourceMark'

const TYPE_LABEL: Record<string, string> = {
  hospital: 'Hospital',
  place_of_worship: 'Place of worship',
  college: 'College',
  historic: 'Historic place',
  university: 'University',
  artwork: 'Artwork',
  museum: 'Museum',
  attraction: 'Attraction',
  bus_station: 'Bus station',
  theme_park: 'Theme park',
  zoo: 'Zoo',
  marketplace: 'Marketplace',
  aquarium: 'Aquarium',
  neighbourhood: 'District',
  suburb: 'Suburb',
}

interface Props {
  data: CityData | null
  refs: RefDoc | null
  stations: StationInfo[]
  onFly(spot: Spot, title: string): void
  onTour(): void
}

/** The closest metro station to a place, with the straight-line distance in metres. */
function nearestStation(place: RawPlace, stations: StationInfo[]): { name: string; metres: number } | null {
  let best: StationInfo | null = null
  let bestD = Infinity
  for (const s of stations) {
    const d = Math.hypot(s.at.x - place.x, s.at.z - place.z)
    if (d < bestD) { bestD = d; best = s }
  }
  return best ? { name: best.name, metres: Math.round(bestD) } : null
}

function PlaceRow({ place, stations, onFly }: { place: RawPlace; stations: StationInfo[]; onFly(spot: Spot, title: string): void }) {
  const near = nearestStation(place, stations)
  return (
    <button type="button" className="ui-row" onClick={() => onFly({ x: place.x, z: place.z }, place.name)}>
      <span style={{ fontSize: 13.5 }}>
        {place.name}
        {place.mr ? <span className="ui-muted"> · {place.mr}</span> : null}
        <br />
        <span className="ui-muted">
          {TYPE_LABEL[place.type] ?? place.type}
          {near ? <> · {near.metres >= 1000 ? `${(near.metres / 1000).toFixed(1)} km` : `${near.metres} m`} to {near.name}</> : null}
        </span>
      </span>
    </button>
  )
}

export function CityTab({ data, refs, stations, onFly, onTour }: Props) {
  const [showAll, setShowAll] = useState(false)
  if (!data) return <div className="ui-muted">Loading city information…</div>
  const cityFacts = (refs?.facts ?? []).filter((f) => ['buildings', 'opening', 'record-day'].includes(f.id))
  const landmarks = data.landmarks.filter((l) => showAll || ['historic', 'attraction', 'museum', 'zoo', 'theme_park', 'artwork', 'university', 'marketplace', 'aquarium'].includes(l.type))
  const districts = data.places.filter((pl) => pl.type === 'neighbourhood' || pl.type === 'suburb')
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <button type="button" className="ui-primary" onClick={onTour}>Start a guided tour</button>
      {cityFacts.length > 0 && (
        <>
          <div className="ui-section-title">Facts about the city</div>
          <ul style={{ margin: '0 0 4px', paddingLeft: 16, fontSize: 12.5, lineHeight: 1.6 }}>
            {cityFacts.map((f) => (
              <li key={f.id}>
                {f.label}: <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{typeof f.value === 'number' ? f.value.toLocaleString('en-IN') : f.value}</strong>{' '}
                <SourceMark doc={refs} id={f.ref} compact />
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="ui-section-title">Landmarks</div>
      {landmarks.slice(0, 12).map((l, i) => <PlaceRow key={`${l.name}-${i}`} place={l} stations={stations} onFly={onFly} />)}
      {landmarks.length > 12 && (
        <button type="button" className="ui-btn" style={{ alignSelf: 'flex-start', padding: '4px 10px', fontSize: 12.5 }} onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show fewer' : `Show all ${landmarks.length} landmarks`}
        </button>
      )}
      <div className="ui-section-title">Districts</div>
      {districts.map((d, i) => <PlaceRow key={`${d.name}-${i}`} place={d} stations={stations} onFly={onFly} />)}
    </div>
  )
}