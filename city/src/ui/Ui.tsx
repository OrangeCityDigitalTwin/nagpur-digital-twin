/**
 * The city interface: panel with five tabs, floating controls, info cards,
 * loading view, about dialog and the always-visible credit corner.
 */
import { useEffect, useRef, useState } from 'react'
import { Ticket as TicketIcon } from 'lucide-react'
import * as THREE from 'three'
import type { Layer, LoadProgress, Picked, Spot, Trip, ViewMode, Weather, World, Transit } from '../contract'
import { TopBar } from './TopBar'
import { Panel, type Tab } from './Panel'
import { TripPlanner } from './TripPlanner'
import { FaresTab } from './FaresTab'
import { loadFares, type FareTable } from './lib/fares'
import { loadReferences, type RefDoc } from './lib/references'
import { StationsTab } from './StationsTab'
import { CityTab } from './CityTab'
import { LearnTab } from './LearnTab'
import { TicketSection } from './TicketSection'
import { InfoCard } from './InfoCard'
import type { CityData } from './stand-in/data'
import { cityData } from './stand-in/data'
import { loadLabels, type LabelEntry } from './lib/labels'
import { describePlace } from './lib/notes'
import { loadTickets, saveTickets, loadMarket, saveMarket, marketPrice, type Ticket, type MarketOffer } from './lib/store'
import { stationSigns } from './stationSigns'
import { ticketCode } from './lib/qr'
import { money, timeHM } from './lib/format'

const ALL_LAYERS: Layer[] = ['buildings', 'roads', 'metro', 'water', 'parks', 'trees', 'traffic', 'people', 'labels']

function isPhoneNow(): boolean {
  return window.matchMedia('(max-width: 767px)').matches
}

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/** The world names the loading pill after the nearest place; a nameless tuple in
 *  places.json once printed "null" there, so fall back to a plain word. */
function loadLabel(label: string): string {
  return label.includes('near null') ? label.replace('near null', 'near the city') : label
}

// midnight UTC of today: sim time is an epoch ms, and Nagpur minutes are shown as UTC+5:30
function utcMidnightMs(): number {
  const d = new Date()
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
}

interface Props {
  world: World
  transit: Transit
}

