/** The Learn tab: what a digital twin is, what is real and what is simulated, how it is made, facts from the data, other open city twins, sources. */
import { ExternalLink } from 'lucide-react'
import type { CityData } from './stand-in/data'
import type { Transit } from '../contract'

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
}

export function LearnTab({ data, transit }: Props) {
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
        <div className="ui-section-title" style={{ marginTop: 0 }}>What a digital twin is</div>
        <p style={{ fontSize: 13.5, lineHeight: 1.55, margin: 0 }}>
          A digital twin is a living copy of a place that runs on a computer: it keeps the real shape of the streets and buildings, and adds simulation on top — moving trains, traffic, people and the light of the day. You can look, plan and learn from it without standing there.
        </p>
      </section>

      <section>
        <div className="ui-section-title">What is real here, what is simulated</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12.5 }}>
          <div>
            <strong>Real</strong>
            <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
              <li>Building outlines and streets from OpenStreetMap</li>
              <li>Metro line and station names from open data</li>
              <li>Names and places of landmarks and districts</li>
            </ul>
          </div>
          <div>
            <strong>Simulated</strong>
            <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
              <li>Trains and the timetable</li>
              <li>Traffic and people</li>
              <li>Building heights where the data does not say</li>
              <li>Weather and the light of the day</li>
              <li>Tickets, in play money</li>
            </ul>
          </div>
        </div>
      </section>

      <section>
        <div className="ui-section-title">How it is made</div>
        <p style={{ fontSize: 13, lineHeight: 1.55, margin: '0 0 6px' }}>
          Open data goes through a tile maker, which writes small static files. A free web host hands them to your browser, where a worker builds the 3D and the simulation runs locally. Nothing is stored except in this browser.
        </p>
        {DIAGRAMS.map((d) => (
          <figure key={d.file} style={{ margin: '0 0 8px' }}>
            <img src={`diagrams/${d.file}`} alt={`Block diagram of ${d.title}`} loading="lazy" style={{ width: '100%', height: 'auto', aspectRatio: '1280 / 720', borderRadius: 10, border: '1px solid var(--c-border)' }} />
            <figcaption className="ui-muted" style={{ marginTop: 3, fontSize: 12 }}>
              {d.title}
              {d.planned ? ' · planned, not built' : ''}
            </figcaption>
          </figure>
        ))}
      </section>

      <section>
        <div className="ui-section-title">Facts from the data</div>
        <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12.5, lineHeight: 1.6 }}>
          {facts.map((f, i) => <li key={i}>{f}</li>)}
        </ul>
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
        <a href="https://github.com/orangecitydigitaltwin" target="_blank" rel="noreferrer" style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <ExternalLink size={13} aria-hidden="true" /> Contribute on GitHub
        </a>
      </section>
    </div>
  )
}