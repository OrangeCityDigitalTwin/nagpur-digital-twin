/** Trip planner: "Where to?" with ready examples, from/to (station, place or a picked point), up to three results. */
import { useMemo, useState, type RefObject } from 'react'
import { MapPin } from 'lucide-react'
import type { Spot, StationInfo, Trip } from '../contract'
import type { RawPlace } from './stand-in/data'
import { timeHM, minutesBetween, money } from './lib/format'

export const LINE_COLORS: Record<string, string> = { orange: '#f97316', aqua: '#06b6d4' }

/** Ready examples: one click plans the trip. */
export const EXAMPLES: { label: string; from: string | Spot; to: string | Spot }[] = [
  { label: 'Sitabuldi → Airport', from: 'Sitabuldi', to: 'Airport' },
  { label: 'Zero Mile → Deekshabhoomi', from: { x: -169, z: -886 }, to: { x: -1597, z: 1504 } },
  { label: 'Lokmanya Nagar → Automotive Square', from: 'Lokmanya Nagar', to: 'Automotive Square' },
]

interface Props {
  stations: StationInfo[]
  places: RawPlace[]
  simNow: number
  from: string
  to: string
  fromPick: Spot | null
  toPick: Spot | null
  onFrom(v: string): void
  onTo(v: string): void
  onFromPick(s: Spot | null): void
  onToPick(s: Spot | null): void
  pickTarget: 'from' | 'to' | null
  onPickTarget(t: 'from' | 'to' | null): void
  trips: Trip[] | null
  /** The results block, so the planner can scroll it into view after a plan. */
  resultsRef?: RefObject<HTMLDivElement | null>
  onPlan(from: string | Spot, to: string | Spot, at: number): void
  onSee(trip: Trip): void
  onBuy(trip: Trip): void
}

function suggestionList(stations: StationInfo[], places: RawPlace[], q: string): { label: string; value: string }[] {
  const query = q.trim().toLowerCase()
  if (!query) return []
  const out: { label: string; value: string }[] = []
  // a station on two lines appears twice in the list: keep one row per name
  const seen = new Set<string>()
  const add = (label: string, value: string): void => {
    const key = value.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    out.push({ label, value })
  }
  for (const st of stations) {
    if (st.name.toLowerCase().includes(query) || st.nameMr.toLowerCase().includes(query)) {
      add(`${st.name} · ${st.nameMr || 'station'}`, st.name)
    }
    if (out.length >= 6) break
  }
  for (const pl of places) {
    if (out.length >= 9) break
    if (pl.name.toLowerCase().includes(query) || pl.mr.toLowerCase().includes(query)) {
      add(`${pl.name} · ${pl.mr || pl.type}`, pl.name)
    }
  }
  return out
}

