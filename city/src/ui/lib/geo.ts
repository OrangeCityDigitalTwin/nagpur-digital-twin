import type { Spot } from '../../contract'

/** A polyline in metres with arc-length helpers. */
export interface Polyline {
  pts: Spot[]
  /** cumulative length at each vertex */
  cum: number[]
  total: number
}

export function polyline(pts: Spot[]): Polyline {
  const cum = [0]
  let total = 0
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z)
    cum.push(total)
  }
  return { pts, cum, total }
}

/** Point at arc length s along the polyline (clamped). */
export function pointAt(pl: Polyline, s: number): { at: Spot; heading: number } {
  const { pts, cum, total } = pl
  const t = Math.max(0, Math.min(total, s))
  let i = 1
  while (i < cum.length - 1 && cum[i] < t) i++
  const a = pts[i - 1]
  const b = pts[i]
  const seg = cum[i] - cum[i - 1]
  const f = seg > 0 ? (t - cum[i - 1]) / seg : 0
  return {
    at: { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f },
    heading: Math.atan2(b.x - a.x, b.z - a.z),
  }
}

export function distance(a: Spot, b: Spot): number {
  return Math.hypot(a.x - b.x, a.z - b.z)
}

/** Walk metres along a polyline from s0 to s1 (both directions supported). */
export function arcBetween(pl: Polyline, s0: number, s1: number): number {
  return Math.abs(pl.cum[Math.min(s0, s1) | 0] - pl.cum[Math.max(s0, s1) | 0])
}