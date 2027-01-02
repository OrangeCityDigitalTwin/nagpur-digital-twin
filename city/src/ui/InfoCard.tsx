/** Info card for the picked thing: building, station, train, landmark or road. */
import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import type { Picked, Spot } from '../contract'

const KIND_LABEL: Record<Picked['kind'], string> = {
  building: 'Building',
  station: 'Station',
  train: 'Train',
  landmark: 'Landmark',
  road: 'Street',
}

interface Props {
  picked: Picked
  onClose(): void
  onFly(at: { x: number; z: number }): void
  onFares?(): void
  /** Opens the trip planner with this place as the From point; omitted for trains. */
  onPlanFrom?(at: Spot): void
}

export function InfoCard({ picked, onClose, onFly, onFares, onPlanFrom }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  // focus the card the moment it opens: without this the dialog appears silently and a
  // screen reader or keyboard user never hears what they just tapped. The card stays mounted
  // when a new thing is tapped, so re-focus on every new pick too.
  useEffect(() => { ref.current?.focus() }, [picked])
  return (
    <div ref={ref} tabIndex={-1} className="ui-card ui-info-card" role="dialog" aria-label={`About: ${picked.title}`}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        {/* kinds arrive as lowercase slugs ("civic"); show them as words */}
        <strong style={{ fontSize: 15.5 }}>{picked.title.charAt(0).toUpperCase() + picked.title.slice(1)}</strong>
        <span className="ui-muted">{KIND_LABEL[picked.kind]}</span>
        <button type="button" className="ui-btn" aria-label="Close" style={{ marginLeft: 'auto', padding: '2px 8px', fontSize: 13 }} onClick={onClose}>
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      {picked.lines.length > 0 && (
        <ul style={{ margin: '6px 0 0', padding: '0 0 0 16px', fontSize: 13, color: 'var(--c-ink-soft)' }}>
          {picked.lines.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        <button type="button" className="ui-btn" style={{ padding: '4px 10px', fontSize: 13 }} onClick={() => onFly(picked.at)}>
          Fly there
        </button>
        {onPlanFrom && (
          <button type="button" className="ui-btn" style={{ padding: '4px 10px', fontSize: 13 }} onClick={() => onPlanFrom(picked.at)}>
            Plan a trip from here
          </button>
        )}
        {onFares && <button type="button" className="ui-primary" style={{ fontSize: 13 }} onClick={onFares}>Fares from here</button>}
      </div>
    </div>
  )
}