export function TripPlanner(p: Props) {
  const [useTime, setUseTime] = useState(false)
  const [atTime, setAtTime] = useState('')

  /** The simulated clock as hh:mm in India time, so "Leave at" starts at now. */
  function simHM(): string {
    const d = new Date(p.simNow + 5.5 * 3600_000)
    return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
  }
  const fromSug = useMemo(() => suggestionList(p.stations, p.places, p.from), [p.stations, p.places, p.from])
  const toSug = useMemo(() => suggestionList(p.stations, p.places, p.to), [p.stations, p.places, p.to])

  function planWith(from: string, to: string): void {
    if (!from.trim() || !to.trim()) return
    let at = p.simNow
    if (useTime && /^\d{1,2}:\d{2}$/.test(atTime)) {
      const [h, m] = atTime.split(':').map(Number)
      // the sim runs on India time: UTC midnight plus (IST minutes - 5:30)
      const utcMidnight = Math.floor(p.simNow / 86_400_000) * 86_400_000
      at = utcMidnight + (h * 60 + m - 330) * 60_000
    }
    p.onPlan(from.trim(), to.trim(), at)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div>
        <strong style={{ fontSize: 16 }}>Where to?</strong>
        <div className="ui-muted" style={{ marginTop: 2 }}>Pick a place below or type one. One click runs the trip.</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {EXAMPLES.map((ex) => (
          <button key={ex.label} type="button" className="ui-row" style={{ fontSize: 13.5 }} onClick={() => p.onPlan(ex.from, ex.to, p.simNow)}>
            <MapPin size={15} aria-hidden="true" style={{ flex: 'none' }} />
            {ex.label}
          </button>
        ))}
      </div>
      <Field
        label="From"
        value={p.from}
        pick={p.fromPick}
        suggestions={fromSug}
        pickTarget={p.pickTarget === 'from'}
        onValue={p.onFrom}
        onPick={() => p.onPickTarget(p.pickTarget === 'from' ? null : 'from')}
      />
      <Field
        label="To"
        value={p.to}
        pick={p.toPick}
        suggestions={toSug}
        pickTarget={p.pickTarget === 'to'}
        onValue={p.onTo}
        onPick={() => p.onPickTarget(p.pickTarget === 'to' ? null : 'to')}
      />
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
        <input
          type="checkbox"
          checked={useTime}
          onChange={(e) => {
            setUseTime(e.target.checked)
            if (e.target.checked && !atTime) setAtTime(simHM())
          }}
        />
        Leave at
        {useTime ? (
          <input
            type="time"
            step={60}
            className="ui-input"
            style={{ width: 130 }}
            value={atTime}
            aria-label="Departure time"
            onChange={(e) => setAtTime(e.target.value)}
          />
        ) : (
          <span className="ui-muted">now</span>
        )}
      </label>
      <button type="button" className="ui-primary" onClick={() => planWith(p.from, p.to)}>Find trips</button>

      {p.trips && (
        <div ref={p.resultsRef ?? undefined} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="ui-section-title" style={{ margin: '4px 0 0' }}>Results</div>
          {p.trips.length === 0 && <div className="ui-muted">No trip found. Try another station or place.</div>}
          {p.trips.map((trip, i) => (
            <div key={i} className="ui-card" style={{ boxShadow: 'none', borderColor: 'var(--c-border)' }}>
              {trip.legs.length === 0 ? (
                <div style={{ fontSize: 13.5 }}>
                  <strong>Walk</strong> · {trip.walkMetres} m · {timeHM(trip.departs)} → {timeHM(trip.arrives)} · {minutesBetween(trip.departs, trip.arrives)} min
                </div>
              ) : (
                <>
                  {trip.legs.map((leg, li) => (
                    <div key={li} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '3px 0', fontSize: 13.5 }}>
                      <span className="ui-line-dot" style={{ marginTop: 4, background: LINE_COLORS[leg.line] ?? '#8a8378' }} aria-hidden="true" />
                      <span>
                        <strong>{leg.from.name}</strong> → <strong>{leg.to.name}</strong> toward {leg.toward}
                        <br />
                        <span className="ui-muted">
                          {leg.stops} stop{leg.stops === 1 ? '' : 's'} · {timeHM(leg.departs)} → {timeHM(leg.arrives)}
                        </span>
                      </span>
                    </div>
                  ))}
                  {trip.walkMetres > 0 && (
                    <div className="ui-muted" style={{ fontSize: 12.5 }}>Walk {trip.walkMetres} m at each end</div>
                  )}
                </>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                <span style={{ fontSize: 13.5 }}>
                  {minutesBetween(trip.departs, trip.arrives)} min · {trip.legs.length ? money(trip.fare) : 'free'}
                </span>
                <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                  <button type="button" className="ui-btn ui-btn-outline" style={{ padding: '4px 10px', fontSize: 12.5 }} onClick={() => p.onSee(trip)}>See the trip</button>
                  {/* a walk needs no ticket */}
                  {trip.legs.length > 0 && (
                    <button type="button" className="ui-btn ui-btn-outline" style={{ padding: '4px 10px', fontSize: 12.5 }} onClick={() => p.onBuy(trip)}>Get a ticket</button>
                  )}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

interface FieldProps {
  label: string
  value: string
  pick: Spot | null
  suggestions: { label: string; value: string }[]
  pickTarget: boolean
  onValue(v: string): void
  onPick(): void
}

function Field({ label, value, pick, suggestions, pickTarget, onValue, onPick }: FieldProps) {
  return (
    <div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <span className="ui-muted" style={{ width: 34, fontSize: 12.5, flex: 'none' }} aria-hidden="true">{label}</span>
        <input
          className="ui-input"
          style={{ flex: 1 }}
          placeholder="Station, place or street"
          aria-label={label}
          value={value}
          onChange={(e) => onValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && suggestions.length > 0) onValue(suggestions[0].value)
          }}
        />
        <button
          type="button"
          className="ui-btn"
          aria-pressed={pickTarget}
          aria-label={`Pick the ${label.toLowerCase()} point on the map`}
          title="Pick a point in the city"
          style={{ padding: '6px 10px' }}
          onClick={onPick}
        >
          <MapPin size={15} aria-hidden="true" />
        </button>
      </div>
      {pick && (
        <div className="ui-muted" style={{ marginTop: 4 }}>
          Point picked: {Math.round(pick.x)}, {Math.round(pick.z)} m from Sitabuldi
        </div>
      )}
      {pickTarget && <div className="ui-muted" style={{ marginTop: 4 }}>Tap anything in the city to pick the {label.toLowerCase()} point.</div>}
      {suggestions.length > 0 && !pickTarget && (
        <div className="ui-card" style={{ boxShadow: 'none', marginTop: 4, padding: 4 }}>
          {suggestions.map((s, i) => (
            <button key={`${s.value}-${i}`} type="button" className="ui-row" style={{ fontSize: 13, padding: '5px 8px' }} onClick={() => onValue(s.value)}>
              {s.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}