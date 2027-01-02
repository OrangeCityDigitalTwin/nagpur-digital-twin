/** Ticket section: QR tickets kept in this browser, gate animation and a small resale market. */
import { useEffect, useRef } from 'react'
import type { Ticket, MarketOffer } from './lib/store'
import { qrMatrix } from './lib/qr'
import { money, timeHM } from './lib/format'

function QrCode({ code }: { code: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const matrix = qrMatrix(code)
    const size = 4
    canvas.width = matrix.length * size
    canvas.height = matrix.length * size
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = '#fffdfa'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = '#241a12'
    for (let y = 0; y < matrix.length; y++) {
      for (let x = 0; x < matrix.length; x++) {
        if (matrix[y][x]) ctx.fillRect(x * size, y * size, size, size)
      }
    }
  }, [code])
  return <canvas ref={ref} aria-label={`QR code ${code}`} style={{ width: 104, height: 104, imageRendering: 'pixelated', borderRadius: 6 }} />
}

function Gate() {
  return (
    <svg width="190" height="52" viewBox="0 0 190 52" role="img" aria-label="Ticket scanned at the gate">
      <rect x="2" y="14" width="9" height="38" rx="2" style={{ fill: 'var(--c-ink-soft)' }} />
      <rect x="179" y="14" width="9" height="38" rx="2" style={{ fill: 'var(--c-ink-soft)' }} />
      <rect className="gate-arm" x="8" y="30" width="70" height="6" rx="3" fill="#c2410c" />
      <rect className="gate-arm" x="112" y="30" width="70" height="6" rx="3" fill="#c2410c" style={{ transformOrigin: '182px 33px' }} />
      <rect className="gate-scanline" x="60" y="4" width="70" height="4" rx="2" fill="#c2410c" />
      <g className="gate-walker">
        <circle cx="24" cy="16" r="6" style={{ fill: 'var(--c-ink)' }} />
        <rect x="20" y="24" width="8" height="18" rx="3" style={{ fill: 'var(--c-ink)' }} />
      </g>
    </svg>
  )
}

interface Props {
  tickets: Ticket[]
  offers: MarketOffer[]
  simNow: number
  gateFor?: string | null
  onSell(ticket: Ticket): void
  onBuyOffer(offer: MarketOffer): void
  onGate(ticket: Ticket): void
  /** Follow the train this ticket is for, so fare → ticket → ride is one path. */
  onRide(ticket: Ticket): void
}

export function TicketSection({ tickets, offers, simNow, gateFor, onSell, onBuyOffer, onGate, onRide }: Props) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div className="ui-section-title">Your tickets</div>
      {tickets.length === 0 && <div className="ui-muted">No tickets yet. Find a trip and pick “Get a ticket”.</div>}
      {tickets.map((t) => (
        <div key={t.id} className="ui-card" style={{ boxShadow: 'none', borderColor: 'var(--c-border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <QrCode code={t.code} />
            <div style={{ fontSize: 12.5, flex: 1 }}>
              <strong>{t.fromName} → {t.toName}</strong>
              <div className="ui-muted">{t.code}</div>
              <div className="ui-muted">{money(t.fare)} · bought {timeHM(t.boughtAt)}</div>
              {gateFor === t.id ? (
                <div className="ui-muted">Scanning at the gate…</div>
              ) : t.used ? (
                <div className="ui-muted" style={{ color: 'var(--c-ok)' }}>Used · at the gate</div>
              ) : null}
            </div>
          </div>
          {gateFor === t.id ? <Gate /> : !t.used ? (
            // full card width so the three actions stay on one line each instead of wrapping
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" className="ui-btn ui-btn-outline" style={{ padding: '3px 8px', fontSize: 12, whiteSpace: 'nowrap' }} onClick={() => onGate(t)}>Scan at gate</button>
              <button type="button" className="ui-btn ui-btn-outline" style={{ padding: '3px 8px', fontSize: 12, whiteSpace: 'nowrap' }} onClick={() => onRide(t)}>Ride this train</button>
              <button type="button" className="ui-btn ui-btn-outline" style={{ padding: '3px 8px', fontSize: 12, whiteSpace: 'nowrap' }} onClick={() => onSell(t)}>List for resale</button>
            </div>
          ) : null}
        </div>
      ))}
      <div className="ui-section-title">Resale market</div>
      <div className="ui-muted" style={{ fontSize: 12 }}>Play money only, kept in this browser. Prices move with the time of day.</div>
      {offers.length === 0 && <div className="ui-muted">No offers right now.</div>}
      {offers.map((o) => (
        <div key={o.id} className="ui-card" style={{ boxShadow: 'none', borderColor: 'var(--c-border)', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <span style={{ flex: 1 }}>{o.fromName} → {o.toName}<br /><span className="ui-muted">from {o.seller} · listed {timeHM(o.listedAt)}</span></span>
          <strong>{money(o.price)}</strong>
          <button type="button" className="ui-btn ui-btn-outline" style={{ padding: '3px 8px', fontSize: 12 }} onClick={() => onBuyOffer(o)}>Buy</button>
        </div>
      ))}
      <div className="ui-muted" style={{ fontSize: 11.5 }}>Simulation. Not an official service of Maha Metro or the city.</div>
      <span className="sr-only">Tickets are stored only in this browser at {timeHM(simNow)}.</span>
    </div>
  )
}