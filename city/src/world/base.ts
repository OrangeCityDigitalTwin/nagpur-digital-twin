/** Static ground layer: ground disc, water with shoreline, parks, forest, rivers, rails, runway, apron and far-view major roads. */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { buildPolygons, buildRibbon, buildRoads, buildTrees } from './builders'
import { flatMaterial, makeGroundMaterial, makeRoadMaterial, makeWaterMaterial } from './materials'
import type { GroundMaterial, RoadMaterial, WaterMaterial } from './materials'
import { makeTreeMeshes, sampleAreaTrees } from './trees'
import type { MeshPack, TreeInstances } from './builders'

export interface BaseData {
  water: number[][]
  park: number[][]
  forest: number[][]
  river: number[][]
  rail: number[][]
  runway: number[][]
  apron: (string | number)[][]
  major: number[][]
}

function geometryOf(pack: MeshPack): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pack.position, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(pack.normal, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(pack.color, 3))
  if (pack.triIndex.length > 0) geo.setIndex(new THREE.BufferAttribute(pack.triIndex, 1))
  return geo
}

function decodePolyline(line: number[], start: number): [number, number][] {
  const pts: [number, number][] = []
  let x = line[start] / 10, z = line[start + 1] / 10
  pts.push([x, z])
  for (let i = start + 2; i + 1 < line.length; i += 2) {
    x += line[i] / 10
    z += line[i + 1] / 10
    pts.push([x, z])
  }
  return pts
}

export class BaseLayer {
  group = new THREE.Group()
  water: THREE.Mesh
  waterMat: WaterMaterial
  roadMat: RoadMaterial
  groundMat: GroundMaterial
  parks: THREE.Mesh
  forest: THREE.Mesh
  treesMesh: THREE.Group
  roads: THREE.Mesh
  rivers: THREE.Mesh | null = null
  private extras: THREE.Mesh[] = []
  private treeInst: TreeInstances | null = null

