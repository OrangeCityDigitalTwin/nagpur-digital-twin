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
  /** Walk spawn bookkeeping: tiles and transit meshes stream in after the mode switch, so the
   * spawn clearance raycast re-runs a few times while the walk stand is still fresh. */
  private walkSpawn = new THREE.Vector3()
  private walkSpawnYaw = 0
  private spawnChecksLeft = 0
  private spawnCheckTimer = 0
  private walkMoved = false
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
  private scene: THREE.Scene | null = null

  constructor(camera: THREE.PerspectiveCamera, dom: HTMLElement, scene?: THREE.Scene) {
    this.camera = camera
    this.dom = dom
    this.scene = scene ?? null
    dom.style.touchAction = 'none'
    dom.addEventListener('pointerdown', this.onPointerDown)
    dom.addEventListener('pointermove', this.onPointerMove)
    dom.addEventListener('pointerup', this.onPointerUp)
    dom.addEventListener('pointercancel', this.onPointerUp)
    dom.addEventListener('wheel', this.onWheel, { passive: false })
    dom.addEventListener('contextmenu', this.onContextMenu)
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    // Opening framing: on a wide screen the viaduct leads from the foreground to the
    // Sitabuldi station; on a portrait phone both halls lie across the middle. No tall
    // building may stand in the foreground. With reduced motion the glide is skipped.
    const portrait = camera.aspect < 0.85
    this.introEndDist = portrait ? 190 : 200
    this.introEndPolar = portrait ? 1.1 : 1.15
    this.introEndAz = portrait ? 0.85 : 1.6
    this.introStartAz = this.introEndAz - 0.4
    this.introTarget.set(29, 0, 13)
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
      if (dx !== 0 || dy !== 0) this.walkMoved = true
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
        this.walkSpawn.copy(this.flyPos)
        this.walkSpawnYaw = this.yaw
        this.walkMoved = false
        this.spawnChecksLeft = 8
        this.spawnCheckTimer = 0
        this.clearSpawn()
      }
    }
    if (m === 'tour' && this.tourStops.length > 0) {
      this.tourTimer = 0
      void this.flyTo(this.tourStops[0], { seconds: 3 })
    }
  }

  /** Walk mode should open onto a street, not a facade or a parked scooter: score candidate
   * spots by how open their surroundings are in a full ring of eight directions — at the
   * spawn and one step back — and stand where the view is clearest, facing the most open
   * direction. Tiles and station meshes stream in after the mode switch, so this re-runs
   * while the spawn is still fresh. */
  private clearSpawn(): void {
    if (this.scene === null) return
    const ray = new THREE.Raycaster()
    // A long horizon: with a short far the 24 m clamp tied every open direction at the
    // same score and the tie broke toward whatever direction came first, so the spawn
    // could face a wall while a real street stood open further out.
    ray.far = 60
    const firstHit = (from: THREE.Vector3, dir: THREE.Vector3): number => {
      ray.set(from, dir)
      const hit = ray.intersectObjects(this.scene!.children, true)
        .find((h) => h.object instanceof THREE.Mesh && h.object.visible)
      return hit ? hit.distance : ray.far
    }
    // A spot is scored by the nearest obstacle in a full ring of eight directions, so a
    // wall or a market stall beside the spawn counts against it, not just one straight
    // ahead. The most open direction of the ring becomes the facing.
    const ring = (p: THREE.Vector3): { open: number; yaw: number } => {
      let open = Infinity
      let yaw = this.walkSpawnYaw
      let best = -1
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4
        const d = firstHit(p, new THREE.Vector3(-Math.sin(a), 0, -Math.cos(a)))
        if (d < open) open = d
        if (d > best) { best = d; yaw = a }
      }
      return { open, yaw }
    }
    // Station plazas are cluttered with street props — a parked scooter or a market stall
    // right beside the spawn fills the frame. A small penalty keeps the walk near the
    // point the user aimed at.
    let bestPos = this.walkSpawn.clone()
    let bestYaw = this.yaw
    let bestScore = -1
    const base = ring(this.walkSpawn)
    if (base.open > bestScore) { bestScore = base.open; bestYaw = base.yaw; bestPos = this.walkSpawn.clone() }
    for (let i = 0; i < 8; i++) {
      const a = this.walkSpawnYaw + (i * Math.PI) / 4
      const p = this.walkSpawn.clone().addScaledVector(new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), 6)
      const r = ring(p)
      const score = r.open - 6 * 0.05
      if (score > bestScore) { bestScore = score; bestYaw = r.yaw; bestPos = p }
    }
    this.yaw = bestYaw
    this.flyPos.copy(bestPos)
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
    if (this.mode === 'walk' && this.spawnChecksLeft > 0 && !this.walkMoved) {
      // Tiles and station meshes arrive after the mode switch; the first raycast can see
      // through an empty scene, so re-check the spawn clearance as geometry lands.
      this.spawnCheckTimer += dt
      if (this.spawnCheckTimer >= 0.7) {
        this.spawnCheckTimer = 0
        this.spawnChecksLeft--
        this.flyPos.copy(this.walkSpawn)
        this.yaw = this.walkSpawnYaw
        this.clearSpawn()
      }
    }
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
      if (this.mode === 'walk' && (this.keys.has('KeyW') || this.keys.has('KeyS') || this.keys.has('KeyA') || this.keys.has('KeyD'))) this.walkMoved = true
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