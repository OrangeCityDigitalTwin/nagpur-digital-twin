/** Small formatting helpers shared by the panels. */

/** Minutes since India midnight -> "HH:MM" in India time (the whole sim runs on IST). */
export function timeHM(ms: number): string {
  const d = new Date(ms + 5.5 * 3600_000) // shift to IST
  const h = String(d.getUTCHours()).padStart(2, '0')
  const m = String(d.getUTCMinutes()).padStart(2, '0')
  return `${h}:${m}`
}

/** "in 4 min" / "2 min ago" */
export function humanDue(at: number, now: number): string {
  const diff = Math.round((at - now) / 60_000)
  if (diff <= 0) return 'now'
  if (diff < 60) return `in ${diff} min`
  const h = Math.floor(diff / 60)
  const m = diff % 60
  return m ? `in ${h} h ${m} m` : `in ${h} h`
}

export function minutesBetween(a: number, b: number): number {
  return Math.max(1, Math.round((b - a) / 60_000))
}

/** Play money fare: ₹10 base plus ₹2 per kilometre beyond the first, capped at ₹60. */
export function fareFor(km: number): number {
  return Math.min(60, Math.max(10, Math.round(10 + Math.max(0, km - 1) * 2)))
}

export function money(n: number): string {
  return `₹${n}`
}