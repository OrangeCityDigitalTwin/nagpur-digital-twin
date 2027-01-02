/** Floating controls: a folded time card, one Explore button with a popover, a slim right rail. */
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Compass, Crosshair, Info, Locate, Maximize, Minus, Moon, Plus, Share2, Sun, Sunset, X } from 'lucide-react'
import type { Layer, ViewMode, Weather } from '../contract'
import { timeHM } from './lib/format'

const LAYERS: { id: Layer; label: string }[] = [
  { id: 'buildings', label: 'Buildings' },
  { id: 'roads', label: 'Roads' },
  { id: 'metro', label: 'Metro' },
  { id: 'water', label: 'Water' },
  { id: 'parks', label: 'Parks' },
  { id: 'trees', label: 'Trees' },
  { id: 'traffic', label: 'Traffic' },
  { id: 'people', label: 'People' },
  { id: 'labels', label: 'Labels' },
]

const MODES: { id: ViewMode; label: string }[] = [
  { id: 'orbit', label: 'Look from above' },
  { id: 'fly', label: 'Fly' },
  { id: 'walk', label: 'Walk the street' },
  { id: 'ride', label: 'Ride a train' },
  { id: 'tour', label: 'Guided tour' },
]

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']

/** Minutes since Nagpur midnight -> "6:00", the way the timetable writes it. */
function hm(min: number): string {
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`
}

function cardinal(deg: number): string {
  return CARDINALS[Math.round(deg / 45) % 8]
}

/** The folded time card wears the phase of the simulated day, so it reads as a live control. */
function PhaseIcon({ min, size }: { min: number; size: number }) {
  if (min >= 330 && min < 1050) return <Sun size={size} aria-hidden="true" />
  if (min >= 1050 && min < 1200) return <Sunset size={size} aria-hidden="true" />
  return <Moon size={size} aria-hidden="true" />
}

interface Props {
  simNow: number
  heading: number
  speed: number
  mode: ViewMode
  inCab: boolean
  weather: Weather
  layers: Record<Layer, boolean>
  trainsRunning: number
  service: { firstMin: number; lastMin: number } | null
  rideNext: string
  shareUrl: string
  isPhone: boolean
  onTime(min: number): void
  onSpeed(n: number): void
  onLive(): void
  onMode(m: ViewMode): void
  onCab(on: boolean): void
  onWeather(w: Weather): void
  onLayer(l: Layer, on: boolean): void
  onLocate(): void
  onZoom(delta: number): void
  onFullscreen(): void
  onNorth(): void
  onShare(): void
  onAbout(): void
}

export function TopBar(p: Props) {
  const [timeOpen, setTimeOpen] = useState(false)
  const [exploreOpen, setExploreOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const popRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const minutes = Math.floor(p.simNow / 60_000 + 330) % 1440
  const deg = Math.round(((p.heading * 180) / Math.PI + 360) % 360)

  // focus the popover when it opens, give focus back when it closes
  useEffect(() => {
    if (!exploreOpen && !shareOpen) return
    const el = popRef.current?.querySelector<HTMLElement>('button, input')
    el?.focus()
  }, [exploreOpen, shareOpen])

  function closeExplore(): void {
    setExploreOpen(false)
    setShareOpen(false)
    triggerRef.current?.focus()
  }

  // Escape closes the open popover and gives focus back to its button
  useEffect(() => {
    if (!exploreOpen && !shareOpen) return
    function onKey(e: KeyboardEvent): void {
      if (e.key === 'Escape') { e.stopPropagation(); closeExplore() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exploreOpen, shareOpen])

  // A click anywhere outside the floating controls closes the open popover, the share card
  // and the open time card: clicking the city itself is the clearest "I am done with this".
  useEffect(() => {
    if (!exploreOpen && !shareOpen && !timeOpen) return
    function onDown(e: PointerEvent): void {
      const el = e.target as HTMLElement | null
      if (el !== null && el.closest('.ui-toprow, .ui-rail, .ui-pop, .ui-sharepop, .ui-panel')) return
      setExploreOpen(false)
      setShareOpen(false)
      setTimeOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exploreOpen, shareOpen, timeOpen])

  // A balanced 3-column grid: with plain flex-wrap the share button fell alone onto a
  // second line on a 390 px phone; three per row keeps the row even at any phone width.
  const viewTools = (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
      <button type="button" className="ui-btn" aria-label={`Compass, facing ${deg} degrees ${cardinal(deg)}. Click to face north`} title="Face north" onClick={p.onNorth}>
        <Compass size={16} aria-hidden="true" /> <span style={{ fontVariantNumeric: 'tabular-nums' }}>{cardinal(deg)}</span>
      </button>
      <button type="button" className="ui-btn" aria-label="Zoom in" title="Zoom in" onClick={() => p.onZoom(-240)}><Plus size={16} aria-hidden="true" /></button>
      <button type="button" className="ui-btn" aria-label="Zoom out" title="Zoom out" onClick={() => p.onZoom(240)}><Minus size={16} aria-hidden="true" /></button>
      <button type="button" className="ui-btn" aria-label="Locate Sitabuldi" title="Locate Sitabuldi" onClick={p.onLocate}><Locate size={16} aria-hidden="true" /> <span>Sitabuldi</span></button>
      <button type="button" className="ui-btn" aria-label="Full screen" title="Full screen" onClick={p.onFullscreen}><Maximize size={16} aria-hidden="true" /></button>
      <button
        type="button"
        className="ui-btn"
        aria-expanded={shareOpen}
        aria-label="Share this view"
        title="Share"
        onClick={() => {
          if (p.isPhone) { setExploreOpen(false); setShareOpen(true) } else setShareOpen(!shareOpen)
        }}
      >
        <Share2 size={16} aria-hidden="true" />
      </button>
    </div>
  )

  return (
    <>
      {/* Explore and the time card share one row at the top right, so an open card pushes Explore instead of covering it */}
      <div className="ui-toprow">
      <button
        ref={triggerRef}
        type="button"
        className="ui-card ui-float ui-explore ui-btn"
        aria-expanded={exploreOpen}
        aria-label="Explore: ways of seeing, weather and layers"
        onClick={() => { setExploreOpen(!exploreOpen); setShareOpen(false) }}
      >
        <Crosshair size={16} aria-hidden="true" /> Explore
      </button>
      {/* time card, top right: one line until it is clicked */}
      <div className={`ui-card ui-float ui-timecard${timeOpen ? ' open' : ''}`}>
        <button type="button" className="ui-fold" aria-expanded={timeOpen} aria-label={timeOpen ? 'Fold the time card' : 'Open the time card'} title="Time of day, speed and number of trains" onClick={() => setTimeOpen(!timeOpen)}>
          <PhaseIcon min={minutes} size={15} />
          <strong className="ui-time">{timeHM(p.simNow)}</strong>
          <span className="ui-muted">{p.trainsRunning} train{p.trainsRunning === 1 ? '' : 's'} · Nagpur</span>
          {timeOpen ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
        </button>
        {p.service && (minutes < p.service.firstMin || minutes > p.service.lastMin) && (
          <div className="ui-service">
            <span>First train at {hm(p.service.firstMin)}</span>
            <button type="button" className="ui-btn" onClick={() => p.onTime(9 * 60)}>Show the city at 9:00</button>
          </div>
        )}
        {timeOpen && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <input
              type="range"
              className="ui-range"
              min={0}
              max={1439}
              step={5}
              value={minutes}
              aria-label="Time of day"
              onChange={(e) => p.onTime(Number(e.target.value))}
              style={{ width: '100%' }}
            />
            <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
              <button type="button" className="ui-btn" onClick={() => p.onTime(12 * 60)}>Day</button>
              <button type="button" className="ui-btn" onClick={() => p.onTime(18.5 * 60)}>Sunset</button>
              <button type="button" className="ui-btn" onClick={() => p.onTime(22 * 60)}>Night</button>
              <span style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
                {[1, 10, 60].map((s) => (
                  <button key={s} type="button" className="ui-btn" aria-pressed={p.speed === s} onClick={() => p.onSpeed(s)}>
                    {s}×
                  </button>
                ))}
                <button type="button" className="ui-btn" onClick={p.onLive}>Now</button>
              </span>
            </div>
          </div>
        )}
      </div>

      </div>

      {exploreOpen && (
        <div ref={popRef} className="ui-card ui-float ui-pop" role="group" aria-label="Explore">
          <div className="ui-section-title" style={{ margin: '2px 0 0' }}>Ways of seeing</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {MODES.map((m) => (
              <button key={m.id} type="button" className="ui-btn" aria-pressed={p.mode === m.id} onClick={() => p.onMode(m.id)}>{m.label}</button>
            ))}
            {p.mode === 'ride' && (
              <button type="button" className="ui-btn" aria-pressed={p.inCab} onClick={() => p.onCab(!p.inCab)}>In the cab</button>
            )}
            {p.mode === 'ride' && p.rideNext !== '' && (
              <span className="ui-btn" style={{ pointerEvents: 'none' }} title="Next stop of the train you are riding">
                Next · {p.rideNext}
              </span>
            )}
          </div>
          <div className="ui-section-title" style={{ margin: '2px 0 0' }}>Weather</div>
          <div style={{ display: 'flex', gap: 4 }}>
            {(['clear', 'haze', 'rain'] as Weather[]).map((w) => (
              <button key={w} type="button" className="ui-btn" aria-pressed={p.weather === w} style={{ textTransform: 'capitalize' }} onClick={() => p.onWeather(w)}>{w}</button>
            ))}
          </div>
          <div className="ui-section-title" style={{ margin: '2px 0 0' }}>Layers</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2px 12px' }}>
            {LAYERS.map((l) => (
              <label key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 2px', fontSize: 13 }}>
                <input type="checkbox" checked={p.layers[l.id]} onChange={(e) => p.onLayer(l.id, e.target.checked)} />
                {l.label}
              </label>
            ))}
          </div>
          {p.isPhone && (
            <>
              <div className="ui-section-title" style={{ margin: '2px 0 0' }}>View</div>
              {viewTools}
              <button type="button" className="ui-btn" onClick={p.onAbout}><Info size={15} aria-hidden="true" /> About this simulation</button>
            </>
          )}
        </div>
      )}

      {/* share popover: beside the rail on desktop, under the chips on phones */}
      {shareOpen && (
        <div
          className="ui-card ui-float ui-sharepop"
          style={p.isPhone
            ? { top: 52, left: 8, right: 8, display: 'flex', flexDirection: 'column', gap: 6 }
            : { right: 60, top: '50%', transform: 'translateY(-50%)', width: 300, display: 'flex', flexDirection: 'column', gap: 6 }}
        >
          <span className="ui-muted">A link that keeps your position, time and mode:</span>
          <input className="ui-input" readOnly value={p.shareUrl} aria-label="Share address" onFocus={(e) => e.target.select()} />
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="ui-primary" onClick={p.onShare}>Copy address</button>
            <button type="button" className="ui-btn" aria-label="Close share" onClick={() => setShareOpen(false)}><X size={15} aria-hidden="true" /></button>
          </div>
        </div>
      )}

      {/* slim vertical button column on the right edge */}
      {!p.isPhone && (
        <div className="ui-rail" role="group" aria-label="View tools">
          <button type="button" className="ui-btn" aria-label={`Compass, facing ${deg} degrees ${cardinal(deg)}. Click to face north`} title="Face north" onClick={p.onNorth}>
            <Compass size={17} aria-hidden="true" />
          </button>
          <button type="button" className="ui-btn" aria-label="Zoom in" title="Zoom in" onClick={() => p.onZoom(-240)}><Plus size={17} aria-hidden="true" /></button>
          <button type="button" className="ui-btn" aria-label="Zoom out" title="Zoom out" onClick={() => p.onZoom(240)}><Minus size={17} aria-hidden="true" /></button>
          <button type="button" className="ui-btn" aria-label="Locate Sitabuldi" title="Locate Sitabuldi" onClick={p.onLocate}><Locate size={17} aria-hidden="true" /></button>
          <button type="button" className="ui-btn" aria-label="Full screen" title="Full screen" onClick={p.onFullscreen}><Maximize size={17} aria-hidden="true" /></button>
          <button type="button" className="ui-btn" aria-label="Share this view" title="Share" aria-expanded={shareOpen} onClick={() => setShareOpen(!shareOpen)}><Share2 size={17} aria-hidden="true" /></button>
          <button type="button" className="ui-btn" aria-label="About this simulation and keyboard shortcuts" title="About" onClick={p.onAbout}><Info size={17} aria-hidden="true" /></button>
        </div>
      )}
    </>
  )
}

