/**
 * Tickets and the small resale market, kept in this browser only (localStorage).
 * No account, no server: a simulated wallet of play money.
 */
export interface Ticket {
  id: string
  code: string
  fromName: string
  toName: string
  line: string
  fare: number
  boughtAt: number
  used: boolean
}

export interface MarketOffer {
  id: string
  code: string
  fromName: string
  toName: string
  line: string
  fare: number
  price: number
  seller: string
  listedAt: number
}

const TICKETS_KEY = 'city3d.tickets'
const MARKET_KEY = 'city3d.market'

function read<T>(key: string, fallback: T[]): T[] {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T[]) : fallback
  } catch {
    return fallback
  }
}

function write<T>(key: string, value: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* private mode: the market just will not persist */
  }
}

export function loadTickets(): Ticket[] {
  return read<Ticket>(TICKETS_KEY, [])
}

export function saveTickets(tickets: Ticket[]): void {
  write(TICKETS_KEY, tickets)
}

export function loadMarket(): MarketOffer[] {
  return read<MarketOffer>(MARKET_KEY, [])
}

export function saveMarket(offers: MarketOffer[]): void {
  write(MARKET_KEY, offers)
}

/** Deterministic pseudo price for an offer at a given time: demand swings with the hour. */
export function marketPrice(fare: number, at: number): number {
  const hour = new Date(at + 5.5 * 3600_000).getUTCHours()
  const peak = hour >= 8 && hour <= 10 ? 1.45 : hour >= 17 && hour <= 20 ? 1.3 : 1.05
  const wiggle = 0.9 + 0.25 * Math.abs(Math.sin(at / 3600_000))
  return Math.round(fare * peak * wiggle)
}