  constructor(data: BaseData, names: string[]) {
    // Ground: a large disc that fades into fog, never ending in a visible edge.
    const ground = new THREE.CircleGeometry(16000, 128)
    ground.rotateX(-Math.PI / 2)
    const gPos = ground.getAttribute('position')
    const gColor = new Float32Array(gPos.count * 3)
    // Light warm paving between blocks — never dark muddy brown; parks and trees keep the green.
    const base = new THREE.Color('#d6c4a2')
    const alt = new THREE.Color('#c2b092')
    const HAZE = new THREE.Color('#c9cfd4')
    for (let i = 0; i < gPos.count; i++) {
      const x = gPos.getX(i), z = gPos.getZ(i)
      const n =
        (Math.sin(x * 0.0021) * Math.cos(z * 0.0017) +
          Math.sin(x * 0.0007 + 2.1) * Math.cos(z * 0.0009 - 1.3) +
          Math.sin(x * 0.00031 + 5.7) * Math.cos(z * 0.00027 + 2.9)) *
          0.1667 +
        0.5
      const c = base.clone().lerp(alt, n)
      // Far ground fades into a pale haze so the horizon never shows a hard olive band.
      const r = Math.hypot(x, z)
      const t = Math.min(1, Math.max(0, (r - 4500) / 9000))
      c.lerp(HAZE, t * t)
      gColor[i * 3] = c.r; gColor[i * 3 + 1] = c.g; gColor[i * 3 + 2] = c.b
    }
    ground.setAttribute('color', new THREE.BufferAttribute(gColor, 3))
    this.groundMat = makeGroundMaterial()
    const groundMesh = new THREE.Mesh(ground, this.groundMat.material)
    groundMesh.position.y = -0.05
    groundMesh.receiveShadow = true
    groundMesh.name = 'ground'
    this.group.add(groundMesh)

    this.waterMat = makeWaterMaterial()
    this.water = new THREE.Mesh(geometryOf(buildPolygons(data.water, 0.015, '#5f7d8c', true)), this.waterMat.material)
    this.water.name = 'water'
    this.group.add(this.water)

    this.parks = new THREE.Mesh(geometryOf(buildPolygons(data.park, 0.05, '#3d9b45')), flatMaterial())
    this.parks.name = 'parks'
    this.group.add(this.parks)

    this.forest = new THREE.Mesh(geometryOf(buildPolygons(data.forest, 0.055, '#3a7a3e')), flatMaterial())
    this.forest.name = 'forest'
    this.group.add(this.forest)

    // Gravel walking paths: a loop inset from each park's edge plus a crossing path
    // through the middle, so parks read as places to walk through, not flat green.
    const pathGeos: THREE.BufferGeometry[] = []
    for (const ring of data.park) {
      const pts: [number, number][] = []
      let px = Number(ring[1]) / 10, pz = Number(ring[2]) / 10
      pts.push([px, pz])
      for (let i = 3; i + 1 < ring.length; i += 2) { px += Number(ring[i]) / 10; pz += Number(ring[i + 1]) / 10; pts.push([px, pz]) }
      if (pts.length < 3) continue
      let area = 0
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length]
        area += a[0] * b[1] - b[0] * a[1]
      }
      area = Math.abs(area) / 2
      if (area < 1200) continue // tiny parks stay plain grass
      const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length
      const cz = pts.reduce((s, p) => s + p[1], 0) / pts.length
      const inset = Math.min(8, Math.max(3, Math.sqrt(area) * 0.14))
      const loop = pts.map((p): [number, number] => {
        const d = Math.hypot(p[0] - cx, p[1] - cz) || 1
        const f = Math.max(0, (d - inset) / d)
        return [cx + (p[0] - cx) * f, cz + (p[1] - cz) * f]
      })
      const dmLine = (w: number, ps: [number, number][]): number[] => {
        const out = [w * 10, ps[0][0] * 10, ps[0][1] * 10]
        for (let i = 1; i < ps.length; i++) out.push((ps[i][0] - ps[i - 1][0]) * 10, (ps[i][1] - ps[i - 1][1]) * 10)
        return out
      }
      pathGeos.push(geometryOf(buildRibbon(dmLine(2.4, [...loop, loop[0]]), 0.07, '#cbb9a0')))
      pathGeos.push(geometryOf(buildRibbon(dmLine(1.8, [loop[0], loop[Math.floor(loop.length / 2)], loop[0]]), 0.07, '#cbb9a0')))
    }
    if (pathGeos.length > 0) {
      const pathMerged = mergeGeometries(pathGeos)
      if (pathMerged) {
        const pathMesh = new THREE.Mesh(pathMerged, flatMaterial())
        pathMesh.name = 'parkPaths'
        this.extras.push(pathMesh)
        this.group.add(pathMesh)
      }
    }

    // Trees inside parks and forests, as instanced trunk + canopy meshes. The whole-city
    // mesh is re-drawn into the shadow map every frame (one bounding sphere), so the
    // density is kept light and the trees do not cast shadows; park shade comes from
    // the canopy colour itself.
    const treeInputs = [
      ...sampleAreaTrees(data.park, 8123, 520, 90),
      ...sampleAreaTrees(data.forest, 4241, 1400, 40),
    ]
    this.treeInst = buildTrees(treeInputs)
    this.treesMesh = makeTreeMeshes(this.treeInst).group
    this.treesMesh.name = 'areaTrees'
    this.treesMesh.traverse((o) => { (o as THREE.Mesh).castShadow = false })
    this.group.add(this.treesMesh)

    const apron = new THREE.Mesh(geometryOf(buildPolygons(data.apron, 0.07, '#9b968c')), flatMaterial())
    apron.name = 'apron'
    this.extras.push(apron)
    this.group.add(apron)

    // Rivers and rails merged into single meshes to keep draw calls low.
    const riverGeos: THREE.BufferGeometry[] = []
    for (const line of data.river) riverGeos.push(geometryOf(buildRibbon(line, 0.03, '#5f7d8c')))
    const riverMerged = mergeGeometries(riverGeos)
    if (riverMerged) {
      this.rivers = new THREE.Mesh(riverMerged, this.waterMat.material)
      this.rivers.name = 'rivers'
      this.group.add(this.rivers)
    }
    const railGeos: THREE.BufferGeometry[] = []
    for (const line of data.rail) railGeos.push(geometryOf(buildRibbon([50, ...line], 0.06, '#4c4a4e')))
    const railMerged = mergeGeometries(railGeos)
    if (railMerged) {
      const railMesh = new THREE.Mesh(railMerged, flatMaterial())
      railMesh.name = 'rails'
      this.extras.push(railMesh)
      this.group.add(railMesh)
    }
    const runwayGeos: THREE.BufferGeometry[] = []
    for (const line of data.runway) runwayGeos.push(geometryOf(buildRibbon(line, 0.075, '#75797d')))
    const runwayMerged = mergeGeometries(runwayGeos)
    if (runwayMerged) {
      const m = new THREE.Mesh(runwayMerged, flatMaterial())
      m.name = 'runway'
      this.extras.push(m)
      this.group.add(m)
    }

    const majorInputs = data.major.map((rec) => ({
      cls: rec[0], width: rec[1] / 10, name: names[rec[4]] ?? '', pts: decodePolyline(rec, 5),
    }))
    // Lane marks are left off the big roads: they are sub-pixel from every camera
    // distance and are nearly three quarters of the road triangles. Nearby tiles draw
    // their own marks up close.
    this.roadMat = makeRoadMaterial()
    this.roads = new THREE.Mesh(geometryOf(buildRoads(majorInputs, true, false)), this.roadMat.material)
    this.roads.name = 'majorRoads'
    this.group.add(this.roads)
  }

  /** Drops tree instances beyond radius from the camera: far trees are a speck in
      the fog, and their triangles cost more of the frame than they show. */
  cullTrees(center: { x: number; z: number }, radius: number): void {
    const inst = this.treeInst
    if (inst === null) return
    const trunk = this.treesMesh.children[0] as THREE.InstancedMesh
    const canopy = this.treesMesh.children[1] as THREE.InstancedMesh
    const r2 = radius * radius
    const m = new THREE.Matrix4()
    const pos = new THREE.Vector3()
    const quat = new THREE.Quaternion()
    const scl = new THREE.Vector3()
    const axis = new THREE.Vector3(0, 1, 0)
    const color = new THREE.Color()
    let n = 0
    for (let i = 0; i < inst.count; i++) {
      const dx = inst.px[i] - center.x
      const dz = inst.pz[i] - center.z
      if (dx * dx + dz * dz > r2) continue
      pos.set(inst.px[i], 0, inst.pz[i])
      quat.setFromAxisAngle(axis, inst.ry[i])
      scl.setScalar(inst.sc[i])
      m.compose(pos, quat, scl)
      trunk.setMatrixAt(n, m)
      canopy.setMatrixAt(n, m)
      color.setRGB(inst.col[i * 3], inst.col[i * 3 + 1], inst.col[i * 3 + 2])
      canopy.setColorAt(n, color)
      n++
    }
    trunk.count = n
    canopy.count = n
    trunk.instanceMatrix.needsUpdate = true
    canopy.instanceMatrix.needsUpdate = true
    if (canopy.instanceColor) canopy.instanceColor.needsUpdate = true
  }

  /** Night dims the bright kerb and footpath colours so roads read dark; the distant
      ground ring picks up its faint warm city glow. */
  setNight(n: number): void { this.roadMat.setNight(n); this.groundMat.setNight(n) }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) m.geometry.dispose()
    })
    this.waterMat.material.dispose()
    this.roadMat.material.dispose()
    this.groundMat.material.dispose()
    this.group.removeFromParent()
  }
}