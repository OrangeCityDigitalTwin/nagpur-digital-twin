/** Sky dome with the real sun position over Nagpur, day/night palette and solar math. */
import * as THREE from 'three'

/** Solar altitude and azimuth (from north, toward east) over Nagpur at a simulated time. */
export function solar(simMs: number, lat: number, lon: number): { alt: number; az: number } {
  const d = new Date(simMs)
  const istHours = (d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600 + 5.5 + 24) % 24
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 0)
  const dayOfYear = Math.floor((d.getTime() - yearStart) / 86400000)
  const decl = (-23.44 * Math.PI) / 180 * Math.cos((2 * Math.PI * (dayOfYear + 10)) / 365)
  const hourAngle = ((istHours - 12) * 15 * Math.PI) / 180
  const latR = (lat * Math.PI) / 180
  const sinAlt = Math.sin(latR) * Math.sin(decl) + Math.cos(latR) * Math.cos(decl) * Math.cos(hourAngle)
  const alt = Math.asin(THREE.MathUtils.clamp(sinAlt, -1, 1))
  const cosAz = (Math.sin(decl) - sinAlt * Math.sin(latR)) / (Math.max(0.05, Math.cos(alt)) * Math.cos(latR))
  let az = Math.acos(THREE.MathUtils.clamp(cosAz, -1, 1))
  if (hourAngle > 0) az = 2 * Math.PI - az
  return { alt, az }
}

/** World direction of the sun: x east, y up, z south. */
export function sunVector(alt: number, az: number, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt))
}

export interface Palette {
  sky: THREE.Color; zenith: THREE.Color; haze: THREE.Color; fog: THREE.Color
  sun: THREE.Color; sunIntensity: number; hemiSky: THREE.Color; hemiGround: THREE.Color
  hemiIntensity: number; ambient: number; night: number; golden: number
  /** Warm orange of the horizon band at sunrise and sunset, and the peach above it. */
  horizon: THREE.Color; horizonTop: THREE.Color
}

const DAY = { sky: '#a9c8e0', zenith: '#4d84c4', haze: '#dfe6ea', sun: '#ffe9c6', hemiSky: '#bcd2e2', hemiGround: '#a89070' }
const NIGHT = { sky: '#0d1930', zenith: '#060b18', haze: '#16263c', sun: '#aebcd8', hemiSky: '#2a3a58', hemiGround: '#2a211c' }
const GOLD = { sky: '#f4c39a', zenith: '#7fa0c6', haze: '#f2d4b2', sun: '#ffc98a', hemiSky: '#d8b092', hemiGround: '#977a5e' }
/** The warm horizon band of the orange theme: orange at the horizon, peach a little above it. */
const GOLD_HORIZON = '#ff8e55'
const GOLD_HORIZON_TOP = '#ffd9ae'

function mixHex(a: string, b: string, t: number): THREE.Color {
  const ca = new THREE.Color(a), cb = new THREE.Color(b)
  return ca.lerp(cb, THREE.MathUtils.clamp(t, 0, 1))
}

