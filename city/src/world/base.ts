/** Static ground layer: ground disc, water with shoreline, parks, forest, rivers, rails, runway, apron and far-view major roads. */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { buildPolygons, buildRibbon, buildRoads } from './builders'
import { flatMaterial } from './materials'
import type { MeshPack } from './builders'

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
  parks: THREE.Mesh
  forest: THREE.Mesh
  roads: THREE.Mesh
  rivers: THREE.Mesh | null = null
  private extras: THREE.Mesh[] = []

  constructor(data: BaseData, names: string[]) {
    // Ground: a large disc that fades into fog, never ending in a visible edge.
    const ground = new THREE.CircleGeometry(16000, 64)
    ground.rotateX(-Math.PI / 2)
    const gPos = ground.getAttribute('position')
    const gColor = new Float32Array(gPos.count * 3)
    // Dusty urban ground, not a green field: parks and trees keep the green, so the city reads as concrete and dust.
    const base = new THREE.Color('#b7ae9c')
    const alt = new THREE.Color('#9d9483')
    for (let i = 0; i < gPos.count; i++) {
      const x = gPos.getX(i), z = gPos.getZ(i)
      const n = (Math.sin(x * 0.0021) * Math.cos(z * 0.0017) + Math.sin(x * 0.0007 + 2.1) * Math.cos(z * 0.0009 - 1.3)) * 0.25 + 0.5
      const c = base.clone().lerp(alt, n * 0.8)
      gColor[i * 3] = c.r; gColor[i * 3 + 1] = c.g; gColor[i * 3 + 2] = c.b
    }
    ground.setAttribute('color', new THREE.BufferAttribute(gColor, 3))
    const groundMesh = new THREE.Mesh(ground, flatMaterial())
    groundMesh.position.y = -0.05
    groundMesh.receiveShadow = true
    groundMesh.name = 'ground'
    this.group.add(groundMesh)

    const waterMat = flatMaterial({ transparent: true, opacity: 0.96 })
    this.water = new THREE.Mesh(geometryOf(buildPolygons(data.water, 0.015, '#5f7d8c', true)), waterMat)
    this.water.name = 'water'
    this.group.add(this.water)

    this.parks = new THREE.Mesh(geometryOf(buildPolygons(data.park, 0.05, '#7ba45e')), flatMaterial())
    this.parks.name = 'parks'
    this.group.add(this.parks)

    this.forest = new THREE.Mesh(geometryOf(buildPolygons(data.forest, 0.055, '#557c46')), flatMaterial())
    this.forest.name = 'forest'
    this.group.add(this.forest)

    const apron = new THREE.Mesh(geometryOf(buildPolygons(data.apron, 0.07, '#9b968c')), flatMaterial())
    apron.name = 'apron'
    this.extras.push(apron)
    this.group.add(apron)

    // Rivers and rails merged into single meshes to keep draw calls low.
    const riverGeos: THREE.BufferGeometry[] = []
    for (const line of data.river) riverGeos.push(geometryOf(buildRibbon(line, 0.03, '#5f7d8c')))
    const riverMerged = mergeGeometries(riverGeos)
    if (riverMerged) {
      this.rivers = new THREE.Mesh(riverMerged, waterMat)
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
    for (const line of data.runway) {
      const m = new THREE.Mesh(geometryOf(buildRibbon(line, 0.075, '#75797d')), flatMaterial())
      m.name = 'runway'
      this.extras.push(m)
      this.group.add(m)
    }

    const majorInputs = data.major.map((rec) => ({
      cls: rec[0], width: rec[1] / 10, name: names[rec[4]] ?? '', pts: decodePolyline(rec, 5),
    }))
    this.roads = new THREE.Mesh(geometryOf(buildRoads(majorInputs, true, true)), flatMaterial())
    this.roads.name = 'majorRoads'
    this.group.add(this.roads)
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) m.geometry.dispose()
    })
    this.group.removeFromParent()
  }
}