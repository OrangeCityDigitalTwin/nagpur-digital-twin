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

function loadOnce(name: string, attempt: number): Promise<Object3D> {
  return loader.loadAsync(urlFor(name)).then(
    (gltf) => {
      resolved.set(name, gltf.scene)
      return gltf.scene
    },
    (err: unknown) => {
      if (attempt < 1) {
        // One more try after a short pause, then the model is left out.
        return new Promise((res) => setTimeout(res, 200)).then(() => loadOnce(name, attempt + 1))
      }
      throw err
    },
  )
}

/**
 * Starts loading a model; repeated calls share one request. Tries twice, then rejects —
 * callers that must never see an error use tryLoadModel below.
 */
export function loadModel(name: string): Promise<Object3D> {
  let p = pending.get(name)
  if (p === undefined) {
    p = loadOnce(name, 0).catch((err: unknown) => {
      // Forget the failure so a later call can try again; the caller shows the note.
      pending.delete(name)
      throw err
    })
    pending.set(name, p)
  }
  return p
}

/** loadModel where a failure resolves to undefined: the file is simply left out. */
export function tryLoadModel(name: string): Promise<Object3D | undefined> {
  return loadModel(name).catch(() => undefined)
}

/** Loads every model the transit scene needs; a model that fails is left out, never fatal. */
export function loadModels(names: string[]): Promise<void> {
  return Promise.all(names.map(name => tryLoadModel(name))).then(() => undefined)
}