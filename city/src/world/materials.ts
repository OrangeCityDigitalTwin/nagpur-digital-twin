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
  float mx = smoothstep(0.20, 0.28, f.x) * (1.0 - smoothstep(0.72, 0.80, f.x));
  float my = smoothstep(0.24, 0.32, f.y) * (1.0 - smoothstep(0.76, 0.84, f.y));
  float pane = mx * my;
  // Light cream frame around each pane.
  float ox = smoothstep(0.13, 0.19, f.x) * (1.0 - smoothstep(0.81, 0.87, f.x));
  float oy = smoothstep(0.17, 0.23, f.y) * (1.0 - smoothstep(0.83, 0.89, f.y));
  float frame = clamp(ox * oy - pane, 0.0, 1.0);
  // Pale sill band just under each pane.
  float sx = smoothstep(0.11, 0.16, f.x) * (1.0 - smoothstep(0.84, 0.89, f.x));
  float sy = smoothstep(0.15, 0.19, f.y) * (1.0 - smoothstep(0.22, 0.25, f.y));
  float sill = sx * sy * (1.0 - frame);
  vec2 fw = max(fwidth(vWin), vec2(1e-4));
  float px = min(cell.x / fw.x, cell.y / fw.y);
  float fade = smoothstep(0.5, 2.4, px);
  float m = pane * fade;
  float fm = frame * fade;
  float sm = sill * fade;
  float r = wHash(id + vSeed * 31.7);
  float r2 = wHash(id * 1.7 + vSeed * 7.3);
  float lit = step(0.55, r) * (0.35 + 0.5 * r2);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.90, 0.84), fm * 0.6);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.94, 0.89), sm * 0.55);
  // Glass: pale sky colour by day (brighter toward the top, per-window variation),
  // dim blue at night so the warm lit windows still read.
  float skyGrad = mix(0.68, 1.0, f.y);
  vec3 dayGlass = vec3(0.55, 0.68, 0.82) * skyGrad * (0.90 + 0.18 * r);
  vec3 nightGlass = vec3(0.12, 0.15, 0.19);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(nightGlass, dayGlass, 1.0 - uNight), m * 0.88);
  // Diagonal sky reflection streak on the glass.
  float hl = smoothstep(0.30, 0.38, f.x + 0.45 * f.y) * (1.0 - smoothstep(0.46, 0.54, f.x + 0.45 * f.y));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.92, 0.97), hl * m * (1.0 - uNight) * 0.55);
  winLit = lit * uNight * m;
}
`

const WINDOW_PATCH_FRAG_EMISSIVE = /* glsl */ `
totalEmissiveRadiance += vec3(1.0, 0.58, 0.26) * winLit * 1.15;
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

export interface RoadMaterial {
  material: THREE.MeshLambertMaterial
  setNight(n: number): void
}

/**
 * Lambert road surface: lane marks, kerbs and footpaths are near-white vertex colours,
 * and under night ambient + moonlight they glow like signs. The patch dims the bright
 * colours as night falls so the road reads dark with its marks barely there.
 */
export function makeRoadMaterial(): RoadMaterial {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  const uniforms = { uNight: { value: 0 } }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = uniforms.uNight
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
float lum = dot(diffuseColor.rgb, vec3(0.3333));
diffuseColor.rgb *= mix(1.0, 0.38, uNight * smoothstep(0.30, 0.55, lum));
`)
  }
  return {
    material,
    setNight(n: number): void { uniforms.uNight.value = Math.min(1, Math.max(0, n)) },
  }
}

/** Plain vertex-coloured Lambert surface for ground, roads and parks. */
export function flatMaterial(opts: { transparent?: boolean; opacity?: number } = {}): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({
    vertexColors: true,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  })
}

/** Ground surface with a subtle world-space noise so open ground reads as terrain, not a flat plane. */
export function makeGroundMaterial(): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGroundPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGroundPos = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
varying vec3 vGroundPos;
// Sin-free hashes: sin() of large world coordinates degenerates on some GL drivers.
float gHash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float gNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n00 = gHash2(i);
  float n10 = gHash2(i + vec2(1.0, 0.0));
  float n01 = gHash2(i + vec2(0.0, 1.0));
  float n11 = gHash2(i + vec2(1.0, 1.0));
  return mix(mix(n00, n10, f.x), mix(n01, n11, f.x), f.y);
}
`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
float n1 = gNoise2(vGroundPos.xz * 0.020);
float n2 = gNoise2(vGroundPos.xz * 0.085 + 7.31);
float n3 = gNoise2(vGroundPos.xz * 0.350 + 3.17);
float grain = (n1 - 0.5) * 0.7 + (n2 - 0.5) * 0.6 + (n3 - 0.5) * 0.25;
// Open ground reads as paved plots and courtyards, not one flat brown sheet.
float pave = smoothstep(0.42, 0.72, n1);
diffuseColor.rgb = mix(vec3(vColor), vec3(0.66, 0.64, 0.59), pave * 0.5) * (1.0 + grain * 0.55);
`)
  }
  return material
}

export interface WaterMaterial {
  material: THREE.MeshLambertMaterial
  setSky(sky: THREE.Color, night: number, time: number): void
}

/** Lambert water with a fresnel sky reflection and slow ripples, for lakes and rivers. */
export function makeWaterMaterial(): WaterMaterial {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.96 })
  const uniforms = {
    uSky: { value: new THREE.Color('#c3d9e8') },
    uNight: { value: 0 },
    uTime: { value: 0 },
  }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSky = uniforms.uSky
    shader.uniforms.uNight = uniforms.uNight
    shader.uniforms.uTime = uniforms.uTime
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWaterPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWaterPos = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSky;\nuniform float uNight;\nuniform float uTime;\nvarying vec3 vWaterPos;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
vec3 up = vec3(0.0, 1.0, 0.0);
vec3 viewDir = normalize(cameraPosition - vWaterPos);
float ripple = sin(vWaterPos.x * 0.21 + uTime * 0.9) * sin(vWaterPos.z * 0.27 - uTime * 0.7) * 0.5 + 0.5;
float ripple2 = sin(vWaterPos.x * 0.47 - uTime * 1.3) * sin(vWaterPos.z * 0.39 + uTime * 0.8) * 0.5 + 0.5;
float fres = pow(1.0 - max(dot(viewDir, up), 0.0), 3.0);
vec3 skyCol = uSky * (0.85 + 0.45 * fres);
skyCol *= 1.0 - uNight * 0.72;
float reflect = (0.35 + 0.55 * fres) * (0.85 + 0.3 * ripple + 0.15 * ripple2);
diffuseColor.rgb = mix(diffuseColor.rgb, skyCol, clamp(reflect, 0.0, 0.9));
`)
  }
  return {
    material,
    setSky(sky: THREE.Color, night: number, time: number): void {
      uniforms.uSky.value.copy(sky)
      uniforms.uNight.value = night
      uniforms.uTime.value = time
    },
  }
}