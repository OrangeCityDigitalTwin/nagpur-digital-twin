/** Shared tree geometry, materials and instanced mesh factory; also samples trees inside park and forest areas. */
import * as THREE from 'three'
import { mulberry } from './builders'
import type { TreeInput, TreeInstances } from './builders'

interface TreeKit {
  trunkGeo: THREE.BufferGeometry
  canopyGeo: THREE.BufferGeometry
  trunkMat: THREE.MeshLambertMaterial
  canopyMat: THREE.MeshLambertMaterial
}

let kit: TreeKit | null = null

/** One shared trunk + canopy geometry pair and material pair for every tree in the city. */
export function treeKit(): TreeKit {
  if (kit) return kit
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.3, 2.6, 5)
  trunkGeo.translate(0, 1.3, 0)
  const canopyGeo = new THREE.IcosahedronGeometry(1.7, 0)
  canopyGeo.translate(0, 3.4, 0)
  // White vertex colours so instanceColor reaches the fragment shader: three.js applies vColor only under USE_COLOR.
  const vcount = canopyGeo.getAttribute('position').count
  canopyGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(vcount * 3).fill(1), 3))
  const trunkMat = new THREE.MeshLambertMaterial({ color: '#6b4f3a' })
  const canopyMat = new THREE.MeshLambertMaterial({ vertexColors: true })
  kit = { trunkGeo, canopyGeo, trunkMat, canopyMat }
  return kit
}

export function disposeTreeKit(): void {
  if (!kit) return
  kit.trunkGeo.dispose()
  kit.canopyGeo.dispose()
  kit.trunkMat.dispose()
  kit.canopyMat.dispose()
  kit = null
}

/** Deterministic per-tree hash in [0, 1), so every tree keeps its own shape every frame. */
function treeHash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** Builds the instanced trunk + canopy meshes for one tree pack. */
export function makeTreeMeshes(inst: TreeInstances): { group: THREE.Group; trunk: THREE.InstancedMesh; canopy: THREE.InstancedMesh } {
  const k = treeKit()
  const group = new THREE.Group()
  const size = Math.max(1, inst.count)
  const trunk = new THREE.InstancedMesh(k.trunkGeo, k.trunkMat, size)
  const canopy = new THREE.InstancedMesh(k.canopyGeo, k.canopyMat, size)
  trunk.count = inst.count
  canopy.count = inst.count
  const m = new THREE.Matrix4()
  const pos = new THREE.Vector3()
  const quat = new THREE.Quaternion()
  const tilt = new THREE.Quaternion()
  const scl = new THREE.Vector3()
  const axis = new THREE.Vector3(0, 1, 0)
  const tiltAxis = new THREE.Vector3()
  const color = new THREE.Color()
  for (let i = 0; i < inst.count; i++) {
    pos.set(inst.px[i], 0, inst.pz[i])
    quat.setFromAxisAngle(axis, inst.ry[i])
    // No two canopies share a shape: each tree gets its own width/height ratio and a small
    // lean, so a lined street of trees stops reading as one cloned ball repeated.
    const h1 = treeHash(i * 3 + 1)
    const h2 = treeHash(i * 3 + 2)
    const h3 = treeHash(i * 3 + 3)
    const s = inst.sc[i]
    scl.set(s * (0.86 + h1 * 0.3), s * (0.82 + h2 * 0.46), s * (0.86 + h3 * 0.3))
    tiltAxis.set(h2 - 0.5, 0, h3 - 0.5)
    if (tiltAxis.lengthSq() < 1e-6) tiltAxis.set(1, 0, 0)
    tiltAxis.normalize()
    tilt.setFromAxisAngle(tiltAxis, (h1 - 0.5) * 0.14)
    quat.multiply(tilt)
    m.compose(pos, quat, scl)
    trunk.setMatrixAt(i, m)
    canopy.setMatrixAt(i, m)
    color.setRGB(inst.col[i * 3], inst.col[i * 3 + 1], inst.col[i * 3 + 2])
    canopy.setColorAt(i, color)
  }
  trunk.instanceMatrix.needsUpdate = true
  canopy.instanceMatrix.needsUpdate = true
  if (canopy.instanceColor) canopy.instanceColor.needsUpdate = true
  trunk.castShadow = true
  canopy.castShadow = true
  group.add(trunk, canopy)
  return { group, trunk, canopy }
}

function decodeRing(ring: (string | number)[]): [number, number][] {
  const pts: [number, number][] = []
  let x = Number(ring[1]) / 10
  let z = Number(ring[2]) / 10
  pts.push([x, z])
  for (let i = 3; i + 1 < ring.length; i += 2) {
    x += Number(ring[i]) / 10
    z += Number(ring[i + 1]) / 10
    pts.push([x, z])
  }
  return pts
}

function pointInPoly(x: number, z: number, poly: [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const pi = poly[i], pj = poly[j]
    if (pi[1] > z !== pj[1] > z && x < ((pj[0] - pi[0]) * (z - pi[1])) / (pj[1] - pi[1]) + pi[0]) inside = !inside
  }
  return inside
}

/** Samples trees inside polygon areas on a jittered grid; returns tree inputs for buildTrees. */
export function sampleAreaTrees(polygons: (string | number)[][], seed: number, perArea: number, maxPerPoly: number): TreeInput[] {
  const rnd = mulberry(seed)
  const inputs: TreeInput[] = []
  for (const ring of polygons) {
    const poly = decodeRing(ring)
    if (poly.length < 3) continue
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
    for (const p of poly) {
      if (p[0] < minX) minX = p[0]
      if (p[0] > maxX) maxX = p[0]
      if (p[1] < minZ) minZ = p[1]
      if (p[1] > maxZ) maxZ = p[1]
    }
    const w = maxX - minX, d = maxZ - minZ
    const area = w * d
    if (area < 800) continue
    const want = Math.min(maxPerPoly, Math.max(4, Math.round(area / perArea)))
    const step = Math.sqrt(area / want)
    let placed = 0
    for (let x = minX + step * 0.5; x < maxX && placed < want; x += step) {
      for (let z = minZ + step * 0.5; z < maxZ && placed < want; z += step) {
        const jx = x + (rnd() - 0.5) * step * 0.9
        const jz = z + (rnd() - 0.5) * step * 0.9
        if (!pointInPoly(jx, jz, poly)) continue
        if (rnd() < 0.18) continue
        inputs.push({ x: jx, z: jz, seed: rnd() })
        placed++
      }
    }
  }
  return inputs
}