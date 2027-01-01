/** Tidy name labels for landmarks, areas, main roads and lakes.
 *  Labels stay small, fade with distance and never cover each other:
 *  nearer labels win, overlapping ones stay hidden (the same idea as the station signs). */
import { CanvasTexture, Group, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three'
import type { PerspectiveCamera, Scene } from 'three'

export interface LabelItem {
  name: string
  x: number
  z: number
  y: number
  kind: 'landmark' | 'area' | 'road' | 'lake'
}

interface LabelHost {
  scene: Scene
  camera: PerspectiveCamera
  onFrame(fn: (dt: number, now: number) => void): () => void
}

const STYLE: Record<LabelItem['kind'], { bg: string; fg: string; font: string }> = {
  landmark: { bg: '#7a2e0b', fg: '#fff6ec', font: '700 46px "Noto Sans", system-ui, sans-serif' },
  area: { bg: '#8a5a2e', fg: '#fff4e4', font: '700 40px "Noto Sans", system-ui, sans-serif' },
  road: { bg: '#4a5560', fg: '#f2f6fa', font: '600 38px "Noto Sans", system-ui, sans-serif' },
  lake: { bg: '#155e75', fg: '#eefaff', font: '600 38px "Noto Sans", system-ui, sans-serif' },
}

function labelSprite(name: string, kind: LabelItem['kind']): Sprite {
  const style = STYLE[kind]
  const c = document.createElement('canvas')
  const g = c.getContext('2d')!
  g.font = style.font
  const w = g.measureText(name).width
  c.width = Math.ceil(w) + 56
  c.height = 76
  g.fillStyle = style.bg
  g.beginPath()
  g.roundRect(0, 6, c.width, c.height - 12, 22)
  g.fill()
  g.fillStyle = style.fg
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(name, c.width / 2, c.height / 2 + 2)
  const map = new CanvasTexture(c)
  map.colorSpace = SRGBColorSpace
  const sp = new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false, depthTest: false, fog: false, toneMapped: false }))
  sp.userData.size = [c.width / 150, c.height / 150]
  sp.raycast = () => undefined
  return sp
}

/** Adds the labels; returns show/hide and remove, like the station signs. */
export function placeLabels(host: LabelHost, items: LabelItem[]): { show(on: boolean): void; remove(): void } {
  const group = new Group()
  for (const it of items) {
    const sp = labelSprite(it.name, it.kind)
    sp.position.set(it.x, it.y, it.z)
    group.add(sp)
  }
  host.scene.add(group)
  const at = new Vector3()
  const entries = (group.children as Sprite[]).map((sp, i) => ({ sp, item: items[i], d: 0 }))
  const off = host.onFrame(() => {
    const cam = host.camera
    for (const e of entries) e.d = cam.position.distanceTo(e.sp.position)
    entries.sort((a, b) => a.d - b.d)
    const taken: { x: number; y: number }[] = []
    let shown = 0
    for (const e of entries) {
      // far away labels stay hidden; only the nearest 40 are considered
      const range = e.item.kind === 'area' ? 5200 : 3600
      if (e.d > range || shown >= 40) { e.sp.visible = false; continue }
      at.copy(e.sp.position).project(cam)
      if (at.z >= 1 || at.x < -1.1 || at.x > 1.1 || at.y < -1.1 || at.y > 1.1) { e.sp.visible = false; continue }
      // A pill that would hang over the screen edge is hidden instead of clipped.
      const tanHalf = Math.tan((cam.fov * Math.PI) / 360)
      const ndcHalfX = e.sp.scale.x / 2 / Math.max(1, e.d * tanHalf * cam.aspect)
      const ndcHalfY = e.sp.scale.y / 2 / Math.max(1, e.d * tanHalf)
      if (at.x - ndcHalfX < -0.98 || at.x + ndcHalfX > 0.98 || at.y - ndcHalfY < -0.96 || at.y + ndcHalfY > 0.94) { e.sp.visible = false; continue }
      const wide = 0.5 / Math.max(0.5, cam.aspect)
      if (taken.some((t) => Math.abs(t.x - at.x) < wide * 0.9 && Math.abs(t.y - at.y) < 0.075)) { e.sp.visible = false; continue }
      taken.push({ x: at.x, y: at.y })
      shown++
      e.sp.visible = true
      const h = Math.min(46, Math.max(7, e.d * 0.030))   // about the same size on the screen
      e.sp.scale.set(e.sp.userData.size[0] * h, e.sp.userData.size[1] * h, 1)
      const fade = e.d > range * 0.7 ? 1 - (e.d - range * 0.7) / (range * 0.3) : 1
      e.sp.material.opacity = Math.max(0, Math.min(1, fade))
    }
  })
  return {
    show: (on) => { group.visible = on },
    remove: () => {
      off(); host.scene.remove(group)
      for (const sp of group.children as Sprite[]) { sp.material.map?.dispose(); sp.material.dispose() }
    },
  }
}