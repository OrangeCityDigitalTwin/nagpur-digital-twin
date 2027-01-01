/** The main panel: a left panel on desktop, a bottom sheet on phones, with three tabs. */
import type { ReactNode } from 'react'

export type Tab = 'trip' | 'stations' | 'city'

const TABS: { id: Tab; label: string }[] = [
  { id: 'trip', label: 'Plan a trip' },
  { id: 'stations', label: 'Stations' },
  { id: 'city', label: 'City' },
]

interface Props {
  tab: Tab
  onTab(t: Tab): void
  expanded: boolean
  onExpanded(b: boolean): void
  isPhone: boolean
  children: ReactNode
}

export function Panel({ tab, onTab, expanded, onExpanded, isPhone, children }: Props) {
  return (
    <div className={`ui-panel${expanded ? ' expanded' : ''}`} aria-label="City panel">
      {isPhone && (
        <button
          type="button"
          aria-label={expanded ? 'Collapse panel' : 'Expand panel'}
          aria-expanded={expanded}
          onClick={() => onExpanded(!expanded)}
          style={{ width: '100%', display: 'flex', justifyContent: 'center', padding: '10px 0 4px', background: 'transparent', border: 'none', cursor: 'pointer' }}
        >
          <span aria-hidden="true" style={{ width: 44, height: 5, borderRadius: 3, background: '#cbbfae' }} />
        </button>
      )}
      <div className="ui-tabs" role="tablist" aria-label="Panel tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`ui-btn ui-tab${tab === t.id ? ' active' : ''}`}
            onClick={() => onTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="ui-scroll" style={{ flex: 1, padding: '10px 12px 14px' }}>{children}</div>
    </div>
  )
}