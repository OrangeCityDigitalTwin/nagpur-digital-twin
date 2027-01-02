/** The Learn tab: why the city has its name, what is real and what is simulated, how it is made, facts with their sources, a ridership chart. */
import { ExternalLink } from 'lucide-react'
import type { CityData } from './stand-in/data'
import type { Transit } from '../contract'
import type { RefDoc } from './lib/references'
import { SourceMark } from './SourceMark'
import { feedDateLabel } from '../transit/gtfs'

const DIAGRAMS: { file: string; title: string; planned: boolean }[] = [
  { file: 'phase-1-files-only.svg', title: 'Phase 1 · files only', planned: false },
  { file: 'phase-2-open-live-data.svg', title: 'Phase 2 · open live data', planned: true },
  { file: 'phase-3-community.svg', title: 'Phase 3 · community', planned: true },
  { file: 'phase-4-city-platform.svg', title: 'Phase 4 · city platform', planned: true },
  { file: 'overall-future.svg', title: 'The whole future', planned: true },
]

const OTHER_TWINS: { name: string; where: string; url: string }[] = [
  { name: 'Helsinki 3D', where: 'the open 3D city model of Helsinki, Finland', url: 'https://www.hel.fi/en/city-environment/3d-city-model' },
  { name: 'Mini Tokyo 3D', where: 'a miniature 3D Tokyo you can fly through in the browser', url: 'https://mini.tokyo' },
  { name: 'PLATEAU', where: 'Japan’s national 3D city platform, open to anyone', url: 'https://www.mlit.go.jp/english/plateau/' },
  { name: 'urbn3d', where: 'a 3D model of Bengaluru, India', url: 'https://urbn3d.in' },
  { name: 'Naksha 3D', where: 'another open 3D map of Bengaluru, India', url: 'https://naksha3d.in' },
]

interface Props {
  data: CityData | null
  transit: Transit
  refs: RefDoc | null
}

/** The riders of 2024 and 2025 as a small bar chart, values in the Indian format. */
function RidershipChart({ refs }: { refs: RefDoc | null }) {
  const pick = (id: string) => refs?.facts.find((f) => f.id === id)
  const a = pick('ridership-2024')
  const b = pick('ridership-2025')
  if (!a || !b || typeof a.value !== 'number' || typeof b.value !== 'number') return null
  const max = Math.max(a.value, b.value)
  const rows = [
    { year: '2024', value: a.value as number, ref: a.ref, asOf: a.asOf },
    { year: '2025', value: b.value as number, ref: b.ref, asOf: b.asOf },
  ]
  return (
    <figure style={{ margin: '4px 0 8px' }}>
      <svg viewBox="0 0 240 108" role="img" aria-label={`Passengers per year: 2024 ${a.value.toLocaleString('en-IN')}, 2025 ${b.value.toLocaleString('en-IN')}`} style={{ width: '100%', height: 'auto' }}>
        <defs>
          <linearGradient id="learn-bar" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#c2410c" />
            <stop offset="1" stopColor="#ffb347" />
          </linearGradient>
        </defs>
        {rows.map((r, i) => {
          const h = Math.max(6, Math.round((r.value / max) * 62))
          const x = 34 + i * 96
          return (
            <g key={r.year}>
              <rect x={x} y={86 - h} width={52} height={h} rx={5} fill="url(#learn-bar)" />
              <text x={x + 26} y={80 - h} textAnchor="middle" fontSize="11" style={{ fill: 'var(--c-ink-soft)', fontVariantNumeric: 'tabular-nums' }}>{r.value.toLocaleString('en-IN')}</text>
              <text x={x + 26} y={100} textAnchor="middle" fontSize="11" style={{ fill: 'var(--c-ink-soft)' }}>{r.year}</text>
            </g>
          )
        })}
        <line x1="16" y1="86" x2="224" y2="86" stroke="#cbbfae" strokeWidth="1" />
      </svg>
      <figcaption className="ui-muted" style={{ fontSize: 11.5, marginTop: 2 }}>
        Passengers per year <SourceMark doc={refs} id={rows[0].ref} compact /> · <a href="references.html">all references</a>
      </figcaption>
    </figure>
  )
}

