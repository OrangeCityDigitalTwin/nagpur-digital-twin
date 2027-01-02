/**
 * The train sweep: every train the scene shows must come from a run of the
 * timetable's activeRuns(), and the car meshes must hold exactly the instances those
 * runs place — two cars per run for the head car, one for the middle. A parked or
 * invented train (the round that once parked one at Sitabuldi) would break both
 * checks: an extra id in the shown list, or instances no run accounts for.
 */
// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest'
import * as THREE from 'three'
import type { World } from '../contract'
import { buildGtfsTimetable } from './gtfs'
import { createTransitScene, type TransitScene } from './scene'
import { activeRuns, positionAt, type MetroData } from './timetable'

/** jsdom has no canvas implementation: a drawing stub keeps the atlas code running. */
function stub2d(): CanvasRenderingContext2D {
  const ctx = {
    font: '10px sans-serif',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    textAlign: 'start',
    textBaseline: 'alphabetic',
    fillRect: () => undefined,
    fill: () => undefined,
    fillText: () => undefined,
    stroke: () => undefined,
    beginPath: () => undefined,
    moveTo: () => undefined,
    arcTo: () => undefined,
    closePath: () => undefined,
    save: () => undefined,
    restore: () => undefined,
    clip: () => undefined,
    measureText: (text: string) => {
      const px = parseFloat(/(\d+(?:\.\d+)?)px/.exec(ctx.font)?.[1] ?? '10')
      return { width: text.length * px * 0.62 }
    },
  }
  return ctx as unknown as CanvasRenderingContext2D
}

beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = ((type: string) =>
    type === '2d' ? stub2d() : null) as unknown as typeof HTMLCanvasElement.prototype.getContext
  // Nothing loads over the network in the test: the road file and the models stay absent.
  globalThis.fetch = (async () => ({ ok: false, status: 404 })) as unknown as typeof fetch
  world = stubWorld()
  scene = createTransitScene(world, metro, timetable)
})

const metroFiles = import.meta.glob<{ default: MetroData }>('../../public/data/metro.json', { eager: true })
const metro = metroFiles['../../public/data/metro.json'].default
const timetable = buildGtfsTimetable(metro)

function stubWorld(): World {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 8000)
  camera.position.set(0, 60, 120)
  const dom = document.createElement('canvas')
  Object.defineProperty(dom, 'clientWidth', { value: 1360 })
  Object.defineProperty(dom, 'clientHeight', { value: 860 })
  const world = {
    scene,
    camera,
    renderer: { domElement: dom, capabilities: { getMaxAnisotropy: () => 16 } },
    clock: { now: () => 0, set: (ms: number) => undefined, speed: 1, live: () => undefined },
    addPicker: () => undefined,
    heightAt: () => 0,
    onFrame: () => () => undefined,
  }
  return world as unknown as World
}

const TIMES = [
  ['06:00', 6 * 3600],
  ['07:25', 7 * 3600 + 25 * 60],
  ['12:00', 12 * 3600],
  ['17:40', 17 * 3600 + 40 * 60],
  ['21:50', 21 * 3600 + 50 * 60],
  ['22:30', 22 * 3600 + 30 * 60],
  ['03:00', 3 * 3600],
] as const

let world!: World
let scene!: TransitScene

describe('the trains shown are exactly the runs of the timetable', () => {
  for (const [label, seconds] of TIMES) {
    it(`at ${label} every shown train belongs to a run of activeRuns()`, () => {
      const nowMs = seconds * 1000
      scene.update(nowMs)
      const runs = activeRuns(timetable, nowMs).filter(r => positionAt(timetable, r, nowMs).status !== 'none')
      const shown = scene.trains()
      expect(shown.map(s => s.id).slice().sort()).toEqual(runs.map(r => r.id).slice().sort())
      // The instance sweep: no car may exist that no run places there.
      const perLine = new Map<string, number>()
      for (const r of runs) perLine.set(r.lineId, (perLine.get(r.lineId) ?? 0) + 1)
      for (const line of timetable.lines) {
        const n = perLine.get(line.id) ?? 0
        const head = world.scene.children.find(o => o.name === `train-head-${line.id}`) as THREE.InstancedMesh | undefined
        const mid = world.scene.children.find(o => o.name === `train-mid-${line.id}`) as THREE.InstancedMesh | undefined
        expect(head?.count).toBe(2 * n)
        expect(mid?.count).toBe(n)
      }
    })
  }
})