/** Camera rig: intro flight, orbit, fly, walk, ride and tour modes with pointer, wheel and key input. */
import * as THREE from 'three'
import type { Spot, ViewMode } from '../contract'

const EYE = 1.7

interface Flight {
  t: number
  seconds: number
  fromTarget: THREE.Vector3
  toTarget: THREE.Vector3
  fromAz: number; toAz: number
  fromPolar: number; toPolar: number
  fromDist: number; toDist: number
  resolve: () => void
}

export class CameraRig {
  camera: THREE.PerspectiveCamera
  mode: ViewMode = 'orbit'
  target = new THREE.Vector3(-45, 0, 8)
  azimuth = 0.75
  polar = 1.10
  distance = 92
  speed = 1
  onFirstInput: (() => void) | null = null
  tourStops: Spot[] = []

  private flyPos = new THREE.Vector3()
  private yaw = 0
  private pitch = -0.1
  private followTarget: THREE.Object3D | undefined
  private followDistance = 14
  private followCab = false
  private keys = new Set<string>()
  private pointers = new Map<number, { x: number; y: number }>()
  private pinchDist = 0
  private flight: Flight | null = null
  private introEndDist = 185
  private introEndPolar = 1.22
  private introEndAz = 2.62
  private introStartDist = 300
  private introStartPolar = 0.95
  private introStartAz = 2.2
  private introSeconds = 2.6
  private introTarget = new THREE.Vector3(29, 0, 13)
  private intro = true
  private introT = 0
  private tourTimer = 0
  private disposed = false

  private dom: HTMLElement | null = null

  constructor(camera: THREE.PerspectiveCamera, dom: HTMLElement) {
    this.camera = camera
    this.dom = dom
    dom.style.touchAction = 'none'
    dom.addEventListener('pointerdown', this.onPointerDown)
    dom.addEventListener('pointermove', this.onPointerMove)
    dom.addEventListener('pointerup', this.onPointerUp)
    dom.addEventListener('pointercancel', this.onPointerUp)
    dom.addEventListener('wheel', this.onWheel, { passive: false })
    dom.addEventListener('contextmenu', this.onContextMenu)
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    // Opening framing: the Sitabuldi viaduct and station in the middle, a train on the
    // track, coloured houses and the park beyond, the skyline in the fog. On a portrait
    // phone the target sits a few steps north of the station, so the station lands in
    // the upper half and the street-level city fills the lower half. With reduced
    // motion the glide is skipped and the first frame is the settled view.
    const portrait = camera.aspect < 0.85
    this.introEndDist = portrait ? 165 : 185
    this.introEndPolar = portrait ? 1.18 : 1.22
    this.introEndAz = portrait ? 2.75 : 2.62
    this.introTarget.set(portrait ? 43 : 29, 0, portrait ? -21 : 13)
    this.intro = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    this.introT = 0
    this.target.copy(this.introTarget)
    if (!this.intro) {
      this.distance = this.introEndDist
      this.polar = this.introEndPolar
      this.azimuth = this.introEndAz
    } else {
      this.distance = this.introStartDist
      this.polar = this.introStartPolar
      this.azimuth = this.introStartAz
    }
    this.applyOrbit()
  }

