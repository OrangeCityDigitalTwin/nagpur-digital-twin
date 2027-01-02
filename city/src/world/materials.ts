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
varying float vKind;
float wHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`

const WINDOW_PATCH_FRAG_COLOR = /* glsl */ `
float winLit = 0.0;
if (vWall > 0.5) {
  // Window rhythm per building kind: shops get wide glass bands, civic halls and
  // stations get tall windows, industrial keeps small high windows only.
  vec2 cell = vec2(2.6, 3.0);
  float yMin = 2.2;
  if (vKind > 1.5 && vKind < 2.5) cell = vec2(5.0, 3.4);
  else if ((vKind > 2.5 && vKind < 3.5) || (vKind > 5.5 && vKind < 6.5)) { cell = vec2(3.2, 4.2); yMin = 3.2; }
  else if (vKind > 3.5 && vKind < 4.5) { cell = vec2(1.8, 2.2); yMin = 4.0; }
  else if (vKind > 4.5 && vKind < 5.5) cell = vec2(2.8, 3.6);
  // Per-building rhythm: some facades read as horizontal glass ribbons, others as vertical
  // ribbons or punched square windows, so two blocks never share one identical grid.
  float rr = wHash(vec2(vSeed * 9.1, 3.7));
  vec2 cellR = cell;
  if (vKind < 3.5 || (vKind > 4.5 && vKind < 5.5)) {
    if (rr > 0.62) cellR = vec2(cell.x * 2.1, cell.y * 0.85);
    else if (rr > 0.45) cellR = vec2(cell.x * 0.6, cell.y * 1.35);
    else if (rr < 0.25) cellR = vec2(cell.x * 0.82, cell.y * 1.15);
  }
  // The ground floors of shops and civic halls read as wide glass ribbons
  // (storefronts) while the floors above stay punched, so the facade changes
  // with height instead of one identical grid from street to roof.
  if ((vKind > 1.5 && vKind < 3.5) && vWin.y < 4.6) cellR = vec2(cellR.x * 1.7, cellR.y * 1.2);
  if (vWin.y > yMin) {
    vec2 g = vWin / cellR;
    vec2 id = floor(g);
    vec2 f = fract(g);
    float mx = smoothstep(0.20, 0.28, f.x) * (1.0 - smoothstep(0.72, 0.80, f.x));
    if (vKind > 1.5 && vKind < 2.5) mx = smoothstep(0.06, 0.10, f.x) * (1.0 - smoothstep(0.90, 0.94, f.x));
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
    float px = min(cellR.x / fw.x, cellR.y / fw.y);
    // Strong distance fade: far windows collapse into the wall instead of turning
    // into a salt-and-pepper grid of dots.
    float fade = smoothstep(1.5, 4.0, px);
    // Thin features (frames, sills, shutters, highlight streaks, per-floor tone and the
    // per-window brightness jitter) are one pixel wide and alias into black-and-white
    // dots long before the panes themselves do — they fade out earlier.
    float fine = smoothstep(3.0, 8.0, px);
    float m = pane * fade;
    float fm = frame * fade * fine;
    float sm = sill * fade * fine;
    // Night lighting per floor band, not per window: whole floors glow together.
    // The per-window jitter only applies while a window is at least a few pixels wide,
    // so distant facades never sparkle like noise at night.
    float r = wHash(vec2(id.y * 3.7, vSeed * 21.3));
    float rWin = wHash(id * 1.7 + vSeed * 7.3);
    float r2 = mix(0.5, rWin, fine);
    // Whole floors glow together at a distance (no sparkle), but up close individual
    // windows switch on and off, so night facades never read as one striped board.
    float perWin = mix(step(0.5, r), step(0.38 + 0.34 * r, rWin), fine);
    float lit = perWin * (0.35 + 0.5 * r2);
    // Per-building frame tint: warm cream to cool grey, so neighbouring blocks
    // differ in their window frames too.
    vec3 frameTint = mix(vec3(0.93, 0.90, 0.84), vec3(0.80, 0.77, 0.70), wHash(vec2(vSeed * 5.3, 9.1)));
    diffuseColor.rgb = mix(diffuseColor.rgb, frameTint, fm * 0.6);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.94, 0.89), sm * 0.55);
    // Glass: pale sky colour by day (brighter toward the top, per-window variation),
    // dim blue at night so the warm lit windows still read.
    float skyGrad = mix(0.68, 1.0, f.y);
    // Per-building glass tint: cool blue, neutral silver or warm amber, so whole
    // blocks differ from each other in daylight instead of one blue grid.
    vec3 glassTint = rr > 0.66 ? vec3(0.52, 0.63, 0.76) : (rr > 0.33 ? vec3(0.62, 0.68, 0.70) : vec3(0.70, 0.66, 0.56));
    vec3 dayGlass = glassTint * skyGrad * (0.92 + 0.14 * r2);
    vec3 nightGlass = vec3(0.12, 0.15, 0.19);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(nightGlass, dayGlass, 1.0 - uNight), m * 0.88);
    // Diagonal sky reflection streak on the glass.
    float hl = smoothstep(0.30, 0.38, f.x + 0.45 * f.y) * (1.0 - smoothstep(0.46, 0.54, f.x + 0.45 * f.y));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.92, 0.97), hl * m * (1.0 - uNight) * 0.55 * fine);
    // Per-floor tone: each floor row sits slightly darker or lighter, so tall
    // facades read as stacked floors instead of one flat wall. Fades with distance so
    // sub-pixel floor rows never stripe the wall.
    float bandTone = wHash(vec2(id.y * 2.9 + vSeed * 11.7, 4.3));
    diffuseColor.rgb *= 0.96 + 0.08 * bandTone * fine;
    // Office blocks: every few rows get a warm accent spandrel band, so whole
    // buildings differ in colour, not only in window tint.
    if (vKind > 1.5 && vKind < 2.5) {
      float accent = step(0.80, wHash(vec2(id.y * 5.1 + vSeed * 3.1, 6.7)));
      float band = (1.0 - smoothstep(0.015, 0.05, abs(f.y - 0.10))) * (1.0 - pane - frame);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.48, 0.30), clamp(band, 0.0, 1.0) * accent * fade * fine * 0.55);
    }
    // Street level of homes: coloured shutters flank the window.
    if (vKind < 1.5 && vWin.y < 3.4) {
      float sh = wHash(vec2(id.x * 3.1, vSeed * 5.7));
      vec3 shutter = sh < 0.33 ? vec3(0.62, 0.32, 0.24) : (sh < 0.66 ? vec3(0.24, 0.45, 0.52) : vec3(0.78, 0.62, 0.26));
      float side = smoothstep(0.04, 0.10, f.x) * (1.0 - smoothstep(0.15, 0.19, f.x))
               + smoothstep(0.81, 0.85, f.x) * (1.0 - smoothstep(0.90, 0.96, f.x));
      diffuseColor.rgb = mix(diffuseColor.rgb, shutter, clamp(side, 0.0, 1.0) * fade * fine * 0.85);
    }
    winLit = lit * uNight * m;
  }
}
`

const WINDOW_PATCH_FRAG_EMISSIVE = /* glsl */ `
totalEmissiveRadiance += vec3(1.0, 0.58, 0.26) * winLit * 0.85;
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
attribute float aKind;
varying vec2 vWin;
varying float vSeed;
varying float vWall;
varying float vKind;`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
vWin = aWin;
vSeed = aSeed;
vWall = aWall;
vKind = aKind;`)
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
diffuseColor.rgb *= mix(1.0, 0.22, uNight * smoothstep(0.30, 0.55, lum));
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

