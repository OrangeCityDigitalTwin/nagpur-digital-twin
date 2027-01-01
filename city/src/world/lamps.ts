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
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.13, 7, 6)
    poleGeo.translate(0, 3.5, 0)
    const headGeo = new THREE.BoxGeometry(1.1, 0.25, 0.45)
    headGeo.translate(0, 7, 0)
    const poleMat = new THREE.MeshLambertMaterial({ color: '#5a5e63' })
    this.headMat = new THREE.MeshLambertMaterial({ color: '#c9c2ae', emissive: new THREE.Color('#000000') })
    this.poles = new THREE.InstancedMesh(poleGeo, poleMat, this.count)
    this.heads = new THREE.InstancedMesh(headGeo, this.headMat, this.count)
    this.poles.castShadow = false
    const m = new THREE.Matrix4()
    const e = new THREE.Euler()
    const q = new THREE.Quaternion()
    const s = new THREE.Vector3(1, 1, 1)
    const pos = new THREE.Vector3()
    spots.forEach((sp, i) => {
      e.set(0, sp.ang, 0)
      q.setFromEuler(e)
      pos.set(sp.x, 0, sp.z)
      m.compose(pos, q, s)
      this.poles.setMatrixAt(i, m)
      this.heads.setMatrixAt(i, m)
    })
    this.poles.instanceMatrix.needsUpdate = true
    this.heads.instanceMatrix.needsUpdate = true
    this.group.add(this.poles, this.heads)

    // Warm glow dots, visible only at night.
    const glowPos = new Float32Array(this.count * 3)
    spots.forEach((sp, i) => { glowPos[i * 3] = sp.x; glowPos[i * 3 + 1] = 7; glowPos[i * 3 + 2] = sp.z })
    const glowGeo = new THREE.BufferGeometry()
    glowGeo.setAttribute('position', new THREE.BufferAttribute(glowPos, 3))
    this.glowTex = glowTexture()
    this.glowMat = new THREE.PointsMaterial({ color: '#ffcf8a', size: 7, map: this.glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true })
    this.glow = new THREE.Points(glowGeo, this.glowMat)
    this.group.add(this.glow)

    // Warm light pools on the ground under each lamp, so the street grid reads at night.
    const poolPos = new Float32Array(this.count * 3)
    spots.forEach((sp, i) => { poolPos[i * 3] = sp.x; poolPos[i * 3 + 1] = 0.35; poolPos[i * 3 + 2] = sp.z })
    const poolGeo = new THREE.BufferGeometry()
    poolGeo.setAttribute('position', new THREE.BufferAttribute(poolPos, 3))
    this.poolMat = new THREE.PointsMaterial({ color: '#ffb469', size: 16, map: this.glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true })
    this.pool = new THREE.Points(poolGeo, this.poolMat)
    this.group.add(this.pool)
  }

  /** Small debug handle used by the screenshot diagnostics. */
  info(): { count: number; visible: boolean; opacity: number } {
    return { count: this.count, visible: this.group.visible, opacity: this.glowMat.opacity }
  }

  /** World position of one lamp, used by the screenshot diagnostics. */
  spotAt(i: number): { x: number; z: number } | null {
    const sp = this.spots[i]
    return sp ? { x: sp.x, z: sp.z } : null
  }

  /** All lamp positions, used by the screenshot diagnostics. */
  spotsList(): { x: number; z: number }[] {
    return this.spots.map((sp) => ({ x: sp.x, z: sp.z }))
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