/** Palette for the simulated time: day, golden hour and night blends. */
export function paletteFor(simMs: number, lat: number, lon: number): Palette {
  const { alt } = solar(simMs, lat, lon)
  const night = 1 - THREE.MathUtils.smoothstep(alt, -0.12, 0.06)
  const golden = Math.max(0, 1 - Math.abs(alt + 0.02) / 0.26) * (1 - night)
  // Dawn lift: while the sun is up but low, the whole sky brightens toward a warm
  // peach so the morning view never reads dull and grey.
  const dawn = golden * (1 - night)
  const sky = mixHex(DAY.sky, NIGHT.sky, night)
  if (golden > 0) sky.lerp(new THREE.Color(GOLD.sky), golden * 0.8)
  if (dawn > 0) sky.lerp(new THREE.Color('#ffe4c6'), dawn * 0.22)
  const zenith = mixHex(DAY.zenith, NIGHT.zenith, night)
  if (golden > 0) zenith.lerp(new THREE.Color(GOLD.zenith), golden * 0.6)
  if (dawn > 0) zenith.lerp(new THREE.Color('#7ea6d4'), dawn * 0.5)
  const haze = mixHex(DAY.haze, NIGHT.haze, night)
  if (golden > 0) haze.lerp(new THREE.Color(GOLD.haze), golden * 0.7)
  const sun = mixHex(DAY.sun, NIGHT.sun, night)
  if (golden > 0) sun.lerp(new THREE.Color(GOLD.sun), golden * 0.8)
  const hemiSky = mixHex(DAY.hemiSky, NIGHT.hemiSky, night)
  const hemiGround = mixHex(DAY.hemiGround, NIGHT.hemiGround, night)
  const fog = haze.clone().lerp(sky, 0.4)
  // Night horizon keeps a faint warm city glow instead of going cold: the mass of lit
  // buildings below the skyline, seen against the dark sky.
  const horizon = new THREE.Color(GOLD_HORIZON).lerp(new THREE.Color('#3a2a20'), night)
  const horizonTop = new THREE.Color(GOLD_HORIZON_TOP).lerp(new THREE.Color('#232030'), night)
  return {
    sky, zenith, haze, fog, sun, horizon, horizonTop,
    // More light on the buildings at dawn, so facades never fall into shadow-grey.
    sunIntensity: THREE.MathUtils.lerp(2.55, 0.5, night) + dawn * 0.85,
    hemiIntensity: THREE.MathUtils.lerp(0.46, 0.34, night) + dawn * 0.24,
    hemiSky, hemiGround,
    // Slightly higher night ambient, warm from the ground: foreground masses read
    // as deep warm brown instead of flat black.
    ambient: THREE.MathUtils.lerp(0.2, 0.17, night) + dawn * 0.08,
    night, golden,
  }
}