export interface GroundMaterial {
  material: THREE.MeshLambertMaterial
  setNight(n: number): void
}

/** Ground surface with a subtle world-space noise so open ground reads as terrain, not a flat plane. */
export function makeGroundMaterial(): GroundMaterial {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  const uniforms = { uNight: { value: 0 } }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = uniforms.uNight
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGroundPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGroundPos = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
varying vec3 vGroundPos;
uniform float uNight;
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
// Large soft patches give the plaza tonal variation, so a big paved area is not one flat grey sheet.
float paver = gNoise2(vGroundPos.xz * 0.0045 + 11.7);
vec3 paveTint = mix(vec3(0.76, 0.73, 0.66), vec3(0.66, 0.62, 0.56), paver);
diffuseColor.rgb = mix(vec3(vColor), paveTint, pave * 0.5) * (1.0 + grain * 0.55) * (0.96 + paver * 0.08);
// Faint paving joints so big open plazas read as laid stone, not bare dirt.
vec2 gp = vGroundPos.xz / 7.0;
vec2 gd = abs(fract(gp + 0.5) - 0.5);
float joint = 1.0 - smoothstep(0.015, 0.05, min(gd.x, gd.y));
float jfade = 1.0 - smoothstep(150.0, 500.0, length(vGroundPos - cameraPosition));
diffuseColor.rgb *= 1.0 - joint * pave * 0.14 * jfade;
// Distant city fabric: beyond the loaded tile ring the ground used to read as bare
// tan desert. Here it becomes a grid of city blocks — per-cell tone, occasional
// park-green cells, and street lines along the cell borders — fading in with
// camera distance so nearby ground never shows the pattern.
float dcam = length(vGroundPos.xz - cameraPosition.xz);
float fabric = smoothstep(2200.0, 3400.0, dcam);
if (fabric > 0.001) {
  vec2 fc = vGroundPos.xz / 92.0;
  vec2 cellId = floor(fc);
  float cellR = gHash2(cellId * 1.7 + 5.3);
  float cellR2 = gHash2(cellId * 3.9 + 17.7);
  vec3 blockTint = mix(vec3(0.74, 0.69, 0.60), vec3(0.60, 0.57, 0.52), cellR);
  vec3 parkTint = mix(vec3(0.30, 0.42, 0.24), vec3(0.24, 0.34, 0.20), cellR2);
  blockTint = mix(blockTint, parkTint, step(0.88, cellR2));
  float cellNoise = gNoise2(vGroundPos.xz * 0.02 + 4.2);
  blockTint *= 0.94 + 0.12 * cellNoise;
  vec2 gc = abs(fract(fc + 0.5) - 0.5) * 92.0;
  float street = 1.0 - smoothstep(2.5, 6.0, min(gc.x, gc.y));
  blockTint = mix(blockTint, blockTint * 0.68, street);
  // Night: the distant blocks carry a faint warm streetlight glow, so the unloaded
  // ring reads as a sleeping city instead of a black void.
  blockTint *= 1.0 + uNight * vec3(0.5, 0.34, 0.16) * cellR;
  diffuseColor.rgb = mix(diffuseColor.rgb, blockTint * (1.0 + grain * 0.3), fabric);
}
`)
  }
  return {
    material,
    setNight(n: number): void { uniforms.uNight.value = Math.min(1, Math.max(0, n)) },
  }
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