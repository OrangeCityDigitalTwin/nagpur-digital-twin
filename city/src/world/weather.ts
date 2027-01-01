/** Weather: rain particles that follow the camera, and a haze amount for the sky and fog. */
import * as THREE from 'three'
import type { Weather } from '../contract'

export class WeatherFx {
  private rain: THREE.Points
  private rainMat: THREE.PointsMaterial
  private drops: Float32Array
  private count = 2400
  haze = 0

  constructor() {
    this.drops = new Float32Array(this.count * 3)
    for (let i = 0; i < this.count; i++) {
      this.drops[i * 3] = (Math.random() - 0.5) * 240
      this.drops[i * 3 + 1] = Math.random() * 90
      this.drops[i * 3 + 2] = (Math.random() - 0.5) * 240
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.drops, 3))
    this.rainMat = new THREE.PointsMaterial({ color: '#b9c6d4', size: 0.35, transparent: true, opacity: 0, depthWrite: false })
    this.rain = new THREE.Points(geo, this.rainMat)
    this.rain.visible = false
    this.rain.frustumCulled = false
  }

  get object(): THREE.Points { return this.rain }

  set(w: Weather): void {
    this.haze = w === 'haze' ? 0.85 : w === 'rain' ? 0.55 : 0
    this.rain.visible = w === 'rain'
    this.rainMat.opacity = w === 'rain' ? 0.7 : 0
  }

  update(dt: number, camPos: THREE.Vector3): void {
    if (!this.rain.visible) return
    for (let i = 0; i < this.count; i++) {
      this.drops[i * 3 + 1] -= dt * (55 + (i % 7) * 6)
      if (this.drops[i * 3 + 1] < 0) this.drops[i * 3 + 1] = 90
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