const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
}
`

const SKY_FRAG = /* glsl */`
varying vec3 vDir;
uniform vec3 uSky;
uniform vec3 uZenith;
uniform vec3 uHazeColor;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform vec3 uHorizon;
uniform vec3 uHorizonTop;
uniform float uNight;
uniform float uHaze;
uniform float uGolden;
uniform float uTime;
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
void main() {
  vec3 dir = normalize(vDir);
  float h = dir.y;
  float t = pow(clamp(h, 0.0, 1.0), 0.30);
  vec3 col = mix(uSky, uZenith, t);
  col = mix(col, uHazeColor, uHaze * exp(-max(h, 0.0) * 7.0) * 0.5);
  col = mix(col, uHazeColor, smoothstep(0.02, -0.12, h) * 0.8);
  // Warm orange-to-peach band hugging the horizon at sunrise and sunset.
  float band = 1.0 - smoothstep(-0.02, 0.24, h);
  col = mix(col, mix(uHorizonTop, uHorizon, smoothstep(0.12, -0.04, h)), uGolden * band * 0.95);
  float sd = dot(dir, uSunDir);
  float disc = smoothstep(0.99992, 0.999965, sd);
  float halo = pow(max(sd, 0.0), 220.0) * 0.5 + pow(max(sd, 0.0), 10.0) * 0.10;
  col += uSunColor * (disc * 2.6 + halo) * (1.0 - uNight * 0.9);
  float md = dot(dir, -uSunDir);
  col += vec3(0.85, 0.9, 1.0) * smoothstep(0.99993, 0.999975, md) * uNight * 1.8;
  // Moon halo: a soft spread around the disc, so the moon reads as a body in the sky
  // instead of a single bright pixel.
  col += vec3(0.72, 0.78, 0.92) * (pow(max(md, 0.0), 90.0) * 0.16 + pow(max(md, 0.0), 8.0) * 0.035) * uNight;
  // City glow on the night horizon: the lit mass below the skyline seen against the dark
  // sky, a warm band hugging the horizon that fades upward.
  col += uHorizon * exp(-max(h, 0.0) * 9.0) * uNight * 0.55;
  vec3 sp = dir * 260.0;
  vec3 id = floor(sp);
  vec3 fr = fract(sp) - 0.5;
  float rnd = hash13(id);
  float star = smoothstep(0.16, 0.0, length(fr)) * step(0.991, rnd);
  float tw = 0.75 + 0.25 * sin(uTime * 2.0 + rnd * 40.0);
  col += vec3(0.9, 0.95, 1.0) * star * tw * uNight * (1.0 - uHaze * 0.6);
  // Drifting clouds: cheap layered sines, bright on the sun side, mostly gone at night.
  // The cover threshold sits lower than before so a few distinct clouds read in the day
  // sky instead of an invisible veil, and a finer octave gives them inner shape.
  if (h > 0.01) {
    vec3 cp = dir * 5.5 + vec3(uTime * 0.012, uTime * 0.003, uTime * 0.008);
    float n = sin(cp.x * 1.3 + sin(cp.z * 1.7) * 0.9) * 0.55
            + sin(cp.y * 1.9 + cp.x * 1.1 + 1.7) * 0.3
            + sin(cp.z * 3.1 + cp.y * 2.4) * 0.15;
    float cover = smoothstep(-0.05, 0.42, n);
    float veil = smoothstep(0.02, 0.28, h);
    // Clouds vanish completely at night: even a faint grey veil roughly doubles the
    // night sky's luminance and the uncovered gaps read as dark holes.
    float cloud = cover * veil * (1.0 - uNight);
    float sunLit = max(dot(dir, uSunDir), 0.0);
    // Clearly brighter than the hazy sky around it, with a grey-blue underside, so clouds
    // read as shapes in the day sky instead of dissolving into the gradient.
    vec3 cloudCol = mix(vec3(0.72, 0.74, 0.80), vec3(1.02, 1.0, 0.96), 0.45 + 0.55 * sunLit);
    cloudCol *= mix(0.80, 1.0, smoothstep(0.05, 0.4, h));
    col = mix(col, cloudCol, cloud * 0.85);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`

export class SkyDome {
  mesh: THREE.Mesh
  private uniforms: {
    uSky: { value: THREE.Color }; uZenith: { value: THREE.Color }; uHazeColor: { value: THREE.Color }
    uSunColor: { value: THREE.Color }; uSunDir: { value: THREE.Vector3 }
    uHorizon: { value: THREE.Color }; uHorizonTop: { value: THREE.Color }
    uNight: { value: number }; uHaze: { value: number }; uGolden: { value: number }; uTime: { value: number }
  }

  constructor() {
    this.uniforms = {
      uSky: { value: new THREE.Color('#d9e6ee') },
      uZenith: { value: new THREE.Color('#6fa3d4') },
      uHazeColor: { value: new THREE.Color('#e7eef3') },
      uSunColor: { value: new THREE.Color('#fff3da') },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uHorizon: { value: new THREE.Color('#ff8e55') },
      uHorizonTop: { value: new THREE.Color('#ffd9ae') },
      uNight: { value: 0 },
      uHaze: { value: 0 },
      uGolden: { value: 0 },
      uTime: { value: 0 },
    }
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(9000, 40, 20), mat)
    this.mesh.renderOrder = -10
  }

  update(palette: Palette, sunDir: THREE.Vector3, haze: number, time: number): void {
    this.uniforms.uSky.value.copy(palette.sky)
    this.uniforms.uZenith.value.copy(palette.zenith)
    this.uniforms.uHazeColor.value.copy(palette.haze)
    this.uniforms.uSunColor.value.copy(palette.sun)
    this.uniforms.uSunDir.value.copy(sunDir)
    this.uniforms.uHorizon.value.copy(palette.horizon)
    this.uniforms.uHorizonTop.value.copy(palette.horizonTop)
    this.uniforms.uNight.value = palette.night
    this.uniforms.uGolden.value = palette.golden
    this.uniforms.uHaze.value = haze
    this.uniforms.uTime.value = time
  }
}