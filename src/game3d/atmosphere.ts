/**
 * Atmospheric scattering. Sunlight is followed through a model of real air:
 * tiny molecules scatter blue, haze scatters forwards, ozone keeps the evening
 * sky blue. The result colours the sky, the sunlight and the haze in front of
 * everything far away, so a low sun turns all of them warm together.
 */
import * as THREE from "three";

type C3 = readonly [number, number, number];
type V = [number, number, number];

export const SKY_W = 40;
export const SKY_H = 32;

/** Per kilometre at sea level, for red, green and blue. */
const RAY: C3 = [0.0058, 0.0135, 0.0331];
const OZONE: C3 = [0.0011, 0.0047, 0.00012];
const EARTH = 6371;
const TOP = 6431;

const depthTo = (r: number, mu: number): number => {
  const b = r * mu;
  return -b + Math.sqrt(Math.max(0, b * b - r * r + TOP * TOP));
};

/** How much of the sunlight reaches a point at radius r, with the sun at sine mu above its horizon. */
function sunAt(r: number, mu: number, dust: number, steps = 6): V {
  const far = depthTo(r, mu);
  let [a, m, o] = [0, 0, 0];
  let last = 0;
  for (let i = 1; i <= steps; i += 1) {
    const t = far * (i / steps) ** 2;
    const mid = (t + last) / 2;
    const h = Math.max(0, Math.sqrt(r * r + mid * mid + 2 * r * mid * mu) - EARTH);
    a += Math.exp(-h / 8) * (t - last);
    m += Math.exp(-h / 1.2) * (t - last);
    o += Math.max(0, 1 - Math.abs(h - 25) / 15) * (t - last);
    last = t;
  }
  return [0, 1, 2].map((k) => Math.exp(-(RAY[k] * a + dust * 0.0044 * m + OZONE[k] * o))) as V;
}

/** Light arriving from one direction of the sky. `up` and `sunUp` are sines of elevation, `cos` is the angle to the sun. */
function skyAt(up: number, cos: number, sunUp: number, dust: number): V {
  const r0 = EARTH + 0.15;
  const far = depthTo(r0, up);
  const out: V = [0, 0, 0];
  const od = [0, 0, 0];
  const g = 0.74;
  const pr = 0.0597 * (1 + cos * cos);
  const pm = (0.0796 * (1 - g * g)) / Math.max(0.02, 1 + g * g - 2 * g * cos) ** 1.5;
  let last = 0;
  const n = 16;
  for (let i = 1; i <= n; i += 1) {
    const t = far * (i / n) ** 2.4;
    const ds = t - last;
    const mid = (t + last) / 2;
    last = t;
    const r = Math.sqrt(r0 * r0 + mid * mid + 2 * r0 * mid * up);
    const h = r - EARTH;
    const a = Math.exp(-h / 8);
    const m = Math.exp(-h / 1.2) * dust;
    const o = Math.max(0, 1 - Math.abs(h - 25) / 15);
    const sun = sunAt(r, (r0 * sunUp + mid * cos) / r, dust, 5);
    for (let k = 0; k < 3; k += 1) {
      const ext = (RAY[k] * a + 0.0044 * m + OZONE[k] * o) * ds;
      const seen = Math.exp(-od[k] - ext / 2);
      od[k] += ext;
      // The last term stands for light that bounced more than once.
      out[k] += seen * ds * (sun[k] * (RAY[k] * a * pr + 0.004 * m * pm) + (0.35 * sun[k] + 0.12) * (RAY[k] * a + 0.004 * m) * 0.05);
    }
  }
  return out;
}

export interface Sky {
  /** RGB values, SKY_W angles around the sun by SKY_H heights. */
  lut: Float32Array;
  zenith: C3;
  /** Haze colour with the sun behind you, and what facing the sun adds. */
  air: C3;
  airSun: C3;
  light: C3;
}

/** Works out one sky. `murk` blends towards flat, given colours, for skies hidden by weather. */
export function solveSky(sun: C3, dust: number, murk: number, flat: { zenith: C3; horizon: C3; light: C3 }, power: number): Sky {
  const l = Math.hypot(...sun);
  const s = sun.map((v) => v / l) as V;
  const flatXZ = Math.hypot(s[0], s[2]);
  const lut = new Float32Array(SKY_W * SKY_H * 3);
  const mix = (a: V, b: C3, t: number): V => a.map((v, k) => v * power * (1 - t) + b[k] * t) as V;
  const look = (e: number, turn: number): V => {
    const up = Math.sin(e);
    const c = skyAt(up, Math.max(-1, Math.min(1, up * s[1] + Math.cos(e) * flatXZ * Math.cos(turn))), s[1], dust);
    const w = Math.min(1, up / 0.75) ** 0.62;
    return mix(c, flat.horizon.map((v, k) => v + (flat.zenith[k] - v) * w) as V, murk);
  };
  for (let y = 0; y < SKY_H; y += 1) for (let x = 0; x < SKY_W; x += 1) lut.set(look((y / (SKY_H - 1)) ** 2 * (Math.PI / 2), (x / (SKY_W - 1)) * Math.PI), (y * SKY_W + x) * 3);
  const [back, side, face] = [look(0.05, Math.PI), look(0.05, 1.7), look(0.05, 0)];
  const air = back.map((v, k) => (v + side[k]) / 2) as V;
  const day = sunAt(EARTH + 0.15, s[1], dust, 12);
  return { lut, zenith: look(1.5, 0), air, airSun: face.map((v, k) => Math.max(0, v - air[k])) as V, light: mix(day.map((v) => v * 0.42) as V, flat.light, murk) };
}

