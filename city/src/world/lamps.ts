/** Street lamps along the major roads: instanced poles and heads, warm glow at night. */
import * as THREE from 'three'
import { mulberry } from './builders'

interface LampSpot { x: number; z: number; ang: number }

/** Soft round glow sprite so the night lamp points read as halos, not squares. */
function glowTexture(): THREE.Texture {
  const s = 64
  const canvas = document.createElement('canvas')
  canvas.width = s
  canvas.height = s
  const ctx = canvas.getContext('2d')
  if (!ctx) return new THREE.Texture()
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)')
  g.addColorStop(0.6, 'rgba(255,255,255,0.12)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, s, s)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export class Lamps {
  group = new THREE.Group()
  private poles: THREE.InstancedMesh
  private heads: THREE.InstancedMesh
  private glow: THREE.Points
  private glowMat: THREE.PointsMaterial
  private pool: THREE.Points
  private poolMat: THREE.PointsMaterial
  private glowTex: THREE.Texture
  headMat: THREE.MeshLambertMaterial
  private count = 0
  private spots: LampSpot[] = []
  /** Extra instances beyond the major-road lamps, for the street lamps each tile brings. */
  private capacity = 0
  private active = 0
  private tileSpots = new Map<string, LampSpot[]>()
  private glowPos: Float32Array
  private poolPos: Float32Array

  constructor(lines: { cls: number; width: number; pts: [number, number][] }[], maxLamps = 2600) {
    const spots: LampSpot[] = []
    const rnd = mulberry(4242)
    // Nearest roads to the city centre first, so the opening view is the best lit.
    const ordered = [...lines].sort((a, b) => {
      const da = Math.hypot(a.pts[0][0], a.pts[0][1])
      const db = Math.hypot(b.pts[0][0], b.pts[0][1])
      return da - db
    })
    for (const line of ordered) {
      if (line.cls > 2) continue
      const hw = line.width / 2 + 1.4
      for (let i = 0; i + 1 < line.pts.length && spots.length < maxLamps; i++) {
        const p = line.pts[i], q = line.pts[i + 1]
        const dx = q[0] - p[0], dz = q[1] - p[1]
        const len = Math.hypot(dx, dz)
        if (len < 8) continue
        const ux = dx / len, uz = dz / len
        const nx = -uz, nz = ux
        let t = 12 + rnd() * 20
        let side = 1
        while (t + 40 < len && spots.length < maxLamps) {
          spots.push({ x: p[0] + ux * t + nx * side * hw, z: p[1] + uz * t + nz * side * hw, ang: Math.atan2(nz, nx) })
          side = -side
          t += 46 + rnd() * 18
        }
      }
    }
    this.count = spots.length
    this.spots = spots
    // Room for the tile street lamps on top of the major-road lamps: no new draw calls,
    // the instances just fill spare capacity of the same two instanced meshes.
    this.capacity = this.count + maxLamps
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.13, 7, 6)
    poleGeo.translate(0, 3.5, 0)
    const headGeo = new THREE.BoxGeometry(1.1, 0.25, 0.45)
    headGeo.translate(0, 7, 0)
    const poleMat = new THREE.MeshLambertMaterial({ color: '#5a5e63' })
    this.headMat = new THREE.MeshLambertMaterial({ color: '#c9c2ae', emissive: new THREE.Color('#000000') })
    this.poles = new THREE.InstancedMesh(poleGeo, poleMat, this.capacity)
    this.heads = new THREE.InstancedMesh(headGeo, this.headMat, this.capacity)
    this.poles.castShadow = false
    this.glowPos = new Float32Array(this.capacity * 3)
    this.poolPos = new Float32Array(this.capacity * 3)

    // Warm glow dots, visible only at night.
    const glowGeo = new THREE.BufferGeometry()
    glowGeo.setAttribute('position', new THREE.BufferAttribute(this.glowPos, 3))
    this.glowTex = glowTexture()
    this.glowMat = new THREE.PointsMaterial({ color: '#ffcf8a', size: 7, map: this.glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true })
    this.glow = new THREE.Points(glowGeo, this.glowMat)
    this.group.add(this.poles, this.heads, this.glow)

    // Warm light pools on the ground under each lamp, so the street grid reads at night.
    const poolGeo = new THREE.BufferGeometry()
    poolGeo.setAttribute('position', new THREE.BufferAttribute(this.poolPos, 3))
    this.poolMat = new THREE.PointsMaterial({ color: '#ffb469', size: 16, map: this.glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true })
    this.pool = new THREE.Points(poolGeo, this.poolMat)
    this.group.add(this.pool)

    this.rebuild()
  }

  /** Rewrites all lamp instances (major roads plus every tile's street lamps). */
  private rebuild(): void {
    const m = new THREE.Matrix4()
    const e = new THREE.Euler()
    const q = new THREE.Quaternion()
    const s = new THREE.Vector3(1, 1, 1)
    const pos = new THREE.Vector3()
    let n = 0
    const put = (sp: LampSpot): void => {
      if (n >= this.capacity) return
      e.set(0, sp.ang, 0)
      q.setFromEuler(e)
      pos.set(sp.x, 0, sp.z)
      m.compose(pos, q, s)
      this.poles.setMatrixAt(n, m)
      this.heads.setMatrixAt(n, m)
      this.glowPos[n * 3] = sp.x; this.glowPos[n * 3 + 1] = 7; this.glowPos[n * 3 + 2] = sp.z
      this.poolPos[n * 3] = sp.x; this.poolPos[n * 3 + 1] = 0.35; this.poolPos[n * 3 + 2] = sp.z
      n++
    }
    for (const sp of this.spots) put(sp)
    for (const list of this.tileSpots.values()) for (const sp of list) put(sp)
    this.active = n
    this.poles.count = n
    this.heads.count = n
    this.poles.instanceMatrix.needsUpdate = true
    this.heads.instanceMatrix.needsUpdate = true
    this.glow.geometry.setDrawRange(0, n)
    this.pool.geometry.setDrawRange(0, n)
    ;(this.glow.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
    ;(this.pool.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
  }

  /** Street lamp spots a tile brings with it; called when a tile arrives or upgrades. */
  addSpots(key: string, spots: LampSpot[]): void {
    this.tileSpots.set(key, spots)
    this.rebuild()
  }

  /** Drops a tile's street lamps when the tile is replaced or evicted. */
  removeSpots(key: string): void {
    if (!this.tileSpots.has(key)) return
    this.tileSpots.delete(key)
    this.rebuild()
  }

  /** Small debug handle used by the screenshot diagnostics. */
  info(): { count: number; visible: boolean; opacity: number } {
    return { count: this.active, visible: this.group.visible, opacity: this.glowMat.opacity }
  }

  /** All lamp positions, used by the screenshot diagnostics. */
  spotsList(): { x: number; z: number }[] {
    const out = this.spots.map((sp) => ({ x: sp.x, z: sp.z }))
    for (const list of this.tileSpots.values()) for (const sp of list) out.push({ x: sp.x, z: sp.z })
    return out
  }

  setNight(night: number): void {
    const n = Math.min(1, night)
    // Kept below full: additive sprites stack where roads converge, and stacked glows blow out to white.
    this.glowMat.opacity = n * 0.85
    this.poolMat.opacity = n * 0.55
    this.headMat.emissive.setRGB(1.0 * n, 0.66 * n, 0.35 * n)
    this.group.visible = night > 0.02 || this.count === 0
  }

  dispose(): void {
    this.poles.geometry.dispose(); (this.poles.material as THREE.Material).dispose()
    this.heads.geometry.dispose(); (this.heads.material as THREE.Material).dispose()
    this.glowMat.dispose(); this.glowTex.dispose(); this.glow.geometry.dispose()
    this.poolMat.dispose(); this.pool.geometry.dispose()
    this.group.removeFromParent()
  }
}