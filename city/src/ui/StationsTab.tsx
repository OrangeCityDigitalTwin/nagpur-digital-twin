/** Stations tab: search in English and Marathi, next departures, crowd level. */
import { useMemo, useState } from 'react'
import type { PlaceHit, StationInfo } from '../contract'
import { LINE_COLORS } from './TripPlanner'
import { humanDue } from './lib/format'
import type { RefDoc } from './lib/references'
import { SourceMark } from './SourceMark'
import { feedDateLabel } from '../transit/gtfs'
import { KIND_LABEL, type LabelEntry } from './lib/labels'

interface Props {
  stations: StationInfo[]
  labels?: LabelEntry[]
  simNow: number
  refs: RefDoc | null
  onFly(s: StationInfo): void
  onFlyTo(name: string, x: number, z: number): void
  onDepartures(id: string, count?: number): { line: string; to: string; at: number; load: number }[]
  onFares(name: string): void
  /** Optional: name signs from the world data, so search finds places too. */
  searchPlaces?: (q: string) => PlaceHit[]
  /** Optional: called when a place hit is picked. */
  onPlace?: (p: PlaceHit) => void
}

function crowd(load: number): string {
  if (load < 0.45) return 'Quiet'
  if (load < 0.7) return 'Some space'
  return 'Busy'
}

export function StationsTab({ stations, labels, simNow, refs, onFly, onFlyTo, onDepartures, onFares, searchPlaces, onPlace }: Props) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<StationInfo | null>(null)

  const found = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return stations
    return stations.filter((s) => s.name.toLowerCase().includes(q) || s.nameMr.toLowerCase().includes(q) || s.id.toLowerCase().includes(q))
  }, [stations, query])

  // Places come from two sources: the world's live name signs (searchPlaces) and
  // the labels.json list fetched by the panel (labels). World hits open the place
  // in the world, label-only hits fly to them. Merged here, deduplicated by name.
  const placeHits = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const rows: { name: string; nameMr: string; kind: string; x: number; z: number; hit?: PlaceHit }[] = []
    const seen = new Set<string>()
    if (searchPlaces) {
      for (const p of searchPlaces(q)) {
        const key = p.name.toLowerCase()
        if (!seen.has(key)) { seen.add(key); rows.push({ name: p.name, nameMr: p.nameMr, kind: p.kind, x: p.at.x, z: p.at.z, hit: p }) }
      }
    }
    if (labels) {
      for (const l of labels.filter((l) => l.name.toLowerCase().includes(q) || l.nameMr.toLowerCase().includes(q)).slice(0, 8)) {
        const key = l.name.toLowerCase()
        if (!seen.has(key)) { seen.add(key); rows.push({ name: l.name, nameMr: l.nameMr, kind: l.kind, x: l.x, z: l.z }) }
      }
    }
    return rows.slice(0, 8)
  }, [query, searchPlaces, labels])

  const deps = selected ? onDepartures(selected.id, 5) : []

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {/* departures first, so a pick is never buried under the long list */}
      {selected && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span className="ui-section-title">Next departures · {selected.name}</span>
            <button type="button" className="ui-btn" style={{ padding: '3px 9px', fontSize: 12 }} onClick={() => onFares(selected.name)}>
              Fares from here
            </button>
          </div>
          {deps.length === 0 && <div className="ui-muted">Service has ended for today.</div>}
          {deps.map((d, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 2px', fontSize: 13.5 }}>
              <span className="ui-line-dot" style={{ background: LINE_COLORS[d.line] ?? '#8a8378' }} aria-hidden="true" />
              <span style={{ flex: 1 }}>to {d.to}</span>
              <span className="ui-muted">{humanDue(d.at, simNow)}</span>
              <span className="ui-muted" title={`Load ${Math.round(d.load * 100)}%`}>{crowd(d.load)}</span>
            </div>
          ))}
          {(() => {
            // the line's length and station count, as a quiet caption under the departures
            const factId = selected.line === 'aqua' ? 'aqua-length' : 'orange-length'
            const fact = refs?.facts.find((f) => f.id === factId)
            if (!fact) return null
            return (
              <div className="ui-muted" style={{ fontSize: 11.5, marginTop: 2 }}>
                {fact.label}: {fact.value} <SourceMark doc={refs} id={fact.ref} compact />
              </div>
            )
          })()}
        </div>
      )}
      <input
        className="ui-input"
        placeholder="Search in English or मराठी…"
        aria-label="Search stations in English or Marathi"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {found.map((s) => (
          <button
            key={`${s.line}:${s.id}`}
            type="button"
            className="ui-row"
            aria-current={selected?.id === s.id}
            onClick={() => { setSelected(s); onFly(s) }}
          >
            <span className="ui-line-dot" style={{ background: LINE_COLORS[s.line] ?? '#8a8378' }} aria-hidden="true" />
            <span style={{ fontSize: 13.5 }}>
              {s.name}
              {s.nameMr ? <span className="ui-muted"> · {s.nameMr}</span> : null}
            </span>
          </button>
        ))}
        {found.length === 0 && placeHits.length === 0 && <div className="ui-muted">No station or place matches “{query}”.</div>}
      </div>
      {placeHits.length > 0 && (
        <div>
          <div className="ui-section-title">Places</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {placeHits.map((p) => (
              <button
                key={`${p.kind}:${p.name}`}
                type="button"
                className="ui-row"
                onClick={() => { if (p.hit) onPlace?.(p.hit); else onFlyTo(p.name, p.x, p.z) }}
              >
                <span style={{ fontSize: 13.5 }}>
                  {p.name}
                  {p.nameMr ? <span className="ui-muted"> · {p.nameMr}</span> : null}
                  <br />
                  <span className="ui-muted">{KIND_LABEL[p.kind] ?? p.kind}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="ui-muted" style={{ fontSize: 11.5 }}>Timetable: open GTFS feed, {feedDateLabel()}, not official</div>
    </div>
  )
}