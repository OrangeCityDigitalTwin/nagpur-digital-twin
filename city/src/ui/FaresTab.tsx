/** Fares: pick two stations, see the price at once, buy a play ticket. */
import { ArrowUpDown, Ticket } from 'lucide-react'
import type { FareTable } from './lib/fares'
import { money } from './lib/format'
import type { RefDoc } from './lib/references'
import { SourceMark } from './SourceMark'
import { feedDateLabel } from '../transit/gtfs'

const POPULAR = ['Airport', 'Nagpur Railway Station', 'Khapri', 'Lokmanya Nagar', 'Automotive Square', 'Prajapati Nagar', 'Sitabuldi']
const CHART = 'https://www.metrorailnagpur.com/nagpur-metro-passenger-services/fare-chart'

interface Props {
  table: FareTable | null
  failed: boolean
  from: string
  to: string
  refs: RefDoc | null
  onFrom(s: string): void
  onTo(s: string): void
  onBuy(from: string, to: string): void
}

export function FaresTab({ table, failed, from, to, refs, onFrom, onTo, onBuy }: Props) {
  if (!table) return <div className="ui-muted">{failed ? 'The fares could not be loaded. Please reload the page.' : 'Loading the fares…'}</div>
  const fare = table.fare(from, to)
  const pick = (label: string, value: string, on: (s: string) => void) => (
    <label className="fare-field">
      <span className="ui-muted">{label}</span>
      <select className="ui-input" value={value} onChange={(e) => on(e.target.value)}>
        {table.names.map((n) => <option key={n}>{n}</option>)}
      </select>
    </label>
  )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {pick('From', from, onFrom)}
          {pick('To', to, onTo)}
        </div>
        <button type="button" className="ui-btn" style={{ minHeight: 44, minWidth: 44 }} aria-label="Swap from and to" title="Swap" onClick={() => { onFrom(to); onTo(from) }}>
          <ArrowUpDown size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="fare-result" aria-live="polite">
        <div>
          <div style={{ fontSize: 12 }}>Single ticket</div>
          <div className="fare-price">{from === to ? '–' : fare === undefined ? 'no fare' : money(fare)}</div>
        </div>
        <button type="button" className="fare-buy" disabled={from === to || fare === undefined} onClick={() => onBuy(from, to)}>
          <Ticket size={16} aria-hidden="true" /> Get a ticket
        </button>
      </div>
      <div className="ui-section-title" style={{ margin: 0 }}>From {from} to</div>
      <div className="fare-grid">
        {POPULAR.filter((n) => n !== from && table.names.includes(n)).slice(0, 6).map((n) => (
          <button key={n} type="button" className="fare-chip" aria-pressed={to === n} onClick={() => onTo(n)}>
            <span>{n}</span><strong>{money(table.fare(from, n) ?? 0)}</strong>
          </button>
        ))}
      </div>
      <div className="ui-muted" style={{ fontSize: 11.5 }}>
        Play tickets, no real money. Fares: open GTFS feed, {feedDateLabel()}, <SourceMark doc={refs} id="gtfs" compact /> (<a href="references.html#gtfs">licence and date</a>), not official. <a href={CHART} target="_blank" rel="noreferrer">Official fare chart</a>
      </div>
    </div>
  )
}
