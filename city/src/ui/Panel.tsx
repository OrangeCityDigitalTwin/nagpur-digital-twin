/** The main panel: a left panel on desktop, a bottom sheet on phones, with four tabs. */
import { useRef, type ReactNode } from 'react'

export type Tab = 'trip' | 'stations' | 'city' | 'learn'

const TABS: { id: Tab; label: string }[] = [
  { id: 'trip', label: 'Plan a trip' },
  { id: 'stations', label: 'Stations' },
  { id: 'city', label: 'City' },
  { id: 'learn', label: 'Learn' },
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
  const dragY = useRef<number | null>(null)

  function onPointerDown(e: React.PointerEvent): void {
    dragY.current = e.clientY
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  }
  function onPointerUp(e: React.PointerEvent): void {
    if (dragY.current === null) return
    const delta = e.clientY - dragY.current
    dragY.current = null
    if (delta < -32) onExpanded(true)
    else if (delta > 32) onExpanded(false)
    else onExpanded(!expanded)
  }

  return (
    <div id="ui-panel" className={`ui-panel${expanded ? ' expanded' : ''}`} aria-label="City panel">
      {isPhone && (
        <>
          <button
            type="button"
            aria-label={expanded ? 'Collapse panel' : 'Expand panel'}
            aria-expanded={expanded}
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
            style={{ width: '100%', display: 'flex', justifyContent: 'center', padding: '10px 0 4px', background: 'transparent', border: 'none', cursor: 'pointer', touchAction: 'none' }}
          >
            <span aria-hidden="true" style={{ width: 44, height: 5, borderRadius: 3, background: '#cbbfae' }} />
          </button>
          <div className="ui-credit-mini">
            © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> · simulation, not official
          </div>
        </>
      )}
      <div className="ui-tabs" role="tablist" aria-label="Panel tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`ui-btn ui-tab${tab === t.id ? ' active' : ''}`}
            onClick={() => { onTab(t.id); if (isPhone && !expanded) onExpanded(true) }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="ui-scroll" style={{ flex: '0 1 auto', padding: '10px 12px 14px' }}>{children}</div>
    </div>
  )
}