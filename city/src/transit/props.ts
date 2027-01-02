/**
 * The Orange City's own props: orange trees in the parks, an orange market stall and
 * fruit carts at the two markets, and a few pieces near Sitabuldi. Every placement is
 * simulated and marked as such when picked; a model file that fails to load is left out.
 */
import * as THREE from 'three'
import type { StationInfo, World } from '../contract'
import { tryLoadModel } from './models'

interface PropSpot {
  file: 'orange-tree' | 'orange-market-stall' | 'fruit-cart' | 'interchange-hall' | 'dragon-palace' | 'swaminarayan' | 'futala-promenade'
  label: string
  x: number
  z: number
  yaw: number
  scale: number
}

/** Traces a rounded-rectangle path on a 2D context. */
function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** A canvas name board for the hall: green rounded board, teal rim, white Marathi over English. */
function nameBoardTexture(name: string, nameMr: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 160
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  ctx.clearRect(0, 0, 512, 160)
  ctx.fillStyle = '#1d7a4e'
  roundedRectPath(ctx, 6, 6, 500, 148, 40)
  ctx.fill()
  ctx.lineWidth = 6
  ctx.strokeStyle = '#39c1cf'
  roundedRectPath(ctx, 6, 6, 500, 148, 40)
  ctx.stroke()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#f7f4ec'
  let px = 56
  ctx.font = `600 ${px}px sans-serif`
  while (ctx.measureText(nameMr).width > 460 && px > 18) { px -= 4; ctx.font = `600 ${px}px sans-serif` }
  ctx.fillText(nameMr, 256, 58)
  const line2 = `${nameMr} • ${name}`
  px = 40
  ctx.font = `600 ${px}px sans-serif`
  while (ctx.measureText(line2).width > 460 && px > 14) { px -= 2; ctx.font = `600 ${px}px sans-serif` }
  ctx.fillText(line2, 256, 112)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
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
  out.push({ file: 'fruit-cart', label: 'Sitabuldi crossing fruit cart', x: 84, z: -8, yaw: 2.4, scale: 1 })
  out.push({ file: 'fruit-cart', label: 'Sitabuldi hall fruit cart', x: 133, z: -9, yaw: 2.0, scale: 1 })
  // The interchange hall wraps the blank tile block beside the station; the yaw
  // aims its entrance and name sign at the default camera, as in the reference view.
  out.push({ file: 'interchange-hall', label: 'Sitabuldi interchange hall', x: 113.7, z: -22.3, yaw: 2.42, scale: 1 })
  // Landmark replacements placed from here because the world module only loads
  // its own fixed landmark list; the yaw aims each entrance at its approach.
  out.push({ file: 'swaminarayan', label: 'Swaminarayan Mandir', x: 6578, z: 490, yaw: -0.068, scale: 1 })
  out.push({ file: 'dragon-palace', label: 'Dragon Palace Temple, Kamptee', x: 12300, z: -8000, yaw: 2.15, scale: 1 })
  out.push({ file: 'futala-promenade', label: 'Futala lake promenade', x: 91, z: 130, yaw: -0.168, scale: 1 })
  // Street-level life around the Nagpur Junction forecourt.
  out.push({ file: 'orange-tree', label: 'Nagpur Junction orange tree', x: 498, z: -1338, yaw: 0.9, scale: 1.05 })
  out.push({ file: 'fruit-cart', label: 'Nagpur Junction fruit cart', x: 520, z: -1368, yaw: 2.4, scale: 1 })
  out.push({ file: 'fruit-cart', label: 'Nagpur Junction crossing fruit cart', x: 545, z: -1352, yaw: 4.2, scale: 1 })
  return out
})()

/** Street-level life around each station: an orange tree and a fruit cart beside the entrance. */
function stationSpots(stations: StationInfo[], roadside?: (near: { x: number; z: number }) => { x: number; z: number; yaw: number } | null): PropSpot[] {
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
    const spot = roadside?.({ x: s.at.x, z: s.at.z })
    if (spot !== null && spot !== undefined) {
      // On the nearest sidewalk: the tree and carts face the street, not an empty plot.
      out.push({ file: 'orange-tree', label: `${s.name} orange tree`, x: spot.x - dx * 8, z: spot.z - dz * 8, yaw: spot.yaw + 1.2, scale: 1.05 })
      out.push({ file: 'fruit-cart', label: `${s.name} fruit cart`, x: spot.x + dx * 6, z: spot.z + dz * 6, yaw: spot.yaw - 0.5, scale: 1 })
      out.push({ file: 'fruit-cart', label: `${s.name} crossing fruit cart`, x: spot.x - dx * 22, z: spot.z - dz * 22, yaw: spot.yaw + 2.1, scale: 1 })
    } else {
      out.push({ file: 'orange-tree', label: `${s.name} orange tree`, x: s.at.x + px * 24 - dx * 12, z: s.at.z + pz * 24 - dz * 12, yaw, scale: 1.05 })
      out.push({ file: 'fruit-cart', label: `${s.name} fruit cart`, x: s.at.x - px * 30 + dx * 14, z: s.at.z - pz * 30 + dz * 14, yaw: yaw + 0.7, scale: 1 })
      out.push({ file: 'fruit-cart', label: `${s.name} crossing fruit cart`, x: s.at.x + px * 18 - dx * 26, z: s.at.z + pz * 18 - dz * 26, yaw: yaw + 2.1, scale: 1 })
    }
  })
  return out
}

/** Places every prop that loads; files that fail are simply left out. */
export function loadProps(world: World, stations: StationInfo[], roadside?: (near: { x: number; z: number }) => { x: number; z: number; yaw: number } | null): Promise<void> {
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
    if (spot.file === 'interchange-hall') {
      // The name board in English and Marathi, lit at night like the platform boards.
      const st = stations.find(s => s.name === 'Sitabuldi') ?? stations[0]
      if (st !== undefined) {
        const tex = nameBoardTexture(st.name, st.nameMr)
        const sign = new THREE.Mesh(
          new THREE.PlaneGeometry(14, 4.2),
          new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0.45, transparent: true, side: THREE.DoubleSide }),
        )
        sign.position.set(-14.8, 9.6, 0)
        sign.rotation.y = -Math.PI / 2
        sign.userData.prop = { id: 'prop-hall-sign', label: `${st.name} hall sign` }
        obj.add(sign)
        // The long street-facing wall carries the same name above its curtain wall.
        const east = new THREE.Mesh(
          new THREE.PlaneGeometry(20, 4.6),
          new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0.45, transparent: true, side: THREE.DoubleSide }),
        )
        east.position.set(13.7, 0, 18)
        east.rotation.y = Math.PI / 2
        east.userData.prop = { id: 'prop-hall-sign-e', label: `${st.name} hall sign` }
        obj.add(east)
      }
    }
    group.add(obj)
  }
  const spots = [...PLACES, ...stationSpots(stations, roadside)]
  return Promise.all(spots.map((spot, i) => place(spot, i).catch(() => undefined))).then(() => undefined)
}