export function skyTexture(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint16Array(SKY_W * SKY_H * 4), SKY_W, SKY_H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  return t;
}

export function writeSky(t: THREE.DataTexture, lut: Float32Array): void {
  const d = t.image.data as unknown as Uint16Array;
  for (let i = 0; i < SKY_W * SKY_H; i += 1) {
    for (let k = 0; k < 3; k += 1) d[i * 4 + k] = THREE.DataUtils.toHalfFloat(lut[i * 3 + k]);
    d[i * 4 + 3] = THREE.DataUtils.toHalfFloat(1);
  }
  t.needsUpdate = true;
}

export const SKY_FN = `
uniform sampler2D uSky; uniform vec3 uGlow, uSun;
vec3 skyColor(vec3 d){
  float e = sqrt(asin(clamp(d.y, 0.0, 1.0)) / 1.5708);
  float u = acos(clamp(dot(normalize(d.xz + 0.00001), normalize(uSun.xz)), -1.0, 1.0)) / 3.14159;
  vec3 c = texture2D(uSky, (vec2(u, e) * vec2(${SKY_W - 1}.0, ${SKY_H - 1}.0) + 0.5) / vec2(${SKY_W}.0, ${SKY_H}.0)).rgb;
  float s = max(dot(d, uSun), 0.0);
  return c + uGlow * (pow(s, 40.0) * 0.1 + pow(s, 420.0) * 0.8);
}`;

/** Shared by reference between every material in the game, so one write updates them all. */
export const AIR = {
  uAirA: { value: new Float32Array(3) },
  uAirB: { value: new Float32Array(3) },
  uAirSun: { value: new Float32Array([0, 1, 0]) },
  /** Thickness of the high air, thickness of the valley haze, height of the valley haze. */
  uAirK: { value: new Float32Array([0.0001, 0, 90]) },
};

/** Haze between the eye and a point `w` away: thin everywhere, thick in low ground, bright towards the sun. */
export const AIR_FN = `
uniform vec3 uAirA, uAirB, uAirSun, uAirK;
float airLayer(float y0, float y1, float H){
  float k = (y1 - y0) / H;
  return exp(-y0 / H) * (abs(k) < 0.01 ? 1.0 : (1.0 - exp(-k)) / k);
}
float airDepth(vec3 w){
  float y0 = abs(cameraPosition.y), y1 = abs(cameraPosition.y + w.y);
  return min(length(w), 30000.0) * (uAirK.x * airLayer(y0, y1, 1300.0) + uAirK.y * airLayer(y0, y1, uAirK.z));
}
vec3 airColor(vec3 dir){ float s = max(dot(dir, uAirSun), 0.0); return uAirA + uAirB * (0.35 * s * s + 0.65 * pow(s, 7.0)); }
vec3 airOver(vec3 c, vec3 w){
  vec3 T = exp(-airDepth(w) * vec3(0.8, 1.0, 1.25));
  return c * T + airColor(w / max(length(w), 0.01)) * (1.0 - T);
}`;

/** Replaces the engine's flat fog in every built-in material. */
export function installAir(): void {
  const chunk = THREE.ShaderChunk as Record<string, string>;
  chunk.fog_pars_vertex = "#ifdef USE_FOG\nvarying vec3 vAir;\n#endif";
  chunk.fog_vertex = "#ifdef USE_FOG\nvAir = mvPosition.xyz;\n#endif";
  chunk.fog_pars_fragment = `#ifdef USE_FOG\nvarying vec3 vAir;\n${AIR_FN}\n#endif`;
  chunk.fog_fragment = "#ifdef USE_FOG\ngl_FragColor.rgb = airOver(gl_FragColor.rgb, (vec4(vAir, 0.0) * viewMatrix).xyz);\n#endif";
  for (const lib of Object.values(THREE.ShaderLib)) if (lib.uniforms.fogColor) Object.assign(lib.uniforms, AIR);
}
