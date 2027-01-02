/** Weather: rain streaks that follow the camera, an overcast tint for the sky and lights,
 *  and a haze amount for the sky and fog. */
import * as THREE from 'three'
import type { Weather } from '../contract'
import type { Palette } from './sky'

/** Streak length in metres: long enough to read as rain at any distance, not a snowfall. */
const STREAK = 1.8
/** Box around the camera the rain falls in, and the height it starts at. */
const BOX = 260
const TOP = 90

export class WeatherFx {
  private rain: THREE.LineSegments
  private rainMat: THREE.LineBasicMaterial
  private streaks: Float32Array
  private speeds: Float32Array
  private count = 1800
  haze = 0
  /** 0 in clear weather, 0.75 in rain: tints the sky, fog and lights toward overcast. */
  overcast = 0

  constructor() {
    // Rain reads as short vertical streaks, not dots: 0.35 m points were under a pixel
    // at ordinary viewing distances, so the "Rain" weather looked like a clear sky.
    this.streaks = new Float32Array(this.count * 6)
    this.speeds = new Float32Array(this.count)
    for (let i = 0; i < this.count; i++) {
      const x = (Math.random() - 0.5) * BOX
      const y = Math.random() * TOP
      const z = (Math.random() - 0.5) * BOX
      this.streaks[i * 6] = x
      this.streaks[i * 6 + 1] = y
      this.streaks[i * 6 + 2] = z
      this.streaks[i * 6 + 3] = x
      this.streaks[i * 6 + 4] = y - STREAK
      this.streaks[i * 6 + 5] = z
      this.speeds[i] = 55 + (i % 7) * 6
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.streaks, 3))
    this.rainMat = new THREE.LineBasicMaterial({ color: '#c9d6e4', transparent: true, opacity: 0, depthWrite: false })
    this.rain = new THREE.LineSegments(geo, this.rainMat)
    this.rain.visible = false
    this.rain.frustumCulled = false
  }

  get object(): THREE.LineSegments { return this.rain }

  set(w: Weather): void {
    this.haze = w === 'haze' ? 0.85 : w === 'rain' ? 0.55 : 0
    this.overcast = w === 'rain' ? 0.75 : 0
    this.rain.visible = w === 'rain'
    this.rainMat.opacity = w === 'rain' ? 0.65 : 0
  }

  update(dt: number, camPos: THREE.Vector3): void {
    if (!this.rain.visible) return
    for (let i = 0; i < this.count; i++) {
      let y = this.streaks[i * 6 + 1] - dt * this.speeds[i]
      if (y < 0) y += TOP
      this.streaks[i * 6 + 1] = y
      this.streaks[i * 6 + 4] = y - STREAK
    }
    this.rain.geometry.getAttribute('position').needsUpdate = true
    this.rain.position.set(camPos.x, 0, camPos.z)
  }

  dispose(): void {
    this.rain.geometry.dispose()
    this.rainMat.dispose()
    this.rain.removeFromParent()
  }
}

/** Tints the palette toward a grey overcast while it rains: the sky and fog lose their
 *  blue, the sun and hemisphere lights dim, so rain reads as a changed sky and not
 *  only as particles in front of a bright day. */
export function applyOvercast(p: Palette, amount: number): void {
  if (amount <= 0) return
  const day = new THREE.Color('#a3b1c2')
  const nightC = new THREE.Color('#1d2637')
  const col = day.lerp(nightC, p.night)
  const t = 0.5 * amount
  p.sky.lerp(col, t)
  p.zenith.lerp(col, t * 1.15)
  p.haze.lerp(col, t)
  p.fog.lerp(col, t)
  p.sun.lerp(col, 0.6 * amount)
  p.sunIntensity *= 1 - 0.55 * amount
  p.hemiIntensity *= 1 - 0.35 * amount
}