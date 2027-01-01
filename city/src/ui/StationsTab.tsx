/** Stations tab: search in English and Marathi, next departures, crowd level. */
import { useMemo, useState } from 'react'
import type { StationInfo } from '../contract'
import { LINE_COLORS } from './TripPlanner'
import { humanDue } from './lib/format'
import type { RefDoc } from './lib/references'
import { SourceMark } from './SourceMark'
import { feedDateLabel } from '../transit/gtfs'

interface Props {
  stations: StationInfo[]
  simNow: number
  refs: RefDoc | null
  onFly(s: StationInfo): void
  onDepartures(id: string, count?: number): { line: string; to: string; at: number; load: number }[]
  onFares(name: string): void
}

function crowd(load: number): string {
  if (load < 0.45) return 'Quiet'
  if (load < 0.7) return 'Some space'
  return 'Busy'
}

export function StationsTab({ stations, simNow, refs, onFly, onDepartures, onFares }: Props) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<StationInfo | null>(null)

  const found = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return stations
    return stations.filter((s) => s.name.toLowerCase().includes(q) || s.nameMr.toLowerCase().includes(q) || s.id.toLowerCase().includes(q))
  }, [stations, query])

  const deps = selected ? onDepartures(selected.id, 5) : []

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {/* departures first, so a pick is never buried under the long list */}
      {selected && (
        <div>
          <div className="ui-section-title">Next departures · {selected.name}</div>
          {(() => {
            const factId = selected.line === 'aqua' ? 'aqua-length' : 'orange-length'
            const fact = refs?.facts.find((f) => f.id === factId)
            if (!fact) return null
            return (
              <div style={{ fontSize: 12, marginBottom: 4 }}>
                {fact.label}: {fact.value} <SourceMark doc={refs} id={fact.ref} compact />
                <button type="button" className="ui-btn" style={{ marginLeft: 6, padding: '3px 9px', fontSize: 12 }} onClick={() => onFares(selected.name)}>
                  Fares from here
                </button>
              </div>
            )
          })()}
          {deps.length === 0 && <div className="ui-muted">Service has ended for today.</div>}
          {deps.map((d, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 2px', fontSize: 13.5 }}>
              <span className="ui-line-dot" style={{ background: LINE_COLORS[d.line] ?? '#8a8378' }} aria-hidden="true" />
              <span style={{ flex: 1 }}>to {d.to}</span>
              <span className="ui-muted">{humanDue(d.at, simNow)}</span>
              <span className="ui-muted" title={`Load ${Math.round(d.load * 100)}%`}>{crowd(d.load)}</span>
            </div>
          ))}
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
            key={s.id}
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
        {found.length === 0 && <div className="ui-muted">No station matches “{query}”.</div>}
      </div>
      <div className="ui-muted" style={{ fontSize: 11.5 }}>Timetable: open GTFS feed, {feedDateLabel()}, not official</div>
    </div>
  )
}