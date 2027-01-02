/** Trip planner: "Where to?" with ready examples, from/to (station, place or a picked point), up to three results. */
import { useEffect, useMemo, useState, type RefObject } from 'react'
import { MapPin } from 'lucide-react'
import type { Spot, StationInfo, Trip } from '../contract'
import type { RawPlace } from './stand-in/data'
import { timeHM, minutesBetween, money } from './lib/format'

export const LINE_COLORS: Record<string, string> = { orange: '#f97316', aqua: '#06b6d4' }
/** The line's name in words: the colour dot alone is not enough for a screen reader. */
export const LINE_NAMES: Record<string, string> = { orange: 'Orange line', aqua: 'Aqua line' }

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
  // which departure of each route the "See the trip" / "Get a ticket" buttons act on
  const [selDep, setSelDep] = useState<Record<string, number>>({})

  /** The simulated clock as hh:mm in India time, so "Leave at" starts at now. */
  function simHM(): string {
    const d = new Date(p.simNow + 5.5 * 3600_000)
    return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
  }
  const fromSug = useMemo(() => suggestionList(p.stations, p.places, p.from), [p.stations, p.places, p.from])
  const toSug = useMemo(() => suggestionList(p.stations, p.places, p.to), [p.stations, p.places, p.to])

  // a new set of results resets the chosen departures
  useEffect(() => { setSelDep({}) }, [p.trips])

  /** A typed station or place wins; otherwise a point picked in the city is used. */
  const fromVal: string | Spot = p.from.trim() !== '' ? p.from.trim() : p.fromPick ?? ''
  const toVal: string | Spot = p.to.trim() !== '' ? p.to.trim() : p.toPick ?? ''
  const canPlan = fromVal !== '' && toVal !== ''
  /** The disabled button explains what is actually missing, not just the general case. */
  const missingHint = fromVal === '' && toVal === ''
    ? 'Type a station or place, or pick a point in the city with the map-pin button.'
    : fromVal === ''
      ? 'Type the From station or place, or pick its point with the map-pin button.'
      : 'Type the To station or place, or pick its point with the map-pin button.'

  function planWith(): void {
    if (!canPlan) return
    let at = p.simNow
    if (useTime && /^\d{1,2}:\d{2}$/.test(atTime)) {
      const [h, m] = atTime.split(':').map(Number)
      // the sim runs on India time: UTC midnight plus (IST minutes - 5:30)
      const utcMidnight = Math.floor(p.simNow / 86_400_000) * 86_400_000
      at = utcMidnight + (h * 60 + m - 330) * 60_000
    }
    p.onPlan(fromVal, toVal, at)
  }

  /** Group identical routes (same ends and line) so one card shows the route with its
   *  next departure times, instead of three cards that differ only by the minute. */
  const groups = useMemo(() => {
    const walk: Trip[] = []
    const routes: { key: string; trips: Trip[] }[] = []
    const index = new Map<string, { key: string; trips: Trip[] }>()
    for (const t of p.trips ?? []) {
      if (t.legs.length === 0) { walk.push(t); continue }
      const first = t.legs[0]
      const last = t.legs[t.legs.length - 1]
      const key = `${first.from.id}|${last.to.id}|${first.line}`
      let g = index.get(key)
      if (g === undefined) { g = { key, trips: [] }; index.set(key, g); routes.push(g) }
      g.trips.push(t)
    }
    return { walk, routes }
  }, [p.trips])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div>
        <strong style={{ fontSize: 16 }}>Where to?</strong>
        <div className="ui-muted" style={{ marginTop: 2 }}>Pick a place below or type one. One click runs the trip.</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {EXAMPLES.map((ex) => (
          <button key={ex.label} type="button" className="ui-row" style={{ fontSize: 13.5 }} onClick={() => {
            // fill the fields so the planner state matches the results below it: without this the
            // fields stay empty, "Find trips" stays disabled and its hint reads as a contradiction
            if (typeof ex.from === 'string') p.onFrom(ex.from)
            else p.onFromPick(ex.from)
            if (typeof ex.to === 'string') p.onTo(ex.to)
            else p.onToPick(ex.to)
            p.onPlan(ex.from, ex.to, p.simNow)
          }}>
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
      <button type="button" className="ui-primary" disabled={!canPlan} title={canPlan ? undefined : missingHint} onClick={planWith}>Find trips</button>
      {!canPlan && (
        <div className="ui-muted" style={{ fontSize: 12.5 }}>{missingHint}</div>
      )}

      {p.trips && (
        <div ref={p.resultsRef ?? undefined} aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="ui-section-title" style={{ margin: '4px 0 0' }}>Results</div>
          {p.trips.length === 0 && <div className="ui-muted">No trip found. Try another station or place.</div>}
          <span className="sr-only">{p.trips.length} trip{p.trips.length === 1 ? '' : 's'} found.</span>
          {groups.walk.map((trip, i) => (
            <div key={`walk-${i}`} className="ui-card" style={{ boxShadow: 'none', borderColor: 'var(--c-border)' }}>
              <div style={{ fontSize: 13.5 }}>
                <strong>Walk</strong> · {trip.walkMetres} m · {timeHM(trip.departs)} → {timeHM(trip.arrives)} · {minutesBetween(trip.departs, trip.arrives)} min
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                <span style={{ fontSize: 13.5 }}>free</span>
                <span style={{ marginLeft: 'auto' }}>
                  <button type="button" className="ui-btn ui-btn-outline" style={{ padding: '4px 10px', fontSize: 12.5 }} onClick={() => p.onSee(trip)}>See the trip</button>
                </span>
              </div>
            </div>
          ))}
          {groups.routes.map((g) => {
            const selIdx = Math.min(selDep[g.key] ?? 0, g.trips.length - 1)
            const sel = g.trips[selIdx]
            const first = sel.legs[0]
            const last = sel.legs[sel.legs.length - 1]
            return (
              <div key={g.key} className="ui-card" style={{ boxShadow: 'none', borderColor: 'var(--c-border)' }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '3px 0', fontSize: 13.5 }}>
                  <span className="ui-line-dot" style={{ marginTop: 4, background: LINE_COLORS[first.line] ?? '#8a8378' }} aria-hidden="true" />
                  <span>
                    <strong>{first.from.name}</strong> → <strong>{last.to.name}</strong> toward {first.toward}
                    <br />
                    <span className="ui-muted">
                      {LINE_NAMES[first.line] ?? first.line} · {first.stops} stop{first.stops === 1 ? '' : 's'}
                    </span>
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                  <span className="ui-muted" style={{ fontSize: 12.5 }}>Departs</span>
                  {g.trips.map((t, i) => (
                    <button
                      key={i}
                      type="button"
                      className="ui-btn ui-btn-outline"
                      style={{ padding: '3px 8px', fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}
                      aria-pressed={i === selIdx}
                      aria-label={`Departure at ${timeHM(t.departs)}`}
                      onClick={() => setSelDep({ ...selDep, [g.key]: i })}
                    >
                      {timeHM(t.departs)}
                    </button>
                  ))}
                </div>
                {sel.walkMetres > 0 && (
                  <div className="ui-muted" style={{ fontSize: 12.5 }}>Walk {sel.walkMetres} m at each end</div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                  <span style={{ fontSize: 13.5 }}>
                    {minutesBetween(sel.departs, sel.arrives)} min · {money(sel.fare)}
                  </span>
                  <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                    <button type="button" className="ui-btn ui-btn-outline" style={{ padding: '4px 10px', fontSize: 12.5 }} onClick={() => p.onSee(sel)}>See the trip</button>
                    <button type="button" className="ui-btn ui-btn-outline" style={{ padding: '4px 10px', fontSize: 12.5 }} onClick={() => p.onBuy(sel)}>Get a ticket</button>
                  </span>
                </div>
              </div>
            )
          })}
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