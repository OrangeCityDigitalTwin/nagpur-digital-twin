/** Polyline helpers for the metro lines: position along a track, tangents, nearest point. */

export interface PolyPoint {
  x: number
  z: number
}

export interface Polyline {
  points: PolyPoint[]
  /** Cumulative length in metres at each point; cum[0] = 0. */
  cum: number[]
  /** Total length in metres. */
  length: number
}

export interface TrackPoint {
  /** Position on the line. */
  x: number
  z: number
  /** Unit tangent, direction of increasing km. */
  tx: number
  tz: number
  /** Segment index the point lies on. */
  segment: number
  /** Metres along that segment. */
  along: number
}

/** Builds a polyline from an ordered list of points (metres, x east, z south). */
export function buildPolyline(points: PolyPoint[]): Polyline {
  const cum: number[] = [0]
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x
    const dz = points[i].z - points[i - 1].z
    cum.push(cum[i - 1] + Math.hypot(dx, dz))
  }
  return { points, cum, length: cum[cum.length - 1] ?? 0 }
}

/** Point and tangent at a distance (metres) along the polyline, clamped to its ends. */
export function pointAt(poly: Polyline, metres: number): TrackPoint {
  const n = poly.points.length
  if (n === 0) throw new Error('empty polyline')
  if (n === 1) {
    return { x: poly.points[0].x, z: poly.points[0].z, tx: 0, tz: -1, segment: 0, along: 0 }
  }
  const m = Math.min(Math.max(metres, 0), poly.length)
  let segment = 0
  while (segment < n - 2 && poly.cum[segment + 1] < m) segment++
  const a = poly.points[segment]
  const b = poly.points[segment + 1]
  const segLen = poly.cum[segment + 1] - poly.cum[segment]
  const along = m - poly.cum[segment]
  const u = segLen > 0 ? along / segLen : 0
  const dx = b.x - a.x
  const dz = b.z - a.z
  const len = Math.hypot(dx, dz)
  return { x: a.x + dx * u, z: a.z + dz * u, tx: len > 0 ? dx / len : 0, tz: len > 0 ? dz / len : -1, segment, along }
}

/** Like pointAt, but straight beyond the ends: train tail cars at a terminus stay on the track. */
export function pointAtExtended(poly: Polyline, metres: number): TrackPoint {
  if (metres >= 0 && metres <= poly.length) return pointAt(poly, metres)
  if (metres < 0) {
    const start = pointAt(poly, 0)
    const back = -metres
    return { x: start.x - start.tx * back, z: start.z - start.tz * back, tx: start.tx, tz: start.tz, segment: 0, along: back }
  }
  const end = pointAt(poly, poly.length)
  const over = metres - poly.length
  return { x: end.x + end.tx * over, z: end.z + end.tz * over, tx: end.tx, tz: end.tz, segment: Math.max(0, poly.points.length - 2), along: over }
}

/** Nearest point on the polyline to (x, z): its distance in metres and the track position. */
export function nearestOn(poly: Polyline, x: number, z: number): { point: TrackPoint; distance: number } {
  let best: TrackPoint | null = null
  let bestDist = Number.POSITIVE_INFINITY
  for (let i = 0; i < poly.points.length - 1; i++) {
    const a = poly.points[i]
    const b = poly.points[i + 1]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const segLenSq = dx * dx + dz * dz
    const u = segLenSq > 0 ? Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / segLenSq)) : 0
    const px = a.x + dx * u
    const pz = a.z + dz * u
    const d = Math.hypot(x - px, z - pz)
    if (d < bestDist) {
      bestDist = d
      const len = Math.sqrt(segLenSq)
      best = {
        x: px,
        z: pz,
        tx: len > 0 ? dx / len : 0,
        tz: len > 0 ? dz / len : -1,
        segment: i,
        along: u * len,
      }
    }
  }
  if (best === null) throw new Error('empty polyline')
  return { point: best, distance: bestDist }
}

