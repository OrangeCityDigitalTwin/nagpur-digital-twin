/** The main panel: a left panel on desktop, a bottom sheet on phones, with five tabs. */
import { useRef, type ReactNode } from 'react'
import { BookOpen, Building2, ChevronDown, ChevronUp, IndianRupee, Route, TrainFront } from 'lucide-react'

export type Tab = 'fares' | 'trip' | 'stations' | 'city' | 'learn'

const TABS: { id: Tab; label: string; Icon: typeof Route }[] = [
  { id: 'fares', label: 'Fares', Icon: IndianRupee },
  { id: 'trip', label: 'Trips', Icon: Route },
  { id: 'stations', label: 'Stations', Icon: TrainFront },
  { id: 'city', label: 'City', Icon: Building2 },
  { id: 'learn', label: 'Learn', Icon: BookOpen },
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

  /** Arrow keys move between the panel tabs, as the ARIA tab pattern asks for. */
  function onTabsKey(e: React.KeyboardEvent): void {
    const idx = TABS.findIndex((t) => t.id === tab)
    let next = -1
    if (e.key === 'ArrowRight') next = (idx + 1) % TABS.length
    else if (e.key === 'ArrowLeft') next = (idx + TABS.length - 1) % TABS.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = TABS.length - 1
    else return
    e.preventDefault()
    const id = TABS[next].id
    onTab(id)
    if (isPhone) onExpanded(true)
    window.requestAnimationFrame(() => document.getElementById(`ui-tab-${id}`)?.focus())
  }

  return (
    <div id="ui-panel" className={`ui-panel${expanded ? ' expanded' : ''}`} aria-label="City panel">
      {!isPhone && (
        <button type="button" className="ui-brand" aria-expanded={expanded} aria-label={expanded ? 'Fold the panel' : 'Open the panel'} onClick={() => onExpanded(!expanded)}>
          <span><strong>Orange City Digital Twin</strong><small>Nagpur, the Orange City of India</small></span>
          {expanded ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
        </button>
      )}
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
      <div className="ui-tabs" role="tablist" aria-label="Panel tabs" onKeyDown={onTabsKey}>
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`ui-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls="ui-panel-body"
            className={`ui-btn ui-tab${tab === t.id ? ' active' : ''}`}
            onClick={() => { if (expanded && tab === t.id && isPhone) onExpanded(false); else { onTab(t.id); onExpanded(true) } }}
          >
            <t.Icon size={18} aria-hidden="true" />
            {t.label}
          </button>
        ))}
      </div>
      {(isPhone || expanded) && (
        <div id="ui-panel-body" role="tabpanel" aria-labelledby={`ui-tab-${tab}`} tabIndex={0} className="ui-scroll" style={{ flex: '0 1 auto', padding: '10px 12px 14px' }}>
          {children}
        </div>
      )}
    </div>
  )
}