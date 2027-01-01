/** Top-right controls: clock, time slider, speed, trains running, explore modes, layers, weather, compass, zoom, share. */
import { useState } from 'react'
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

function cardinal(deg: number): string {
  return CARDINALS[Math.round(deg / 45) % 8]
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
  shareUrl: string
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
  onAbout(): void
}

export function TopBar(p: Props) {
  const [open, setOpen] = useState<'none' | 'layers' | 'share'>('none')
  const minutes = Math.floor(p.simNow / 60_000 + 330) % 1440
  const deg = Math.round(((p.heading * 180) / Math.PI + 360) % 360)

  return (
    <div className="ui-topbar">
      <div className="ui-card ui-clock">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <strong className="ui-time">{timeHM(p.simNow)}</strong>
          <span className="ui-muted">Nagpur time</span>
          <span className="ui-muted" style={{ marginLeft: 'auto' }}>
            {p.trainsRunning} train{p.trainsRunning === 1 ? '' : 's'} running
          </span>
        </div>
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
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="ui-btn" onClick={() => p.onTime(12 * 60)}>Day</button>
          <button type="button" className="ui-btn" onClick={() => p.onTime(18.5 * 60)}>Sunset</button>
          <button type="button" className="ui-btn" onClick={() => p.onTime(22 * 60)}>Night</button>
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
            {[1, 10, 60].map((s) => (
              <button
                key={s}
                type="button"
                className="ui-btn"
                aria-pressed={p.speed === s}
                               onClick={() => p.onSpeed(s)}
              >
                {s}×
              </button>
            ))}
            <button type="button" className="ui-btn" style={{ padding: '4px 8px', fontSize: 12.5 }} onClick={p.onLive}>Now</button>
          </span>
        </div>
      </div>

      <div className="ui-card ui-controls">
        <div className="ui-control-group">
          {MODES.map((m) => (
            <button key={m.id} type="button" className="ui-btn" aria-pressed={p.mode === m.id} onClick={() => p.onMode(m.id)}>
              {m.label}
            </button>
          ))}
          {p.mode === 'ride' && (
            <button type="button" className="ui-btn" aria-pressed={p.inCab} onClick={() => p.onCab(!p.inCab)}>
              In the cab
            </button>
          )}
          {(['clear', 'haze', 'rain'] as Weather[]).map((w) => (
            <button key={w} type="button" className="ui-btn" aria-pressed={p.weather === w} style={{ textTransform: 'capitalize' }} onClick={() => p.onWeather(w)}>
              {w}
            </button>
          ))}
          <button type="button" className="ui-btn" aria-expanded={open === 'layers'} onClick={() => setOpen(open === 'layers' ? 'none' : 'layers')}>
            Layers
          </button>
        </div>
        <span className="ui-control-sep" aria-hidden="true" />
        <div className="ui-control-group">
          <button type="button" className="ui-btn" aria-label={`Compass, facing ${deg} degrees ${cardinal(deg)}. Click to face north`} title="Face north" style={{ fontVariantNumeric: 'tabular-nums' }} onClick={p.onNorth}>
            🧭 {cardinal(deg)}
          </button>
          <button type="button" className="ui-btn" aria-label="Zoom in" title="Zoom in" onClick={() => p.onZoom(-240)}>+</button>
          <button type="button" className="ui-btn" aria-label="Zoom out" title="Zoom out" onClick={() => p.onZoom(240)}>−</button>
          <button type="button" className="ui-btn" aria-label="Locate Sitabuldi" title="Locate Sitabuldi" onClick={p.onLocate}>
            📍 Sitabuldi
          </button>
          <button type="button" className="ui-btn" aria-label="Full screen" title="Full screen" onClick={p.onFullscreen}>⛶</button>
          <button type="button" className="ui-btn" aria-expanded={open === 'share'} onClick={() => setOpen(open === 'share' ? 'none' : 'share')}>
            Share
          </button>
          <button type="button" className="ui-btn" aria-label="About this simulation" title="About" onClick={p.onAbout}>
            ⓘ
          </button>
        </div>
      </div>

      {open === 'layers' && (
        <div className="ui-card" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2px 14px', width: 320 }}>
          {LAYERS.map((l) => (
            <label key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 2px', fontSize: 13.5 }}>
              <input type="checkbox" checked={p.layers[l.id]} onChange={(e) => p.onLayer(l.id, e.target.checked)} />
              {l.label}
            </label>
          ))}
        </div>
      )}

      {open === 'share' && (
        <div className="ui-card" style={{ width: 320, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span className="ui-muted">A link that keeps your position, time and mode:</span>
          <input className="ui-input" readOnly value={p.shareUrl} aria-label="Share address" onFocus={(e) => e.target.select()} />
          <button
            type="button"
            className="ui-primary"
            onClick={() => {
              void navigator.clipboard?.writeText(p.shareUrl)
            }}
          >
            Copy address
          </button>
        </div>
      )}
    </div>
  )
}