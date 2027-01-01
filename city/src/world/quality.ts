/** Automatic quality: drops or raises detail when the frame rate stays low or high for a while. */
import type { Quality } from '../contract'

export class QualityGate {
  private mode: Quality | 'auto' = 'auto'
  private current: Quality = 'high'
  private lowStreak = 0
  private highStreak = 0
  private frames = 0
  private elapsed = 0
  private fps = 60
  onChange: ((q: Quality) => void) | null = null

  constructor(start: Quality | 'auto' = 'auto') { this.mode = start }

  get value(): Quality { return this.current }
  get forced(): Quality | 'auto' { return this.mode }

  set(q: Quality | 'auto'): void {
    this.mode = q
    this.lowStreak = 0
    this.highStreak = 0
    if (q !== 'auto') this.apply(q)
  }

  private apply(q: Quality): void {
    if (q === this.current) return
    this.current = q
    this.onChange?.(q)
  }

  /** Call once per frame with real seconds. */
  tick(dt: number): void {
    this.frames++
    this.elapsed += dt
    if (this.elapsed < 1) return
    this.fps = this.frames / this.elapsed
    this.frames = 0
    this.elapsed = 0
    if (this.mode !== 'auto') return
    if (this.fps < 26) {
      this.lowStreak++
      this.highStreak = 0
      if (this.lowStreak >= 3) {
        this.lowStreak = 0
        this.apply(this.current === 'high' ? 'medium' : 'low')
      }
    } else if (this.fps > 54) {
      this.highStreak++
      this.lowStreak = 0
      if (this.highStreak >= 6) {
        this.highStreak = 0
        this.apply(this.current === 'low' ? 'medium' : 'high')
      }
    } else {
      this.lowStreak = 0
      this.highStreak = 0
    }
  }

  get fpsNow(): number { return this.fps }
}