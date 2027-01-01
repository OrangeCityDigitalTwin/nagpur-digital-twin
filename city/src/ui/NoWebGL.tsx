/** Shown when the browser cannot draw WebGL at all: a plain list of stations and departures, no 3D picture. */
import { useEffect, useMemo, useState } from 'react'

interface RawStation { id: string; name: string; nameMr: string; line: string; x: number; z: number }

/** Departures every ten minutes between 06:00 and 22:00 India time, both directions, simulated locally. */
function departuresFor(nowMinutes: number): { at: number; direction: string }[] {
  const out: { at: number; direction: string }[] = []
  for (let m = 360; m <= 1320; m += 10) {
    out.push({ at: m, direction: 'toward the city' })
    out.push({ at: m, direction: 'toward the end of the line' })
  }
  return out.filter((d) => d.at >= nowMinutes).slice(0, 4)
}

function hm(min: number): string {
  const h = String(Math.floor(min / 60)).padStart(2, '0')
  const m = String(min % 60).padStart(2, '0')
  return `${h}:${m}`
}

/** Minutes since India midnight for the real clock, so the list feels live even without 3D. */
function nowMinutes(): number {
  const d = new Date(Date.now() + 5.5 * 3600_000)
  return d.getUTCHours() * 60 + d.getUTCMinutes()
}

export function NoWebGL() {
  const [stations, setStations] = useState<RawStation[]>([])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    fetch(new URL('data/metro.json', document.baseURI).href)
      .then((r) => r.json())
      .then((m: { lines: { id: string; stations: { id: string; name: string; nameMr: string; x: number; z: number }[] }[] }) => {
        if (!live) return
        const flat = m.lines.flatMap((l) => l.stations.map((s) => ({ id: `${l.id}:${s.id}`, name: s.name, nameMr: s.nameMr, line: l.id, x: s.x, z: s.z })))
        setStations(flat)
      })
      .catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [])

  const found = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return stations
    return stations.filter((s) => s.name.toLowerCase().includes(q) || s.nameMr.toLowerCase().includes(q))
  }, [stations, query])

  const deps = selected ? departuresFor(nowMinutes()) : []

  return (
    <div className="ui-loading" style={{ justifyContent: 'flex-start', paddingTop: 40, gap: 12, overflowY: 'auto' }}>
      <div style={{ fontSize: 22, fontWeight: 700 }}>3D view is not available</div>
      <div style={{ maxWidth: 460, textAlign: 'center', color: '#57504a', lineHeight: 1.6, fontSize: 13.5 }}>
        This browser cannot draw the 3D city (WebGL is turned off or unsupported). The list of stations and departures below still works.
      </div>
      <button type="button" className="ui-btn ui-primary" style={{ width: 220 }} onClick={() => window.location.reload()}>Try the 3D city again</button>
      {failed && <div className="ui-muted">The station data could not be loaded.</div>}
      <div style={{ width: 340, maxWidth: '90vw', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <input className="ui-input" placeholder="Search in English or मराठी…" aria-label="Search stations in English or Marathi" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div role="list" aria-label="Metro stations" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {found.map((s) => (
            <button key={s.id} type="button" role="listitem" className="ui-row" aria-current={selected === s.id} onClick={() => setSelected(selected === s.id ? null : s.id)}>
              <span style={{ fontSize: 13.5 }}>
                {s.name}
                {s.nameMr ? <span className="ui-muted"> · {s.nameMr}</span> : null}
                <span className="ui-muted"> · {s.line} line</span>
              </span>
            </button>
          ))}
          {found.length === 0 && <div className="ui-muted">No station matches “{query}”.</div>}
        </div>
        {selected && (
          <div>
            <div className="ui-section-title">Next departures · simulated</div>
            {deps.length === 0 && <div className="ui-muted">Service has ended for today (06:00 to 22:00).</div>}
            {deps.map((d, i) => (
              <div key={i} style={{ display: 'flex', gap: 8, fontSize: 13, padding: '3px 2px' }}>
                <strong>{hm(d.at)}</strong>
                <span>{d.direction}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="ui-muted" style={{ fontSize: 11.5 }}>Simulation. Not an official service of Maha Metro or the city.</div>
    </div>
  )
}