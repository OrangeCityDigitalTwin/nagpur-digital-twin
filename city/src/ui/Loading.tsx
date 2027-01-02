/** Full-screen loading view shown until the city data is ready. */
export function Loading({ progress }: { progress: number | null }) {
  return (
    <div className="ui-loading" role="status" aria-live="polite">
      <div style={{ fontSize: 24, fontWeight: 700 }}>Orange City Digital Twin</div>
      <div style={{ color: '#57504a' }}>Loading the city…</div>
      <div className="bar" aria-hidden="true">
        <div className={progress === null ? 'indet' : ''} style={progress === null ? undefined : { width: `${Math.round(progress * 100)}%` }} />
      </div>
      <div className="ui-muted">The first visit downloads the city once; later visits open faster.</div>
      <div className="ui-muted">Simulation. Not an official service of Maha Metro or the city.</div>
    </div>
  )
}