  private stopIntro(): void {
    if (!this.intro) return
    this.intro = false
    this.onFirstInput?.()
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.stopIntro()
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()]
      this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y)
    }
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId)
  }

  private onPointerMove = (e: PointerEvent): void => {
    const prev = this.pointers.get(e.pointerId)
    if (!prev) return
    const dx = e.clientX - prev.x
    const dy = e.clientY - prev.y
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (this.pointers.size === 2 && this.mode === 'orbit') {
      const [a, b] = [...this.pointers.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      if (this.pinchDist > 0) this.distance *= this.pinchDist / Math.max(1, d)
      this.pinchDist = d
      this.clampDistance()
      this.applyOrbit()
      return
    }
    if (e.buttons === 0 && this.mode === 'orbit') return
    if (this.mode === 'orbit') {
      if (e.buttons === 2 || e.shiftKey) this.pan(dx, dy)
      else this.rotate(dx, dy)
    } else {
      this.yaw -= dx * 0.0032
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0032, -1.4, 1.4)
    }
  }

  private onPointerUp = (e: PointerEvent): void => {
    this.pointers.delete(e.pointerId)
    this.pinchDist = 0
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault()
    this.stopIntro()
    if (this.mode === 'orbit') {
      this.distance *= e.deltaY > 0 ? 1.12 : 0.9
      this.clampDistance()
    } else {
      this.speed = THREE.MathUtils.clamp(this.speed * (e.deltaY > 0 ? 0.9 : 1.1), 0.2, 8)
    }
    this.applyOrbit()
  }

  private onContextMenu = (e: Event): void => { e.preventDefault() }

  private onKeyDown = (e: KeyboardEvent): void => {
    this.stopIntro()
    this.keys.add(e.code)
  }

  private onKeyUp = (e: KeyboardEvent): void => { this.keys.delete(e.code) }

  private rotate(dx: number, dy: number): void {
    this.azimuth -= dx * 0.005
    this.polar = THREE.MathUtils.clamp(this.polar - dy * 0.004, 0.12, 1.5)
  }

  private pan(dx: number, dy: number): void {
    const forward = new THREE.Vector3(Math.sin(this.azimuth), 0, Math.cos(this.azimuth))
    const right = new THREE.Vector3(forward.z, 0, -forward.x)
    const scale = this.distance * 0.0016
    this.target.addScaledVector(right, -dx * scale)
    this.target.addScaledVector(forward, -dy * scale)
    this.clampTarget()
  }

  private clampDistance(): void { this.distance = THREE.MathUtils.clamp(this.distance, 12, 4000) }
  private clampTarget(): void {
    this.target.x = THREE.MathUtils.clamp(this.target.x, -9000, 9000)
    this.target.z = THREE.MathUtils.clamp(this.target.z, -9000, 9000)
  }

  private applyOrbit(): void {
    const sinP = Math.sin(this.polar)
    this.camera.position.set(
      this.target.x + this.distance * sinP * Math.sin(this.azimuth),
      this.target.y + this.distance * Math.cos(this.polar),
      this.target.z + this.distance * sinP * Math.cos(this.azimuth),
    )
    this.camera.lookAt(this.target)
  }

  setMode(m: ViewMode): void {
    if (m === this.mode) return
    this.stopIntro()
    this.mode = m
    if (m === 'fly' || m === 'walk') {
      this.flyPos.copy(this.camera.position)
      const dir = new THREE.Vector3()
      this.camera.getWorldDirection(dir)
      this.yaw = Math.atan2(-dir.x, -dir.z)
      this.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1))
      if (m === 'walk') {
        // Walk starts where the view is aimed, at eye level: copying the camera position
        // drops a far, high intro or URL-start camera into a blank field.
        this.flyPos.set(this.target.x, EYE, this.target.z)
        this.yaw = this.azimuth
        this.pitch = -0.05
      }
    }
    if (m === 'tour' && this.tourStops.length > 0) {
      this.tourTimer = 0
      void this.flyTo(this.tourStops[0], { seconds: 3 })
    }
  }

  follow(target: THREE.Object3D | undefined, opts?: { distance?: number; cab?: boolean }): void {
    this.followTarget = target
    if (opts?.distance) this.followDistance = opts.distance
    this.followCab = opts?.cab ?? false
    if (!target && this.mode === 'ride') this.setMode('orbit')
  }

  flyTo(to: Spot, opts?: { distance?: number; pitch?: number; heading?: number; seconds?: number }): Promise<void> {
    this.stopIntro()
    return new Promise<void>((resolve) => {
      const seconds = opts?.seconds ?? 2.2
      const from = {
        target: this.target.clone(), az: this.azimuth, polar: this.polar, dist: this.distance,
      }
      const toTarget = new THREE.Vector3(to.x, this.target.y, to.z)
      const toDist = opts?.distance ?? this.distance
      const toPolar = opts?.pitch ?? this.polar
      const toAz = opts?.heading ?? this.azimuth
      if (this.flight) this.flight.resolve()
      this.flight = {
        t: 0, seconds,
        fromTarget: from.target, toTarget,
        fromAz: from.az, toAz,
        fromPolar: from.polar, toPolar,
        fromDist: from.dist, toDist,
        resolve,
      }
    })
  }

  update(dt: number): void {
    if (this.disposed) return
    if (this.intro) {
      this.introT += dt
      const t = Math.min(1, this.introT / this.introSeconds)
      const e = 1 - Math.pow(1 - t, 3)
      this.distance = THREE.MathUtils.lerp(this.introStartDist, this.introEndDist, e)
      this.polar = THREE.MathUtils.lerp(this.introStartPolar, this.introEndPolar, e)
      this.azimuth = THREE.MathUtils.lerp(this.introStartAz, this.introEndAz, e)
      this.applyOrbit()
      if (t >= 1) this.intro = false
      return
    }
    if (this.flight) {
      const f = this.flight
      f.t += dt
      const t = Math.min(1, f.t / f.seconds)
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
      this.target.lerpVectors(f.fromTarget, f.toTarget, e)
      this.azimuth = THREE.MathUtils.lerp(f.fromAz, f.toAz, e)
      this.polar = THREE.MathUtils.lerp(f.fromPolar, f.toPolar, e)
      this.distance = THREE.MathUtils.lerp(f.fromDist, f.toDist, e)
      this.applyOrbit()
      if (t >= 1) { this.flight = null; f.resolve() }
      return
    }
    const k = this.speed * dt * 60
    if (this.mode === 'orbit') {
      if (this.keys.has('ArrowLeft')) this.azimuth += 0.02 * k
      if (this.keys.has('ArrowRight')) this.azimuth -= 0.02 * k
      if (this.followTarget) {
        const p = this.followTarget.position
        this.target.lerp(new THREE.Vector3(p.x, this.target.y, p.z), Math.min(1, dt * 6))
        this.clampTarget()
      }
      this.applyOrbit()
    } else if (this.mode === 'fly' || this.mode === 'walk') {
      const speed = (this.mode === 'walk' ? 4 : 26) * this.speed * dt
      const forward = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch))
      const right = new THREE.Vector3(-forward.z, 0, forward.x).normalize()
      if (this.keys.has('KeyW')) this.flyPos.addScaledVector(forward, speed)
      if (this.keys.has('KeyS')) this.flyPos.addScaledVector(forward, -speed)
      if (this.keys.has('KeyA')) this.flyPos.addScaledVector(right, -speed)
      if (this.keys.has('KeyD')) this.flyPos.addScaledVector(right, speed)
      if (this.mode === 'fly') {
        if (this.keys.has('KeyQ') || this.keys.has('Space')) this.flyPos.y += speed
        if (this.keys.has('KeyE') || this.keys.has('ShiftLeft')) this.flyPos.y -= speed
        this.flyPos.y = Math.max(EYE, Math.min(1200, this.flyPos.y))
      } else {
        this.flyPos.y = EYE
      }
      this.camera.position.copy(this.flyPos)
      const look = this.flyPos.clone().add(forward)
      this.camera.lookAt(look)
    } else if (this.mode === 'ride' && this.followTarget) {
      const p = this.followTarget.position
      // The train model's +Z points opposite the travel direction (the cars are
      // instanced with a half turn), so flip it to get where the train goes.
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.followTarget.quaternion)
      if (this.followCab) {
        // Cab view: just past the nose, at window height, looking down the track ahead.
        this.camera.position.set(p.x + dir.x * 10, p.y + 3.6, p.z + dir.z * 10)
        this.camera.lookAt(p.x + dir.x * 70, p.y + 2.4, p.z + dir.z * 70)
      } else {
        // Lead view: ahead of the train, looking back along the whole consist.
        this.camera.position.set(p.x + dir.x * 34, p.y + 12, p.z + dir.z * 34)
        this.camera.lookAt(p.x + dir.x * 8, p.y + 2, p.z + dir.z * 8)
      }
    } else if (this.mode === 'tour' && this.tourStops.length > 0) {
      this.tourTimer += dt
      if (this.tourTimer > 14) {
        this.tourTimer = 0
        const idx = this.currentStop ? this.tourStops.indexOf(this.currentStop) : -1
        const next = this.tourStops[(idx + 1) % this.tourStops.length]
        this.currentStop = next
        void this.flyTo(next, { distance: 260, seconds: 6 })
      }
    }
  }

  private currentStop: Spot | null = null

  dispose(): void {
    this.disposed = true
    if (!this.dom) return
    this.dom.removeEventListener('pointerdown', this.onPointerDown)
    this.dom.removeEventListener('pointermove', this.onPointerMove)
    this.dom.removeEventListener('pointerup', this.onPointerUp)
    this.dom.removeEventListener('pointercancel', this.onPointerUp)
    this.dom.removeEventListener('wheel', this.onWheel)
    this.dom.removeEventListener('contextmenu', this.onContextMenu)
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
  }
}