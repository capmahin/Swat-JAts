/**
 * Ray traced gloss for lacquer and wet skin. From every pixel one mirrored ray goes out and is
 * followed until it meets something: the boat's own parts, the waves (which mirror it on into the
 * sky), the mountains on the horizon, the clouds, and behind them the whole sky with its sun.
 */
import * as THREE from "three";
import { SKY_FN } from "./atmosphere";
import { SHADE_FN } from "./cloudscape";
import { detail } from "./detail";

/** Directions in the map of the horizon. */
export const RIDGE = 96;

/** How high the land stands around a point, by compass direction. A few directions are looked at again every frame. */
export class Horizon {
  private readonly data = new Uint8Array(RIDGE * 4);
  public readonly texture = new THREE.DataTexture(this.data, RIDGE, 1, THREE.RGBAFormat);
  private next = 0;

  constructor(private readonly ground: (x: number, z: number) => number) {
    this.texture.wrapS = THREE.RepeatWrapping;
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
  }

  public scan(x: number, z: number, count: number): void {
    for (let n = 0; n < count; n += 1) {
      this.next = (this.next + 1) % RIDGE;
      const w = ((this.next + 0.5) / RIDGE - 0.5) * Math.PI * 2;
      const [dx, dz] = [Math.sin(w), Math.cos(w)];
      let top = 0;
      for (let d = 60; d < 2100; d *= 1.55) top = Math.max(top, this.ground(x + dx * d, z + dz * d) / d);
      this.data[this.next * 4] = Math.min(255, Math.round((top / Math.hypot(1, top)) * 255));
    }
    this.texture.needsUpdate = true;
  }

  public dispose(): void {
    this.texture.dispose();
  }
}

export const TRACE_FN = `
#define TRACED
uniform sampler2D uWaves, uRidge, uNoise; uniform vec3 uSea, uLight, uCloud, uShade; uniform float uTime, uFlash;
${SKY_FN}
${SHADE_FN}
/* The last thing a ray can meet: land on the horizon, clouds, sky and sun. */
vec3 traceSky(vec3 p, vec3 d){
  float s = max(dot(d, uSun), 0.0);
  vec3 c = skyColor(d) + uLight * smoothstep(0.9988, 0.9995, s) * 16.0;
  if (d.y > 0.01) {
    float t = (uCloudY + 170.0 - p.y) / d.y; vec2 q = p.xz + d.xz * t;
    float k = coverAt(q), side = coverAt(q + uSun.xz * 260.0);
    vec3 lit = mix(uShade, uCloud, clamp(0.45 + (k - side) * 0.8 + 0.6 * pow(s, 8.0), 0.0, 1.3));
    c = mix(c, lit, k * exp(-t / 7000.0));
  }
  float up = texture2D(uRidge, vec2(atan(d.x, d.z) / 6.28318 + 0.5, 0.5)).r;
  float land = smoothstep(up + 0.012, up - 0.004, d.y) * step(0.004, up);
  c = mix(c, uShade * 0.35 + uLight * 0.015 + skyColor(vec3(d.x, 0.02, d.z)) * 0.3, land);
  return c + uFlash * 0.4;
}
/* Waves are the second mirror: a ray that meets one goes on into the sky. */
vec3 traceWorld(vec3 p, vec3 d){
  if (d.y > -0.003) return traceSky(p, vec3(d.x, max(d.y, 0.0), d.z));
  float t = max(p.y, 0.25) / -d.y; vec2 q = p.xz + d.xz * t;
  vec2 w = (texture2D(uWaves, vec2(q.x * 0.8 + q.y * 0.6, q.y * 0.8 - q.x * 0.6) / 83.0 - uTime * vec2(0.034, 0.004)).rg - 0.5) * 0.9 + (texture2D(uWaves, q / 21.0 - uTime * vec2(0.06, 0.03)).rg - 0.5) * 0.6 / (1.0 + t * 0.02);
  vec3 n = normalize(vec3(-w.x, 1.0, -w.y)), r = reflect(d, n); r.y = abs(r.y) + 0.01;
  float f = 0.02 + 0.98 * pow(1.0 - max(dot(n, -d), 0.0), 5.0);
  vec3 c = uSea * 0.9 + ${detail.phone ? "skyColor(normalize(r))" : "traceSky(vec3(q.x, 0.0, q.y), normalize(r))"} * f;
  return mix(c, skyColor(vec3(d.x, 0.03, d.z)), 1.0 - exp(-t / 2600.0));
}`;

/** Vertex and fragment code for wet skin on a creature. It dries towards the top, far from the water. */
export const WET = {
  pars: "varying vec3 vWet;",
  vertex: "vWet = (modelMatrix * vec4(transformed, 1.0)).xyz;",
  fragment: (coat: number): string => `{
    vec3 w = normalize(vWet - cameraPosition), n = inverseTransformDirection(normal, viewMatrix), r = reflect(w, n);
    float f = 0.035 + 0.965 * pow(1.0 - clamp(dot(-w, n), 0.0, 1.0), 5.0), film = ${coat.toFixed(2)} * mix(1.0, 0.5, smoothstep(8.0, 90.0, vWet.y));
    outgoingLight = mix(outgoingLight, min(traceWorld(vWet, r), vec3(14.0)), f * film);
  }`,
};

/** Everything a traced material reads from the world. */
export function traceUniforms(world: Record<string, THREE.IUniform>): Record<string, THREE.IUniform> {
  const pick = ["uWaves", "uRidge", "uNoise", "uSea", "uLight", "uCloud", "uShade", "uTime", "uFlash", "uSky", "uGlow", "uSun", "uCover", "uCloudY"];
  return Object.fromEntries(pick.map((k) => [k, world[k]]));
}
