/** Sky dome with the real sun position over Nagpur, day/night palette and solar math. */
import * as THREE from 'three'
import { mulberry } from './builders'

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
}

const DAY = { sky: '#c3d9e8', zenith: '#6fa3d4', haze: '#d9e6ee', sun: '#fff3da', hemiSky: '#b9d2e6', hemiGround: '#8d927c' }
const NIGHT = { sky: '#0d1930', zenith: '#060b18', haze: '#16263c', sun: '#aebcd8', hemiSky: '#2a3a58', hemiGround: '#1a2028' }
const GOLD = { sky: '#f2c9a4', zenith: '#87a7cc', haze: '#f0d9c4', sun: '#ffd39a', hemiSky: '#d8b89a', hemiGround: '#8a7a66' }

function mixHex(a: string, b: string, t: number): THREE.Color {
  const ca = new THREE.Color(a), cb = new THREE.Color(b)
  return ca.lerp(cb, THREE.MathUtils.clamp(t, 0, 1))
}

/** Palette for the simulated time: day, golden hour and night blends. */
export function paletteFor(simMs: number, lat: number, lon: number): Palette {
  const { alt } = solar(simMs, lat, lon)
  const night = 1 - THREE.MathUtils.smoothstep(alt, -0.12, 0.06)
  const golden = Math.max(0, 1 - Math.abs(alt + 0.02) / 0.26) * (1 - night)
  const sky = mixHex(DAY.sky, NIGHT.sky, night)
  if (golden > 0) sky.lerp(new THREE.Color(GOLD.sky), golden * 0.8)
  const zenith = mixHex(DAY.zenith, NIGHT.zenith, night)
  if (golden > 0) zenith.lerp(new THREE.Color(GOLD.zenith), golden * 0.6)
  const haze = mixHex(DAY.haze, NIGHT.haze, night)
  if (golden > 0) haze.lerp(new THREE.Color(GOLD.haze), golden * 0.7)
  const sun = mixHex(DAY.sun, NIGHT.sun, night)
  if (golden > 0) sun.lerp(new THREE.Color(GOLD.sun), golden * 0.8)
  const hemiSky = mixHex(DAY.hemiSky, NIGHT.hemiSky, night)
  const hemiGround = mixHex(DAY.hemiGround, NIGHT.hemiGround, night)
  const fog = haze.clone().lerp(sky, 0.4)
  return {
    sky, zenith, haze, fog, sun,
    sunIntensity: THREE.MathUtils.lerp(2.3, 0.5, night),
    hemiSky, hemiGround,
    hemiIntensity: THREE.MathUtils.lerp(0.46, 0.44, night),
    ambient: THREE.MathUtils.lerp(0.2, 0.28, night),
    night, golden,
  }
}

const DAY_RIDGE = new THREE.Color('#7d94ab')
const NIGHT_RIDGE = new THREE.Color('#26334a')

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
uniform float uNight;
uniform float uHaze;
uniform float uTime;
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
void main() {
  vec3 dir = normalize(vDir);
  float h = dir.y;
  float t = pow(clamp(h, 0.0, 1.0), 0.45);
  vec3 col = mix(uSky, uZenith, t);
  col = mix(col, uHazeColor, uHaze * exp(-max(h, 0.0) * 5.0) * 0.65);
  col = mix(col, uHazeColor, smoothstep(0.02, -0.12, h) * 0.8);
  float sd = dot(dir, uSunDir);
  float disc = smoothstep(0.99992, 0.999965, sd);
  float halo = pow(max(sd, 0.0), 220.0) * 0.5 + pow(max(sd, 0.0), 10.0) * 0.10;
  col += uSunColor * (disc * 2.6 + halo) * (1.0 - uNight * 0.9);
  float md = dot(dir, -uSunDir);
  col += vec3(0.85, 0.9, 1.0) * smoothstep(0.99993, 0.999975, md) * uNight * 1.8;
  vec3 sp = dir * 260.0;
  vec3 id = floor(sp);
  vec3 fr = fract(sp) - 0.5;
  float rnd = hash13(id);
  float star = smoothstep(0.16, 0.0, length(fr)) * step(0.991, rnd);
  float tw = 0.75 + 0.25 * sin(uTime * 2.0 + rnd * 40.0);
  col += vec3(0.9, 0.95, 1.0) * star * tw * uNight * (1.0 - uHaze * 0.6);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`

export class SkyDome {
  mesh: THREE.Mesh
  /** Distant ridge ring at the horizon: gives the city an anchor and hides the ground edge. */
  ridge: THREE.Mesh
  private ridgeMat: THREE.MeshBasicMaterial
  private uniforms: {
    uSky: { value: THREE.Color }; uZenith: { value: THREE.Color }; uHazeColor: { value: THREE.Color }
    uSunColor: { value: THREE.Color }; uSunDir: { value: THREE.Vector3 }
    uNight: { value: number }; uHaze: { value: number }; uTime: { value: number }
  }

  constructor() {
    this.uniforms = {
      uSky: { value: new THREE.Color('#d9e6ee') },
      uZenith: { value: new THREE.Color('#6fa3d4') },
      uHazeColor: { value: new THREE.Color('#e7eef3') },
      uSunColor: { value: new THREE.Color('#fff3da') },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uNight: { value: 0 },
      uHaze: { value: 0 },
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

    // Horizon ridge: rolling hills of varying height around the city, tinted from the fog colour each palette tick.
    const seg = 96
    const rnd = mulberry(20260101)
    const R = 4300
    const heights: number[] = []
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2
      const n = Math.sin(a * 3 + 1.7) * 0.5 + Math.sin(a * 7.3 + 0.4) * 0.3 + Math.sin(a * 13.1) * 0.2
      heights.push(170 + n * 110 + rnd() * 110)
    }
    const pos: number[] = []
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2
      const a1 = ((i + 1) / seg) * Math.PI * 2
      const am = (a0 + a1) / 2
      const h = (heights[i] + heights[i + 1]) / 2
      pos.push(R * Math.cos(a0), -40, R * Math.sin(a0))
      pos.push(R * Math.cos(a1), -40, R * Math.sin(a1))
      pos.push(R * Math.cos(am), h, R * Math.sin(am))
    }
    const ridgeGeo = new THREE.BufferGeometry()
    ridgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    this.ridgeMat = new THREE.MeshBasicMaterial({ color: '#7e93ab', side: THREE.DoubleSide, fog: false })
    this.ridge = new THREE.Mesh(ridgeGeo, this.ridgeMat)
    this.ridge.renderOrder = -9
    this.ridge.name = 'horizonRidge'
    this.ridge.visible = false
  }

  update(palette: Palette, sunDir: THREE.Vector3, haze: number, time: number): void {
    this.uniforms.uSky.value.copy(palette.sky)
    this.uniforms.uZenith.value.copy(palette.zenith)
    this.uniforms.uHazeColor.value.copy(palette.haze)
    this.uniforms.uSunColor.value.copy(palette.sun)
    this.uniforms.uSunDir.value.copy(sunDir)
    this.uniforms.uNight.value = palette.night
    this.uniforms.uHaze.value = haze
    this.uniforms.uTime.value = time
    // Day: the ridge fades into the pale haze; night: it stays a dark silhouette just above the sky.
    const tint = palette.night > 0.5 ? NIGHT_RIDGE : DAY_RIDGE
    this.ridgeMat.color.copy(palette.fog).lerp(tint, palette.night > 0.5 ? 0.35 : 0.62)
  }
}