/** Minutes since midnight -> "7:10", the way the timetable writes it. */
function hm(min: number): string {
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`
}

export function LearnTab({ data, transit, refs }: Props) {
  if (!data) return <div className="ui-muted">Loading city information…</div>

  const orange = data.lines.find((l) => l.id === 'orange')
  const aqua = data.lines.find((l) => l.id === 'aqua')
  const openedDates = data.lines.flatMap((l) => l.stations.map((s) => s.opened))
  const firstOpened = openedDates.filter(Boolean).sort((a, b) => (Date.parse(a) || 0) - (Date.parse(b) || 0))[0]

  const facts: string[] = []
  if (data.counts) {
    facts.push(`${data.counts.buildings.toLocaleString('en-IN')} building outlines and ${data.counts.roads.toLocaleString('en-IN')} road segments in the map data.`)
    facts.push(`${data.counts.trees} trees are mapped; the rest of the green you see is planted by the simulation.`)
  }
  if (orange) facts.push(`The Orange Line is ${orange.lengthKm.toFixed(1)} km with ${orange.stations.length} stations, from ${orange.stations[0].name} to ${orange.stations[orange.stations.length - 1].name}.`)
  if (aqua) facts.push(`The Aqua Line is ${aqua.lengthKm.toFixed(1)} km with ${aqua.stations.length} stations, from ${aqua.stations[0].name} to ${aqua.stations[aqua.stations.length - 1].name}.`)
  facts.push('The two lines meet at Sitabuldi, the origin of this map, at 21.1418 N, 79.0823 E.')
  if (firstOpened) facts.push(`The first metro station, ${data.lines.flatMap((l) => l.stations).find((s) => s.opened === firstOpened)?.name}, opened on ${firstOpened}.`)
  facts.push(`${transit.stations.length} stations in the simulation run trains from 06:00 to 22:00, every ten minutes.`)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <section>
        <div className="ui-section-title" style={{ marginTop: 0 }}>Why “the Orange City”</div>
        <p style={{ fontSize: 13.5, lineHeight: 1.55, margin: 0 }}>
          Nagpur is known across India as the Orange City because of its oranges. The Nagpur mandarin is a variety of the tangerine with a Geographical Indication tag, grown in the orchards around the city; the fruit gave the city its name and its identity.{' '}
          <SourceMark doc={refs} id="wikipedia" />
        </p>
      </section>

      <section>
        <div className="ui-section-title">What a digital twin is</div>
        <p style={{ fontSize: 13.5, lineHeight: 1.55, margin: 0 }}>
          A digital twin is a living copy of a place that runs on a computer: it keeps the real shape of the streets and buildings, and adds simulation on top — moving trains, traffic, people and the light of the day. You can look, plan and learn from it without standing there.
        </p>
      </section>

      <section>
        <div className="ui-section-title">How the twin works, in three small pictures</div>
        <figure className="ui-story">
          <svg viewBox="0 0 300 92" role="img" aria-label="Open data files go through a tile maker into small static files, and your browser builds the 3D city from them">
            <g stroke="#c2762a" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d="M16 22h24l8 8v30H16z" />
              <path d="M40 22v8h8" />
              <path d="M21 36h18M21 42h18M21 48h12" />
            </g>
            <text x="34" y="74" textAnchor="middle" className="ln">Open data</text>
            <text x="34" y="84" textAnchor="middle" className="tt">OSM · GTFS · names</text>
            <path className="ui-story-flow" d="M62 40h44" stroke="#c2410c" strokeWidth="2" fill="none" />
            <path d="M106 36l8 4-8 4z" fill="#c2410c" />
            <g stroke="#4f8a8b" strokeWidth="1.5" fill="none">
              <rect x="118" y="24" width="20" height="14" rx="2" />
              <rect x="142" y="24" width="20" height="14" rx="2" />
              <rect x="118" y="42" width="20" height="14" rx="2" />
              <rect x="142" y="42" width="20" height="14" rx="2" />
            </g>
            <text x="140" y="74" textAnchor="middle" className="ln">Tile maker</text>
            <text x="140" y="84" textAnchor="middle" className="tt">writes small static files</text>
            <path className="ui-story-flow" d="M170 40h44" stroke="#c2410c" strokeWidth="2" fill="none" />
            <path d="M214 36l8 4-8 4z" fill="#c2410c" />
            <g stroke="#7a68b8" strokeWidth="1.6" fill="none" strokeLinejoin="round">
              <path d="M228 58V34h10v24M242 58V26h10v32M256 58V40h10v18M270 58V30h10v28" />
              <path d="M224 58h60" />
            </g>
            <path d="M224 64h60" stroke="#c2410c" strokeWidth="2" />
            <text x="254" y="78" textAnchor="middle" className="ln">3D city</text>
            <text x="254" y="88" textAnchor="middle" className="tt">built in your browser</text>
          </svg>
          <figcaption>1 · Open data (OpenStreetMap, the open GTFS feed) is read once.</figcaption>
        </figure>
        <figure className="ui-story">
          <svg viewBox="0 0 300 92" role="img" aria-label="The planner counts the stops between the two stations, reads the fare band from the table and shows the price">
            <line x1="36" y1="44" x2="264" y2="44" stroke="#c9b39a" strokeWidth="2" />
            <path className="ui-story-flow" d="M36 44h228" stroke="#c2410c" strokeWidth="2" fill="none" />
            {[36, 92, 148, 204, 264].map((x) => (
              <circle key={x} cx={x} cy={44} r="5" fill="var(--c-surface)" stroke="#c2410c" strokeWidth="1.6" />
            ))}
            <text x="36" y="26" textAnchor="middle" className="ln">From</text>
            <text x="264" y="26" textAnchor="middle" className="ln">To</text>
            <text x="36" y="66" textAnchor="middle" className="tt">1 · stops between: 4</text>
            <text x="148" y="66" textAnchor="middle" className="tt">2 · fare band</text>
            <g className="ui-story-pop">
              <circle cx="252" cy="70" r="13" fill="#c2410c" />
              <text x="252" y="73.5" textAnchor="middle" fontSize="9" fill="#fff" style={{ fontVariantNumeric: 'tabular-nums' }}>₹20</text>
            </g>
          </svg>
          <figcaption>2 · Count the stops between the two stations, read the band from the fare table, and the price appears.</figcaption>
        </figure>
        <figure className="ui-story">
          <svg viewBox="0 0 300 92" role="img" aria-label="A train leaves each station at its departure time and its position is the time since that departure along the line">
            <line x1="30" y1="44" x2="270" y2="44" stroke="#c9b39a" strokeWidth="2" />
            {[30, 74, 118, 162, 206, 250].map((x, i) => (
              <g key={x}>
                <circle cx={x} cy={44} r="4" fill="var(--c-surface)" stroke="#4f8a8b" strokeWidth="1.6" />
                <text x={x} y={64} textAnchor="middle" className="tt">{hm(7 * 60 + 10 + i * 10)}</text>
              </g>
            ))}
            <line x1="150" y1="20" x2="150" y2="52" stroke="#c2410c" strokeWidth="1.4" strokeDasharray="3 3" />
            <text x="150" y="14" textAnchor="middle" className="ln">now</text>
            <g className="ui-story-slide">
              <rect x="24" y="38" width="18" height="12" rx="4" fill="#c2410c" />
              <circle cx="28" cy="52" r="2" fill="#c2410c" />
              <circle cx="38" cy="52" r="2" fill="#c2410c" />
            </g>
            <text x="30" y="80" className="tt">departure</text>
            <text x="160" y="80" className="tt">+ minutes since departure = where the train is</text>
          </svg>
          <figcaption>3 · Every train leaves a station at its timetable minute; its position is the minutes since that departure along the line.</figcaption>
        </figure>
      </section>

      <section>
        <div className="ui-section-title">What is real here, what is simulated</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12.5 }}>
          <div>
            <strong>Real</strong>
            <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
              <li>Building outlines and street, water, park shapes from OpenStreetMap</li>
              <li>Metro line and station names and positions from open data</li>
              <li>Names and places of landmarks and districts</li>
              <li>Departure times and fares from the open GTFS feed of {feedDateLabel()}</li>
            </ul>
          </div>
          <div>
            <strong>Simulated</strong>
            <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
              <li>Train positions: calculated from the timetable above, minute by minute</li>
              <li>Crowds and passenger loads</li>
              <li>Traffic and people</li>
              <li>Building heights where the data does not say</li>
              <li>Weather, the light of the day and tickets in play money</li>
            </ul>
          </div>
        </div>
      </section>

      <section>
        <div className="ui-section-title">Ridership, as the operator reports it</div>
        <RidershipChart refs={refs} />
      </section>

      <section>
        <div className="ui-section-title">Facts from the sources</div>
        <ul style={{ margin: 0, paddingLeft: 0, fontSize: 12.5, lineHeight: 1.7, listStyle: 'none' }}>
          {(refs?.facts ?? []).map((f) => (
            <li key={f.id} style={{ marginBottom: 4 }}>
              {f.label}: <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{typeof f.value === 'number' ? f.value.toLocaleString('en-IN') : f.value}</strong>{' '}
              <SourceMark doc={refs} id={f.ref} compact />
              {f.note ? <div className="ui-muted" style={{ fontSize: 11.5 }}>{f.note}</div> : null}
            </li>
          ))}
          {facts.map((f, i) => <li key={`own-${i}`} style={{ marginBottom: 4 }}>{f}</li>)}
        </ul>
        <a href="references.html" style={{ fontSize: 12.5 }}>Every source and licence behind these facts →</a>
      </section>

      <section>
        <div className="ui-section-title">How it is made</div>
        <p style={{ fontSize: 13, lineHeight: 1.55, margin: '0 0 6px' }}>
          Open data goes through a tile maker, which writes small static files. A free web host hands them to your browser, where a worker builds the 3D and the simulation runs locally. Nothing is stored except in this browser.
        </p>
        <details style={{ margin: '0 0 8px' }}>
          <summary style={{ fontSize: 12.5, cursor: 'pointer' }}>The road ahead: five phases of the platform</summary>
          {DIAGRAMS.map((d) => (
            <figure key={d.file} style={{ margin: '8px 0' }}>
              <img src={`diagrams/${d.file}`} alt={`Block diagram of ${d.title}`} loading="lazy" style={{ width: '100%', height: 'auto', aspectRatio: '1280 / 720', borderRadius: 10, border: '1px solid var(--c-border)' }} />
              <figcaption className="ui-muted" style={{ marginTop: 3, fontSize: 12 }}>
                {d.title}
                {d.planned ? ' · planned, not built' : ''}
              </figcaption>
            </figure>
          ))}
        </details>
      </section>

      <section>
        <div className="ui-section-title">Other open city twins</div>
        <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12.5, lineHeight: 1.6 }}>
          {OTHER_TWINS.map((t) => (
            <li key={t.name}>
              <a href={t.url} target="_blank" rel="noreferrer">{t.name}</a>
              {' — '}{t.where}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <div className="ui-section-title">Sources and licences</div>
        <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12.5, lineHeight: 1.6 }}>
          <li>Map data © OpenStreetMap contributors, ODbL</li>
          <li>Building and road footprints also from Overture Maps Foundation and Google Open Buildings, CC BY 4.0</li>
          <li>Metro names and opening dates: Wikipedia, CC BY-SA</li>
          <li>This app: MIT licence. Simulation. Not an official service of Maha Metro or the city.</li>
        </ul>
        <a href="references.html" style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
          <ExternalLink size={13} aria-hidden="true" /> References, dates and licences
        </a>
        <br />
        <a href="https://github.com/orangecitydigitaltwin" target="_blank" rel="noreferrer" style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <ExternalLink size={13} aria-hidden="true" /> Contribute on GitHub
        </a>
      </section>
    </div>
  )
}