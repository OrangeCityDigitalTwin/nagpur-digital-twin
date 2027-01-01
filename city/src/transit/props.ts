/**
 * The Orange City's own props: orange trees in the parks, an orange market stall and
 * fruit carts at the two markets, and a few pieces near Sitabuldi. Every placement is
 * simulated and marked as such when picked; a model file that fails to load is left out.
 */
import * as THREE from 'three'
import type { StationInfo, World } from '../contract'
import { tryLoadModel } from './models'

interface PropSpot {
  file: 'orange-tree' | 'orange-market-stall' | 'fruit-cart'
  label: string
  x: number
  z: number
  yaw: number
  scale: number
}

/** Deterministic pseudo-random, the same spirit as the traffic fleet. */
function seeded(i: number): number {
  const v = Math.sin(i * 12.9898) * 43758.5453
  return v - Math.floor(v)
}

/** Park centroids from base.json, and the two market places from places.json. */
const PLACES: PropSpot[] = (() => {
  const out: PropSpot[] = []
  const parks = [
    { name: 'West park', x: -612, z: 3168 },
    { name: 'North park', x: -362, z: 3765 },
    { name: 'East park', x: 2094, z: 4028 },
  ]
  let n = 0
  for (const park of parks) {
    for (let k = 0; k < 7; k++) {
      const a = seeded(n * 3 + k) * Math.PI * 2
      const r = 40 + seeded(n * 7 + k * 13) * 90
      out.push({
        file: 'orange-tree',
        label: `${park.name} orange tree`,
        x: park.x + Math.cos(a) * r,
        z: park.z + Math.sin(a) * r,
        yaw: seeded(n + k * 5) * Math.PI * 2,
        scale: 0.9 + seeded(n * 11 + k) * 0.5,
      })
    }
    n += 7
  }
  const markets = [
    { name: 'Cotton Market', x: 865, z: -468 },
    { name: 'Budhwar Bazaar', x: 2702, z: 1513 },
  ]
  for (const market of markets) {
    out.push({ file: 'orange-market-stall', label: `${market.name} orange stall`, x: market.x, z: market.z, yaw: 0.6, scale: 1 })
    for (let k = 0; k < 3; k++) {
      out.push({
        file: 'fruit-cart',
        label: `${market.name} fruit cart`,
        x: market.x + (seeded(k * 5 + n) - 0.5) * 44,
        z: market.z + (seeded(k * 9 + n * 3) - 0.5) * 44,
        yaw: seeded(k * 3 + n) * Math.PI * 2,
        scale: 1,
      })
    }
    for (let k = 0; k < 2; k++) {
      out.push({
        file: 'orange-tree',
        label: `${market.name} orange tree`,
        x: market.x + (seeded(k * 7 + n * 5) - 0.5) * 60,
        z: market.z + (seeded(k * 11 + n * 7) - 0.5) * 60,
        yaw: seeded(k * 13 + n) * Math.PI * 2,
        scale: 1 + seeded(k * 17 + n) * 0.4,
      })
    }
    n += 5
  }
  // A few pieces near Sitabuldi, the heart of the Orange City.
  out.push({ file: 'orange-tree', label: 'Sitabuldi orange tree', x: 46, z: 34, yaw: 0.4, scale: 1.1 })
  out.push({ file: 'orange-tree', label: 'Sitabuldi orange tree', x: -52, z: 28, yaw: 2.1, scale: 1.0 })
  out.push({ file: 'fruit-cart', label: 'Sitabuldi fruit cart', x: 38, z: -30, yaw: 1.2, scale: 1 })
  return out
})()

/** Street-level life around each station: an orange tree and a fruit cart beside the entrance. */
function stationSpots(stations: StationInfo[]): PropSpot[] {
  const out: PropSpot[] = []
  stations.forEach((s, i) => {
    const prev = stations[i - 1]
    const next = stations[i + 1]
    let dx = 0
    let dz = 0
    if (next !== undefined && next.line === s.line) { dx = next.at.x - s.at.x; dz = next.at.z - s.at.z }
    else if (prev !== undefined && prev.line === s.line) { dx = s.at.x - prev.at.x; dz = s.at.z - prev.at.z }
    const len = Math.hypot(dx, dz)
    if (len > 0) { dx /= len; dz /= len } else { dx = 1; dz = 0 }
    const px = -dz
    const pz = dx
    const yaw = Math.atan2(dx, dz)
    out.push({ file: 'orange-tree', label: `${s.name} orange tree`, x: s.at.x + px * 24 - dx * 12, z: s.at.z + pz * 24 - dz * 12, yaw, scale: 1.05 })
    out.push({ file: 'fruit-cart', label: `${s.name} fruit cart`, x: s.at.x - px * 30 + dx * 14, z: s.at.z - pz * 30 + dz * 14, yaw: yaw + 0.7, scale: 1 })
  })
  return out
}

/** Places every prop that loads; files that fail are simply left out. */
export function loadProps(world: World, stations: StationInfo[]): Promise<void> {
  const cache = new Map<string, THREE.Object3D | undefined>()
  const group = new THREE.Group()
  group.name = 'city-props'
  world.scene.add(group)
  world.addPicker((hit, _instance, at) => {
    const info = (hit as THREE.Mesh).userData.prop as { id: string; label: string } | undefined
    if (info === undefined) return undefined
    return { kind: 'landmark', id: info.id, title: `${info.label} (simulated)`, lines: [], at }
  })
  const place = async (spot: PropSpot, index: number): Promise<void> => {
    let root = cache.get(spot.file)
    if (root === undefined && !cache.has(spot.file)) {
      root = await tryLoadModel(spot.file)
      cache.set(spot.file, root)
    }
    if (root === undefined) return
    const obj = root.clone(true)
    obj.position.set(spot.x, world.heightAt({ x: spot.x, z: spot.z }), spot.z)
    obj.rotation.y = spot.yaw
    obj.scale.setScalar(spot.scale)
    obj.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true } })
    obj.userData.prop = { id: `prop-${spot.file}-${index}`, label: spot.label }
    group.add(obj)
  }
  const spots = [...PLACES, ...stationSpots(stations)]
  return Promise.all(spots.map((spot, i) => place(spot, i).catch(() => undefined))).then(() => undefined)
}