export function Ui({ world, transit }: Props) {
  const [ready, setReady] = useState(false)
  const [data, setData] = useState<CityData | null>(null)
  const [tab, setTab] = useState<Tab>('fares')
  const [fares, setFares] = useState<FareTable | null>(null)
  const [faresFailed, setFaresFailed] = useState(false)
  const [refs, setRefs] = useState<RefDoc | null>(null)
  const [labels, setLabels] = useState<LabelEntry[] | null>(null)
  const [fareFrom, setFareFrom] = useState('Sitabuldi')
  const [fareTo, setFareTo] = useState('Airport')
  const [sheetExpanded, setSheetExpanded] = useState(() => !window.matchMedia('(max-width: 767px)').matches)
  const [isPhone, setIsPhone] = useState(() => window.matchMedia('(max-width: 767px)').matches)
  const [mode, setMode] = useState<ViewMode>('orbit')
  const [inCab, setInCab] = useState(false)
  const [weather, setWeather] = useState<Weather>('clear')
  const [layers, setLayers] = useState<Record<Layer, boolean>>(() => Object.fromEntries(ALL_LAYERS.map((l) => [l, true])) as Record<Layer, boolean>)
  const [simNow, setSimNow] = useState(() => world.clock.now())
  const [speed, setSpeed] = useState(1)
  const [rideNext, setRideNext] = useState('')
  const [heading, setHeading] = useState(0)
  const [trainsRunning, setTrainsRunning] = useState(0)
  const [picked, setPicked] = useState<Picked | undefined>(undefined)
  const [pickTarget, setPickTarget] = useState<'from' | 'to' | null>(null)
  const pickTargetRef = useRef(pickTarget)
  pickTargetRef.current = pickTarget
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [fromPick, setFromPick] = useState<Spot | null>(null)
  const [toPick, setToPick] = useState<Spot | null>(null)
  const [trips, setTrips] = useState<Trip[] | null>(null)
  const [showTickets, setShowTickets] = useState(false)
  const walkEnds = useRef<{ from: Spot; to: Spot } | null>(null)
  const [tickets, setTickets] = useState<Ticket[]>(() => loadTickets())
  const [offers, setOffers] = useState<MarketOffer[]>(() => loadMarket())
  const [gateFor, setGateFor] = useState<string | null>(null)
  const [about, setAbout] = useState(false)
  const [progress, setProgress] = useState<LoadProgress | null>(null)
  const ticketRef = useRef<HTMLDivElement>(null)
  const resultsRef = useRef<HTMLDivElement>(null)

  // loading: the thin top line follows the streaming city; controls are usable right away
  useEffect(() => {
    world.onProgress?.(setProgress)
    return () => world.onProgress?.(undefined)
  }, [world])
  useEffect(() => {
    let live = true
    void Promise.all([world.ready, transit.ready]).then(() => {
      if (live) setReady(true)
    })
    return () => { live = false }
  }, [world, transit])

  useEffect(() => {
    let live = true
    void cityData().then((d) => { if (live) setData(d) })
    void loadFares().then((f) => { if (live) { setFares(f); setFaresFailed(!f) } })
    void loadReferences().then((r) => { if (live) setRefs(r) })
    void loadLabels().then((l) => { if (live) setLabels(l) })
    return () => { live = false }
  }, [])

  // night view: the whole interface takes the deep end of the gradient family.
  // simNow is epoch milliseconds, so compare the minute of the Nagpur day, not the raw number
  useEffect(() => {
    const mins = Math.floor(simNow / 60_000 + 330) % 1440
    document.documentElement.classList.toggle('ui-night', mins >= 20 * 60 || mins < 5 * 60)
  }, [simNow])

  // names above the stations
  const signs = useRef<ReturnType<typeof stationSigns> | null>(null)
  useEffect(() => {
    if (!ready) return
    const made = stationSigns(world, transit.stations)
    signs.current = made
    return () => { made.remove(); signs.current = null }
  }, [ready, world, transit])

  // one-second tick: clock, heading, trains running
  useEffect(() => {
    function tick(): void {
      const now = world.clock.now()
      setSimNow(now)
      const dir = new THREE.Vector3()
      world.camera.getWorldDirection(dir)
      setHeading(Math.atan2(dir.x, -dir.z))
      const trains = transit.trains()
      // the shown count comes from the timetable at the shown minute, so two views of one
      // minute always agree; the scene list is what the camera follows
      setTrainsRunning(transit.trainsAt ? transit.trainsAt(now) : trains.length)
      const nextId = trains[0]?.next ?? ''
      setRideNext(nextId === '' ? '' : transit.stations.find((s) => s.id === nextId)?.name ?? '')
    }
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [world, transit])

  // the signs of the trip you plan and the station you tapped stay readable in a crowded cluster
  useEffect(() => {
    const names = new Set<string>()
    const first = trips?.[0]
    if (first && first.legs.length) {
      names.add(first.legs[0].from.name)
      names.add(first.legs[first.legs.length - 1].to.name)
    }
    if (picked?.kind === 'station') names.add(picked.title)
    signs.current?.setFocus([...names])
  }, [trips, picked])

  // picking: enrich landmark picks with two or three honest sentences from the data
  useEffect(() => {
    return world.onPick((p) => {
      let enriched: Picked | undefined = p
      if (p && p.kind === 'landmark' && data) {
        const title = p.title
        const match = [...data.places, ...data.landmarks].find((pl) => pl.name === title)
        if (match) enriched = { ...p, lines: describePlace(match, transit.stations) }
      }
      setPicked(enriched)
      const target = pickTargetRef.current
      if (target && p) {
        if (target === 'from') { setFromPick(p.at); setFrom('') } else { setToPick(p.at); setTo('') }
        setPickTarget(null)
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, data])

  // phone layout
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const onChange = (): void => setIsPhone(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  // URL parameters: ?q=low ?at=HH:MM ?mode= ?x= ?z=
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    if (q.get('q') === 'low') world.setQuality('low')
    const m = q.get('mode')
    if (m === 'orbit' || m === 'fly' || m === 'walk' || m === 'ride' || m === 'tour') {
      setMode(m)
      world.setMode(m)
      // ride mode follows a train: without a follow target the camera would not move at all
      if (m === 'ride') {
        void Promise.all([world.ready, transit.ready]).then(() => {
          const running = transit.trains()
          if (running.length > 0) world.follow(running[0].object)
        })
      }
    }
    const at = q.get('at') ?? q.get('t')
    if (at && /^\d{1,2}:\d{2}$/.test(at)) {
      const [h, min] = at.split(':').map(Number)
      world.clock.set(utcMidnightMs() + (h * 60 + min - 330) * 60_000)
      // sync the interface at once: without this the panel keeps the day theme for the
      // first second (until the one-second tick) over an already-night scene
      setSimNow(world.clock.now())
    }
    const x = q.get('x')
    const z = q.get('z')
    if (x !== null && z !== null && !Number.isNaN(Number(x)) && !Number.isNaN(Number(z))) {
      void world.ready.then(() => world.flyTo({ x: Number(x), z: Number(z) }, { seconds: 0.01 }))
    }
  }, [world, transit])

  // keyboard: t/s/c/l tabs, / search, Esc close, +/- zoom (listed in the (i) dialog)
  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      const el = e.target as HTMLElement | null
      const tag = el?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        if (e.key === 'Escape') el?.blur()
        return
      }
      if (e.key === 'f') { setTab('fares'); setSheetExpanded(true) }
      else if (e.key === 't') { setTab('trip'); setSheetExpanded(true) }
      else if (e.key === 's') { setTab('stations'); setSheetExpanded(true); window.requestAnimationFrame(() => document.querySelector<HTMLInputElement>('input[aria-label="Search stations in English or Marathi"]')?.focus()) }
      else if (e.key === 'c') { setTab('city'); setSheetExpanded(true) }
      else if (e.key === 'l') { setTab('learn'); setSheetExpanded(true) }
      else if (e.key === '/') { e.preventDefault(); setTab('stations'); setSheetExpanded(true); window.requestAnimationFrame(() => document.querySelector<HTMLInputElement>('input[aria-label="Search stations in English or Marathi"]')?.focus()) }
      else if (e.key === 'Escape') { setPicked(undefined); setAbout(false); if (isPhoneNow()) setSheetExpanded(false) }
      else if (e.key === '+' || e.key === '=') zoom(-240)
      else if (e.key === '-') zoom(240)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function zoom(delta: number): void {
    document.getElementById('scene-canvas')?.dispatchEvent(new WheelEvent('wheel', { deltaY: delta, bubbles: true, cancelable: true }))
  }

  function groundTarget(): Spot {
    const p = world.camera.position
    const dir = new THREE.Vector3()
    world.camera.getWorldDirection(dir)
    if (dir.y < -0.02) {
      const t = -p.y / dir.y
      return { x: p.x + dir.x * t, z: p.z + dir.z * t }
    }
    return { x: p.x, z: p.z }
  }

  function shareUrl(): string {
    const out = new URLSearchParams()
    const t = groundTarget()
    out.set('x', String(Math.round(t.x)))
    out.set('z', String(Math.round(t.z)))
    out.set('at', timeHM(simNow))
    out.set('mode', mode)
    if (new URLSearchParams(window.location.search).get('q') === 'low') out.set('q', 'low')
    return `${window.location.origin}${window.location.pathname}?${out.toString()}`
  }

  /** The planner's trips with the fares of the table. */
  function withFares(found: Trip[]): Trip[] {
    return found.map((t) => {
      const f = t.legs.length ? fares?.fare(t.legs[0].from.name, t.legs[t.legs.length - 1].to.name) : undefined
      return f === undefined ? t : { ...t, fare: f }
    })
  }

  /** What the planner was given: a station name passes through, a place or landmark becomes its point. */
  function planSpot(name: string | Spot): Spot | string {
    if (typeof name !== 'string') return name
    const q = name.trim().toLowerCase()
    if (!q || transit.stations.some((s) => s.name.toLowerCase() === q)) return name
    const match = data ? [...data.places, ...data.landmarks].find((pl) => pl.name.toLowerCase() === q || pl.name.toLowerCase().includes(q)) : undefined
    return match ? { x: match.x, z: match.z } : name
  }

  /** The same, always as a point: for the walk result and the fly-over of a walk. */
  function pointOf(name: string | Spot): Spot | null {
    if (typeof name !== 'string') return name
    const q = name.trim().toLowerCase()
    const st = transit.stations.find((s) => s.name.toLowerCase() === q)
    if (st) return st.at
    const match = data ? [...data.places, ...data.landmarks].find((pl) => pl.name.toLowerCase() === q || pl.name.toLowerCase().includes(q)) : undefined
    return match ? { x: match.x, z: match.z } : null
  }

  /** A walk result when the two points are close enough to walk (100 m to 1.5 km). */
  function withWalk(trips: Trip[], from: Spot | null, to: Spot | null, at: number): Trip[] {
    if (!from || !to) return trips
    const metres = Math.round(Math.hypot(to.x - from.x, to.z - from.z))
    if (metres < 100 || metres > 1500) return trips
    const minutes = Math.max(2, Math.round(metres / 80))   // about 5 km/h
    return [{ legs: [], walkMetres: metres, departs: at, arrives: at + minutes * 60_000, fare: 0 }, ...trips]
  }

  function buyFare(a: string, b: string): void {
    const fare = fares?.fare(a, b)
    const s = (n: string) => transit.stations.find((x) => x.name === n)
    const from = s(a)
    const to = s(b)
    // the planner may pick a neighbouring station: take only a trip between exactly these two
    const found = withFares(from && to ? transit.plan(from.at, to.at, simNow) : []).find((t) => t.legs.length > 0 && t.legs[0].from.name === a && t.legs[t.legs.length - 1].to.name === b)
    if (found) buyTicket(found)
    else if (from && to && fare !== undefined) buyTicket({ legs: [{ line: from.line, from, to, toward: to.name, departs: simNow, arrives: simNow, stops: 1 }], walkMetres: 0, departs: simNow, arrives: simNow, fare })
  }

  function buyTicket(trip: Trip): void {
    setTab('trip')
    const id = newId()
    const t: Ticket = {
      id,
      code: ticketCode(id, Date.now()),
      fromName: trip.legs.length ? trip.legs[0].from.name : 'Walk',
      toName: trip.legs.length ? trip.legs[trip.legs.length - 1].to.name : 'Walk',
      line: trip.legs.length ? trip.legs[0].line : '',
      fare: trip.fare,
      boughtAt: simNow,
      used: false,
    }
    const next = [...tickets, t]
    setTickets(next)
    saveTickets(next)
    setShowTickets(true)
    // on phones the 90px peek hides the ticket, so open the sheet and scroll to it
    if (isPhone) setSheetExpanded(true)
    // scroll the new ticket to the top of the panel: a scrollIntoView "nearest" here moves
    // only a few pixels and reads as no feedback at all
    window.setTimeout(() => {
      const el = ticketRef.current
      const scroller = el?.closest('.ui-scroll') as HTMLElement | null
      if (el && scroller) scroller.scrollTop += el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 8
    }, 80)
  }

  function sellTicket(t: Ticket): void {
    const offer: MarketOffer = {
      id: newId(),
      code: t.code,
      fromName: t.fromName,
      toName: t.toName,
      line: t.line,
      fare: t.fare,
      price: marketPrice(t.fare, simNow),
      seller: 'You',
      listedAt: simNow,
    }
    const nextOffers = [...offers, offer]
    const nextTickets = tickets.filter((x) => x.id !== t.id)
    setOffers(nextOffers)
    setTickets(nextTickets)
    saveMarket(nextOffers)
    saveTickets(nextTickets)
  }

  function buyOffer(o: MarketOffer): void {
    const nextOffers = offers.filter((x) => x.id !== o.id)
    const id = newId()
    const t: Ticket = {
      id,
      code: ticketCode(id, Date.now()),
      fromName: o.fromName,
      toName: o.toName,
      line: o.line,
      fare: o.fare,
      boughtAt: simNow,
      used: false,
    }
    const nextTickets = [...tickets, t]
    setOffers(nextOffers)
    setTickets(nextTickets)
    saveMarket(nextOffers)
    saveTickets(nextTickets)
  }

  function gateTicket(t: Ticket): void {
    setGateFor(t.id)
    window.setTimeout(() => {
      setTickets((prev) => {
        const next = prev.map((x) => (x.id === t.id ? { ...x, used: true } : x))
        saveTickets(next)
        return next
      })
      setGateFor(null)
    }, 2700)
  }

  /** Follow the train this ticket is for, so fare → ticket → ride is one path. */
  function rideTicket(t: Ticket): void {
    const running = transit.trains()
    const train = running.find((x) => x.line === t.line) ?? running[0]
    if (!train) return
    setMode('ride')
    setInCab(false)
    world.setMode('ride')
    world.follow(train.object)
  }

  async function seeTrip(trip: Trip): Promise<void> {
    world.setMode('orbit')
    setMode('orbit')
    setInCab(false)
    if (trip.legs.length === 0) {
      // a walk: fly over the two ends instead of the old "fly to Sitabuldi"
      const ends = walkEnds.current
      if (ends) {
        await world.flyTo(ends.from, { distance: 240, pitch: 0.35, seconds: 1.2 })
        await world.flyTo(ends.to, { distance: 240, pitch: 0.35, seconds: 1.4 })
      }
      return
    }
    for (const leg of trip.legs) {
      await world.flyTo(leg.from.at, { distance: 260, pitch: 0.32, seconds: 1.4 })
      await world.flyTo(leg.to.at, { distance: 320, pitch: 0.3, seconds: Math.min(3.5, 1 + leg.stops * 0.4) })
    }
  }

  return (
    <>
      <a className="ui-skip" href="#ui-panel">Skip to the trip planner</a>

      {progress && progress.loaded < progress.total && (
        <div className="ui-loadline" role="status" aria-live="polite">
          <div className="ui-loadline-bar" aria-hidden="true">
            <div style={{ width: `${Math.round((progress.loaded / Math.max(1, progress.total)) * 100)}%` }} />
          </div>
          <span>{loadLabel(progress.label)}</span>
        </div>
      )}

      <TopBar
        simNow={simNow}
        heading={heading}
        speed={speed}
        mode={mode}
        inCab={inCab}
        weather={weather}
        layers={layers}
        trainsRunning={trainsRunning}
        service={transit.serviceWindow?.() ?? null}
        rideNext={rideNext}
        shareUrl={shareUrl()}
        isPhone={isPhone}
        onTime={(min) => {
          world.clock.set(utcMidnightMs() + (min - 330) * 60_000)
          setSimNow(world.clock.now())
        }}
        onSpeed={(n) => { world.clock.speed = n; setSpeed(n) }}
        onLive={() => { world.clock.live(); setSpeed(1); setSimNow(world.clock.now()) }}
        onMode={(m) => {
          const next = m === mode ? 'orbit' : m
          setMode(next)
          setInCab(false)
          world.setMode(next)
          const running = transit.trains()
          if (next === 'ride') { if (running.length > 0) world.follow(running[0].object) }
          else world.follow(undefined)
        }}
        onCab={(on) => {
          setInCab(on)
          const running = transit.trains()
          if (on && running.length > 0) world.follow(running[0].object, { cab: true })
          else if (!on) world.setMode('ride')
        }}
        onWeather={(w) => { setWeather(w); world.setWeather(w) }}
        onLayer={(l, on) => {
          const next = { ...layers, [l]: on }
          setLayers(next)
          world.setLayer(l, on)
          if (l === 'labels') signs.current?.show(on)
        }}
        onLocate={() => { void world.flyTo({ x: 0, z: 0 }, { distance: 520, pitch: 0.3, seconds: 1.2 }) }}
        onZoom={zoom}
        onFullscreen={() => {
          if (document.fullscreenElement) void document.exitFullscreen()
          else void document.documentElement.requestFullscreen()
        }}
        onNorth={() => {
          const t = groundTarget()
          void world.flyTo(t, { heading: 0, seconds: 0.5 })
        }}
        onShare={() => { void navigator.clipboard?.writeText(shareUrl()).catch(() => undefined) }}
        onAbout={() => setAbout(true)}
      />

      <Panel
        tab={tab}
        onTab={setTab}
        expanded={sheetExpanded}
        onExpanded={setSheetExpanded}
        isPhone={isPhone}
        peek={
          <>
            <button
              type="button"
              className="ui-farebar-route"
              aria-label={fareFrom === fareTo ? `Open the city panel, ${fareFrom} fares` : `Open the city panel, ${fareFrom} to ${fareTo}`}
            >
              <span>{fareFrom === fareTo ? fareFrom : `${fareFrom} → ${fareTo}`}</span>
              {fareFrom !== fareTo && fares && <strong>{money(fares.fare(fareFrom, fareTo) ?? 0)}</strong>}
            </button>
            <button
              type="button"
              className="ui-primary ui-farebar-buy"
              disabled={fareFrom === fareTo || !fares || fares.fare(fareFrom, fareTo) === undefined}
              onClick={() => buyFare(fareFrom, fareTo)}
            >
              <TicketIcon size={16} aria-hidden="true" /> Get a ticket
            </button>
          </>
        }
      >
        {tab === 'fares' && <FaresTab table={fares} failed={faresFailed} from={fareFrom} to={fareTo} refs={refs} onFrom={setFareFrom} onTo={setFareTo} onBuy={buyFare} />}
        {tab === 'trip' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <TripPlanner
              stations={transit.stations}
              places={data ? data.places : []}
              simNow={simNow}
              from={from}
              to={to}
              fromPick={fromPick}
              toPick={toPick}
              onFrom={setFrom}
              onTo={setTo}
              onFromPick={(s) => { setFromPick(s); if (s) setFrom('') }}
              onToPick={(s) => { setToPick(s); if (s) setTo('') }}
              pickTarget={pickTarget}
              onPickTarget={setPickTarget}
              trips={trips}
              resultsRef={resultsRef}
              onPlan={(f, t, at) => {
                const pf = pointOf(f)
                const pt = pointOf(t)
                walkEnds.current = pf && pt ? { from: pf, to: pt } : null
                setTrips(withWalk(withFares(transit.plan(planSpot(f), planSpot(t), at)), pf, pt, at))
                setShowTickets(true)
                if (isPhone) setSheetExpanded(true)
                // on a phone sheet the results land below the fold, so bring them into view;
                // only when they are not already fully visible, so the view never jumps
                window.setTimeout(() => {
                  const el = resultsRef.current
                  const scroller = el?.closest('.ui-scroll') as HTMLElement | null
                  if (el && scroller) {
                    const r = el.getBoundingClientRect()
                    const s = scroller.getBoundingClientRect()
                    if (r.bottom > s.bottom - 8) scroller.scrollTop += r.top - s.top - 8
                  }
                }, 90)
              }}
              onSee={(trip) => {
                // on a phone the expanded sheet covers most of the screen: fold it away so the
                // fly-over of the trip is actually visible while it flies
                if (isPhone) setSheetExpanded(false)
                void seeTrip(trip)
              }}
              onBuy={buyTicket}
            />
            {(trips || showTickets) && (
              <div ref={ticketRef} style={{ borderTop: '1px solid var(--c-border)', paddingTop: 12 }}>
                <TicketSection tickets={tickets} offers={offers} simNow={simNow} gateFor={gateFor} onSell={sellTicket} onBuyOffer={buyOffer} onGate={gateTicket} onRide={rideTicket} />
              </div>
            )}
            {!trips && !showTickets && (
              <button
                type="button"
                className="ui-btn"
                style={{ alignSelf: 'flex-start', border: '1px solid var(--c-border-strong)', background: 'var(--c-surface)' }}
                onClick={() => setShowTickets(true)}
              >
                <TicketIcon size={15} aria-hidden="true" />
                {tickets.length > 0 ? `Tickets (${tickets.length})` : 'Tickets'}
              </button>
            )}
          </div>
        )}
        {tab === 'stations' && (
          <StationsTab
            stations={transit.stations}
            labels={labels ?? undefined}
            simNow={simNow}
            refs={refs}
            onFly={(s) => { void world.flyTo(s.at, { distance: 300, pitch: 0.3, seconds: 1.2 }) }}
            onFlyTo={(name, x, z) => { void world.flyTo({ x, z }, { distance: 260, pitch: 0.3, seconds: 1.2 }); setPicked({ kind: 'landmark', id: name, title: name, lines: [`Flown to ${name}.`], at: { x, z } }) }}
            searchPlaces={(q) => world.searchPlaces?.(q) ?? []}
            onPlace={(p) => { void world.flyTo(p.at, { distance: 320, pitch: 0.3, seconds: 1.2 }) }}
            onDepartures={(id, count) => transit.departures(id, count)}
            onFares={(name) => { setFareFrom(name); setTab('fares'); setSheetExpanded(true) }}
          />
        )}
        {tab === 'city' && (
          <CityTab
            data={data}
            refs={refs}
            stations={transit.stations}
            onFly={(spot, title) => {
              void world.flyTo(spot, { distance: 320, pitch: 0.32, seconds: 1.4 })
              const match = data ? [...data.places, ...data.landmarks].find((pl) => pl.name === title) : undefined
              const lines = match && data ? describePlace(match, transit.stations) : ['Tap a landmark in the city for more']
              setPicked({ kind: 'landmark', id: title, title, lines, at: spot })
            }}
            onTour={() => { setMode('tour'); world.setMode('tour') }}
          />
        )}
        {tab === 'learn' && <LearnTab data={data} transit={transit} refs={refs} />}
      </Panel>

      {picked && (
        <InfoCard
          picked={picked}
          onClose={() => setPicked(undefined)}
          onFares={picked.kind === 'station' && fares?.names.includes(picked.title) ? () => { setFareFrom(picked.title); setTab('fares'); setSheetExpanded(true); setPicked(undefined) } : undefined}
          // a moving train is not a place to plan from; every other pick can start a trip
          onPlanFrom={picked.kind === 'train' ? undefined : (at) => { setFromPick(at); setFrom(''); setPickTarget(null); setPicked(undefined); setTab('trip'); setSheetExpanded(true) }}
          onFly={(at) => { void world.flyTo(at, { distance: 240, pitch: 0.32, seconds: 1.2 }) }}
        />
      )}

      {about && (
        <div role="dialog" aria-modal="true" aria-label="About this simulation" className="ui-card" style={{ position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', zIndex: 60, width: 340, maxWidth: '92vw', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <strong style={{ fontSize: 16 }}>Orange City Digital Twin</strong>
          <span style={{ fontSize: 13.5, lineHeight: 1.55 }}>
            A playful 3D model of central Nagpur around Sitabuldi. Buildings and streets come from OpenStreetMap data; the metro lines, times and crowds are simulated for play.
          </span>
          <div style={{ fontSize: 13 }}>
            <strong>Keyboard:</strong> <strong>F</strong> fares · <strong>T</strong> trip planner · <strong>S</strong> stations · <strong>C</strong> city · <strong>L</strong> learn · <strong>/</strong> search stations · <strong>Esc</strong> close · <strong>+</strong> / <strong>−</strong> zoom
          </div>
          <span style={{ fontSize: 13 }}>
            Map data © OpenStreetMap contributors —{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">openstreetmap.org/copyright</a>
          </span>
          <span style={{ fontSize: 13 }}>
            <a href="references.html">Every source, licence and date behind the facts →</a>
          </span>
          <span style={{ fontSize: 13 }}>
            <a href="https://github.com/orangecitydigitaltwin" target="_blank" rel="noreferrer">Contribute on GitHub</a>
          </span>
          <strong style={{ fontSize: 13 }}>Simulation. Not an official service of Maha Metro or the city.</strong>
          <button type="button" className="ui-primary" onClick={() => setAbout(false)}>Close</button>
        </div>
      )}

      <div className="ui-credit">
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
        <br />
        <a href="references.html">References and licences</a>
        <br />
        Simulation. Not an official service of Maha Metro or the city.
      </div>
    </>
  )
}