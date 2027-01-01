/** City tab: small colourful cards for landmarks and districts — a drawing of the thing itself,
 * its nearest metro stop, the source and the date of the name. Clicking a card flies there. */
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

/** One colour per kind, so the cards read as a family of small signs. */
const KIND_COLOR: Record<string, string> = {
  hospital: '#c0492f',
  place_of_worship: '#c2762a',
  college: '#7a68b8',
  university: '#5f6fb0',
  historic: '#8a6b4a',
  museum: '#4f8a8b',
  attraction: '#d9822b',
  marketplace: '#b8862a',
  aquarium: '#3f7fae',
  theme_park: '#b0567a',
  zoo: '#5d8a52',
  bus_station: '#6b7f99',
  artwork: '#a8623d',
  neighbourhood: '#7d8a4f',
  suburb: '#8a9a5b',
}

/** A small drawing of the kind of place, so each card shows the thing itself. */
function KindDrawing({ kind }: { kind: string }) {
  const s = { stroke: 'currentColor', fill: 'none', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  const svg = (body: React.ReactNode): React.ReactNode => (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">{body}</svg>
  )
  switch (kind) {
    case 'hospital':
      return svg(<><path d="M3 21V9l9-6 9 6v12" {...s} /><path d="M12 10v6M9 13h6" {...s} /><path d="M2 21h20" {...s} /></>)
    case 'place_of_worship':
      return svg(<><path d="M5 21v-8h14v8" {...s} /><path d="M7 13a5 5 0 0 1 10 0" {...s} /><path d="M12 3v3M12 3l3 1-3 1" {...s} /><path d="M10 21v-4a2 2 0 0 1 4 0v4" {...s} /></>)
    case 'college':
    case 'university':
      return svg(<><path d="M3 9l9-5 9 5v2H3z" {...s} /><path d="M6 11v8M10 11v8M14 11v8M18 11v8" {...s} /><path d="M4 21h16" {...s} /></>)
    case 'historic':
      return svg(<><path d="M10 18l2-14 2 14z" {...s} /><path d="M8 21h8M9 18h6" {...s} /></>)
    case 'museum':
      return svg(<><path d="M3 9l9-5 9 5v2H3z" {...s} /><path d="M6 11v7M12 11v7M18 11v7" {...s} /><path d="M4 21h16M10 21v-4h4v4" {...s} /></>)
    case 'marketplace':
      return svg(<><path d="M4 9h16l-2-4H6z" {...s} /><path d="M6 9v12M18 9v12M5 14h14" {...s} /><circle cx="9" cy="17.5" r="1.4" {...s} /><circle cx="14" cy="17.5" r="1.4" {...s} /></>)
    case 'zoo':
      return svg(<><path d="M6 21v-6a6 6 0 0 1 12 0v6" {...s} /><path d="M4 21h16M9 15h6" {...s} /><path d="M12 6V3l3 1.5L12 6" {...s} /></>)
    case 'aquarium':
      return svg(<><path d="M5 12c2-3.5 7-3.5 9 0-2 3.5-7 3.5-9 0z" {...s} /><path d="M14 12l4-3v6z" {...s} /><circle cx="17" cy="6.5" r="1.2" {...s} /><path d="M4 20h16" {...s} /></>)
    case 'attraction':
      return svg(<><path d="M12 3l2.6 5.4 6 .9-4.3 4.2 1 5.9-5.3-2.8-5.3 2.8 1-5.9L3.4 9.3l6-.9z" {...s} /></>)
    case 'theme_park':
      return svg(<><circle cx="12" cy="10" r="6.5" {...s} /><path d="M12 3.5v13M5.5 10h13M7.4 5.4l9.2 9.2M16.6 5.4L7.4 14.6" {...s} /><path d="M12 16.5l-4 4.5M12 16.5l4 4.5M7 21h10" {...s} /></>)
    case 'bus_station':
      return svg(<><path d="M4 6h16v11H4z" {...s} /><path d="M4 11h16M7 6v5M12 6v5M17 6v5" {...s} /><circle cx="8" cy="19" r="1.8" {...s} /><circle cx="16" cy="19" r="1.8" {...s} /></>)
    case 'artwork':
      return svg(<><path d="M4 4h16v16H4z" {...s} /><path d="M4 16l5-5 3 3 4-4 4 4" {...s} /><circle cx="8.5" cy="8.5" r="1.6" {...s} /></>)
    case 'neighbourhood':
    case 'suburb':
      return svg(<><path d="M3 21v-8l4-3 4 3v8z" {...s} /><path d="M13 21v-6l4-3 4 3v6" {...s} /><path d="M6 21v-3h2v3M16 21v-2h2v2" {...s} /></>)
    default:
      return svg(<><path d="M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10z" {...s} /><circle cx="12" cy="11" r="2.2" {...s} /></>)
  }
}

interface Props {
  data: CityData | null
  refs: RefDoc | null
  stations: StationInfo[]
  onFly(spot: Spot, title: string): void
  onTour(): void
}

/** The closest metro station to a place, with the straight-line distance and walk minutes. */
function nearestStation(place: RawPlace, stations: StationInfo[]): { name: string; metres: number } | null {
  let best: StationInfo | null = null
  let bestD = Infinity
  for (const s of stations) {
    const d = Math.hypot(s.at.x - place.x, s.at.z - place.z)
    if (d < bestD) { bestD = d; best = s }
  }
  return best ? { name: best.name, metres: Math.round(bestD) } : null
}

function CityCard({ place, stations, refs, onFly }: { place: RawPlace; stations: StationInfo[]; refs: RefDoc | null; onFly(s: Spot, t: string): void }) {
  const near = nearestStation(place, stations)
  const walkMin = near ? Math.max(1, Math.round(near.metres / 80)) : 0
  const color = KIND_COLOR[place.type] ?? '#c2410c'
  return (
    <button
      type="button"
      className="ui-city-card"
      style={{ '--card-color': color } as React.CSSProperties}
      onClick={() => onFly({ x: place.x, z: place.z }, place.name)}
    >
      <span className="ui-city-card-icon"><KindDrawing kind={place.type} /></span>
      <span className="ui-city-card-text">
        <span className="ui-city-card-name">
          {place.name}
          {place.mr ? <span className="ui-muted"> · {place.mr}</span> : null}
        </span>
        <span className="ui-muted">
          {TYPE_LABEL[place.type] ?? place.type}
          {near ? <> · {near.metres >= 1000 ? `${(near.metres / 1000).toFixed(1)} km` : `${near.metres} m`} · {walkMin} min walk to {near.name}</> : null}
        </span>
        <span className="ui-city-card-source"><SourceMark doc={refs} id="osm" /></span>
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
      <div className="ui-city-grid">
        {landmarks.slice(0, 12).map((l, i) => <CityCard key={`${l.name}-${i}`} place={l} stations={stations} refs={refs} onFly={onFly} />)}
      </div>
      {landmarks.length > 12 && (
        <button type="button" className="ui-btn ui-btn-outline" style={{ alignSelf: 'flex-start', padding: '4px 10px', fontSize: 12.5 }} onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show fewer' : `Show all ${landmarks.length} landmarks`}
        </button>
      )}
      <div className="ui-section-title">Districts</div>
      <div className="ui-city-grid">
        {districts.slice(0, 8).map((d, i) => <CityCard key={`${d.name}-${i}`} place={d} stations={stations} refs={refs} onFly={onFly} />)}
      </div>
    </div>
  )
}