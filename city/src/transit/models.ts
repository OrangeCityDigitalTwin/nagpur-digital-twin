/** Loads the city model files once and caches them so trains and stations can clone their parts. */
import type { Object3D } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const loader = new GLTFLoader()
const pending = new Map<string, Promise<Object3D>>()
const resolved = new Map<string, Object3D>()

function urlFor(name: string): string {
  // Relative to the site the page is served from, never a hardcoded address.
  return `${import.meta.env.BASE_URL}models/${name}.glb`
}

/** The cached model root, once loaded. */
export function model(name: string): Object3D | undefined {
  return resolved.get(name)
}

/** Starts loading a model; repeated calls share one request. */
export function loadModel(name: string): Promise<Object3D> {
  let p = pending.get(name)
  if (p === undefined) {
    p = loader.loadAsync(urlFor(name)).then(gltf => {
      resolved.set(name, gltf.scene)
      return gltf.scene
    })
    pending.set(name, p)
  }
  return p
}

/** Loads every model the transit scene needs. */
export function loadModels(names: string[]): Promise<void> {
  return Promise.all(names.map(name => loadModel(name).then(() => undefined))).then(() => undefined)
}