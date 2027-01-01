/** Materials: buildings with the window shader patch, plus plain vertex-coloured surfaces. */
import * as THREE from 'three'

export interface WindowMaterial {
  material: THREE.MeshLambertMaterial
  setNight(v: number): void
}

const WINDOW_PATCH_FRAG_COMMON = /* glsl */ `
uniform float uNight;
varying vec2 vWin;
varying float vSeed;
varying float vWall;
float wHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`

const WINDOW_PATCH_FRAG_COLOR = /* glsl */ `
float winLit = 0.0;
if (vWall > 0.5 && vWin.y > 2.2) {
  vec2 cell = vec2(2.6, 3.0);
  vec2 g = vWin / cell;
  vec2 id = floor(g);
  vec2 f = fract(g);
  float mx = smoothstep(0.18, 0.30, f.x) * (1.0 - smoothstep(0.70, 0.82, f.x));
  float my = smoothstep(0.22, 0.34, f.y) * (1.0 - smoothstep(0.72, 0.84, f.y));
  float mask = mx * my;
  vec2 fw = max(fwidth(vWin), vec2(1e-4));
  float px = min(cell.x / fw.x, cell.y / fw.y);
  float fade = smoothstep(1.5, 5.0, px);
  float m = mix(0.30, mask, fade);
  float r = wHash(id + vSeed * 31.7);
  float r2 = wHash(id * 1.7 + vSeed * 7.3);
  float lit = step(0.62, r) * (0.45 + 0.75 * r2);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.16, 0.20), m * 0.75);
  winLit = lit * uNight * m;
}
`

const WINDOW_PATCH_FRAG_EMISSIVE = /* glsl */ `
totalEmissiveRadiance += vec3(1.0, 0.62, 0.32) * winLit * 1.2;
`

/** Lambert material whose walls carry a window grid, dark glass by day and warm lit glass by night. */
export function makeBuildingMaterial(): WindowMaterial {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  const uniforms = { uNight: { value: 0 } }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = uniforms.uNight
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
attribute vec2 aWin;
attribute float aSeed;
attribute float aWall;
varying vec2 vWin;
varying float vSeed;
varying float vWall;`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
vWin = aWin;
vSeed = aSeed;
vWall = aWall;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + WINDOW_PATCH_FRAG_COMMON)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + WINDOW_PATCH_FRAG_COLOR)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + WINDOW_PATCH_FRAG_EMISSIVE)
  }
  return {
    material,
    setNight(v: number) { uniforms.uNight.value = v },
  }
}

/** Plain vertex-coloured Lambert surface for ground, roads, water, parks and trees. */
export function flatMaterial(opts: { transparent?: boolean; opacity?: number } = {}): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({
    vertexColors: true,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  })
}