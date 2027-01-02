/** Info card for the picked thing: building, station, train, landmark or road. */
import { X } from 'lucide-react'
import type { Picked } from '../contract'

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
}

export function InfoCard({ picked, onClose, onFly, onFares }: Props) {
  return (
    <div className="ui-card ui-info-card" role="dialog" aria-label={`About: ${picked.title}`}>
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
      <button type="button" className="ui-btn" style={{ marginTop: 8, padding: '4px 10px', fontSize: 13 }} onClick={() => onFly(picked.at)}>
        Fly there
      </button>
      {onFares && <button type="button" className="ui-primary" style={{ marginLeft: 8, fontSize: 13 }} onClick={onFares}>Fares from here</button>}
    </div>
  )
}